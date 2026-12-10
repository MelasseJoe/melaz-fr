// Catalogue commun au moteur, à l'interface et aux simulations. Aucun accès au DOM.
export const VERSION = 4;
export const BATCH_UNLOCK = 1000;
export const BATCH_CAPACITY = 3;
export const BATCH_INTERVAL = 2 * 60 * 60 * 1000;
export const BATCHES = [
  {name:'Fournée de vitrine', resource:'stock', seconds:180},
  {name:'Essai de laboratoire', resource:'ideas', seconds:360},
];
export const MEDAL_SERIES = [
  {title:'Production totale', metric:'lifeProduced', thresholds:[1000,1e5,1e8,1e12,1e20,1e32,1e50]},
  {title:'Recettes découvertes', metric:'recipes', thresholds:[2,4,8,12]},
  {title:'Voyages terminés', metric:'expeditions', thresholds:[1,10,50,250]},
  {title:'Commandes livrées', metric:'contracts', thresholds:[1,5,20,50,75]},
  {title:'Fournées et essais lancés', metric:'batches', thresholds:[1,10,50,250]},
  {title:'Défis réussis', metric:'challengeWins', thresholds:[1,5,15,30]},
  {title:'Transmissions', metric:'transmissions', thresholds:[1,5,20,100]},
  {title:'Rangs de maison acquis', metric:'brands', thresholds:[1,5,20]},
  {title:'Rangs stellaires acquis', metric:'renaissances', thresholds:[1,5,20]},
];
export const MEDAL_BONUS = .01;
export const MACHINES = [
  ['moule', 'Moule en silicone', 'Les premiers bonbons, un à un.', 15, .12, 0, 0],
  ['doseuse', 'Doseuse', 'Une dose parfaite à chaque passage.', 120, 1, 60, 0],
  ['cuiseur', 'Cuiseur à sucre', 'La bonne température, sans surveillance.', 1400, 9, 600, 0],
  ['enrobeuse', 'Enrobeuse', 'Une fine couche qui change tout.', 18000, 75, 8000, 0],
  ['ligne', 'Ligne de fabrication', 'Tout un atelier se met au travail.', 300000, 620, 150000, 0],
  ['atelier', 'Atelier autonome', 'Du mélange au papier qui se referme.', 6e6, 6000, 3e6, 0],
  ['manufacture', 'Manufacture', 'Les commandes arrivent de toute la région.', 1.8e8, 70000, 9e7, 0],
  ['usine', 'Grande usine', 'Une petite ville de confiseurs.', 7e9, 950000, 3e9, 0],
  ['complexe', 'Complexe sucrier', 'Plusieurs usines, une même recette.', 3.5e11, 1.5e7, 1.5e11, 0],
  ['reseau', 'Réseau continental', 'Des bonbons à chaque coin du continent.', 2.4e13, 2.8e8, 1e13, 0],
  ['groupe', 'Groupe mondial', 'Les recettes voyagent partout.', 2.2e15, 6e9, 1e15, 1],
  ['orbitale', 'Confiserie orbitale', 'La cuisson en apesanteur.', 3e18, 1.6e12, 1e18, 2],
  ['lunaire', 'Manufacture lunaire', 'Une douceur à la lumière de la Terre.', 6e21, 6e14, 2e21, 4],
  ['stellaire', 'Réseau stellaire', 'Des recettes qui traversent les étoiles.', 2e25, 4e17, 8e24, 8],
  ['temporelle', 'Fabrique des époques', 'Tous les âges ont leur confiserie.', 1e30, 5e21, 4e29, 12],
  ['infinie', 'Fabrique des possibles', 'Une nouvelle idée dans chaque monde.', 1e36, 1e27, 4e35, 20],
].map(([id, name, description, cost, rate, unlock, marks], index) => ({id, name, description, cost, rate, unlock, marks, index}));

