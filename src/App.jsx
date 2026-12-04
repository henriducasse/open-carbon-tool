import { useState, useEffect, useCallback, useRef } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isTauri } from '@tauri-apps/api/core'
import { save as saveDialog, ask as askDialog } from '@tauri-apps/plugin-dialog'
import { pickWorkdir, restoreWorkdir, readProjet, writeProjet, readFacteursCustom, writeFacteursCustom, pickLocalJsonFile, saveExportBytes, readProjetStamp, readFacteursCustomStamp, hasExternalChange, saveConflictCopy, getPosteNom, setPosteNom, getPosteId, writePresence, removePresence, listPresences } from './lib/store'
import { stampLignes, autresPresents, PRESENCE_REFRESH_MS, PRESENCE_READ_MS } from './lib/equipe'
import { defaultAnnee } from './data/referentiel'
import NomPosteDialog from './components/NomPosteDialog'
import { useAutoSave } from './hooks/useAutoSave'
import SaveIndicator from './components/SaveIndicator'
import Header from './components/Header'
import Sidebar from './components/Sidebar'
import WorkdirSelector from './components/WorkdirSelector'
import ProjetSelector from './components/ProjetSelector'
import ProjetForm from './components/ProjetForm'
import CollecteForm from './components/CollecteForm'
import Resultats from './components/Resultats'
import FacteursPanel from './components/FacteursPanel'
import EspaceTravail from './components/EspaceTravail'
import Avancement from './components/Avancement'
import MentionsLegales from './components/MentionsLegales'
import PlanAction from './components/PlanAction'
import Documentation from './components/Documentation'
import Faq from './components/Faq'
import { calculerEmission } from './utils/calculEngine'
import postesEmission from './data/postesEmission'
import { collecteGroupsMap } from './data/collecteGroups'
import { FACTORS_VERSION } from './lib/store'
import { collectFactorWarnings, formatFactorNotice } from './utils/factorWarnings'
import LlmReview from './components/LlmReview'
import {
  buildAcceptedLlmLines,
  buildLlmTemplate,
  LLM_TEMPLATE_FILE_NAME,
  parseLlmFile,
  validateLlmFile,
} from './utils/llmTemplate'

function App() {
  const [showLegal, setShowLegal] = useState(false)
  const [workdir, setWorkdir] = useState(null)
  const [booting, setBooting] = useState(true)
  const [bootError, setBootError] = useState(null)
  // Nom de la personne sur ce poste (réglage local). null = jamais demandé.
  const [posteNom, setPosteNomState] = useState(null)
  const [posteId, setPosteId] = useState(null)
  const [nomDialogOpen, setNomDialogOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function boot() {
      try {
        const [nom, id] = await Promise.all([getPosteNom(), getPosteId()])
        if (!cancelled) {
          setPosteNomState(nom)
          setPosteId(id)
          if (nom === null) setNomDialogOpen(true)
        }
        const selectedWorkdir = await restoreWorkdir()
        if (!cancelled) setWorkdir(selectedWorkdir)
      } catch (error) {
        if (!cancelled) setBootError(error.message || 'Impossible d’ouvrir le dossier de travail.')
      } finally {
        if (!cancelled) setBooting(false)
      }
    }
    boot()
    return () => { cancelled = true }
  }, [])

  async function handleSaveNom(nom) {
    try {
      setPosteNomState(await setPosteNom(nom))
    } catch (error) {
      console.error('Impossible d’enregistrer le nom du poste :', error)
      setPosteNomState(String(nom || '').trim())
    }
    setNomDialogOpen(false)
  }

  const nomDialog = nomDialogOpen && (
    <NomPosteDialog
      initial={posteNom || ''}
      firstTime={posteNom === null}
      onSave={handleSaveNom}
      onCancel={() => (posteNom === null ? handleSaveNom('') : setNomDialogOpen(false))}
    />
  )

  if (showLegal) return <MentionsLegales onBack={() => setShowLegal(false)} />
  if (booting) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 bg-primary animate-pulse mx-auto mb-4" />
          <p className="text-[10px] font-bold text-secondary uppercase tracking-widest">Ouverture...</p>
        </div>
      </div>
    )
  }
  if (bootError || !workdir) {
    return (
      <>
        <WorkdirSelector onSelected={setWorkdir} onShowLegal={() => setShowLegal(true)} />
        {nomDialog}
      </>
    )
  }
  async function handleChangeWorkdir() {
    const selected = await pickWorkdir()
    if (selected) setWorkdir(selected)
  }
  return (
    <>
      <AppContent
        workdir={workdir}
        onChangeWorkdir={handleChangeWorkdir}
        onShowLegal={() => setShowLegal(true)}
        posteNom={posteNom || ''}
        posteId={posteId}
        onEditNom={() => setNomDialogOpen(true)}
      />
      {nomDialog}
    </>
  )
}

