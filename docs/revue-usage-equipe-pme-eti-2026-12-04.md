# Revue — Open Carbon Tool comme outil de bilan carbone interne en équipe (PME / ETI)

Date : 2026-12-04 — version revue : 0.3.1 (commit `6be4f98`).
Méthode : lecture du code et de la documentation. L'application n'a pas été lancée et les tests n'ont pas été exécutés pour cette revue.

## 1. Verdict

L'outil est aujourd'hui conçu pour **une personne qui fait un bilan** (un consultant, ou un référent RSE seul). La méthodologie est sérieuse et le format de fichier est propre. Mais dès que deux personnes ouvrent le même bilan depuis un dossier partagé, **la dernière qui modifie écrase le travail de l'autre, sans avertissement**. C'est le premier point à traiter.

Pour un usage en équipe, il manque quatre choses, dans cet ordre :

1. un partage qui ne perd pas de données ;
2. une collecte réellement distribuée (les contributeurs ne sont pas des experts carbone) ;
3. une traçabilité suffisante pour une revue interne ou un audit ;
4. pour les ETI : entités juridiques, export BEGES, déploiement sur un parc de postes.

Ma recommandation d'architecture : **rester local-first, sans serveur**, et s'appuyer sur un mécanisme qui existe déjà — la file de revue de la collecte assistée par LLM — pour en faire le canal de contribution des collègues.

## 2. Ce qui est solide et qu'il faut garder

- **Moteur de calcul** : séparation combustion / amont / biogénique, double restitution Scope 2, snapshot du facteur conservé dans chaque ligne ([calculEngine.js](../src/utils/calculEngine.js)). Bien testé.
- **Format ouvert** `.ocbilan.json` lisible, versionné, avec écriture atomique et corbeille ([FORMAT.md](FORMAT.md)).
- **Fiches guide par poste** (où trouver la donnée, erreurs courantes) : c'est exactement ce dont un contributeur non expert a besoin.
- **File de revue LLM** : import d'un fichier de propositions, validation humaine ligne par ligne, provenance conservée. C'est déjà un workflow « contribution → validation ».
- **Zéro compte, zéro serveur** : argument fort face à une DSI ou une direction financière qui ne veut pas sortir ses données comptables.

## 3. Ce qui bloque un usage en équipe

### 3.1 Perte de données silencieuse en dossier partagé

Le README propose de « placer le dossier dans un espace partagé pour collaborer ». En pratique :

- l'app charge le fichier une fois à l'ouverture ([App.jsx:129](../src/App.jsx:129)) et ne le relit jamais ;
- à chaque modification, l'auto-save réécrit **tout** le fichier avec l'état en mémoire ([store.js:333](../src/lib/store.js:333)) ;
- rien ne vérifie que le fichier a changé sur le disque entre-temps.

Scénario : Marie (compta) et Paul (logistique) ouvrent le même bilan sur le SharePoint. Marie saisit 30 lignes d'achats. Paul modifie ensuite une ligne de fret : son enregistrement remet le fichier dans l'état qu'il avait chargé, sans les 30 lignes de Marie. Personne n'est prévenu. Avec OneDrive/Dropbox s'ajoutent les « copies en conflit » que l'app ne sait pas fusionner.

Même problème pour `facteurs-custom.json`, partagé par tous les bilans du dossier.

### 3.2 La collecte n'est pas distribuable

- L'assignation est un texte libre par poste ([Avancement.jsx:24](../src/components/Avancement.jsx:24)), sans échéance, sans commentaire, sans notification. Le seul canal est « copier la liste dans le presse-papier ».
- Pour contribuer, un collègue doit installer l'app, accéder au dossier partagé et comprendre toute l'interface (17 postes, facteurs, précision P0–P3).
- Il n'y a **pas d'import CSV/Excel**. Or en PME/ETI la donnée arrive sous forme d'export comptable (FEC, grand livre), de relevé de cartes carburant, d'export de l'agence de voyages. Le seul chemin d'import en masse est le détour par un LLM.

### 3.3 Traçabilité insuffisante pour une revue ou un audit