export const RECIPES = [
  ['classique', 'Le classique', 'Un bonbon tout simple. Le début de tout.', 0, 0, 1, 1, 1, 1, '#b34565'],
  ['fraise', 'Fraise tendre', 'Production +20 %. Clics −20 %.', 15, 5, 1.2, .8, 1, 1, '#e34f4a'],
  ['citron', 'Citron vif', 'Clics ×3. Production −10 %.', 30, 12, .9, 3, 1, 1, '#e6cc3d'],
  ['menthe', 'Menthe fraîche', 'Idées +60 %. Production −15 %.', 80, 25, .85, 1, 1.6, 1, '#45bc8b'],
  ['caramel', 'Caramel lent', 'Production +55 %. Idées −30 %.', 220, 60, 1.55, .8, .7, 1, '#b77a36'],
  ['cassis', 'Cassis voyageur', 'Essences +60 %. Production −10 %.', 600, 160, .9, 1, 1, 1.6, '#403879'],
  ['orange', 'Orange savante', 'Idées ×2. Clics −50 %.', 1600, 420, 1, .5, 2, 1, '#f57623'],
  ['framboise', 'Framboise royale', 'Production ×2. Essences −25 %.', 5000, 1200, 2, 1, 1, .75, '#a82a93'],
  ['reglisse', 'Réglisse profonde', 'Essences ×2, idées +25 %. Production −20 %.', 18000, 4000, .8, 1, 1.25, 2, '#30343e'],
  ['praline', 'Praliné précieux', 'Production ×3. Idées −50 %.', 75000, 15000, 3, 1, .5, 1, '#785043'],
  ['aurore', 'Aurore boréale', 'Production ×2, idées ×2, essences +25 %.', 400000, 60000, 2, 1, 2, 1.25, '#1485ae'],
  ['etoile', 'Poussière d’étoile', 'Production ×4, clics ×4, idées +50 %.', 3e6, 300000, 4, 4, 1.5, 1.5, '#9daccb'],
].map(([id, name, description, ideas, essences, production, click, science, expedition, color], index) => ({id, name, description, ideas, essences, production, click, science, expedition, color, index}));

export const RESEARCH = [
  ['cuisson', 'Cuisson précise', 'Production +18 % par niveau.', 200, 8, 1.18, 60],
  ['gestes', 'Gestes de confiseur', 'Bonbons au clic +40 % par niveau.', 100, 5, 1.4, 40],
  ['laboratoire', 'Carnet de laboratoire', 'Idées +20 % par niveau.', 1000, 20, 1.2, 50],
  ['logistique', 'Logistique', 'Durée des expéditions réduite de 3 % par niveau.', 4000, 40, 1, 25],
  ['achats', 'Achats groupés', 'Prix des machines −1 % par niveau.', 15000, 70, 1, 40],
  ['aromes', 'Extraction d’arômes', 'Essences +15 % par niveau.', 50000, 120, 1.15, 40],
].map(([id, name, description, cost, ideas, multiplier, max], index) => ({id, name, description, cost, ideas, multiplier, max, index}));

export const BRANCHES = [
  {name:'Industrie', description:'Des machines efficaces et des investissements durables.', color:'#ab5367'},
  {name:'Exploration', description:'Des voyages plus courts, des arômes plus rares.', color:'#397e70'},
  {name:'Savoir', description:'Transformer une part de la production en découvertes.', color:'#537899'},
  {name:'Héritage', description:'Reconstruire plus vite à chaque nouvelle recette.', color:'#946c32'},
  {name:'Fournées', description:'Tirer parti des lots préparés entre deux visites.', color:'#7566a0'},
  {name:'Maîtrise', description:'Des clics utiles, des collections et des défis.', color:'#a65d36'},
];
const talentRows = [
  ['Cadence', 'Production +12 % par rang.'], ['Séries parfaites', 'Bonus des paliers de machines +8 % par rang.'], ['Négociation', 'Machines 2 % moins chères par rang.'], ['Synergie', 'Production +1 % pour 10 machines possédées, par rang.'], ['Procédés croisés', 'Production +1 % par niveau de recherche et par rang.'], ['Grande industrie', 'Production +30 % par rang.'],
  ['Itinéraires', 'Expéditions 6 % plus rapides par rang.'], ['Nez fin', 'Essences +25 % par rang.'], ['Équipes', 'Une équipe supplémentaire par rang (2 rangs).'], ['Carnet des routes', 'Essences rapportées par les voyages +15 %.'], ['Rapports de voyage', 'Chaque expédition rapporte des idées à hauteur de 50 % des essences par rang.'], ['Route des parfums', 'Essences +5 % par recette découverte et par rang.'],
  ['Curiosité', 'Idées +20 % par rang.'], ['Méthode', 'Coût des recherches en idées −5 % par rang.'], ['Valorisation', 'La part dédiée à la recherche conserve 10 % de ses bonbons par rang.'], ['Recettes abouties', 'Bonus de production des recettes +10 % par rang.'], ['Dégustation', 'Bonus des maîtrises de recettes +25 % par rang.'], ['Carnet transmis', 'Recevoir 50 idées par rang au début de la nouvelle partie.'],
  ['Savoir partagé', 'Savoir-faire des ascensions +12 % par rang.'], ['Capital de départ', 'Commencer avec 100 bonbons au premier rang. Ce montant est multiplié par 10 à chaque rang suivant.'], ['Notes conservées', 'Conserver 10 % des niveaux de recherche par rang après une Transmission.'], ['Moules de famille', 'Commencer avec 3 moules et 1 doseuse par rang.'], ['Longue lignée', 'Production +2 % par Transmission (maximum 100), par rang.'], ['Intuition', 'Le savoir-faire croît un peu plus vite avec la production.'],
  ['Coup de feu', 'Bonbons de la fournée de vitrine +25 %.'], ['Éprouvettes', 'Idées des essais de laboratoire +10 % par rang.'], ['Accord de recette', 'Récompenses des lots +4 % par rang et par maîtrise de la recette active, jusqu’à 5 maîtrises.'], ['Finition manuelle', 'La fournée de vitrine ajoute l’équivalent de 10 clics par rang.'], ['Consignes', 'Conserver la répartition de recherche après une Transmission.'], ['À plein régime', 'Récompense du lot +30 % si les 3 lots sont prêts avant de le lancer.'],
  ['Main experte', 'Bonbons au clic +50 % par rang.'], ['Coup de pouce', 'Chaque clic rapporte aussi 2 bonbons pour 1 000 bonbons/s de production, par rang.'], ['Expérience', 'La pratique du clic améliore légèrement toute la production.'], ['Négociant', 'Récompenses des commandes +20 % par rang.'], ['Persévérance', 'Bonus de production des défis renforcés de 5 % par rang.'], ['Polyvalence', 'Production +3 % par recette découverte et par rang.'],
];
export const TALENTS = talentRows.map(([name, description], index) => ({index, name, description, branch:Math.floor(index / 6), tier:index % 6, max:index === 8 ? 2 : [9,24,28,29].includes(index) ? 1 : 5}));