const PROJET_INITIAL = {
  nom: '', naf: '', effectif: 0, ca: 0, surface: 0,
  annee: defaultAnnee(), perimetre: 'controle_operationnel', ville: '', secteur: '',
  sites: [],
}

function allowedPosteIdsForView(view) {
  const group = collecteGroupsMap[view]
  return group
    ? postesEmission.filter(poste => group.scopes.includes(poste.scope)).map(poste => poste.id)
    : null
}

// Délai entre deux vérifications du dossier partagé (ms).
const EXTERNAL_CHECK_INTERVAL = 10000

function serializeProjet({ projet, lignes, sectionsStatus, sectionsAssignees }) {
  return JSON.stringify({ projet, lignes, sectionsStatus, sectionsAssignees })
}

function serializeFacteurs({ facteurs, archivedCatalogIds }) {
  return JSON.stringify({ facteurs, archivedCatalogIds })
}

function fileName(path) {
  return String(path || '').split(/[\\/]/).pop()
}

function AppContent({ workdir, onChangeWorkdir, onShowLegal, posteNom = '', posteId = null, onEditNom }) {
  const [currentView, setCurrentView] = useState('collecte-energie')
  const [projetPath, setProjetPath] = useState(null)
  const [dataLoading, setDataLoading] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [loadRetry, setLoadRetry] = useState(0)

  const [projet, setProjet] = useState(PROJET_INITIAL)

  const [lignes, setLignes] = useState([])
  // Les modifications faites par l'utilisateur passent par setLignesSignees,
  // qui note l'auteur et la date des lignes réellement créées ou modifiées.
  // Le chargement et le recalcul utilisent setLignes : ils ne signent rien.
  const posteNomRef = useRef(posteNom)
  useEffect(() => { posteNomRef.current = posteNom }, [posteNom])
  const setLignesSignees = useCallback(updater => {
    setLignes(previous => {
      const next = typeof updater === 'function' ? updater(previous) : updater
      return stampLignes(previous, next, { auteur: posteNomRef.current })
    })
  }, [])
  // Autres postes qui ont ce bilan ouvert : { bilan, noms }.
  const [presence, setPresence] = useState({ bilan: null, noms: [] })
  const presenceRef = useRef(null)
  const [facteursState, setFacteursState] = useState({ facteurs: [], archivedCatalogIds: [] })
  const [sectionsStatus, setSectionsStatus] = useState({})
  const [sectionsAssignees, setSectionsAssignees] = useState({})
  const [factorNotice, setFactorNotice] = useState(null)
  const [llmReview, setLlmReview] = useState(null)
  const [llmNotice, setLlmNotice] = useState(null)
  const facteursCustom = facteursState.facteurs
  const archivedCatalogIds = facteursState.archivedCatalogIds

  // Garde-fou dossier partagé. Pour chaque fichier on retient l'horodatage lu
  // sur le disque (stamp) et le contenu tel qu'il y est (synced). `synced` à
  // null signifie « pas encore chargé » : aucune écriture n'est alors permise.
  const projetStampRef = useRef(undefined)
  const projetSyncedRef = useRef(null)
  const fcStampRef = useRef(undefined)
  const fcSyncedRef = useRef(null)
  const savingRef = useRef(0)
  const silentReloadRef = useRef(false)
  const latestRef = useRef(null)
  const [externalChange, setExternalChange] = useState(false)
  const [syncNotice, setSyncNotice] = useState(null)

  const setFacteursCustom = useCallback(updater => {
    setFacteursState(previous => ({
      ...previous,
      facteurs: typeof updater === 'function' ? updater(previous.facteurs) : updater,
    }))
  }, [])

  const setArchivedCatalogIds = useCallback(updater => {
    setFacteursState(previous => ({
      ...previous,
      archivedCatalogIds: typeof updater === 'function'
        ? updater(previous.archivedCatalogIds)
        : updater,
    }))
  }, [])

  function resetProjetState() {
    setProjet(PROJET_INITIAL)
    setLignes([])
    setSectionsStatus({})
    setSectionsAssignees({})
  }

  function handleBackToList() {
    projetSyncedRef.current = null
    setExternalChange(false)
    setSyncNotice(null)
    setProjetPath(null)
    setCurrentView('collecte-energie')
    resetProjetState()
  }

  // Auto-save projet
  const saveProjetFn = useCallback(async () => {
    if (!projetPath || projetSyncedRef.current === null) return
    const snapshot = serializeProjet({ projet, lignes, sectionsStatus, sectionsAssignees })
    // Rien à écrire : ouvrir ou consulter un bilan ne doit pas toucher au fichier.
    if (snapshot === projetSyncedRef.current) return
    savingRef.current++
    try {
      const written = await writeProjet(projetPath, {
        projet,
        lignes,
        sectionsStatus,
        sectionsAssignees,
        factorsVersion: FACTORS_VERSION,
      }, { expectedUpdatedAt: projetStampRef.current })
      projetStampRef.current = written.updatedAt
      projetSyncedRef.current = snapshot
    } catch (error) {
      if (error.code === 'EXTERNAL_CHANGE') setExternalChange(true)
      throw error
    } finally {
      savingRef.current--
    }
  }, [projetPath, projet, lignes, sectionsStatus, sectionsAssignees])
  const projectData = { projet, lignes, sectionsStatus, sectionsAssignees }
  const { saveStatus: projetSaveStatus, retry: retryProjet, flush: flushProjet, clearError: clearProjetError } = useAutoSave(saveProjetFn, projectData)

  // Auto-save facteurs custom
  const saveFcFn = useCallback(async () => {
    if (!workdir || fcSyncedRef.current === null) return
    const snapshot = serializeFacteurs(facteursState)
    if (snapshot === fcSyncedRef.current) return
    savingRef.current++
    try {
      fcStampRef.current = await writeFacteursCustom(workdir, facteursState, { expectedUpdatedAt: fcStampRef.current })
      fcSyncedRef.current = snapshot
    } catch (error) {
      if (error.code === 'EXTERNAL_CHANGE') setExternalChange(true)
      throw error
    } finally {
      savingRef.current--
    }
  }, [workdir, facteursState])
  const { saveStatus: fcSaveStatus, retry: retryFc, flush: flushFacteurs, clearError: clearFcError } = useAutoSave(saveFcFn, facteursState)

  // Chargement du projet sélectionné depuis un fichier JSON local.
  useEffect(() => {
    if (!projetPath) return
    let cancelled = false
    async function load() {
      const silent = silentReloadRef.current
      silentReloadRef.current = false
      // Bloque toute sauvegarde tant que l'état en mémoire n'est pas celui du disque.
      projetSyncedRef.current = null
      fcSyncedRef.current = null
      if (!silent) setDataLoading(true)
      setLoadError(null)
      try {
        const data = await readProjet(projetPath)
        const { updatedAt: fcStamp, ...factorState } = await readFacteursCustom(workdir)
        if (cancelled) return
        setProjet(data.projet)
        setSectionsStatus(data.sectionsStatus || {})
        setSectionsAssignees(data.sectionsAssignees || {})
        const customFactors = factorState.facteurs
        setFacteursState(factorState)
        const sourceLines = data.lignes || []
        projetStampRef.current = data.diskUpdatedAt
        projetSyncedRef.current = serializeProjet({
          projet: data.projet,
          lignes: sourceLines,
          sectionsStatus: data.sectionsStatus || {},
          sectionsAssignees: data.sectionsAssignees || {},
        })
        fcStampRef.current = fcStamp
        fcSyncedRef.current = serializeFacteurs(factorState)
        setExternalChange(false)
        const factorsChanged = data.factorsVersion !== FACTORS_VERSION
        const nextLines = factorsChanged
          ? sourceLines.map(line => ({
            ...line,
            resultat: calculerEmission(
              line.valeur,
              line.facteurId,
              customFactors,
              line.resultat,
            ),
          }))
          : sourceLines
        setLignes(nextLines)
        if (factorsChanged) {
          const previousTotal = sourceLines.reduce((sum, line) => sum + (line.resultat?.total_t || 0), 0)
          const nextTotal = nextLines.reduce((sum, line) => sum + (line.resultat?.total_t || 0), 0)
          const warnings = collectFactorWarnings(nextLines, customFactors)
          setFactorNotice(formatFactorNotice({
            version: FACTORS_VERSION,
            previousTotal,
            nextTotal,
            warnings,
          }))
        } else {
          setFactorNotice(null)
        }
        // Le contenu affiché est maintenant celui du disque.
        clearProjetError()
        clearFcError()
      } catch (err) {
        if (cancelled) return
        console.error('Erreur chargement projet:', err)
        setLoadError(`Impossible de charger ${projetPath}. ${err.message || 'Le fichier est-il toujours accessible ?'}`)
      }
      setDataLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [projetPath, workdir, loadRetry, clearProjetError, clearFcError])


  // Présence : ce poste signale qu'il a le bilan ouvert (son propre fichier
  // dans presence/) et lit les fichiers des autres. Indicatif, jamais bloquant.
  useEffect(() => {
    if (!projetPath || !posteId) return undefined
    const bilan = fileName(projetPath)
    let cancelled = false
    presenceRef.current = { workdir, posteId }
    const publish = () => writePresence(workdir, { posteId, nom: posteNom, bilan })
      .catch(error => console.warn('Présence non publiée :', error))
    const refresh = async () => {
      try {
        const entries = await listPresences(workdir)
        if (!cancelled) setPresence({ bilan, noms: autresPresents(entries, { bilan, posteId, now: Date.now() }) })
      } catch {
        // Dossier momentanément inaccessible : on réessaiera.
      }
    }
    publish()
    refresh()
    const publishTimer = setInterval(publish, PRESENCE_REFRESH_MS)
    const readTimer = setInterval(refresh, PRESENCE_READ_MS)
    const leave = () => { removePresence(workdir, posteId).catch(() => {}) }
    window.addEventListener('focus', refresh)
    window.addEventListener('pagehide', leave)
    return () => {
      cancelled = true
      clearInterval(publishTimer)
      clearInterval(readTimer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pagehide', leave)
      presenceRef.current = null
      leave()
    }
  }, [projetPath, workdir, posteId, posteNom])
  const autresPostes = presence.bilan === fileName(projetPath) ? presence.noms : []

  useEffect(() => {
    latestRef.current = { projet, lignes, sectionsStatus, sectionsAssignees, facteursState }
  })

  // Surveille le dossier partagé : si un fichier a changé par ailleurs, on
  // recharge sans bruit quand rien n'est en attente ici, sinon on demande.
  useEffect(() => {
    if (!projetPath || externalChange) return undefined
    let cancelled = false
    async function check() {
      if (document.visibilityState === 'hidden') return
      if (projetSyncedRef.current === null || savingRef.current > 0) return
      try {
        const [stamp, fcStamp] = await Promise.all([
          readProjetStamp(projetPath),
          readFacteursCustomStamp(workdir),
        ])
        if (cancelled || projetSyncedRef.current === null || savingRef.current > 0) return
        const changed = hasExternalChange(stamp, projetStampRef.current)
          || hasExternalChange(fcStamp, fcStampRef.current)
        if (!changed) return
        const latest = latestRef.current
        const dirty = serializeProjet(latest) !== projetSyncedRef.current
          || serializeFacteurs(latest.facteursState) !== fcSyncedRef.current
        if (dirty) {
          setExternalChange(true)
          return
        }
        silentReloadRef.current = true
        setSyncNotice('Bilan mis à jour : des modifications ont été reçues depuis le dossier partagé.')
        setLoadRetry(r => r + 1)
      } catch {
        // Fichier en cours de synchronisation ou dossier momentanément
        // inaccessible : on réessaiera au prochain passage.
      }
    }
    const interval = setInterval(check, EXTERNAL_CHECK_INTERVAL)
    window.addEventListener('focus', check)
    return () => {
      cancelled = true
      clearInterval(interval)
      window.removeEventListener('focus', check)
    }
  }, [projetPath, workdir, externalChange])

  const handleReloadFromDisk = useCallback(() => {
    setSyncNotice(null)
    setLoadRetry(r => r + 1)
  }, [])

  const handleKeepMineAsCopy = useCallback(async () => {
    try {
      const destination = await saveConflictCopy(projetPath, {
        ...latestRef.current,
        factorsVersion: FACTORS_VERSION,
      })
      setSyncNotice(`Votre version a été mise de côté : ${destination}. La version du dossier partagé est rechargée.`)
      setLoadRetry(r => r + 1)
    } catch (error) {
      setSyncNotice(`Impossible de mettre votre version de côté : ${error.message || 'erreur d’écriture'}. Rien n’a été rechargé.`)
    }
  }, [projetPath])

  useEffect(() => {
    if (!isTauri()) return undefined
    let unlisten
    let disposed = false
    let closing = false
    const currentWindow = getCurrentWindow()

    const handleCloseRequested = async event => {
      event.preventDefault()
      if (closing) return
      closing = true
      try {
        const [projetSaved, facteursSaved] = await Promise.all([flushProjet(), flushFacteurs()])
        const present = presenceRef.current
        if (present) await removePresence(present.workdir, present.posteId).catch(() => {})
        if (projetSaved && facteursSaved) {
          await currentWindow.destroy()
          return
        }
        console.error(`Sauvegarde incomplète avant fermeture (projet: ${projetSaved ? 'ok' : 'échec'}, facteurs: ${facteursSaved ? 'ok' : 'échec'}).`)
        const fermerSansSauvegarder = await askDialog(
          'La sauvegarde a échoué — le dossier de travail est-il toujours accessible ?\n\nFermer quand même ? Les modifications non sauvegardées seront perdues.',
          { title: 'Sauvegarde impossible', kind: 'warning', okLabel: 'Fermer sans sauvegarder', cancelLabel: 'Annuler' },
        )
        if (fermerSansSauvegarder) await currentWindow.destroy()
      } catch (error) {
        console.error('Impossible de sauvegarder ou de fermer la fenêtre :', error)
      } finally {
        closing = false
      }
    }

    currentWindow.onCloseRequested(handleCloseRequested)
      .then(listener => {
        if (disposed) listener()
        else unlisten = listener
      })
      .catch(error => {
        console.error('Impossible d’enregistrer le gestionnaire de fermeture Tauri :', error)
      })

    return () => {
      disposed = true
      unlisten?.()
    }
  }, [flushProjet, flushFacteurs])

  // Les quatre morceaux du bilan vivent désormais dans un seul fichier.
  const allStatuses = [projetSaveStatus, fcSaveStatus]
  const saveStatus = ['error', 'saving', 'saved'].find(s => allStatuses.includes(s)) ?? 'idle'

  const handleRetryAll = useCallback(() => {
    if (projetSaveStatus === 'error') retryProjet()
    if (fcSaveStatus === 'error') retryFc()
  }, [projetSaveStatus, fcSaveStatus, retryProjet, retryFc])

  const handleExportLlmTemplate = useCallback(async (view = 'espace-travail') => {
    setLlmNotice(null)
    try {
      const template = buildLlmTemplate({
        projet,
        lignes,
        sectionsStatus,
        facteursCustom,
        archivedCatalogIds,
        currentView: view,
      })
      const content = `${JSON.stringify(template, null, 2)}\n`

      if (isTauri()) {
        const destination = await saveDialog({
          title: 'Exporter le gabarit de collecte assistée',
          defaultPath: LLM_TEMPLATE_FILE_NAME,
          filters: [{ name: 'Gabarit OCLLM', extensions: ['json'] }],
        })
        if (!destination) return
        await saveExportBytes(destination, new TextEncoder().encode(content))
      } else {
        const blob = new Blob([content], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = LLM_TEMPLATE_FILE_NAME
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
      }

      setLlmNotice({
        type: 'success',
        text: `Gabarit ${LLM_TEMPLATE_FILE_NAME} exporté localement.`,
      })
    } catch (error) {
      setLlmNotice({
        type: 'error',
        text: error.message || 'Impossible d’exporter le gabarit local.',
      })
    }
  }, [projet, lignes, sectionsStatus, facteursCustom, archivedCatalogIds])

  const handleImportLlmFile = useCallback(async (file, sourceView = 'espace-travail') => {
    setLlmNotice(null)
    try {
      const selected = file
        ? { name: file.name || 'fichier.ocllm.json', text: await file.text() }
        : await pickLocalJsonFile({
          title: 'Importer un fichier de propositions OCLLM',
          name: 'Gabarit OCLLM',
        })
      if (!selected) return

      const data = parseLlmFile(selected.text)
      const context = {
        projet,
        sectionsStatus,
        facteursCustom,
        archivedCatalogIds,
        allowedPosteIds: allowedPosteIdsForView(sourceView),
      }
      const validation = validateLlmFile(data, context)
      setLlmReview({
        ...validation,
        sourceFileName: selected.name,
        sourceText: selected.text,
        previousView: sourceView,
        context,
      })
      setCurrentView('espace-travail')
    } catch (error) {
      setLlmNotice({
        type: 'error',
        text: error.message || 'Impossible de lire ce fichier OCLLM.',
      })
    }
  }, [projet, sectionsStatus, facteursCustom, archivedCatalogIds])

  const handleCloseLlmReview = useCallback(() => {
    const previousView = llmReview?.previousView || 'espace-travail'
    setLlmReview(null)
    setLlmNotice(null)
    setCurrentView(previousView)
  }, [llmReview])

  const handleCommitLlmReviews = useCallback(({ reviews, sourceFileName, sourceText, sourceData }) => {
    if (!llmReview) return
    const result = buildAcceptedLlmLines({
      reviews,
      context: {
        ...llmReview.context,
        projet,
        sectionsStatus,
        facteursCustom,
        archivedCatalogIds,
      },
      sourceFileName,
      sourceText,
      sourceData,
    })
    if (result.erreurs.length > 0) {
      setLlmNotice({
        type: 'error',
        text: `Import interrompu : ${result.erreurs.length} ligne(s) acceptée(s) ne peuvent plus être recalculée(s).`,
      })
      return
    }
    if (result.lignes.length === 0) {
      setLlmNotice({ type: 'error', text: 'Aucune ligne acceptée à importer.' })
      return
    }

    setLignesSignees(previous => [...previous, ...result.lignes])
    setLlmReview(null)
    setLlmNotice({
      type: 'success',
      text: `${result.lignes.length} ligne(s) acceptée(s) ajoutée(s) après revue humaine.`,
    })
  }, [llmReview, projet, sectionsStatus, facteursCustom, archivedCatalogIds, setLignesSignees])

  const collecteGroup = collecteGroupsMap[currentView] || null
  const showSidebar = !!collecteGroup


  const handleDemoFill = () => {
    setProjet({
      nom: 'Acme Corp',
      naf: '49.41A',
      effectif: 28,
      ca: 3500,
      surface: 450,
      annee: defaultAnnee(),
      perimetre: 'controle_operationnel',
      ville: 'Lyon',
      secteur: 'transport_routier',
    })

    const demoData = [
      // Scope 1 — Combustion fixe
      { posteId: 'combustion_fixe', facteurId: 'gaz_nat_kwh', valeur: 85000, precision: 'P2', source: 'Facture GRDF' },
      { posteId: 'combustion_fixe', facteurId: 'fioul_dom_l', valeur: 1200, precision: 'P2', source: 'Facture fioul' },
      // Scope 1 — Combustion mobile
      { posteId: 'combustion_mobile', facteurId: 'diesel_l', valeur: 42000, precision: 'P2', source: 'Cartes carburant' },
      { posteId: 'combustion_mobile', facteurId: 'essence_sp95_l', valeur: 3500, precision: 'P2', source: 'Cartes carburant' },
      { posteId: 'combustion_mobile', facteurId: 'biodiesel_b100_l', valeur: 5000, precision: 'P2', source: 'Cartes carburant — flotte B100' },
      // Scope 2 — Électricité
      { posteId: 'electricite', facteurId: 'elec_france_kwh', valeur: 120000, precision: 'P2', source: 'Facture EDF' },
      // Scope 3 — Achats
      { posteId: 'achats', facteurId: 'achats_services_info', valeur: 45000, precision: 'P0', source: 'Comptabilité' },
      { posteId: 'achats', facteurId: 'achats_conseil_juridique', valeur: 18000, precision: 'P0', source: 'Comptabilité' },
      { posteId: 'achats', facteurId: 'achats_assurance', valeur: 32000, precision: 'P0', source: 'Comptabilité' },
      { posteId: 'achats', facteurId: 'achats_telecom', valeur: 8500, precision: 'P0', source: 'Comptabilité' },
      { posteId: 'achats', facteurId: 'achats_alimentaire', valeur: 15000, precision: 'P0', source: 'Restaurant inter-entreprise' },
      // Scope 3 — Immobilisations
      { posteId: 'immobilisations', facteurId: 'immo_laptop', valeur: 8, precision: 'P1', source: 'Inventaire IT' },
      { posteId: 'immobilisations', facteurId: 'immo_smartphone', valeur: 12, precision: 'P1', source: 'Inventaire IT' },
      // Scope 3 — Fret amont
      { posteId: 'fret_amont', facteurId: 'fret_routier_pl44_tkm', valeur: 280000, precision: 'P1', source: 'Estimation tonnage' },
      // Scope 3 — Déchets
      { posteId: 'dechets', facteurId: 'dechets_dib_incin', valeur: 4.5, precision: 'P1', source: 'Prestataire déchets' },
      { posteId: 'dechets', facteurId: 'dechets_papier_recycl', valeur: 1.2, precision: 'P1', source: 'Prestataire déchets' },
      // Scope 3 — Déplacements pro
      { posteId: 'deplacements_pro', facteurId: 'train_tgv_km', valeur: 45000, precision: 'P2', source: 'Notes de frais' },
      { posteId: 'deplacements_pro', facteurId: 'avion_court_km', valeur: 8000, precision: 'P2', source: 'Notes de frais' },
      // Scope 3 — Trajets domicile-travail
      { posteId: 'deplacements_dt', facteurId: 'dt_voiture_solo_km', valeur: 180000, precision: 'P1', source: 'Enquête mobilité' },
      { posteId: 'deplacements_dt', facteurId: 'dt_metro_km', valeur: 25000, precision: 'P1', source: 'Enquête mobilité' },
      { posteId: 'deplacements_dt', facteurId: 'dt_velo_elec_km', valeur: 8000, precision: 'P1', source: 'Enquête mobilité' },
      // Scope 3 — Fret aval
      { posteId: 'fret_aval', facteurId: 'fret_routier_vul_tkm', valeur: 95000, precision: 'P1', source: 'Estimation livraisons' },
    ]

    const postesById = new Map(postesEmission.map(p => [p.id, p])) // lookup pour la démo
    const validDemoData = demoData.filter(d => postesById.has(d.posteId))
    const newLignes = validDemoData.map(d => {
      const poste = postesById.get(d.posteId)
      const resultat = calculerEmission(d.valeur, d.facteurId)
      return {
        _key: crypto.randomUUID(),
        posteId: d.posteId,
        scope: poste.scope,
        categorie_bc: poste.nom_bc,
        categorie_ghg: poste.nom_ghg,
        facteurId: d.facteurId,
        valeur: d.valeur,
        precision: d.precision,
        source: d.source,
        resultat,
      }
    })

    setLignesSignees(newLignes)

    const newStatus = {}
    const touchedPostes = new Set(validDemoData.map(d => d.posteId))
    postesEmission.forEach(p => {
      if (touchedPostes.has(p.id)) newStatus[p.id] = 'confirmed'
    })
    setSectionsStatus(newStatus)
  }

  // Étape 1 : sélection du bilan
  if (!projetPath) {
    return (
      <ProjetSelector
        workdir={workdir}
        onSelectProjet={setProjetPath}
        onBack={onChangeWorkdir}
        onChangeWorkdir={onChangeWorkdir}
      />
    )
  }

  // Étape 3 : chargement des données
  if (loadError) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <div className="w-12 h-12 bg-error mx-auto mb-6 flex items-center justify-center">
            <span className="material-symbols-outlined text-on-primary text-2xl">cloud_off</span>
          </div>
          <h2 className="font-headline text-xl font-bold text-primary mb-3">Erreur de chargement</h2>
          <p className="text-secondary text-sm mb-8">{loadError}</p>
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => { setProjetPath(null); setLoadError(null) }}
              className="bg-surface-highest text-primary px-6 py-3 font-bold text-xs uppercase tracking-widest hover:bg-surface-container transition-all"
            >
              Retour
            </button>
            <button
              onClick={() => { setLoadError(null); setLoadRetry(r => r + 1) }}
              className="bg-primary text-on-primary px-6 py-3 font-bold text-xs uppercase tracking-widest hover:opacity-90 transition-all"
            >
              Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (dataLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 bg-primary animate-pulse mx-auto mb-4" />
          <p className="text-[10px] font-bold text-secondary uppercase tracking-widest">Chargement des données...</p>
        </div>
      </div>
    )
  }

  // Étape 4 : espace de travail
  return (
    <div className="min-h-screen bg-surface">
      <Header
        currentView={currentView}
        setCurrentView={setCurrentView}
        projet={projet}
        saveStatus={saveStatus}
        onBackToList={handleBackToList}
        onShowLegal={onShowLegal}
        onChangeWorkdir={onChangeWorkdir}
        posteNom={posteNom}
        onEditNom={onEditNom}
        autresPostes={autresPostes}
      />
      {showSidebar && <Sidebar currentView={currentView} setCurrentView={setCurrentView} projet={projet} />}

      {externalChange && (
        <div className={`${showSidebar ? 'ml-64' : 'ml-0'} bg-error text-on-primary px-8 py-3 flex items-center justify-between gap-4`} role="alert">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-sm">sync_problem</span>
            <span className="text-xs font-bold uppercase tracking-widest">
              Ce bilan a été modifié par quelqu’un d’autre. Vos dernières modifications ne sont pas enregistrées et rien n’a été écrasé.
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={handleReloadFromDisk}
              className="flex items-center gap-2 bg-on-primary/20 hover:bg-on-primary/30 px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors"
            >
              <span className="material-symbols-outlined text-sm">refresh</span>
              Recharger
            </button>
            <button
              onClick={handleKeepMineAsCopy}
              className="flex items-center gap-2 bg-on-primary/20 hover:bg-on-primary/30 px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors"
            >
              <span className="material-symbols-outlined text-sm">file_copy</span>
              Mettre ma version de côté
            </button>
          </div>
        </div>
      )}
      {syncNotice && (
        <div className={`${showSidebar ? 'ml-64' : 'ml-0'} bg-primary-container text-on-primary px-8 py-3 flex items-center justify-between`} role="status">
          <span className="text-xs font-bold uppercase tracking-widest">{syncNotice}</span>
          <button onClick={() => setSyncNotice(null)} className="material-symbols-outlined text-sm" aria-label="Fermer le message">close</button>
        </div>
      )}
      {saveStatus === 'error' && !externalChange && (
        <div className={`${showSidebar ? 'ml-64' : 'ml-0'} bg-error text-on-primary px-8 py-3 flex items-center justify-between`}>
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-sm">error</span>
            <span className="text-xs font-bold uppercase tracking-widest">
              Impossible d'écrire dans {workdir} — le dossier est-il toujours accessible ?
            </span>
          </div>
          <button
            onClick={handleRetryAll}
            className="flex items-center gap-2 bg-on-primary/20 hover:bg-on-primary/30 px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors"
          >
            <span className="material-symbols-outlined text-sm">refresh</span>
            Réessayer
          </button>
          <button
            onClick={onChangeWorkdir}
            className="flex items-center gap-2 bg-on-primary/20 hover:bg-on-primary/30 px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors"
          >
            <span className="material-symbols-outlined text-sm">save_as</span>
            Enregistrer sous…
          </button>
        </div>
      )}
      {factorNotice && (
        <div className={`${showSidebar ? 'ml-64' : 'ml-0'} bg-accent-warm text-on-primary px-8 py-3 flex items-center justify-between`}>
          <span className="text-xs font-bold uppercase tracking-widest">{factorNotice}</span>
          <button onClick={() => setFactorNotice(null)} className="material-symbols-outlined text-sm">close</button>
        </div>
      )}
      {llmNotice && (
        <div className={`${showSidebar ? 'ml-64' : 'ml-0'} ${llmNotice.type === 'error' ? 'bg-error' : 'bg-primary-container'} text-on-primary px-8 py-3 flex items-center justify-between`} role="status">
          <span className="text-xs font-bold uppercase tracking-widest">{llmNotice.text}</span>
          <button onClick={() => setLlmNotice(null)} className="material-symbols-outlined text-sm" aria-label="Fermer le message">close</button>
        </div>
      )}

      <main className={`${showSidebar ? 'ml-64' : 'ml-0'} flex-1 p-8 pt-12 bg-surface`}>
        {llmReview ? (
          <LlmReview
            reviewFile={llmReview}
            context={llmReview.context}
            onClose={handleCloseLlmReview}
            onCommit={handleCommitLlmReviews}
          />
        ) : (
          <>
            {currentView === 'projet' && (
              <ProjetForm projet={projet} setProjet={setProjet} onDemoFill={handleDemoFill} onReset={resetProjetState} lignes={lignes} setLignes={setLignesSignees} />
            )}
            {collecteGroup && (
              <CollecteForm
                collecteGroup={collecteGroup}
                currentView={currentView}
                lignes={lignes}
                setLignes={setLignesSignees}
                facteursCustom={facteursCustom}
                archivedCatalogIds={archivedCatalogIds}
                sectionsStatus={sectionsStatus}
                setSectionsStatus={setSectionsStatus}
                sectionsAssignees={sectionsAssignees}
                secteur={projet.secteur}
                sites={projet.sites || []}
                onExportLlmTemplate={handleExportLlmTemplate}
                onImportLlmFile={handleImportLlmFile}
              />
            )}
            {currentView === 'avancement' && (
              <Avancement lignes={lignes} sectionsStatus={sectionsStatus} setSectionsStatus={setSectionsStatus} sectionsAssignees={sectionsAssignees} setSectionsAssignees={setSectionsAssignees} setCurrentView={setCurrentView} />
            )}
            {currentView === 'facteurs' && (
              <FacteursPanel facteursCustom={facteursCustom} setFacteursCustom={setFacteursCustom} archivedCatalogIds={archivedCatalogIds} setArchivedCatalogIds={setArchivedCatalogIds} />
            )}
            {currentView === 'espace-travail' && (
              <EspaceTravail
                onExportLlmTemplate={() => handleExportLlmTemplate('espace-travail')}
                onImportLlmFile={file => handleImportLlmFile(file, 'espace-travail')}
              />
            )}
            {currentView === 'resultats' && (
              <Resultats projet={projet} lignes={lignes} workdir={workdir} projetPath={projetPath} facteursCustom={facteursCustom} />
            )}
            {currentView === 'plan-action' && (
              <PlanAction projet={projet} lignes={lignes} />
            )}
            {currentView === 'documentation' && (
              <Documentation onNavigate={setCurrentView} />
            )}
            {currentView === 'faq' && (
              <Faq onNavigate={setCurrentView} />
            )}
          </>
        )}
      </main>

      <footer className={`${showSidebar ? 'ml-64' : 'ml-0'} border-t border-surface-container px-8 py-6 bg-surface`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <img src="/logo-oct.svg" alt="Open Carbon Tool" className="h-4 opacity-40" />
            <span className="text-[10px] text-outline uppercase tracking-widest">
              Open Carbon Tool — édité par Mobility Transition Lab
            </span>
          </div>
          <div className="flex items-center gap-6">
            {onShowLegal && (
              <button
                onClick={onShowLegal}
                className="text-[10px] text-outline hover:text-primary uppercase tracking-widest transition-colors"
              >
                Mentions légales
              </button>
            )}
            <span className="text-[10px] text-outline uppercase tracking-widest">
              contact : henri.m.ducasse@gmail.com
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
