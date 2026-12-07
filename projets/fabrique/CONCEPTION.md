# La Fabrique : règles et réserve d'idées

## Intention

Un jeu très simple à regarder et riche à gérer. On produit un objet immédiatement reconnaissable ; les choix portent sur les ressources, leur rendement et l'horizon des investissements. Le bonbon et l'emballage suffisent à porter l'identité visuelle. Les nouvelles machines restent des entrées dans un registre : pas de scène d'usine ou d'animation complexe à produire.

Le bonbon central est maintenant un objet 3D paramétrique à rotation lente autour de son axe horizontal, avec matières satinées et papier plissé. Cette évolution visuelle ne change aucune règle de jeu ni aucun format de sauvegarde. La visibilité et la réduction des mouvements limitent son activité ; aucun bouton de pause n'est affiché.

La progression vise des mois et des années. Chaque session doit laisser un choix accessible : améliorer le rendement immédiat, financer la recherche, préparer un voyage, collectionner un acquis permanent ou recommencer avec un héritage. Aucun jour de connexion obligatoire, aucun achat réel et aucune ascension automatique.

## Économie livrée

Les bonbons constituent le stock de dépenses principal. La production brute participe aux objectifs d'ascension même si une partie est consacrée aux essais. Les idées se gagnent en dédiant jusqu'à 50 % de la production aux essais ; le rendement de recherche dépend de la racine carrée de la production brute. La recherche ne suit donc pas exactement les mêmes rendements que les machines.

Les essences proviennent des voyages et des commandes. Elles financent les recettes et les trouvailles permanentes. Les recettes ont des compromis : caramel pour produire, citron pour cliquer, menthe pour les idées, cassis pour les essences. Changer de recette est libre ; les récompenses et la durée d'un voyage sont déterminées à son départ.

### Machines

Prix de la prochaine machine : coût de base × 1,17^quantité possédée × remises. Un achat groupé paie exactement la somme géométrique des prix successifs. Les quantités sont limitées à 1 000 par machine.

Aux quantités 10, 25, 50, 100, 200, 400 et 800, la production de cette machine est multipliée. Les premiers appareils redeviennent donc parfois intéressants à l'approche d'un palier. Le registre affiche le gain pour la quantité choisie et donne le temps approximatif pour récupérer son coût au rendement actuel.

Les moyens avancés demandent aussi une portée de maison ; les deux derniers exigent d’avoir appris un talent stellaire. Un gros stock ne remplace donc pas toute la progression structurelle.

### Recherches

Cuisson précise, Gestes de confiseur, Carnet de laboratoire, Logistique, Achats groupés et Extraction d'arômes. Chaque niveau consomme des bonbons et des idées. Logistique raccourcit les voyages.

### Exploration, commandes et collections

Six voyages, de 15 minutes à trois jours avant bonus. Jusqu'à trois équipes, avec un départ manuel et un financement à chaque envoi. Les voyages en cours se terminent pendant l'absence. Les recettes et les recherches modifient les récompenses.

Trois séries de commandes échangent bonbons contre essences, idées contre essences, ou essences contre idées. Les coûts augmentent plus vite que les premières récompenses : ce sont des arbitrages de surplus, avec 25 paliers par série.

Douze trouvailles possèdent chacune dix niveaux. Leurs effets et les découvertes de recettes sont conservés après chaque Transmission. Les maîtrises de recettes proviennent des quantités produites avec chacune et améliorent la production globale.

### Fournées spéciales et médailles

