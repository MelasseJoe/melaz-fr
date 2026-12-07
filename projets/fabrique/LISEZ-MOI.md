# La Fabrique

Le cinquième projet de Melaz est un jeu de gestion incrémental : un bonbon central, un registre d'investissements et une progression pendant les absences. Aucun compte ou service supplémentaire, aucune compilation et aucun asset distant.

## Mettre à jour le hub

Transférer le nouveau dossier `projets/fabrique/` et ces fichiers communs :

- `projets.js`, `app.js`, `styles.css`, `index.html` : cinquième carnet rose, titre, lien et versions de cache.
- `.htaccess` : protection de l'URL du jeu et de son ancien point d'entrée HTML.
- `auth/lib.php` : base de session et retour vers le jeu après connexion, y compris dans un sous-dossier.

PHP 8.1 minimum et la base MySQL/MariaDB du hub sont réutilisés. **Aucune migration SQL à importer.** La partie appartient au compte connecté et utilise l'espace privé `fabrique-v1` dans `hub_user_settings`. Les autres espaces de préférences sont conservés.

Les sources sont prêtes à transférer ; le travail local ne publie pas automatiquement sur l'hébergement OVH existant.

## Contenu jouable

- 16 moyens de production, achats par 1, 10, 25 ou maximum et sept paliers de rendement par machine.
- Bonbons, idées et essences : investissements de production, recherche et exploration.
- Jusqu'à 50 % de la production consacrée aux essais.
- Six recherches à niveaux, 12 recettes sélectionnables et maîtrises permanentes.
- Six destinations, jusqu'à trois équipes, départs manuels et récompenses connues au départ.
- Trois séries de 25 commandes et 12 trouvailles à dix niveaux.
- Une Transmission unique, avec gain immédiat et seuil du prochain point.
- Une carte radiale avec 45 talents dans six branches, dont six talents de maison et trois talents stellaires. Tous s’achètent avec du savoir-faire.
- Onglet Défi avec six défis à cinq difficultés et des récompenses permanentes.
- Carnet de statistiques et de médailles, avec manuel intégré dans les réglages.
- Vitrine de 60 succès, organisée en 15 familles et quatre finitions. Les cases verrouillées masquent leurs pictogrammes et révèlent un indice au clic. Les succès restent acquis après une Transmission et sont effacés en cas de remise à zéro. Les sauvegardes antérieures créditent les objectifs déductibles des données conservées.
- Fournées spéciales à déclencher dans l'Atelier, lots préparés pendant l'absence et médailles permanentes dans le Carnet.
- Seize petits PNG dans `machines/`, affichés en ligne dans l’Atelier.
- Bonbon 3D satiné, papier plissé, couleur liée à la recette et rotation automatique de 21,5 secondes autour de son axe horizontal. Arrêt hors écran et en arrière-plan, rendu statique avec réduction des mouvements. Le SVG reste jouable sans WebGL.

Le nouveau rendu utilise `candy-3d.mjs` et le dossier `vendor/` (Three.js r160 et sa licence MIT). Les transférer avec `index.html`, `styles.css` et `app.mjs` ; aucune modification de base de données. Le moteur visuel se charge séparément et n'intervient dans aucun calcul de production.

Les compétences Three.js Materials, Lighting et Performance ont ensuite servi à affiner le vernis, le grain, le papier mat et l'éclairage de studio, tout en ramenant le rendu à quatre appels de dessin par image. Les shaders sont préparés en arrière-plan et les reflets sont reconstruits après une perte du contexte WebGL. Les détails et mesures sont dans `DESIGN.md`.

## Production pendant l'absence

Le moteur est indépendant de l'interface et reçoit l'état et un instant. Il avance jusqu'au prochain changement de rendement ou à la fin d'un voyage. Les lots prêts sont recalculés séparément. Chaque dépense est décidée par le joueur.

Quand le jeu est fermé ou en arrière-plan, les machines produisent des bonbons et des idées à 50 % du rendement actif. Les voyages en cours et les lots suivent l'heure réelle. La durée d'absence n'est pas plafonnée et chaque voyage lancé est récompensé une seule fois.

