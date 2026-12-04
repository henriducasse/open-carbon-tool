import { describe, it, expect } from 'vitest'
import {
  stampLignes,
  contenuLigne,
  auteurLigne,
  autresPresents,
  formatPresents,
  nomFichierPresence,
  PRESENCE_STALE_MS,
} from './equipe'

const NOW = '2026-12-03T10:00:00.000Z'
const LATER = '2026-12-04T15:30:00.000Z'

const base = { _key: 'l1', posteId: 'achats', facteurId: 'achats_telecom', valeur: 10, precision: 'P0', source: '' }

describe('stampLignes', () => {
  it('signe une ligne nouvelle avec son auteur et sa date de création', () => {
    const [ligne] = stampLignes([], [base], { auteur: 'Marie', now: NOW })
    expect(ligne).toMatchObject({ creePar: 'Marie', creeLe: NOW })
    expect(ligne).not.toHaveProperty('modifieLe')
  })

  it('signe une modification réelle sans toucher à la création', () => {
    const creee = { ...base, creePar: 'Marie', creeLe: NOW }
    const [ligne] = stampLignes([creee], [{ ...creee, valeur: 12 }], { auteur: 'Paul', now: LATER })
    expect(ligne).toMatchObject({ creePar: 'Marie', creeLe: NOW, modifiePar: 'Paul', modifieLe: LATER })
  })

  it('ne signe rien quand seul le résultat change (recalcul)', () => {
    const previous = [{ ...base, resultat: { total_t: 1 } }]
    const next = [{ ...base, resultat: { total_t: 2 } }]
    expect(stampLignes(previous, next, { auteur: 'Paul', now: LATER })).toBe(next)
  })

  it('renvoie le tableau tel quel si rien n’a changé, pour ne rien écrire', () => {
    const previous = [base]
    const next = previous.map(l => ({ ...l }))
    expect(stampLignes(previous, next, { auteur: 'Paul', now: LATER })).toBe(next)
  })

  it('ignore l’ordre des clés et les champs undefined', () => {
    const reordered = { source: '', precision: 'P0', valeur: 10, facteurId: 'achats_telecom', posteId: 'achats', _key: 'l1', site: undefined }
    expect(contenuLigne(reordered)).toBe(contenuLigne(base))
  })

  it('sans nom, date la modification et retire l’ancien auteur', () => {
    const modifiee = { ...base, modifiePar: 'Marie', modifieLe: NOW }
    const [ligne] = stampLignes([modifiee], [{ ...modifiee, source: 'Facture' }], { auteur: '', now: LATER })
    expect(ligne.modifieLe).toBe(LATER)
    expect(ligne).not.toHaveProperty('modifiePar')
  })

  it('laisse intacte une ligne importée qui a déjà sa date de création', () => {
    const importee = { ...base, creePar: 'Marie', creeLe: NOW }
    const next = [importee]
    expect(stampLignes([], next, { auteur: 'Paul', now: LATER })).toBe(next)
  })

  it('ne signe que la ligne modifiée', () => {
    const autre = { ...base, _key: 'l2' }
    const result = stampLignes([base, autre], [base, { ...autre, valeur: 3 }], { auteur: 'Paul', now: LATER })
    expect(result[0]).toBe(base)
    expect(result[1].modifiePar).toBe('Paul')
  })
})

describe('auteurLigne', () => {
  it('affiche la dernière action connue', () => {
    expect(auteurLigne({ creePar: 'Marie', creeLe: NOW }).texte).toBe('Marie, 3 déc.')
    const modifiee = auteurLigne({ creePar: 'Marie', creeLe: NOW, modifiePar: 'Paul', modifieLe: LATER })
    expect(modifiee.texte).toBe('Paul, 4 déc.')
    expect(modifiee.modifiee).toBe(true)
  })

  it('ne renvoie rien pour une ligne d’un ancien fichier', () => {
    expect(auteurLigne(base)).toBeNull()
  })
})

describe('présence', () => {
  const now = Date.parse(LATER)
  const recent = new Date(now - 60 * 1000).toISOString()
  const perime = new Date(now - PRESENCE_STALE_MS - 1000).toISOString()

  it('liste les autres postes récents sur le même bilan', () => {
    const entries = [
      { posteId: 'moi', nom: 'Marie', bilan: 'acme-2025.ocbilan.json', vuLe: recent },
      { posteId: 'p2', nom: 'Paul', bilan: 'acme-2025.ocbilan.json', vuLe: recent },
      { posteId: 'p3', nom: 'Jean', bilan: 'autre-2025.ocbilan.json', vuLe: recent },
      { posteId: 'p4', nom: 'Léa', bilan: 'acme-2025.ocbilan.json', vuLe: perime },
      { posteId: 'p5', nom: '', bilan: 'acme-2025.ocbilan.json', vuLe: recent },
      { posteId: 'p6', nom: 'Paul', bilan: 'acme-2025.ocbilan.json', vuLe: recent },
      null,
      { posteId: 'p7', nom: 'Zoé', bilan: 'acme-2025.ocbilan.json', vuLe: 'pas une date' },
    ]
    expect(autresPresents(entries, { bilan: 'acme-2025.ocbilan.json', posteId: 'moi', now }))
      .toEqual(['Paul', 'un poste sans nom'])
  })

  it('formate le message d’en-tête', () => {
    expect(formatPresents([])).toBe('')
    expect(formatPresents(['Paul'])).toBe('Aussi ouvert par Paul')
    expect(formatPresents(['Paul', 'Marie', 'Jean'])).toBe('Aussi ouvert par Paul, Marie et Jean')
  })

  it('fabrique un nom de fichier sûr', () => {
    expect(nomFichierPresence('ab-12_CD')).toBe('ab-12_CD.json')
    expect(nomFichierPresence('../x/y')).toBe('xy.json')
  })
})
