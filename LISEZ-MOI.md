# Hub projet — Mise en ligne

Le hub utilise maintenant PHP et une connexion commune, sans compilation. Son premier carnet ouvre Tempo, le calendrier de sport ; le deuxième ouvre **Entre deux rames**, les prochains métros et itinéraires dans la palette Lin & café ; le troisième ouvre **Bibliothèque**, les livres terminés présentés sur des étagères en laiton dans une page bordeaux.
Tempo nécessite PHP 8.1 minimum et une base MySQL/MariaDB pour sauvegarder les saisies entre appareils.
Les étapes OVH Starter sont dans `projets/tempo/LISEZ-MOI.md`.
Entre deux rames utilise PHP 8.1 et cURL pour les transports ; les préférences personnelles utilisent la base commune. Pour ajouter ta clé PRIM, suis `projets/en-route/LISEZ-MOI.md` : le fichier privé `en-route-config.php` se place au-dessus de `www`.
La bibliothèque réutilise la même base et les comptes existants. Importe une fois le fichier local **`projets/bibliotheque/schema.sql`**, puis transfère les fichiers à jour. Open Library fournit la recherche et les couvertures, sans nouvelle clé. Voir `projets/bibliotheque/LISEZ-MOI.md`.
Le quatrième carnet ouvre **À tête reposée**, le carnet de tâches vert sauge. Si la base ne contient pas encore les listes, importe **`projets/plateaux/migration-listes.sql`**. Importe ensuite **`projets/plateaux/migration-ordre.sql`** pour le tri des tâches, **`projets/plateaux/migration-suppression-listes.sql`** pour la suppression et son annulation, puis **`projets/plateaux/migration-ordre-listes.sql`** pour la réorganisation des listes. Les tâches sans liste apparaissent dans **Toutes les tâches**, avec leur priorité et leur état. Voir `projets/plateaux/LISEZ-MOI.md`.
Le cinquième carnet ouvre **La Fabrique**, un jeu de gestion de bonbons avec progression pendant l'absence, ascensions, recherche, voyages et arbre de talents. Il réutilise les comptes et `hub_user_settings` : aucune migration SQL supplémentaire. Transférer aussi les fichiers communs indiqués dans `projets/fabrique/LISEZ-MOI.md` pour activer le carnet et protéger ses routes.

## Première installation de la connexion

Importe `auth/schema.sql` dans la même base que Tempo. Si tu as déjà des séances, crée leur propriétaire avec **id = 1** en suivant **`auth/LISEZ-MOI.md`**. Le fichier privé `tempo-config.php` est réutilisé automatiquement. La page `login.php` permet aux utilisateurs de créer un compte et d’ouvrir leur espace personnel dans chacun des cinq projets.

## Transférer le site

Le dossier `hub-projet` est la version à maintenir et à déployer directement. Aucune archive ZIP n’est nécessaire.

1. Envoie **le contenu** du dossier `hub-projet` dans le répertoire public de ton site (souvent `public_html`, `www` ou `htdocs`) avec ton outil SFTP/FTP habituel.
2. `index.html` doit se trouver directement dans ce répertoire. Conserve les fichiers et le dossier `assets` ensemble.
3. Ouvre l’adresse de ton site. Tu peux aussi installer le hub dans un sous-dossier : tous les chemins sont relatifs.

## Ajouter ou modifier les projets

Ouvre `projets.js` avec un éditeur de texte. Chaque entrée définit un carnet :

```js
{ title: 'Mon outil', description: 'Un petit outil pratique', icon: 'braces', url: './projets/mon-outil/' }
```

- `title` : nom sous le carnet.
- `description` : texte secondaire.
- `icon` : `sparkles`, `braces`, `orbit`, `plus`, `waves`, `ellipsis`, `dumbbell`, `ticket` ou `candy`.
- `url` : `null` pour un emplacement à venir ; un chemin relatif (`./projets/mon-outil/`) ou une adresse HTTPS pour ouvrir un projet dans le même onglet.
- `cover` : `'tempo'` applique la couverture graphite et menthe avec calendrier et haltère ; `'en-route'` applique les tons lin et café ; `'bibliotheque'` applique les tons bordeaux et laiton ; `'plateaux'` applique le carnet sauge ; `'fabrique'` applique le carnet rose de confiseur. Sans cette propriété, le carnet classique est conservé.

