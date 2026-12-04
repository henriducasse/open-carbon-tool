# Format `.ocbilan.json`

Le format de fichier est volontairement lisible et autonome. Un fichier représente
un bilan complet ; il peut être sauvegardé, versionné dans Git ou transmis par
l'utilisateur.

```json
{
  "schemaVersion": 1,
  "app": "open-carbon-tool",
  "factorsVersion": "ademe-base-empreinte-23.6",
  "id": "uuid",
  "createdAt": "2026-07-11T12:00:00.000Z",
  "updatedAt": "2026-07-11T12:00:00.000Z",
  "projet": {
    "nom": "Entreprise",
    "annee": "2025",
    "effectif": 12,
    "ca": 250,
    "surface": 450,
    "sites": []
  },
  "lignes": [
    {
      "_key": "uuid",
      "posteId": "combustion_fixe",
      "scope": 1,
      "facteurId": "gaz_nat_kwh",
      "valeur": 85000,
      "precision": "P2",
      "site": null,
      "resultat": {},
      "creePar": "Marie",
      "creeLe": "2026-12-03T09:12:00.000Z",
      "modifiePar": "Paul",
      "modifieLe": "2026-12-04T14:30:00.000Z"
    }
  ],
  "sectionsStatus": {
    "combustion_fixe": "confirmed"
  },
  "sectionsAssignees": {
    "achats": "Marie (comptabilité)"
  }
}
```

## Garanties de lecture

- `app` permet de refuser les fichiers d'une autre application ;
- une version de schéma supérieure à la version supportée est refusée, afin de ne
  pas écraser silencieusement des champs inconnus ;
- `effectif`, `ca` et `surface` sont normalisés en nombres à la lecture ;
- chaque écriture passe par un fichier temporaire dans le même dossier, puis un
  renommage atomique ;
- les fichiers temporaires orphelins sont nettoyés au démarrage ;
- un fichier illisible reste visible dans la bibliothèque et peut être révélé dans
  le Finder ou l'explorateur.

Les fichiers supprimés sont déplacés vers `.corbeille/` avec un préfixe temporel.
Ils ne sont jamais supprimés directement par l'application.

## Auteur des lignes

`creePar`, `creeLe`, `modifiePar` et `modifieLe` sont facultatifs. Ils sont
absents des fichiers antérieurs et le restent tant que la ligne n'est pas
touchée.

- `creeLe` / `modifieLe` : date ISO de la création ou de la dernière
  modification du contenu de la ligne par un utilisateur ;
- `creePar` / `modifiePar` : nom saisi sur le poste à ce moment-là, absent si
  aucun nom n'a été donné ;
- un recalcul (`resultat`), l'ouverture du fichier ou un changement de version
  des facteurs ne modifient pas ces champs.

Le nom vient des réglages locaux de l'application (Tauri : `settings.json` du
dossier de configuration ; navigateur : stockage de l'onglet). Il n'est jamais
écrit ailleurs que dans les lignes signées.

## Dossier partagé

`updatedAt` sert de numéro de version. L'application retient celui qu'elle a lu
et refuse d'écrire si le fichier en porte un autre au moment d'enregistrer
(même règle pour `facteurs-custom.json`). L'utilisateur peut alors recharger,
ou mettre sa version de côté : elle est écrite dans `conflits/` sous la forme
`<horodatage>-<nom du bilan>`, hors de la bibliothèque, et se réimporte comme
un bilan ordinaire.

## Présence

Chaque poste qui a un bilan ouvert écrit son propre fichier
`presence/<identifiant du poste>.json` dans le dossier de travail :

```json
{
  "app": "open-carbon-tool",
  "posteId": "uuid",
  "nom": "Marie",
  "bilan": "acme-2025.ocbilan.json",
  "vuLe": "2026-12-04T14:30:00.000Z"
}
```

Le fichier est écrit à l'ouverture du bilan, réécrit toutes les 2 minutes et
supprimé à la fermeture (retour à la liste, fermeture de la fenêtre ou de
l'onglet). Une entrée dont `vuLe` date de plus de 5 minutes est ignorée. Le
bilan est désigné par son nom de fichier, le chemin complet variant d'un poste
à l'autre. Ces fichiers ne sont pas des bilans : la bibliothèque ne liste que
les `.ocbilan.json` à la racine du dossier.

## Facteurs personnalisés

Les facteurs personnalisés sont regroupés dans `facteurs-custom.json` à la racine
du dossier de travail. Ils ne sont pas recopiés dans chaque bilan ; les lignes
conservent leur `facteurId`. Le fichier est une enveloppe partagée par tous les
bilans du dossier :

```json
{
  "schemaVersion": 1,
  "app": "open-carbon-tool",
  "factorsVersion": "ademe-base-empreinte-23.6",
  "updatedAt": "2026-07-13T00:00:00.000Z",
  "facteurs": [
    {
      "id": "facteur-custom-id",
      "nom": "Facteur fournisseur",
      "unite": "kg",
      "valeur": 1.23,
      "archived": false
    }
  ],
  "archivedCatalogIds": []
}
```

`archived` vaut `false` lorsqu'il est absent dans un ancien fichier. Archiver
un facteur personnalisé bascule cet état sans supprimer l'objet. Les facteurs
du catalogue embarqué restent inchangés : leurs identifiants archivés sont
conservés dans `archivedCatalogIds`, également réversible.

## Format `.ocllm.json`

Le fichier `collecte-gabarit.ocllm.json` est un gabarit local destiné à une
structuration éventuelle hors de l’application. Il ne remplace pas un bilan et
ne contient aucune clé d’API :

```json
{
  "_instructions": {},
  "format": "ocllm",
  "schemaVersion": 1,
  "app": "open-carbon-tool",
  "factorsVersion": "ademe-base-empreinte-23.6",
  "projet": { "nom": "Entreprise", "annee": "2025", "secteur": "" },
  "postesActifs": [],
  "facteursCustom": [],
  "facteursCustomArchives": [],
  "exemples": [],
  "propositions": []
}
```

`postesActifs` et leurs facteurs sont dérivés du catalogue local. Les facteurs
archivés sont signalés comme non sélectionnables ; l’import ne crée jamais de
facteur externe. Seules les propositions acceptées explicitement après revue
humaine deviennent des lignes `.ocbilan.json`. Une ligne importée conserve
`source: "llm-assiste"`, le commentaire de la proposition et une provenance
contenant le nom du fichier, la version des facteurs, le JSON source et la
proposition brute ; son `resultat.fe_utilise` reste le snapshot du facteur local
utilisé pour le recalcul.

