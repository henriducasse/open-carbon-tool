import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  APP_ID,
  CURRENT_SCHEMA_VERSION,
  FACTORS_VERSION,
  migrateProjetFile,
  normalizeFacteursCustomState,
  hasExternalChange,
  readFacteursCustom,
  readFacteursCustomStamp,
  readProjet,
  readProjetStamp,
  saveConflictCopy,
  writeFacteursCustom,
  writeProjet,
} from './store'

describe('migrateProjetFile', () => {
  it('normalise un fichier complet en conservant les données', () => {
    const raw = {
      schemaVersion: 1,
      app: APP_ID,
      id: 'abc',
      createdAt: '2025-01-01T00:00:00.000Z',
      projet: { nom: 'Acme', effectif: '28', ca: 3500, annee: 2025 },
      lignes: [{ _key: 'l1', posteId: 'electricite', scope: 2, facteurId: 'elec_france_kwh', valeur: '120000' }],
      sectionsStatus: { electricite: 'confirmed' },
    }
    const data = migrateProjetFile(raw)

    expect(data.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(data.id).toBe('abc')
    expect(data.projet.nom).toBe('Acme')
    expect(data.projet.effectif).toBe(28)
    expect(data.projet.annee).toBe('2025')
    expect(data.lignes).toHaveLength(1)
    expect(data.lignes[0].valeur).toBe(120000)
    expect(data.sectionsStatus.electricite).toBe('confirmed')
    expect(data.factorsVersion).toBe(FACTORS_VERSION)
  })

  it('applique les valeurs par défaut sur un fichier minimal', () => {
    const data = migrateProjetFile({})

    expect(data.projet.perimetre).toBe('controle_operationnel')
    expect(data.projet.sites).toEqual([])
    expect(data.lignes).toEqual([])
    expect(data.sectionsStatus).toEqual({})
    expect(typeof data.id).toBe('string')
    expect(data.createdAt).toBeTruthy()
  })

  it('accepte les anciens noms de champs des lignes', () => {
    const data = migrateProjetFile({
      lignes: [{ id: 'l1', poste_id: 'achats', facteur_id: 'achats_telecom', categorieBc: 'Achats', valeur: 'pas-un-nombre' }],
    })
    const ligne = data.lignes[0]

    expect(ligne._key).toBe('l1')
    expect(ligne.posteId).toBe('achats')
    expect(ligne.facteurId).toBe('achats_telecom')
    expect(ligne.categorie_bc).toBe('Achats')
    expect(ligne.valeur).toBe(0)
    expect(ligne.scope).toBe(3)
  })

  it('accepte l\'ancien identifiant d\'app bilan-carbone-pme', () => {
    expect(() => migrateProjetFile({ app: 'bilan-carbone-pme' })).not.toThrow()
  })

  it('rejette un fichier d\'une autre application', () => {
    expect(() => migrateProjetFile({ app: 'autre-outil' }))
      .toThrow('Ce fichier ne provient pas d’Open Carbon Tool.')
  })

  it('rejette une version de schéma trop récente', () => {
    let error
    try {
      migrateProjetFile({ schemaVersion: CURRENT_SCHEMA_VERSION + 1 })
    } catch (e) {
      error = e
    }
    expect(error).toBeDefined()
    expect(error.code).toBe('UNSUPPORTED_SCHEMA')
  })
})

describe('normalizeFacteursCustomState', () => {
  it('accepte l\'ancien format tableau nu', () => {
    const state = normalizeFacteursCustomState([{ id: 'fe1', nom: 'Custom' }])

    expect(state.facteurs).toHaveLength(1)
    expect(state.facteurs[0].archived).toBe(false)
    expect(state.archivedCatalogIds).toEqual([])
  })

  it('conserve les archivages et déduplique les ids catalogue', () => {
    const state = normalizeFacteursCustomState({
      facteurs: [{ id: 'fe1', archived: true }, { id: 'fe2' }],
      archivedCatalogIds: ['gaz_nat_kwh', 'gaz_nat_kwh', '', 42],
    })

    expect(state.facteurs[0].archived).toBe(true)
    expect(state.facteurs[1].archived).toBe(false)
    expect(state.archivedCatalogIds).toEqual(['gaz_nat_kwh'])
  })

  it('rejette un contenu sans tableau facteurs', () => {
    expect(() => normalizeFacteursCustomState({ facteurs: 'oops' }))
      .toThrow('doit contenir un tableau "facteurs"')
  })

  it('rejette un facteur sans identifiant', () => {
    expect(() => normalizeFacteursCustomState({ facteurs: [{ nom: 'Sans id' }] }))
      .toThrow('position 1')
  })
})

describe('garde-fou dossier partagé', () => {
  const dir = 'browser://test'
  const path = `${dir}/acme-2025.ocbilan.json`

  beforeEach(() => {
    const memory = new Map()
    vi.stubGlobal('localStorage', {
      getItem: key => (memory.has(key) ? memory.get(key) : null),
      setItem: (key, value) => { memory.set(key, String(value)) },
      removeItem: key => { memory.delete(key) },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('hasExternalChange compare les horodatages et ignore un contrôle désactivé', () => {
    expect(hasExternalChange('a', 'a')).toBe(false)
    expect(hasExternalChange('b', 'a')).toBe(true)
    expect(hasExternalChange(null, null)).toBe(false)
    expect(hasExternalChange(undefined, null)).toBe(false)
    expect(hasExternalChange('a', null)).toBe(true)
    expect(hasExternalChange('a', undefined)).toBe(false)
  })

  it('refuse d’écraser un bilan modifié par ailleurs et laisse le fichier intact', async () => {
    const first = await writeProjet(path, { projet: { nom: 'Acme', annee: '2025' }, lignes: [] })
    const opened = await readProjet(path)
    expect(opened.diskUpdatedAt).toBe(first.updatedAt)

    // Un collègue enregistre entre-temps.
    await new Promise(resolve => setTimeout(resolve, 5))
    const theirs = await writeProjet(path, {
      projet: opened.projet,
      lignes: [{ _key: 'marie-1', posteId: 'achats', valeur: 10 }],
    }, { expectedUpdatedAt: opened.diskUpdatedAt })
    expect(theirs.updatedAt).not.toBe(first.updatedAt)

    await expect(writeProjet(path, {
      projet: opened.projet,
      lignes: [{ _key: 'paul-1', posteId: 'fret_amont', valeur: 5 }],
    }, { expectedUpdatedAt: opened.diskUpdatedAt })).rejects.toMatchObject({ code: 'EXTERNAL_CHANGE' })

    const onDisk = await readProjet(path)
    expect(onDisk.lignes.map(l => l._key)).toEqual(['marie-1'])
    expect(await readProjetStamp(path)).toBe(theirs.updatedAt)
  })

  it('enchaîne les écritures quand l’horodatage attendu est tenu à jour', async () => {
    const first = await writeProjet(path, { projet: { nom: 'Acme' }, lignes: [] })
    await new Promise(resolve => setTimeout(resolve, 5))
    const second = await writeProjet(path, { projet: { nom: 'Acme 2' }, lignes: [] }, { expectedUpdatedAt: first.updatedAt })
    expect((await readProjet(path)).projet.nom).toBe('Acme 2')
    expect(second.updatedAt).not.toBe(first.updatedAt)
  })

  it('met la version locale de côté dans conflits/ sans toucher au bilan', async () => {
    await writeProjet(path, { projet: { nom: 'Acme' }, lignes: [] })
    const destination = await saveConflictCopy(path, {
      projet: { nom: 'Acme' },
      lignes: [{ _key: 'paul-1', posteId: 'fret_amont', valeur: 5 }],
    })
    expect(destination.startsWith(`${dir}/conflits/`)).toBe(true)
    expect((await readProjet(destination)).lignes).toHaveLength(1)
    expect((await readProjet(path)).lignes).toHaveLength(0)
  })

  it('protège aussi facteurs-custom.json', async () => {
    expect((await readFacteursCustom(dir)).updatedAt).toBeNull()
    const stamp = await writeFacteursCustom(dir, { facteurs: [{ id: 'f1' }] }, { expectedUpdatedAt: null })
    expect(await readFacteursCustomStamp(dir)).toBe(stamp)
    // Un second poste qui croit encore le fichier absent ne l'écrase pas.
    await expect(writeFacteursCustom(dir, { facteurs: [{ id: 'f2' }] }, { expectedUpdatedAt: null }))
      .rejects.toMatchObject({ code: 'EXTERNAL_CHANGE' })
    expect((await readFacteursCustom(dir)).facteurs.map(f => f.id)).toEqual(['f1'])
  })
})
