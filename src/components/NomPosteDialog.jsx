import { useState } from 'react'

// Demande le nom de la personne qui utilise ce poste. Le nom reste sur le
// poste (réglages de l'application) et sert à signer les lignes saisies.
export default function NomPosteDialog({ initial = '', firstTime = false, onSave, onCancel }) {
  const [nom, setNom] = useState(initial)

  const handleSubmit = event => {
    event.preventDefault()
    onSave(nom)
  }

  return (
    <div className="fixed inset-0 z-[100] bg-primary/40 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-labelledby="nom-poste-titre">
      <form onSubmit={handleSubmit} className="bg-surface-lowest w-full max-w-md p-8 border-t-[3px] border-primary-container shadow-lg">
        <h2 id="nom-poste-titre" className="font-headline text-xl font-bold text-primary mb-2">Votre nom</h2>
        <p className="text-sm text-secondary mb-6 leading-relaxed">
          Il apparaît à côté des lignes que vous saisissez et indique à vos collègues que vous avez un bilan ouvert.
          Il reste sur cet ordinateur et n’est jamais écrit dans le dossier partagé.
        </p>
        <label htmlFor="nom-poste" className="block text-[10px] font-bold text-outline uppercase tracking-widest mb-2">Prénom ou nom</label>
        <input
          id="nom-poste"
          type="text"
          value={nom}
          onChange={event => setNom(event.target.value)}
          maxLength={60}
          autoFocus
          placeholder="Marie"
          className="w-full bg-transparent border-0 border-b-2 border-surface-highest focus:ring-0 focus:border-primary px-0 py-2 text-xl font-headline font-medium transition-all"
        />
        <div className="mt-8 flex items-center justify-end gap-4">
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-bold uppercase tracking-widest text-secondary hover:text-primary transition-colors"
          >
            {firstTime ? 'Plus tard' : 'Annuler'}
          </button>
          <button
            type="submit"
            className="bg-primary text-on-primary px-5 py-2 font-headline font-bold text-xs uppercase tracking-widest hover:opacity-90 transition-all"
          >
            Enregistrer
          </button>
        </div>
      </form>
    </div>
  )
}