L'heure du serveur sert de référence à l'ouverture, à la synchronisation et au retour au premier plan. La progression active s'appuie sur une horloge monotone. Le service worker public du hub n'est pas modifié : **progresser pendant la fermeture ne signifie pas pouvoir rouvrir le hub sans connexion Internet**.

## Sauvegardes

- Copie locale par compte après chaque décision et toutes les cinq secondes ; envoi en ligne toutes les quinze secondes, à la mise en arrière-plan et sur demande.
- Écritures conditionnées à la révision du compte ; aucune fusion silencieuse entre deux appareils.
- Identifiant de tentative et empreinte pour rejouer exactement une écriture dont la réponse s'est perdue.
- Une copie précédente en ligne ; copie locale de récupération avant importation, restauration ou résolution de conflit.
- « Repartir de zéro » remplace la partie par un atelier neuf et efface les copies de récupération du jeu sur cet appareil et, à la synchronisation, en ligne. Les fichiers exportés restent importables.
- Les sauvegardes et exports d'origine sont convertis à l'ouverture. Les points investis dans l'ancienne branche Automatisation sont remboursés. Voyages réguliers devient Carnet des routes en conservant son rang. Les marques et les étoiles non dépensées sont converties en savoir-faire. Les rangs acquis sont conservés. La conversion ne demande aucune migration SQL.
- Un seul onglet actif par compte et par origine, via Web Locks ; les autres restent en consultation et n'écrivent pas dans la copie locale.
- Export JSON avec version et empreinte SHA-256 ; validation intégrale et récapitulatif avant importation. L'empreinte détecte une modification du fichier, sans prétendre empêcher la triche.
- Pas de classement compétitif : le serveur valide et conserve les états du moteur côté navigateur, il ne rejoue pas chaque décision du joueur.

Pour une partie de plusieurs années, conserver aussi des exports personnels. L’interface affiche les ressources dans les mêmes unités que le moteur et les sauvegardes. Les grands nombres sont affichés en toutes lettres après le montant, selon l’échelle longue française (million, milliard, billion, billiard, etc.).

## Vérifier

Depuis la racine du workspace :

```sh
node --test tests/fabrique.test.mjs tests/pwa.test.mjs
php tests/fabrique.test.php
php tests/auth.test.php
node tests/fabrique.balance.mjs
```

Le test navigateur utilise Playwright, avec `PLAYWRIGHT_MODULE` et éventuellement `BROWSER_EXECUTABLE` si ces outils ne sont pas installés dans le projet :

```sh
node tests/fabrique.browser.test.mjs
node tests/fabrique-candy.browser.test.mjs
```

Sans PHP natif, `tests/fabrique.php-wasm.test.mjs` exécute les tests de stockage et de comptes, les contrôles syntaxiques et les vraies requêtes PHP sur une base SQLite éphémère. Définir `PHP_WASM_MODULE` vers `index.js` de `@php-wasm/node`, installé séparément. Version testée : 3.1.67, PHP 8.1.

L'aperçu isolé ne contacte ni les comptes ni la base réels :

```sh
node tests/fabrique-preview.mjs
```

Il sert `http://127.0.0.1:8796/projets/fabrique/` avec un compte « Aperçu local » et une sauvegarde serveur en mémoire. Ses parties restent distinctes des parties de production. Arrêter avec Ctrl+C.

Les parcours navigateur ont été vérifiés à 320, 390 et 1280 px, en clair et sombre, au clavier et avec réduction des mouvements. Le comportement tactile, le clavier logiciel, les zones de sécurité et la suspension d'une PWA doivent encore être confirmés sur un vrai téléphone. MySQL/MariaDB et Apache/OVH ne sont pas disponibles dans le banc de test local ; les requêtes de stockage réutilisent le modèle PDO du hub et les tests utilisent SQLite.

Les mécaniques, les paramètres d'équilibrage et les idées conservées sont décrits dans `CONCEPTION.md`.