L'Atelier ouvre les fournées spéciales après 1 000 bonbons produits. La réserve prépare un lot toutes les deux heures, jusqu'à trois lots, même hors ligne. Au retour, le joueur choisit entre une fournée de vitrine (3 minutes de production au rythme actuel) et un essai de laboratoire (6 minutes d'idées au rythme actuel). Les talents améliorent les récompenses et permettent de combiner le choix du lot avec la maîtrise de la recette active.

Le Carnet suit les médailles pour neuf types d'objectifs. Chaque médaille ajoute 1 point au bonus permanent de production. Les objectifs déjà remplis comptent pour les parties existantes.

## La Transmission

Le seuil de base reste 100 millions de bonbons produits dans l’atelier. Les premiers points suivent la courbe initiale. Au-delà du quatrième point théorique avant bonus, les gains ralentissent davantage. La carte affiche le gain immédiat, le seuil suivant et une estimation au rythme actuel.

Une Transmission réinitialise l’atelier, le stock, les idées, les recherches et les voyages en cours. Elle conserve tous les talents, les recettes, les collections, les lots, les essences et les statistiques.

Les anciennes marques et étoiles sont converties une fois, à raison de 40 et 600 savoir-faire par unité. Les rangs acquis sont conservés. Les anciens compteurs de portée restent pris en compte pour l’accès aux machines.

## Stratégies de talents

La carte radiale relie 36 talents de base, six talents de maison et trois talents stellaires. Le dernier talent de chaque branche ouvre son talent de maison. Trois branches se prolongent par un talent stellaire. Les rangs avancés coûtent davantage de savoir-faire.

- Industrie : cadence, paliers, remises, synergie des machines, interaction avec la recherche.
- Exploration : durée, rendement, équipes, carnet des routes, rapports et diversité des parfums.
- Savoir : idées, coût des recherches, valorisation des essais, recettes et maîtrise.
- Héritage : savoir-faire, capital, notes et machines transmises, bonus de lignée.
- Fournées : récompenses des lots, maîtrise de la recette, finition manuelle et consignes de recherche.
- Maîtrise : clic, contribution de la production au clic, pratique, commandes, défis et polyvalence.

La réattribution rembourse tous les points et recommence l'atelier sans récompense d'ascension. Elle permet d'expérimenter sans bloquer une partie de plusieurs années dans un choix initial.

## Défis

Sans les mains, Petit atelier, À l'ancienne, Le goût du classique, À feu régulier et Production mesurée. Chaque défi possède cinq difficultés. La cible est multipliée par 100 après chaque réussite. Les contraintes s'appliquent dans le moteur.

Une réussite fournit du savoir-faire et un bonus permanent de production. Entrer, valider ou abandonner recommence l'atelier ; les ascensions ordinaires sont suspendues pendant le défi.

## Calibrage initial et vérification

Le moteur accepte une horloge injectée. Les tests comparent notamment un mois calculé d'un coup à une simulation minute par minute avec production, voyages en cours et préparation des lots. Un test couvre trois années sans plafond d'absence et la répétition du même instant sans double crédit.

`tests/fabrique.balance.mjs` modélise deux gestionnaires qui réinvestissent, recherchent, choisissent des recettes, apprennent des talents et décident les ascensions. Ils visitent respectivement deux et six fois par jour. Ils effectuent aussi quelques clics pour réamorcer une partie sans capital de départ.

Le simulateur peut estimer les délais de la première Transmission et des premiers talents de maison et stellaires selon le rythme des visites. Il ne joue pas les défis.

## Idées conservées pour les évolutions

Les fondations suivantes viennent des propositions initiales et restent utilisables sans alourdir le dessin de l'interface :

- Des grandes constructions financées en plusieurs étapes, avec embranchements et effets sur la fabrique ; présentation sous forme de projets dans le registre.
- Des séries limitées d'objets rares à confectionner, en choisissant quels bonus conserver et combiner.
- Des emballages et signatures de maison à collectionner avec des formes et couleurs SVG simples.
- De nouvelles voies de recherche et de recettes qui changent une règle de production ou de conversion.
- Des défis supplémentaires de spécialisation, de recyclage ou de ressources limitées.
- Des secrets déclenchés par une stratégie, avec indices dans le carnet et récompenses définies ; aucun simple hasard quotidien requis.
- Des listes de recherche et d'achats programmés si de futurs projets introduisent des fabrications longues ; les recherches actuelles sont immédiates.
- Des objectifs de maîtrise à long terme.

Les autres univers proposés sont archivés comme réserves de contenu : la forge de La Dernière Braise (atelier, cité, royaumes et création d'étoiles), les souvenirs de L'Archiviste, les installations souterraines de Noyau et les générations de Sylve. Leur intérêt mécanique — transmission, découverte, automatisation et évolution — est repris dans les bonbons ; leurs illustrations et systèmes thématiques ne sont pas nécessaires à cette version.

Les noms Exode et transmission d'artisans deviennent Nouvelle marque et Transmission de recette. L'objectif original reste le même : une petite installation qui change d'échelle, des acquis permanents et des choix de gestion qui ouvrent plusieurs manières de progresser.
