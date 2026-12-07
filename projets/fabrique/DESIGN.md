# La Fabrique

Un jeu de gestion incrémental personnel, dans le cinquième carnet de Melaz. Un objet central unique : un bonbon. Le choix du joueur porte sur l'emploi des ressources et la construction de stratégies, avec des ascensions qui ouvrent de nouvelles échelles.

## Direction visuelle

Palette : papier rose pâle #fff8fa, encre prune #362536, framboise #ad365e, rose d'emballage #f4d5df, menthe #34796c, bleu de recherche #466c91. Le rose appartient à la confiserie ; les ressources ont des libellés, jamais seulement une couleur. Mode sombre prune.

Typographie : Space Grotesk pour le nom, les chiffres et les titres ; DM Sans pour les textes. Polices déjà présentes dans le hub. Quelques icônes SVG et aucun asset distant. Le bonbon central est le seul objet en mouvement permanent, conformément à la demande : un volume 3D rayé, doucement éclairé, entouré de papier plissé. Le SVG reste le repli pendant le chargement ou en l'absence de WebGL.

Disposition : en-tête discret avec lien du hub et compte ; bureau de fabrication à gauche, registre d'achats à droite. Sur téléphone, bonbon et compteurs au-dessus de la navigation et du registre. Alignement à gauche dans les listes ; bonbon centré. Les systèmes avancés sont regroupés par activité, avec leurs conditions de déblocage explicites.

La singularité vient du papier de confiseur rose, du bonbon emballé et du registre de production. Pas de scène d'usine à illustrer, ni de machines animées. Feedback de pression natif en CSS. Zoom, clavier, focus et réduction du mouvement respectés. Safe areas, contrôles de 44 px et survol réservé aux pointeurs précis ; ces choix doivent aussi être vérifiés sur un vrai téléphone.

## Le bonbon 3D

La forme, la texture et l'éclairage portent le rendu : corps arrondi un peu aplati, rayures crème qui se raccordent tout autour, papier plissé et collerettes. Matière satinée avec vernis doux, panneaux de lumière de studio et ombre discrète. La couleur suit la recette ; le papier est une version plus claire de la même teinte.

Rotation linéaire de 21,5 secondes autour de l'axe X du bonbon, de gauche à droite. La caméra reste fixe et les compteurs restent immobiles. Cette animation continue est une demande explicite pour l'identité visuelle du jeu ; elle constitue l'exception aux mouvements occasionnels de l'interface.

La rotation est automatique, sans bouton de pause. Elle s'arrête hors écran et en arrière-plan, puis reprend à son angle courant sans tour de rattrapage. La réduction des mouvements impose un rendu statique. Le dessin SVG garde exactement le même bouton de fabrication si WebGL est indisponible.

Three.js r160 déjà présent dans le workspace, copié avec sa licence dans `vendor/`, et géométrie paramétrique dans `candy-3d.mjs`. Aucun modèle à exporter, HDR distant ou dépendance de compilation. Chargement du moteur visuel indépendant de l'économie, ratio de pixels limité à 1,5, plafond de 30 rendus par seconde et libération des ressources à la fermeture de page.

### Affinage avec les compétences Three.js

`threejs-materials`, `threejs-lighting` et `threejs-performance` de CloudAI-X ont été installées dans les compétences personnelles de Codex et appliquées au rendu. Leurs exemples ciblent r186 ; les réglages sont adaptés à la version r160 du projet. En particulier, l'intensité de l'environnement se règle encore par matériau en r160.

- Matières : vernis sur la partie rayée, crème légèrement chaude, papier mat teinté et petit grain de surface. Une carte scalaire de 256 × 256 pixels est partagée entre le relief et la rugosité. La carte de couleur passe de 1024 × 512 à 512 × 256 ; le budget estimé des cartes de surface avec leurs mipmaps passe d'environ 2,67 à 1 Mio, sans compter l'environnement inchangé.
- Lumière : fenêtre latérale, réflecteur et bande arrière calculés dans l'environnement de studio ; éclairage ambiant moins fort pour conserver la profondeur des couleurs et lire les plis. L'ombre reste un quad doux, sans passe de shadow map.
- Performances : les deux papiers sont regroupés, comme les deux collerettes. Quatre appels de dessin par image contre six, quatre géométries contre cinq, sans réduire les 12 546 triangles. Le papier utilise Standard plutôt que Physical ; les shaders sont préparés de manière asynchrone pendant que le SVG demeure utilisable.

Profil local avant/après, sur le même navigateur à ratio de pixels 1,5, après échauffement : environ 30 rendus/s dans les deux cas, temps CPU médian de `render()` à 0,3 ms dans les deux cas. Ces mesures concernent ce poste et le temps de soumission CPU ; elles ne mesurent pas la durée GPU sur un téléphone.

Le mode de mesure est injecté par le banc de test via un callback optionnel `onStats`, sans télémétrie ni allocations de diagnostic dans le rendu habituel. Les pixels de l'environnement sont recalculés après une restauration du contexte WebGL, afin de retrouver les reflets après une interruption graphique.

## Compatibilité

Réutiliser PHP/PDO, les sessions et les routes de Melaz, hébergé existant. Aucun nouveau site Sites ni service distant distinct. Le service worker public du hub reste inchangé : progression pendant la fermeture et reprise avec connexion ; pas de promesse d'ouverture de l'application sans réseau.