Tu peux ajouter ou retirer des entrées : la grille se réorganise automatiquement. Respecte les virgules entre les entrées. Aucun numéro de dossier n’est à renseigner : il est calculé automatiquement.

## Personnaliser

- Les textes d’introduction sont dans `index.html`.
- La disposition et les couleurs sont dans `styles.css`.
- Les valeurs `BACKGROUND_OPACITY = 0.15` et `OPENING = 0.9` au début de `app.js` reprennent les réglages choisis.
- Les polices et les images du hub sont dans `assets`. Les projets transports et bibliothèque utilisent leurs services externes respectifs.

## Tester localement

Pour vérifier le hub seul, ouvre `index.html` dans un navigateur. Pour ses ressources statiques, depuis ce dossier :

```sh
python3 -m http.server 8000
```

Puis ouvre `http://localhost:8000`. Pour arrêter : Ctrl+C.

Ce serveur Python ne fait pas fonctionner la base de Tempo. Pour tester Tempo localement,
utilise PHP et MySQL, importe `projets/tempo/schema.sql`, configure `projets/tempo/config.php`,
puis lance `php -S localhost:8000 -t .` depuis ce dossier.

La relecture calcule les coups dans le navigateur, avec Stockfish 19 Lite dans un Web Worker.
Le moteur conserve une recherche MultiPV 2 de 350 ms maximum par position : profondeur 16 en arrière-plan, 18 pour une nouvelle position demandée par le joueur.
Les badges utilisent une approximation de l'espérance de score adaptée aux cotes des deux joueurs (cotes du PGN en priorité, puis archives, puis 1500 par défaut), et non le WDL de Stockfish, qui est calibré sur les parties entre moteurs. Les seuils de perte sont complétés par des règles sur les mats, les différences de centipions et les pertes/gains matériels observables dans les variantes déjà calculées. Les sacrifices ne sont qualifiés de brillants que si le moteur les recommande et que la variante montre un sacrifice accepté, une position saine et une alternative nettement moins bonne. Ce modèle est propre à Échiquier : il ne reproduit pas les coefficients propriétaires ni toutes les catégories de Chess.com. Aucun appel ni recherche moteur supplémentaire n'est nécessaire pour attribuer les badges.

Pour les tests de l’analyse, depuis la racine du dépôt :

```sh
node --test tests/echiquier-analysis.test.mjs tests/echiquier-stockfish.test.mjs
node tests/echiquier-analysis.browser.test.mjs # requiert Playwright et Chromium
```

Références : [classification Chess.com](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc), [WDL Stockfish](https://official-stockfish.github.io/docs/stockfish-wiki/Useful-data.html), [exemple de comparaison par Elo publié par un membre de Chess.com](https://www.chess.com/blog/Duckfest/game-review-common-confusion).

Le site suit le thème clair/sombre du système. Il adapte la grille aux petits écrans et respecte le réglage de réduction des animations. Les carnets sont accessibles au clavier ; les emplacements à venir s’ouvrent dans une fenêtre fermable avec Échap.

## Connexion conservée entre les visites

La connexion est désormais conservée 30 jours par navigateur. Pour mettre à jour une installation existante, importe d’abord `auth/migrations/20261102-connexion-persistante.sql` dans phpMyAdmin, puis déploie les fichiers à jour. Les comptes et séances existants sont conservés. Voir `auth/LISEZ-MOI.md`.

## Application iPhone (PWA)

Melaz peut être ajouté à l’écran d’accueil de l’iPhone depuis Safari. Déploie aussi `manifest.webmanifest`, `sw.js`, `offline.html` et les ressources `assets/pwa*`, puis suis `INSTALLATION-IPHONE.md`. Le mode hors connexion ne conserve que la page publique de repli et les icônes ; les données des comptes et les horaires restent en ligne.
