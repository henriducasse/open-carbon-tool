// Version de la base de facteurs embarquée. C'est la seule source pour le
// libellé affiché dans l'interface et les exports : ne pas l'écrire en dur.
export const FACTORS_VERSION = 'ademe-base-empreinte-23.6'

export const FACTORS_LABEL = `Base Empreinte ADEME v${FACTORS_VERSION.split('-').pop()}`

// Année proposée pour un nouveau bilan : l'exercice qui vient de se terminer.
export function defaultAnnee(now = new Date()) {
  return String(now.getFullYear() - 1)
}

// Années proposées dans le formulaire projet, de la plus récente à la plus
// ancienne. L'année du bilan est toujours incluse, même hors de la plage.
export function anneesProposees(anneeCourante, now = new Date()) {
  const derniere = now.getFullYear()
  const annees = Array.from({ length: 6 }, (_, i) => String(derniere - i))
  if (anneeCourante && !annees.includes(String(anneeCourante))) annees.push(String(anneeCourante))
  return annees.sort((a, b) => b.localeCompare(a))
}
