// Logique pure du travail à plusieurs : auteur des lignes et présence.
// Aucune lecture ni écriture ici, pour pouvoir la tester sans dossier.

export const AUTEUR_FIELDS = ['creePar', 'creeLe', 'modifiePar', 'modifieLe']

// Champs qui ne comptent pas comme une modification du contenu d'une ligne :
// le résultat est recalculé (changement de version des facteurs, facteur
// personnalisé modifié) et les champs d'auteur sont ceux qu'on remplit.
const NON_CONTENU = new Set(['resultat', ...AUTEUR_FIELDS])

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .filter(key => value[key] !== undefined)
        .sort()
        .map(key => [key, stable(value[key])]),
    )
  }
  return value
}

export function contenuLigne(ligne = {}) {
  const contenu = Object.fromEntries(Object.entries(ligne).filter(([key]) => !NON_CONTENU.has(key)))
  return JSON.stringify(stable(contenu))
}

function signer(ligne, prefixe, auteur, now) {
  // Un ancien « par » ne doit pas rester accolé à une nouvelle date.
  const { [`${prefixe}Par`]: _ancien, ...reste } = ligne
  return {
    ...reste,
    ...(auteur ? { [`${prefixe}Par`]: auteur } : {}),
    [`${prefixe}Le`]: now,
  }
}

// Compare les lignes avant/après une action de l'utilisateur et signe celles
// qui sont nouvelles (creePar/creeLe) ou dont le contenu a changé
// (modifiePar/modifieLe). Renvoie `next` tel quel si rien n'a changé, pour ne
// pas déclencher d'écriture inutile.
export function stampLignes(previous = [], next = [], { auteur = '', now = new Date().toISOString() } = {}) {
  if (previous === next) return next
  const avant = new Map(previous.map(ligne => [ligne._key, ligne]))
  const nom = typeof auteur === 'string' ? auteur.trim() : ''
  let change = false
  const result = next.map(ligne => {
    const precedente = avant.get(ligne._key)
    if (!precedente) {
      // Une ligne arrivée avec sa date de création (copie, import) la garde.
      if (ligne.creeLe) return ligne
      change = true
      return signer(ligne, 'cree', nom, now)
    }
    if (contenuLigne(precedente) === contenuLigne(ligne)) return ligne
    change = true
    return signer(ligne, 'modifie', nom, now)
  })
  return change ? result : next
}

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function dateCourte(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getDate()} ${MOIS[date.getMonth()]}`
}

// « Marie, 3 déc. » pour la dernière action connue sur la ligne, ou null.
export function auteurLigne(ligne = {}) {
  const modifiee = Boolean(ligne.modifieLe)
  const par = modifiee ? ligne.modifiePar : ligne.creePar
  const le = modifiee ? ligne.modifieLe : ligne.creeLe
  if (!le) return null
  const date = dateCourte(le)
  const texte = [par, date].filter(Boolean).join(', ')
  if (!texte) return null
  return { texte, modifiee, titre: titreAuteur(ligne) }
}

function titreAuteur(ligne) {
  const parts = []
  if (ligne.creeLe) parts.push(`Créée${ligne.creePar ? ` par ${ligne.creePar}` : ''} le ${new Date(ligne.creeLe).toLocaleString('fr-FR')}`)
  if (ligne.modifieLe) parts.push(`Modifiée${ligne.modifiePar ? ` par ${ligne.modifiePar}` : ''} le ${new Date(ligne.modifieLe).toLocaleString('fr-FR')}`)
  return parts.join(' · ')
}

// --- Présence -------------------------------------------------------------

export const PRESENCE_DIR = 'presence'
// Chaque poste réécrit son fichier toutes les 2 minutes : assez pour rester
// visible, assez rare pour ne pas faire tourner la synchronisation.
export const PRESENCE_REFRESH_MS = 2 * 60 * 1000
// Au-delà, le poste est considéré comme parti (fermeture brutale, hors ligne).
export const PRESENCE_STALE_MS = 5 * 60 * 1000
// Lire ne déclenche pas de synchronisation : on peut lire plus souvent.
export const PRESENCE_READ_MS = 30 * 1000

export function nomFichierPresence(posteId) {
  return `${String(posteId).replace(/[^a-zA-Z0-9_-]/g, '') || 'poste'}.json`
}

// Noms des autres postes qui ont ce bilan ouvert, sans doublon. Le bilan est
// repéré par son nom de fichier : le chemin complet du dossier synchronisé
// diffère d'un poste à l'autre.
export function autresPresents(entries = [], { bilan, posteId, now = Date.now(), staleMs = PRESENCE_STALE_MS } = {}) {
  const noms = []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    if (entry.posteId === posteId || entry.bilan !== bilan) continue
    const vu = Date.parse(entry.vuLe)
    if (!Number.isFinite(vu) || now - vu > staleMs) continue
    const nom = typeof entry.nom === 'string' && entry.nom.trim() ? entry.nom.trim() : 'un poste sans nom'
    if (!noms.includes(nom)) noms.push(nom)
  }
  return noms
}

export function formatPresents(noms = []) {
  if (noms.length === 0) return ''
  if (noms.length === 1) return `Aussi ouvert par ${noms[0]}`
  return `Aussi ouvert par ${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`
}
