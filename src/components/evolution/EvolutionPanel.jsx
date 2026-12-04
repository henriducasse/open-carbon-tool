import EvolutionDeltaCards from './EvolutionDeltaCards'
import EvolutionStackedBar from './EvolutionStackedBar'
import EvolutionIntensity from './EvolutionIntensity'
import EvolutionDecoupling from './EvolutionDecoupling'

function libelleBilan(snapshot) {
  return `« ${snapshot.nom || snapshot.fichier || 'Bilan sans nom'} »`
}

// Plusieurs bilans pour une même année : un seul est comparé, on dit lequel.
function AlerteDoublons({ doublons }) {
  if (!doublons?.length) return null
  return (
    <div className="mb-8 bg-surface-low border-l-[3px] border-accent-warm p-5" role="status">
      <div className="flex items-center gap-2 mb-2">
        <span className="material-symbols-outlined text-sm text-accent-warm">warning</span>
        <span className="text-[10px] font-bold uppercase tracking-widest text-primary">Plusieurs bilans pour la même année</span>
      </div>
      <ul className="space-y-1">
        {doublons.map(d => (
          <li key={d.annee} className="text-xs text-secondary leading-relaxed">
            {d.annee} : seul {libelleBilan(d.retenu)} est comparé ; {d.ecartes.map(libelleBilan).join(', ')} {d.ecartes.length > 1 ? 'sont ignorés' : 'est ignoré'}.
            Changez l’année du bilan concerné ou ouvrez celui à comparer.
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function EvolutionPanel({ snapshots, doublons = [], loading }) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <span className="material-symbols-outlined text-outline animate-spin text-2xl">progress_activity</span>
        <span className="ml-3 text-sm text-outline">Chargement des bilans...</span>
      </div>
    )
  }

  if (snapshots.length === 0) {
    return (
      <div className="text-center py-20">
        <span className="material-symbols-outlined text-outline/30 text-5xl mb-4 block">timeline</span>
        <p className="text-sm text-outline">Aucune donnée disponible.</p>
      </div>
    )
  }

  if (snapshots.length === 1) {
    return (
      <div className="text-center py-20">
        <div className="text-left max-w-2xl mx-auto"><AlerteDoublons doublons={doublons} /></div>
        <span className="material-symbols-outlined text-primary/30 text-5xl mb-4 block">timeline</span>
        <p className="text-lg font-headline font-bold text-primary mb-2">Premier bilan en cours</p>
        <p className="text-sm text-secondary max-w-md mx-auto">
          Créez un second bilan sur une autre année pour commencer le suivi. L'outil comparera automatiquement vos émissions d'une année sur l'autre.
        </p>
      </div>
    )
  }

  return (
    <div>
      <AlerteDoublons doublons={doublons} />
      <EvolutionDeltaCards snapshots={snapshots} />
      <EvolutionStackedBar snapshots={snapshots} />
      <EvolutionIntensity snapshots={snapshots} />
      <EvolutionDecoupling snapshots={snapshots} />
    </div>
  )
}
