# À tête reposée — Sommaire vert sauge

Le quatrième carnet du hub ouvre `projets/plateaux/`. L’écran **Mes listes** présente les listes personnelles et la vue **Toutes les tâches**. Dans chaque liste, les tâches à faire s’affichent de la priorité haute à la basse.

## Déployer sur OVH Starter

1. Dans phpMyAdmin, sélectionne la base existante du hub, qui contient `hub_users`.
2. Pour une première installation, importe d’abord `projets/plateaux/schema.sql` pour créer la table des tâches. Si le carnet est déjà installé, passe directement à l’étape suivante.
3. Si la base ne contient pas encore les listes, importe `projets/plateaux/migration-listes.sql` avant de transférer les fichiers. La migration ajoute la table des listes et un rattachement facultatif aux tâches. Les tâches sans liste apparaissent automatiquement dans **Rappels**, avec leur titre, leur priorité et leur état. Les tâches terminées se retrouvent dans **Terminées**. La migration peut être relancée si l’import s’interrompt.
4. Importe **`migration-ordre.sql`** après la migration des listes et avant de transférer le code du tri manuel. Elle ajoute la position des tâches sans modifier leurs titres, priorités ou états ; les tâches existantes conservent leur ordre chronologique. Elle peut être relancée sans réinitialiser l’ordre enregistré.
5. Transfère les fichiers à jour de `hub-projet/projets/plateaux/`, y compris **`reorder.mjs`**, en gardant les fichiers SQL en local, puis ouvre le carnet avec un compte existant.

Le carnet utilise PHP 8.1 minimum et PDO MySQL/MariaDB. La configuration privée au-dessus de `www` et la connexion commune du hub sont réutilisées.

## Utilisation et sauvegarde

- **Nouvelle liste** crée une liste privée dans le sommaire. Une tâche ajoutée depuis une liste y est enregistrée. Depuis **Toutes les tâches**, tu peux choisir sa liste à la création.
- Pour renommer une liste, y compris la liste par défaut **Rappels**, touche le crayon à droite de son titre. Modifie le titre sur place et valide avec la coche ou Entrée. Touche en dehors du titre et de ses boutons pour abandonner la saisie.
- Les pictogrammes fusée, avion en papier et escargot indiquent les priorités haute, normale et basse. Ils figurent aussi dans le formulaire d’ajout. Touche le pictogramme d’une tâche pour modifier sa priorité ou la supprimer.
- Coche une tâche pour la retrouver dans **Terminées**. Décoche-la depuis cette section pour la remettre parmi les tâches à faire.
- À la validation, la coche apparaît avec une légère impulsion et la tâche s’efface pendant que les voisines remontent. Un son bref et discret confirme la sauvegarde réussie ; décocher une tâche reste silencieux. La préférence de réduction des mouvements remplace le déplacement par un simple fondu.
- Lorsqu’une tâche terminée est décochée, elle réapparaît parmi les tâches à faire avec un léger fondu et un déplacement de 4 px sur 140 ms. Le mode de réduction des mouvements conserve uniquement le fondu.
- Dans une liste, maintiens **la ligne** d’une tâche à faire pendant environ 350 ms, puis déplace-la verticalement. Les voisines glissent pour lui laisser sa place. Le déplacement reste dans **la même liste et la même priorité** ; un appui bref sur toute la ligne coche ou décoche la tâche, tandis que le pictogramme conserve ses propres actions. Avant l’appui long, le défilement tactile reste normal. Un groupe d’une seule tâche, **Toutes les tâches** et **Terminées** ne permettent pas la réorganisation.
- Au clavier, place le focus sur le texte, appuie sur **Espace** ou **Entrée**, puis utilise les flèches haut/bas. **Entrée** ou **Espace** enregistre ; **Échap** annule. Les animations respectent la préférence de réduction des mouvements.
- L’ordre est sauvegardé au relâchement et retrouvé sur les autres appareils. Une erreur rétablit l’ordre précédent ; une modification concurrente recharge la liste au lieu d’écraser l’ordre récent. Une nouvelle tâche, une tâche rétablie ou une tâche dont la priorité change arrive en fin de son groupe.
- Les listes et tâches sont sauvegardées en ligne et restent accessibles sur les autres appareils connectés au même compte. Elles ne sont pas mises en cache par la PWA.
- La sauvegarde vérifie la version des tâches pour éviter d’écraser une modification effectuée sur un autre appareil. Après une coupure, réessayer un ajout réutilise son identifiant.

Les polices Instrument Sans et Instrument Serif et les icônes Lucide Static sont servies depuis `assets`, avec leurs licences.

## Vérification locale

- `node --test tests/plateaux.test.mjs` depuis la racine du projet vérifie la lecture et le tri des tâches.
- `php tests/plateaux.test.php` vérifie la sauvegarde, les conflits et l’isolation des comptes/listes/priorités avec PDO SQLite.
- `node tests/plateaux-reorder.browser.test.mjs` utilise Playwright et des réponses API simulées : appui long, lignes de hauteurs différentes, animation, clavier, annulation, erreurs, événements tactiles et défilement. Les variables `PLAYWRIGHT_MODULE` et `BROWSER_EXECUTABLE` permettent d’utiliser des outils déjà installés. Vérifier également le geste sur un téléphone réel avant la mise en ligne.