export const DESTINATIONS = [
  ['Verger voisin', 'Les premiers fruits et leurs arômes.', 900, 1500, 3, 0],
  ['Marché aux épices', 'Des parfums qui donnent des idées.', 3600, 30000, 15, 1000],
  ['Vallée des agrumes', 'Une récolte vive et généreuse.', 14400, 1e6, 80, 100000],
  ['Îles vanillées', 'Une longue traversée, un parfum précieux.', 43200, 1e8, 350, 1e7],
  ['Jardins de nuit', 'Des fleurs que l’on ne voit qu’au clair de lune.', 86400, 1e11, 1500, 1e10],
  ['Serres des étoiles', 'Les arômes les plus lointains.', 259200, 1e16, 10000, 1e15],
].map(([name, description, seconds, cost, reward, unlock], index) => ({name, description, seconds, cost, reward, unlock, index}));

export const RELICS = [
  ['Moule ancien', 'production', .04], ['Cuillère de cuivre', 'clic', .12], ['Carnet taché', 'idées', .08], ['Flacon de voyage', 'essences', .08],
  ['Balance juste', 'prix', .012], ['Boussole sucrée', 'vitesse', .025], ['Ruban de fête', 'production', .04], ['Presse à fleurs', 'idées', .08],
  ['Boîte en fer', 'héritage', .06], ['Sachet de graines', 'essences', .08], ['Tampon d’atelier', 'clic', .12], ['Étoile en sucre', 'production', .06],
].map(([name, effect, power], index) => ({name, effect, power, index, cost:20 * 2.6 ** index, max:10}));

export const CHALLENGES = [
  ['Sans les mains', 'Les clics ne produisent rien. Un premier moule est prêté.', 1e7],
  ['Petit atelier', 'Maximum 25 machines au total.', 5e6],
  ['À l’ancienne', 'Recherches et idées désactivées.', 2e7],
  ['Le goût du classique', 'Recette classique uniquement.', 5e7],
  ['À feu régulier', 'Fournées spéciales et essais de laboratoire désactivés.', 2e7],
  ['Production mesurée', 'Toutes les machines produisent dix fois moins.', 1e7],
].map(([name, description, target], index) => ({name, description, target, index, max:5}));

export const BRAND_UPGRADES = [
  ['Signature', 'Production +50 % par niveau.'], ['Institut', 'Idées +40 % par niveau.'], ['Comptoirs', 'Essences +40 % par niveau.'],
  ['Réputation', 'Savoir-faire +20 % par niveau.'], ['Franchise', 'Commencer les nouvelles parties avec 5 moules par niveau.'], ['Implantation', 'Double la portée de maison pour débloquer les machines avancées.'],
].map(([name, description], index) => ({name, description, index, max:20}));
export const STAR_UPGRADES = [
  {name:'Abondance', description:'Production ×2 par niveau.', index:0, max:20},
  {name:'Mémoire', description:'Savoir-faire +50 % par niveau.', index:1, max:20},
  {name:'Harmonie', description:'Idées et essences +60 % par niveau.', index:2, max:20},
];
export const STAR_BRANCHES = [0,3,2];
export const LEGACY_MARK_VALUE = 40;
export const LEGACY_STAR_VALUE = 600;
export const MILESTONES = [10,25,50,100,200,400,800];
