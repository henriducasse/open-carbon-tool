import { describe, it, expect } from 'vitest'
import { FACTORS_VERSION, FACTORS_LABEL, defaultAnnee, anneesProposees } from './referentiel'

describe('référentiel', () => {
  it('dérive le libellé de la version déclarée dans les fichiers', () => {
    expect(FACTORS_VERSION).toBe('ademe-base-empreinte-23.6')
    expect(FACTORS_LABEL).toBe('Base Empreinte ADEME v23.6')
  })

  it('propose l’année précédente pour un nouveau bilan', () => {
    expect(defaultAnnee(new Date('2026-12-04T12:00:00'))).toBe('2025')
    expect(defaultAnnee(new Date('2027-01-15T12:00:00'))).toBe('2026')
  })

  it('liste les années récentes et garde celle du bilan', () => {
    const now = new Date('2026-12-04T12:00:00')
    expect(anneesProposees('2025', now)).toEqual(['2026', '2025', '2024', '2023', '2022', '2021'])
    expect(anneesProposees('2018', now).at(-1)).toBe('2018')
  })
})