- Une ligne ne porte ni auteur, ni date de saisie, ni historique de modification ([store.js:143](../src/lib/store.js:143)).
- La source est un texte libre ; pas de pièce justificative attachée.
- Le statut « Confirmé » d'un poste ne dit pas qui a confirmé ni quand, et ne verrouille rien.
- Pas de journal des hypothèses ni des exclusions de périmètre (un poste « Non concerné » n'a pas de justification).
- **Incohérence de libellé des facteurs** : le fichier déclare `ademe-base-empreinte-23.6`, mais les exports PDF/Excel, le panneau Facteurs et le catalogue affichent « Base Carbone ADEME 2024 » ([excelExport.js:79](../src/utils/excelExport.js:79), [pdfExport.js:430](../src/utils/pdfExport.js:430)). Un auditeur le relèvera tout de suite.
- **Incertitude** : chaque facteur porte une incertitude et le moteur sait la propager ([calculEngine.js:86](../src/utils/calculEngine.js:86)), mais ces fonctions ne sont appelées nulle part. Le rapport ne donne aucune incertitude, alors que le Bilan Carbone® et le BEGES l'attendent.

### 3.4 Limites spécifiques aux ETI

- **Structure** : un « site » est un simple nom ([ProjetForm.jsx:21](../src/components/ProjetForm.jsx:21)). Pas d'entité juridique, pas de filiale, pas de taux de détention, pas de consolidation entre plusieurs bilans. Le choix du périmètre (contrôle opérationnel / financier / part du capital) est un libellé sans effet sur le calcul.
- **Réglementaire** : les entreprises de plus de 500 salariés doivent publier un BEGES avec plan de transition. L'outil ne produit pas l'export au format de la plateforme ADEME (6 catégories, 22 postes) et son « plan d'action » est une liste de suggestions figées, non modifiable et non enregistrée ([PlanAction.jsx:6](../src/components/PlanAction.jsx:6)).
- **Suivi pluriannuel** : la comparaison d'années existe, mais sans année de référence déclarée, sans recalcul à périmètre constant (acquisition, cession, changement de facteur) et sans objectif ni trajectoire.
- **Déploiement** : installeur Windows non signé (bloqué par la plupart des DSI d'ETI), pas de mise à jour automatique, et la base de facteurs est figée dans le code — une nouvelle version ADEME exige une nouvelle version de l'app.
- **Pérennité** : le README annonce « sans maintenance prévue ». Une entreprise qui l'adopte comme outil interne doit savoir qui mettra à jour les facteurs chaque année.

## 4. Recommandations, par priorité

### Priorité 1 — Rendre le partage sûr (prérequis à tout le reste)

| Action | Effort | Détail |
|---|---|---|
| Détecter les modifications externes | Faible | Avant d'écrire, comparer le `updatedAt` du disque à celui chargé. S'il diffère : ne pas écraser, proposer « recharger » ou « enregistrer une copie ». Relire aussi au retour de la fenêtre au premier plan. |
| Fusionner au niveau de la ligne | Moyen | Les lignes ont déjà un `_key` unique. Ajouter `modifieLe` par ligne permet de fusionner automatiquement deux versions quand les lignes touchées sont différentes, et de ne demander un arbitrage que sur les vrais conflits. |
| Indicateur « ouvert par… » | Faible | Fichier `.verrou` à côté du bilan (nom, heure). Indicatif, pas bloquant : il évite 90 % des collisions. |
| Corriger le README | Immédiat | Tant que ce n'est pas fait, écrire clairement « une seule personne à la fois par bilan ». |

### Priorité 2 — Une vraie collecte distribuée, sans serveur

L'idée : **généraliser le format `.ocllm.json` en « fichier de contribution »**. Le circuit existe déjà (export d'un gabarit, remplissage hors de l'app, réimport, revue ligne par ligne) ; seul le « remplisseur » change.

- **Demande de données par poste** : le référent génère, pour chaque contributeur, un fichier (ou un classeur Excel pré-rempli) limité à ses postes, avec la fiche guide, les unités attendues et une échéance. Le contributeur le renvoie par mail ou le dépose dans le dossier ; le référent l'importe dans la file de revue existante.
- **Gabarit Excel** en plus du JSON : c'est le format que la compta et les services généraux savent remplir. Listes déroulantes pour le facteur et l'unité.
- **Import CSV/Excel avec correspondance de colonnes**, et en particulier un import du FEC avec une table compte comptable → facteur monétaire. Pour une PME, c'est le moyen le plus rapide d'obtenir un Scope 3 achats complet en P0.
- **Mode contributeur** dans l'app : un écran réduit aux postes assignés, sans résultats ni facteurs.
- **Assignation enrichie** : échéance, statut de la demande (envoyée / reçue / validée), commentaire par poste. Un bouton « préparer le mail » (lien `mailto:` pré-rempli) suffit, sans envoi par l'app.

Avantage : chaque contributeur écrit dans **son** fichier, donc plus aucun conflit d'écriture, et la validation humaine reste centralisée chez le référent.

### Priorité 3 — Traçabilité et qualité

- Par ligne : auteur, date de création, date de modification, période couverte (utile pour les données mensuelles ou les années incomplètes).
- Pièces justificatives : lien vers un fichier du dossier de travail (`justificatifs/…`), pas de copie dans le JSON.
- Journal de modifications en fichier annexe append-only (`<bilan>.journal.jsonl`) : qui a changé quoi, quand.
- Validation en deux temps : « saisi » → « revu par » (nom, date), avec verrouillage du poste confirmé puis clôture du bilan entier (lecture seule, empreinte du fichier dans le rapport).
- Justification obligatoire pour « Non concerné » et « Non matériel », reprise dans le rapport.
- Brancher l'incertitude : par ligne, par poste et sur le total, dans l'écran Résultats et les exports.
- Aligner le libellé de la base de facteurs partout sur la version réellement déclarée.
- Contrôles de cohérence plus riches : écart par rapport à N-1 par poste, ratios par site (kWh/m², L/véhicule), doublons probables, postes matériels pour le secteur restés vides.

### Priorité 4 — Besoins ETI

- **Entités et consolidation** : notion d'entité (juridique ou BU) au-dessus du site, taux de consolidation, et une vue « groupe » qui agrège plusieurs fichiers `.ocbilan.json` d'un dossier. Un fichier par entité règle aussi une partie du problème de partage.
- **Export BEGES réglementaire** (catégories et postes de la méthode V5) et table de correspondance avec les indicateurs climat de la norme volontaire VSME, que les donneurs d'ordre et les banques demandent de plus en plus aux PME.
- **Année de référence et recalcul** : déclarer l'année de base, signaler les changements de périmètre ou de facteurs, proposer un recalcul à périmètre constant.
- **Facteurs** : séparer le catalogue du code (fichier de données versionné, chargeable sans nouvelle version de l'app), et permettre l'import de facteurs depuis un export de la Base Empreinte.

### Priorité 5 — Du bilan au pilotage

- Plan d'action **éditable et enregistré** dans le fichier : action, poste visé, gain estimé (tCO₂e), coût, responsable, échéance, statut.
- Objectif de réduction et trajectoire (par exemple -4,2 %/an sur Scopes 1+2), affichés sur le graphique d'évolution.
- Synthèse d'une page pour le comité de direction, distincte du rapport complet.
- Suivi infra-annuel optionnel pour les postes faciles à relever (énergie, carburant).

### Priorité 6 — Déploiement

- Signer l'installeur Windows. C'est une condition d'entrée dans une ETI.
- Mise à jour automatique (plugin updater de Tauri), désactivable par la DSI.
- Page « Sécurité et données » d'une page pour les DSI : aucune connexion réseau, emplacement des fichiers, format, sauvegarde.
- Clarifier le statut de maintenance : au minimum, un engagement sur la mise à jour annuelle des facteurs, ou une offre de support.

## 5. Pourquoi ne pas passer à un serveur

Un backend (comptes, base de données, temps réel) réglerait le partage, mais il ferait perdre l'argument principal du produit — les données ne quittent pas l'entreprise — et imposerait hébergement, authentification, RGPD et maintenance, pour un projet annoncé sans maintenance. Un bilan carbone mobilise 5 à 20 contributeurs une fois par an, chacun sur ses postes : ce n'est pas de l'édition simultanée. Le modèle « un référent consolide des contributions revues » couvre le besoin et correspond à la façon dont un bilan se fait réellement.

Si un jour le temps réel devient nécessaire, la fusion par ligne de la priorité 1 est la bonne marche intermédiaire.

## 6. Petits correctifs repérés au passage

- Libellés « Base Carbone ADEME 2024 » à aligner sur `ademe-base-empreinte-23.6` (voir 3.3).
- Le CHANGELOG 0.2.0 mentionne CONTRIBUTING et des templates d'issues/PR qui ne sont pas dans le dépôt.
- Le plan d'action affiche l'émission hors amont (`emission_t`) alors que le classement des postes utilise le total ([PlanAction.jsx:91](../src/components/PlanAction.jsx:91)).
- Le contrôle de cohérence divise par 1 quand l'effectif est vide, ce qui déclenche une alerte « ratio très élevé » trompeuse ([calculEngine.js:181](../src/utils/calculEngine.js:181)).
- L'année par défaut d'un nouveau bilan est codée en dur à 2025 ([store.js:135](../src/lib/store.js:135)).
- En multi-années, deux bilans de la même année dans le dossier sont dédoublonnés arbitrairement ([useMultiYearData.js:45](../src/hooks/useMultiYearData.js:45)).

## 7. Feuille de route proposée

| Lot | Contenu | Résultat |
|---|---|---|
| **A — Partage sûr** | Détection de modification externe, indicateur « ouvert par », auteur/date par ligne, correctifs de la section 6 | L'outil peut être posé sur un dossier partagé sans risque de perte |
| **B — Collecte en équipe** | Fichiers de contribution (JSON + Excel), import CSV/FEC, mode contributeur, assignation avec échéance, justificatifs | Utilisable par une PME avec 5 à 10 contributeurs |
| **C — Niveau ETI** | Entités et consolidation, export BEGES, incertitude, année de référence, plan d'action éditable, signature Windows et mise à jour auto | Utilisable par une ETI soumise au BEGES |

Le lot A est petit et supprime le seul risque grave. Le lot B est celui qui change vraiment la valeur du produit pour une équipe.
