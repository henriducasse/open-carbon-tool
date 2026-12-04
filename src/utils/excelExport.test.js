import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { genererRapportExcel } from './excelExport'

const projet = { nom: 'Acme Corp', naf: '49.41A', effectif: 28, ca: 3500, annee: '2025' }
const lignes = [
  {
    posteId: 'combustion_fixe',
    scope: 1,
    categorie_ghg: 'Scope 1 — Combustion fixe',
    categorie_bc: 'Émissions directes — Sources fixes',
    facteurId: 'gaz_nat_kwh',
    precision: 'P2',
    source: 'Facture GRDF',
    resultat: {
      fe_utilise: { nom: 'Gaz naturel' },
      donnee_brute: 85000,
      unite: 'kWh PCI',
      emission_t: 17.425,
      amont_t: 3.23,
      total_t: 20.655,
      co2b_t: 0,
    },
  },
]
const resultats = { scope1: 17.425, scope2: 0, scope3: 3.23, total: 20.655 }

describe('genererRapportExcel', () => {
  it('produit un classeur xlsx relisible avec les 3 feuilles attendues', () => {
    const { bytes, fileName } = genererRapportExcel(projet, lignes, resultats, {}, lignes, 100)

    expect(fileName).toBe('open-carbon-tool-acme-corp-2025.xlsx')
    expect(bytes.byteLength ?? bytes.length).toBeGreaterThan(0)

    const wb = XLSX.read(bytes, { type: 'array' })
    expect(wb.SheetNames).toEqual(['Synthèse', 'Données', 'Méthodologie'])

    const donnees = XLSX.utils.sheet_to_json(wb.Sheets['Données'], { header: 1 })
    expect(donnees[1][0]).toBe('combustion_fixe')
    expect(donnees[1][11]).toBe(20.655)

    const methodo = XLSX.utils.sheet_to_json(wb.Sheets['Méthodologie'], { header: 1 })
    expect(methodo.flat()).toContain('Base Empreinte ADEME v23.6')
  })

  it('ajoute les colonnes auteur et date, vides pour une ligne sans auteur', () => {
    const signees = [
      { ...lignes[0], creePar: 'Marie', creeLe: '2026-12-03T10:00:00.000Z', modifiePar: 'Paul', modifieLe: '2026-12-04T10:00:00.000Z' },
      lignes[0],
    ]
    const { bytes } = genererRapportExcel(projet, signees, resultats, {}, signees, 100)
    const wb = XLSX.read(bytes, { type: 'array' })
    const donnees = XLSX.utils.sheet_to_json(wb.Sheets['Données'], { header: 1, defval: '' })
    expect(donnees[0].slice(13)).toEqual(['Saisie par', 'Saisie le', 'Modifiée par', 'Modifiée le'])
    expect(donnees[1][13]).toBe('Marie')
    expect(donnees[1][14]).toBeTruthy()
    expect(donnees[1][15]).toBe('Paul')
    expect(donnees[2].slice(13)).toEqual(['', '', '', ''])
  })
})
