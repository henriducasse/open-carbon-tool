# Plan — travail en équipe sur un dossier SharePoint

Date : 2026-12-04. Suite de la [revue](revue-usage-equipe-pme-eti-2026-12-04.md) et de la décision du 2026-12-04 dans [decisions.md](decisions.md).

## Où on en est

- Fait et fusionné dans `main` (PR 1) : l'app n'écrase plus un bilan modifié ailleurs. Elle recharge seule si rien n'a été modifié localement, sinon elle prévient et propose de recharger ou de mettre sa version de côté.
- Limite restante : si deux postes enregistrent dans la même fenêtre de synchronisation, OneDrive crée une « copie en conflit » que l'app ne voit pas.
- Non vérifié : version bureau (Tauri) et vrai dossier SharePoint.

## Ordre des lots

| Lot | Contenu | Dépend de | Qui |
|---|---|---|---|
| **A2 — Qui a fait quoi** | Nom du poste, auteur et date par ligne, indicateur « ouvert par », correctifs de la revue | rien | Session de développement (Opus, effort moyen) |
| **Essai SharePoint** | Deux postes, un vrai dossier synchronisé, protocole ci-dessous | A2 livré, version bureau construite | Henri + un collègue |
| **B1 — Un fichier par contributeur** | Lignes de collecte dans un fichier par personne, cadrage réservé au référent, assemblage à la lecture | résultats de l'essai | À planifier après l'essai |
| **B2 — Collecte** | Gabarit Excel de demande de données, import CSV/FEC, mode contributeur, échéances | B1 | Plus tard |
| **C — Niveau ETI** | Entités, export BEGES, incertitude, plan d'action éditable, signature Windows | B | Plus tard |

A2 passe en premier parce qu'il ne dépend de rien, ne change pas la structure des fichiers et prépare B1 (il faut savoir qui écrit pour donner un fichier à chacun).

## Lot A2 — détail

### 1. Nom du poste

- Au premier lancement, l'app demande « Votre nom » (modifiable ensuite dans les réglages).
- Stocké dans les réglages locaux de l'app, **jamais dans le dossier partagé**.
- Sans nom saisi, l'app fonctionne comme aujourd'hui (champs auteur vides).

### 2. Auteur et date par ligne

- Champs facultatifs ajoutés à chaque ligne : `creePar`, `creeLe`, `modifiePar`, `modifieLe`.
- Remplis à la création et à chaque modification réelle du contenu de la ligne (pas à l'ouverture, pas au recalcul).
- Les anciens fichiers s'ouvrent sans changement ; les champs absents restent absents.
- Affichage discret dans la collecte (« Marie, 3 déc. ») et colonnes dans l'export Excel.
- `docs/FORMAT.md` mis à jour.

### 3. Indicateur « ouvert par »

- Chaque poste écrit **son propre** petit fichier de présence, dans un sous-dossier `presence/` du dossier de travail : nom, bilan ouvert, heure. Un seul auteur par fichier, donc pas de conflit de synchronisation.
- Écrit à l'ouverture d'un bilan, rafraîchi toutes les 2 minutes environ, supprimé à la fermeture. Considéré périmé après 5 minutes.
- L'app affiche « Aussi ouvert par Paul » dans l'en-tête du bilan. Indicatif, jamais bloquant.
- Fréquence volontairement basse pour ne pas faire tourner la synchronisation en continu.

### 4. Correctifs repérés par la revue

- Libellé « Base Carbone ADEME 2024 » dans les exports et l'interface à aligner sur la version déclarée dans le fichier (`ademe-base-empreinte-23.6`). Les champs `source` de chaque facteur ne sont pas concernés par ce lot.
- Contrôle de cohérence : ne plus calculer de ratio par salarié quand l'effectif est vide.
- Plan d'action : utiliser le total (amont compris), comme le classement des postes.
- Année par défaut d'un nouveau bilan : année précédente, plus `2025` en dur.
- Multi-années : deux bilans de la même année ne doivent plus être dédoublonnés sans le dire.
- Bandeau de conflit : après « Recharger », l'indicateur de sauvegarde ne doit pas rester en erreur si le contenu rechargé est identique à l'état local.

### Terminé quand

- Tests et lint passent, avec des tests pour les points 2, 3 et les correctifs de calcul.
- Scénario joué en mode navigateur : deux onglets sur le même bilan, chacun avec un nom, on voit l'auteur des lignes et l'indicateur de présence.
- CHANGELOG, FORMAT.md et decisions.md à jour.

## Essai SharePoint — protocole

À faire sur deux postes Windows ou Mac avec le client OneDrive, sur une bibliothèque SharePoint réelle. Noter pour chaque point ce qui se passe et en combien de temps.

1. Poste A crée un bilan. Délai avant qu'il apparaisse sur le poste B.
2. A et B ouvrent le bilan. A ajoute une ligne. Délai avant que B la voie (rechargement silencieux).
3. A et B modifient chacun une ligne à moins de 10 secondes d'écart. Le bandeau de conflit apparaît-il ? OneDrive crée-t-il une copie en conflit, et sous quel nom ?
4. B est hors ligne, modifie, puis se reconnecte alors que A a modifié entre-temps.
5. OneDrive affiche-t-il des erreurs ou des verrous sur les fichiers `.tmp` (écriture atomique) ou sur le dossier `presence/` ?
6. Même essai avec le bilan ouvert via « Fichiers à la demande » (fichier non téléchargé).

Ces réponses fixent le format du lot B1 : fréquence d'écriture tolérée, noms de fichiers, besoin ou non de détecter les copies en conflit.

## Lot B1 — esquisse (à confirmer après l'essai)

- `<bilan>.ocbilan.json` : cadrage seul (périmètre, sites, statuts, assignations), écrit par le référent.
- `<bilan>.lignes.<contributeur>.json` : les lignes d'une personne, écrites par elle seule.
- L'app assemble les fichiers à la lecture ; les calculs et exports ne changent pas.
- Migration : un bilan existant est découpé à la première ouverture par le référent, avec copie de l'original conservée.
- Question ouverte : comment un référent corrige la ligne d'un contributeur (il la reprend dans son fichier, ou il écrit une correction à part).
