////////////////////////////////////////////////////////////////
////////////////// --- L'INFILTRÉ (jeu de l'imposteur, habillage spatial) --- //////////////////
// Un équipage à bord d'un vaisseau, un Infiltré parmi eux. Le vote ouvre le sas d'éjection.
////////////////////////////////////////////////////////////////
// Phases (impostorGame.status) :
//   WORD_REVEAL -> WRITING (un indice chacun son tour) -> DISCUSSION -> VOTE -> SUMMARY -> retour au salon
// Toutes les transitions sont faites par l'HÔTE (impHostAdvance), les joueurs n'écrivent que leurs propres données.

// IMPOSTOR_PAIRS est défini dans constantes.js (chargé avant ce fichier)

window.impostorTimerInterval = null;
window.latestImpData = null;
window.impSig = null;
window.impTurnKey = null;
window.impLocalTurnStart = 0;
window.impAutoSentKey = null;
window.impLock = null;

function impEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function impList(v) { return Array.isArray(v) ? v : Object.values(v || {}); }
function impHumans(data) {
    return Object.values(data.players || {}).filter(p => p && p.name && !p.isBot).map(p => p.name);
}
function impRoom() { return window.currentCodeSalon || state.roomCode; }
function impMe() { return window.myPlayerKey || state.username; }
function impUpdate(updates) {
    const code = impRoom();
    if (!code) return Promise.resolve();
    return window.update(window.ref(window.db, `salons/${code}`), updates);
}
function impShuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}


// ---------------------------------------------------------------------
//  VARIANTE ESPION (à la Spyfall) : tout le monde connaît le lieu et reçoit un rôle, sauf l'Espion
// ---------------------------------------------------------------------
const IMP_LIEUX = [
    { l: "Station spatiale", i: "🛰️", r: ["Commandant", "Ingénieur", "Astronaute en sortie", "Biologiste", "Touriste milliardaire", "Médecin de bord", "Pilote"] },
    { l: "Sous-marin", i: "🚢", r: ["Capitaine", "Opérateur sonar", "Cuisinier", "Mécanicien", "Matelot", "Radio", "Plongeur"] },
    { l: "Hôpital", i: "🏥", r: ["Chirurgien", "Infirmière", "Patient", "Visiteur", "Concierge", "Ambulancier", "Interne"] },
    { l: "Avion", i: "✈️", r: ["Pilote", "Agent de bord", "Passager en classe affaires", "Passager qui a peur", "Bébé qui pleure", "Mécanicien", "Douanier"] },
    { l: "Plage", i: "🏖️", r: ["Sauveteur", "Vendeur de crème glacée", "Surfeur", "Touriste brûlé", "Enfant qui fait un château", "Photographe", "Pêcheur"] },
    { l: "Casino", i: "🎰", r: ["Croupier", "Joueur ruiné", "Gagnant chanceux", "Agent de sécurité", "Barman", "Directeur", "Tricheur"] },
    { l: "École secondaire", i: "🏫", r: ["Prof de maths", "Élève en retenue", "Directrice", "Concierge", "Surveillant", "Élève nouveau", "Prof d’éducation physique"] },
    { l: "Restaurant", i: "🍽️", r: ["Chef", "Serveur", "Plongeur", "Client difficile", "Critique gastronomique", "Couple en rendez-vous", "Hôtesse"] },
    { l: "Aréna de hockey", i: "🏒", r: ["Gardien de but", "Arbitre", "Chauffeur de surfaceuse", "Parent hystérique", "Vendeur de hot-dogs", "Commentateur", "Mascotte"] },
    { l: "Cinéma", i: "🎬", r: ["Projectionniste", "Vendeur de popcorn", "Couple qui s’embrasse", "Spectateur qui parle", "Critique de films", "Placier", "Enfant qui a peur"] },
    { l: "Bateau de croisière", i: "🛳️", r: ["Capitaine", "Animateur", "Passager malade", "Serveur", "Musicien", "Couple en voyage de noces", "Mécanicien"] },
    { l: "Base militaire", i: "🎖️", r: ["Général", "Recrue", "Sentinelle", "Cuisinier", "Médecin", "Espion capturé", "Pilote d’hélicoptère"] },
    { l: "Cirque", i: "🎪", r: ["Clown", "Dompteur", "Acrobate", "Jongleur", "Spectateur", "Magicien", "Vendeur de barbe à papa"] },
    { l: "Banque", i: "🏦", r: ["Caissière", "Directeur", "Client", "Gardien", "Braqueur", "Conseiller financier", "Livreur de fonds"] },
    { l: "Station de ski", i: "⛷️", r: ["Moniteur", "Patrouilleur", "Planchiste", "Débutant qui tombe", "Opérateur du télésiège", "Serveur au chalet", "Photographe"] },
    { l: "Camping", i: "🏕️", r: ["Moniteur", "Campeur perdu", "Garde-parc", "Ours curieux", "Famille en roulotte", "Pêcheur", "Guitariste au feu de camp"] },
    { l: "Mariage", i: "💒", r: ["Mariée", "Marié", "Officiant", "Photographe", "Beau-père", "DJ", "Invité ivre"] },
    { l: "Laboratoire secret", i: "🧪", r: ["Savant fou", "Assistant", "Cobaye", "Agent de sécurité", "Inspecteur", "Concierge", "Robot"] },
    { l: "Gym", i: "🏋️", r: ["Entraîneur", "Culturiste", "Débutant", "Réceptionniste", "Personne sur le tapis roulant", "Prof de yoga", "Concierge"] },
    { l: "Bibliothèque", i: "📚", r: ["Bibliothécaire", "Étudiant", "Retraité", "Enfant", "Auteur en séance de dédicace", "Lecteur qui dort", "Concierge"] },
    { l: "Zoo", i: "🦁", r: ["Gardien", "Vétérinaire", "Enfant", "Photographe", "Vendeur de souvenirs", "Guide", "Singe évadé"] },
    { l: "Train de nuit", i: "🚂", r: ["Conducteur", "Contrôleur", "Passager endormi", "Détective", "Serveur au wagon-restaurant", "Touriste", "Voleur de bagages"] },
    { l: "Studio de télé", i: "📺", r: ["Animateur", "Caméraman", "Invité célèbre", "Maquilleuse", "Réalisateur", "Public", "Météorologue"] },
    { l: "Pirates en mer", i: "🏴‍☠️", r: ["Capitaine", "Vigie", "Cuisinier", "Prisonnier", "Perroquet", "Canonnier", "Mousse"] },
    { l: "Château médiéval", i: "🏰", r: ["Roi", "Reine", "Chevalier", "Bouffon", "Garde", "Cuisinier", "Prisonnier du donjon"] },
    { l: "Spa", i: "💆", r: ["Massothérapeute", "Client stressé", "Réceptionniste", "Esthéticienne", "Couple", "Personne au sauna", "Concierge"] },
    { l: "Commissariat de police", i: "🚓", r: ["Détective", "Suspect", "Policier", "Avocat", "Témoin", "Chef de police", "Journaliste"] },
    { l: "Concert rock", i: "🎸", r: ["Chanteur", "Batteur", "Fan au premier rang", "Agent de sécurité", "Technicien de son", "Vendeur de t-shirts", "Gérant"] },
    { l: "Ferme", i: "🚜", r: ["Fermier", "Vétérinaire", "Vache", "Enfant en visite", "Vendeur de tracteurs", "Épouvantail", "Cueilleur de pommes"] },
    { l: "Épicerie", i: "🛒", r: ["Caissière", "Emballeur", "Gérant", "Client pressé", "Boucher", "Personne qui fait goûter des échantillons", "Livreur"] },
    { l: "Planète rouge", i: "🔴", r: ["Colon", "Botaniste", "Géologue", "Pilote de rover", "Médecin", "Commandant", "Extraterrestre caché"] },
    { l: "Parc d’attractions", i: "🎢", r: ["Opérateur de manège", "Mascotte", "Enfant perdu", "Vendeur de barbe à papa", "Ado en sortie", "Parent épuisé", "Photographe"] },
    { l: "Salon de coiffure", i: "💇", r: ["Coiffeuse", "Client", "Apprentie", "Propriétaire", "Personne qui attend", "Coloriste", "Livreur"] },
    { l: "Bureau", i: "💼", r: ["Patron", "Stagiaire", "Comptable", "Réceptionniste", "Informaticien", "Employé qui dort", "Livreur de café"] },
    { l: "Aéroport", i: "🛫", r: ["Contrôleur aérien", "Douanier", "Voyageur en retard", "Pilote", "Agent de bord", "Bagagiste", "Chien renifleur"] },
    { l: "Gare de train", i: "🚉", r: ["Chef de gare", "Voyageur pressé", "Musicien de rue", "Contrôleur", "Vendeur de journaux", "Touriste perdu", "Nettoyeur"] },
    { l: "Métro", i: "🚇", r: ["Conducteur", "Passager endormi", "Musicien", "Agent de sécurité", "Étudiant", "Touriste", "Vendeur ambulant"] },
    { l: "Autobus scolaire", i: "🚌", r: ["Chauffeur", "Élève bruyant", "Élève qui dort", "Surveillante", "Brigadier", "Élève malade", "Nouveau"] },
    { l: "Taxi", i: "🚕", r: ["Chauffeur", "Client pressé", "Touriste", "Fêtard", "Femme enceinte", "Livreur", "Policier"] },
    { l: "Station-service", i: "⛽", r: ["Pompiste", "Caissier", "Camionneur", "Voyageur perdu", "Mécanicien", "Livreur", "Motard"] },
    { l: "Garage de mécanique", i: "🔧", r: ["Mécanicien", "Client inquiet", "Apprenti", "Propriétaire", "Vendeur de pneus", "Remorqueur", "Comptable"] },
    { l: "Lave-auto", i: "🧽", r: ["Employé", "Client", "Propriétaire", "Enfant dans l’auto", "Livreur", "Chien dans l’auto", "Gérant"] },
    { l: "Stationnement souterrain", i: "🅿️", r: ["Gardien", "Conducteur perdu", "Voleur d’auto", "Livreur", "Agent de stationnement", "Joggeur", "Concierge"] },
    { l: "Phare", i: "🗼", r: ["Gardien de phare", "Pêcheur", "Touriste", "Photographe", "Marin naufragé", "Peintre", "Garde côtier"] },
    { l: "Port de pêche", i: "🎣", r: ["Pêcheur", "Capitaine", "Poissonnier", "Touriste", "Mouette", "Mécanicien de bateau", "Inspecteur"] },
    { l: "Quai de croisière", i: "⚓", r: ["Débardeur", "Douanier", "Touriste", "Guide", "Capitaine", "Vendeur de souvenirs", "Agent de sécurité"] },
    { l: "Île déserte", i: "🏝️", r: ["Naufragé", "Pirate", "Pilote d’avion écrasé", "Singe", "Aventurier", "Chercheur", "Équipe de télé-réalité"] },
    { l: "Jungle", i: "🌴", r: ["Explorateur", "Guide", "Biologiste", "Photographe", "Chasseur de trésor", "Singe", "Touriste perdu"] },
    { l: "Désert", i: "🏜️", r: ["Nomade", "Archéologue", "Pilote de rallye", "Touriste", "Chameau", "Guide", "Aventurier assoiffé"] },
    { l: "Pyramide ancienne", i: "🔺", r: ["Archéologue", "Guide", "Touriste", "Pilleur de tombe", "Pharaon momifié", "Photographe", "Garde"] },
    { l: "Volcan", i: "🌋", r: ["Volcanologue", "Touriste", "Guide", "Photographe", "Pilote d’hélicoptère", "Géologue", "Journaliste"] },
    { l: "Grotte", i: "🦇", r: ["Spéléologue", "Guide", "Chauve-souris", "Touriste", "Géologue", "Ermite", "Chercheur de trésor"] },
    { l: "Mine de diamants", i: "💎", r: ["Mineur", "Contremaître", "Géologue", "Ingénieur", "Agent de sécurité", "Inspecteur", "Voleur"] },
    { l: "Base au pôle Nord", i: "🧊", r: ["Scientifique", "Cuisinier", "Pilote", "Météorologue", "Ours polaire", "Médecin", "Photographe"] },
    { l: "Igloo", i: "⛄", r: ["Chasseur", "Enfant", "Aîné", "Touriste", "Chien de traîneau", "Guide", "Photographe"] },
    { l: "Forêt enchantée", i: "🌲", r: ["Fée", "Bûcheron", "Elfe", "Sorcière", "Enfant perdu", "Loup", "Chasseur"] },
    { l: "Chalet au bord du lac", i: "🛶", r: ["Propriétaire", "Invité", "Pêcheur", "Enfant", "Voisin", "Chien", "Grand-mère"] },
    { l: "Festival de musique", i: "🎶", r: ["Chanteur", "Festivalier", "Technicien", "Bénévole", "Vendeur de bière", "Agent de sécurité", "Photographe"] },
    { l: "Patinoire extérieure", i: "⛸️", r: ["Patineur débutant", "Joueur de hockey", "Préposé à la glace", "Parent", "Enfant", "Couple", "Vendeur de chocolat chaud"] },
    { l: "Glissades d’hiver", i: "🛷", r: ["Enfant", "Parent", "Préposé", "Ado", "Photographe", "Grand-père", "Moniteur"] },
    { l: "Piscine municipale", i: "🏊", r: ["Sauveteur", "Nageur", "Enfant", "Parent", "Moniteur", "Ado qui plonge", "Concierge"] },
    { l: "Parc aquatique", i: "💦", r: ["Sauveteur", "Enfant", "Parent", "Ado", "Vendeur de crème glacée", "Gérant", "Touriste"] },
    { l: "Terrain de golf", i: "⛳", r: ["Golfeur", "Caddie", "Pro du club", "Jardinier", "Serveur", "Débutant", "Commentateur"] },
    { l: "Terrain de baseball", i: "⚾", r: ["Lanceur", "Frappeur", "Arbitre", "Entraîneur", "Vendeur de hot-dogs", "Fan", "Mascotte"] },
    { l: "Stade de football", i: "🏈", r: ["Quart-arrière", "Entraîneur", "Arbitre", "Meneuse de claque", "Fan", "Commentateur", "Soigneur"] },
    { l: "Ring de boxe", i: "🥊", r: ["Boxeur", "Arbitre", "Entraîneur", "Annonceur", "Fan", "Médecin", "Promoteur"] },
    { l: "Course automobile", i: "🏎️", r: ["Pilote", "Mécanicien", "Commentateur", "Fan", "Signaleur", "Directeur d’écurie", "Photographe"] },
    { l: "Piste de course de chevaux", i: "🐎", r: ["Jockey", "Parieur", "Entraîneur", "Vétérinaire", "Commentateur", "Propriétaire", "Palefrenier"] },
    { l: "Salle de quilles", i: "🎳", r: ["Joueur", "Employé", "Enfant", "Équipe de ligue", "Serveur", "Mécanicien", "Grand-mère championne"] },
    { l: "Salle d’arcade", i: "🕹️", r: ["Joueur", "Employé", "Enfant", "Ado", "Technicien", "Propriétaire", "Champion"] },
    { l: "Parc de trampolines", i: "🤸", r: ["Moniteur", "Enfant", "Parent", "Ado", "Réceptionniste", "Secouriste", "Gérant"] },
    { l: "Mur d’escalade", i: "🧗", r: ["Grimpeur", "Moniteur", "Débutant", "Assureur", "Réceptionniste", "Enfant", "Photographe"] },
    { l: "Salle de danse", i: "💃", r: ["Professeur", "Danseur", "Débutant", "Pianiste", "Parent", "Couple", "Concierge"] },
    { l: "Karaoké", i: "🎤", r: ["Chanteur faux", "Animateur", "Serveur", "Groupe d’amis", "Barman", "Timide", "Star d’un soir"] },
    { l: "Discothèque", i: "🪩", r: ["DJ", "Danseur", "Videur", "Barman", "Fêtard", "Personne fatiguée", "Gérant"] },
    { l: "Bar sportif", i: "🍺", r: ["Barman", "Serveuse", "Fan de hockey", "Client régulier", "Cuisinier", "Arbitre au repos", "Touriste"] },
    { l: "Café", i: "☕", r: ["Barista", "Étudiant", "Écrivain", "Client pressé", "Propriétaire", "Couple", "Livreur"] },
    { l: "Boulangerie", i: "🥖", r: ["Boulanger", "Caissière", "Client", "Apprenti", "Livreur", "Pâtissier", "Enfant"] },
    { l: "Pizzeria", i: "🍕", r: ["Pizzaiolo", "Livreur", "Client", "Serveur", "Propriétaire", "Plongeur", "Critique"] },
    { l: "Restaurant de sushis", i: "🍣", r: ["Chef sushi", "Serveur", "Client", "Couple", "Plongeur", "Livreur", "Critique"] },
    { l: "Restaurant de bord de route", i: "🍟", r: ["Cuisinier", "Caissière", "Camionneur", "Famille", "Ado", "Propriétaire", "Livreur"] },
    { l: "Camion de rue", i: "🚚", r: ["Cuisinier", "Client", "Caissier", "Inspecteur", "Touriste", "Propriétaire", "Musicien"] },
    { l: "Buffet chinois", i: "🥢", r: ["Serveur", "Cuisinier", "Client affamé", "Famille", "Propriétaire", "Plongeur", "Enfant"] },
    { l: "Fromagerie", i: "🧀", r: ["Fromager", "Client", "Touriste", "Livreur", "Producteur laitier", "Caissière", "Gourmet"] },
    { l: "Vignoble", i: "🍇", r: ["Vigneron", "Sommelier", "Touriste", "Cueilleur", "Guide", "Photographe", "Critique"] },
    { l: "Brasserie artisanale", i: "🍻", r: ["Brasseur", "Serveur", "Client", "Propriétaire", "Touriste", "Livreur", "Critique"] },
    { l: "Marché public", i: "🥕", r: ["Maraîcher", "Client", "Boucher", "Fleuriste", "Musicien", "Touriste", "Inspecteur"] },
    { l: "Centre commercial", i: "🛍️", r: ["Vendeur", "Agent de sécurité", "Ado", "Mère pressée", "Père Noël", "Concierge", "Gérant"] },
    { l: "Magasin de jouets", i: "🧸", r: ["Vendeur", "Enfant", "Parent", "Gérant", "Livreur", "Collectionneur", "Démonstrateur"] },
    { l: "Animalerie", i: "🐠", r: ["Vendeur", "Client", "Toiletteur", "Vétérinaire", "Enfant", "Livreur", "Perroquet bavard"] },
    { l: "Quincaillerie", i: "🔨", r: ["Commis", "Bricoleur", "Entrepreneur", "Caissier", "Gérant", "Client perdu", "Livreur"] },
    { l: "Magasin de meubles", i: "🛋️", r: ["Vendeur", "Couple", "Livreur", "Gérant", "Designer", "Enfant", "Monteur"] },
    { l: "Fleuriste", i: "💐", r: ["Fleuriste", "Client amoureux", "Livreur", "Mariée", "Propriétaire", "Apprenti", "Jardinier"] },
    { l: "Bijouterie", i: "💍", r: ["Bijoutier", "Client", "Agent de sécurité", "Voleur", "Couple", "Livreur", "Gérant"] },
    { l: "Pharmacie", i: "💊", r: ["Pharmacien", "Technicienne", "Client malade", "Caissière", "Livreur", "Médecin", "Grand-mère"] },
    { l: "Clinique vétérinaire", i: "🐕", r: ["Vétérinaire", "Technicienne", "Propriétaire inquiet", "Chat", "Chien", "Réceptionniste", "Stagiaire"] },
    { l: "Cabinet de dentiste", i: "🦷", r: ["Dentiste", "Hygiéniste", "Patient qui a peur", "Réceptionniste", "Enfant", "Assistant", "Livreur"] },
    { l: "Salle d’urgence", i: "🚑", r: ["Urgentologue", "Infirmière", "Patient", "Ambulancier", "Agent de sécurité", "Proche inquiet", "Concierge"] },
    { l: "Maternité", i: "👶", r: ["Sage-femme", "Future maman", "Futur papa", "Médecin", "Infirmière", "Grand-parent", "Bébé"] },
    { l: "Maison de retraite", i: "👵", r: ["Préposée", "Résident", "Visiteur", "Infirmière", "Animateur", "Cuisinier", "Directrice"] },
    { l: "Garderie", i: "🧃", r: ["Éducatrice", "Enfant", "Parent", "Cuisinière", "Directrice", "Stagiaire", "Livreur"] },
    { l: "Université", i: "🎓", r: ["Professeur", "Étudiant", "Doyen", "Chercheur", "Concierge", "Bibliothécaire", "Étudiant étranger"] },
    { l: "Salle d’examen", i: "📝", r: ["Surveillant", "Étudiant stressé", "Tricheur", "Professeur", "Retardataire", "Concierge", "Directeur"] },
    { l: "Bureau de poste", i: "📮", r: ["Commis", "Facteur", "Client", "Gérant", "Livreur", "Collectionneur de timbres", "Chien"] },
    { l: "Hôtel de ville", i: "🏛️", r: ["Maire", "Conseiller", "Citoyen fâché", "Journaliste", "Secrétaire", "Gardien", "Photographe"] },
    { l: "Palais de justice", i: "⚖️", r: ["Juge", "Avocat", "Accusé", "Témoin", "Juré", "Greffier", "Journaliste"] },
    { l: "Prison", i: "🔒", r: ["Gardien", "Prisonnier", "Directeur", "Avocat", "Visiteur", "Cuisinier", "Évadé"] },
    { l: "Caserne de pompiers", i: "🚒", r: ["Pompier", "Capitaine", "Recrue", "Chien dalmatien", "Mécanicien", "Cuisinier", "Visiteur"] },
    { l: "Ambassade", i: "🏳️", r: ["Ambassadeur", "Diplomate", "Garde", "Traducteur", "Touriste perdu", "Espion", "Secrétaire"] },
    { l: "Musée", i: "🖼️", r: ["Guide", "Gardien", "Touriste", "Conservateur", "Voleur d’œuvre", "Étudiant en art", "Restaurateur"] },
    { l: "Galerie d’art", i: "🎨", r: ["Artiste", "Galeriste", "Collectionneur", "Critique", "Visiteur", "Serveur", "Photographe"] },
    { l: "Théâtre", i: "🎭", r: ["Comédien", "Metteur en scène", "Souffleur", "Spectateur", "Placier", "Technicien", "Costumière"] },
    { l: "Opéra", i: "🎼", r: ["Soprano", "Chef d’orchestre", "Spectateur", "Machiniste", "Violoniste", "Critique", "Placier"] },
    { l: "Studio d’enregistrement", i: "🎧", r: ["Chanteur", "Ingénieur du son", "Producteur", "Batteur", "Choriste", "Agent", "Livreur de pizza"] },
    { l: "Plateau de tournage", i: "🎥", r: ["Réalisateur", "Acteur", "Cascadeur", "Maquilleuse", "Caméraman", "Figurant", "Scripte"] },
    { l: "Tapis rouge", i: "🌟", r: ["Vedette", "Photographe", "Journaliste", "Fan", "Garde du corps", "Styliste", "Animateur"] },
    { l: "Radio", i: "📻", r: ["Animateur", "Technicien", "Invité", "Auditeur au téléphone", "Réalisateur", "Stagiaire", "Chroniqueur"] },
    { l: "Salle de rédaction", i: "📰", r: ["Rédacteur en chef", "Journaliste", "Photographe", "Stagiaire", "Correcteur", "Pigiste", "Concierge"] },
    { l: "Agence de publicité", i: "📢", r: ["Directeur créatif", "Graphiste", "Client", "Stagiaire", "Rédacteur", "Comptable", "Réceptionniste"] },
    { l: "Startup techno", i: "💻", r: ["Fondateur", "Programmeur", "Designer", "Investisseur", "Stagiaire", "Testeur", "Chien du bureau"] },
    { l: "Centre d’appels", i: "☎️", r: ["Agent", "Superviseur", "Client fâché", "Formateur", "Technicien", "Concierge", "Nouvel employé"] },
    { l: "Usine", i: "🏭", r: ["Ouvrier", "Contremaître", "Ingénieur", "Inspecteur", "Robot", "Livreur", "Concierge"] },
    { l: "Chantier de construction", i: "🏗️", r: ["Grutier", "Ouvrier", "Contremaître", "Ingénieur", "Inspecteur", "Livreur", "Signaleur"] },
    { l: "Entrepôt", i: "📦", r: ["Cariste", "Gérant", "Livreur", "Inspecteur", "Chat de l’entrepôt", "Comptable", "Agent de sécurité"] },
    { l: "Centrale nucléaire", i: "☢️", r: ["Ingénieur", "Technicien", "Inspecteur", "Agent de sécurité", "Directeur", "Stagiaire", "Visiteur"] },
    { l: "Barrage hydroélectrique", i: "💧", r: ["Ingénieur", "Technicien", "Guide", "Touriste", "Inspecteur", "Plongeur", "Électricien"] },
    { l: "Plateforme pétrolière", i: "🛢️", r: ["Foreur", "Ingénieur", "Cuisinier", "Pilote d’hélicoptère", "Médecin", "Plongeur", "Chef de plateforme"] },
    { l: "Observatoire", i: "🔭", r: ["Astronome", "Technicien", "Visiteur", "Étudiant", "Photographe", "Guide", "Gardien de nuit"] },
    { l: "Centre de contrôle spatial", i: "🖥️", r: ["Directeur de vol", "Ingénieur", "Médecin de vol", "Journaliste", "Météorologue", "Stagiaire", "Astronaute en réserve"] },
    { l: "Navette spatiale", i: "🚀", r: ["Commandant", "Pilote", "Ingénieur", "Scientifique", "Touriste spatial", "Médecin", "Robot"] },
    { l: "Base lunaire", i: "🌕", r: ["Commandant", "Géologue", "Botaniste", "Ingénieur", "Médecin", "Pilote", "Visiteur"] },
    { l: "Vaisseau extraterrestre", i: "👽", r: ["Chef extraterrestre", "Humain enlevé", "Pilote", "Scientifique alien", "Robot", "Animal cosmique", "Traducteur"] },
    { l: "Station orbitale de ravitaillement", i: "⛽", r: ["Mécanicien", "Pilote de cargo", "Contrôleur", "Marchand", "Contrebandier", "Douanier", "Cuisinier"] },
    { l: "Prison spatiale", i: "🪐", r: ["Gardien", "Prisonnier", "Directeur", "Médecin", "Robot de sécurité", "Évadé", "Avocat"] },
    { l: "Astéroïde minier", i: "☄️", r: ["Mineur", "Ingénieur", "Pilote", "Contremaître", "Médecin", "Robot", "Géologue"] },
    { l: "Laboratoire de clonage", i: "🧬", r: ["Scientifique", "Clone", "Assistant", "Inspecteur", "Agent de sécurité", "Investisseur", "Concierge"] },
    { l: "Château hanté", i: "👻", r: ["Fantôme", "Chasseur de fantômes", "Propriétaire", "Visiteur", "Majordome", "Médium", "Chat noir"] },
    { l: "Cimetière", i: "🪦", r: ["Fossoyeur", "Visiteur", "Prêtre", "Fantôme", "Jardinier", "Historien", "Chat noir"] },
    { l: "Maison hantée de fête foraine", i: "🎃", r: ["Comédien déguisé", "Visiteur peureux", "Ado", "Gérant", "Technicien", "Couple", "Enfant"] },
    { l: "Église", i: "⛪", r: ["Prêtre", "Fidèle", "Organiste", "Bedeau", "Choriste", "Touriste", "Couple qui se marie"] },
    { l: "Monastère", i: "🙏", r: ["Moine", "Abbé", "Visiteur", "Cuisinier", "Jardinier", "Novice", "Touriste"] },
    { l: "Temple ancien", i: "⛩️", r: ["Moine", "Touriste", "Guide", "Photographe", "Jardinier", "Fidèle", "Vendeur de porte-bonheur"] },
    { l: "Palais royal", i: "👑", r: ["Roi", "Reine", "Prince", "Majordome", "Garde", "Cuisinier", "Touriste"] },
    { l: "Arène de gladiateurs", i: "🏟️", r: ["Gladiateur", "Empereur", "Spectateur", "Lion", "Vendeur", "Garde", "Touriste moderne"] },
    { l: "Village viking", i: "🪓", r: ["Chef viking", "Guerrier", "Forgeron", "Marchand", "Prisonnier", "Barde", "Enfant"] },
    { l: "Saloon de cowboys", i: "🤠", r: ["Shérif", "Barman", "Cowboy", "Joueur de poker", "Pianiste", "Bandit", "Chercheur d’or"] },
    { l: "Bateau pirate fantôme", i: "☠️", r: ["Capitaine fantôme", "Matelot squelette", "Prisonnier", "Perroquet", "Sirène", "Chasseur de trésor", "Mousse"] },
    { l: "Pôle Sud", i: "🐧", r: ["Scientifique", "Pingouin", "Explorateur", "Cuisinier", "Pilote", "Photographe", "Médecin"] },
    { l: "Safari", i: "🦒", r: ["Guide", "Touriste", "Photographe", "Garde-chasse", "Braconnier", "Vétérinaire", "Chauffeur"] },
    { l: "Aquarium", i: "🐋", r: ["Biologiste marin", "Plongeur", "Guide", "Enfant", "Photographe", "Concierge", "Vendeur de souvenirs"] },
    { l: "Jardin botanique", i: "🌺", r: ["Jardinier", "Botaniste", "Visiteur", "Photographe", "Guide", "Couple", "Enfant"] },
    { l: "Parc national", i: "🏞️", r: ["Garde-parc", "Randonneur", "Campeur", "Photographe", "Ours", "Guide", "Biologiste"] },
    { l: "Sommet de montagne", i: "🏔️", r: ["Alpiniste", "Sherpa", "Photographe", "Médecin", "Pilote d’hélicoptère", "Journaliste", "Guide"] },
    { l: "Montgolfière", i: "🎈", r: ["Pilote", "Passager", "Photographe", "Couple", "Météorologue", "Enfant", "Assistant au sol"] },
    { l: "Saut en parachute", i: "🪂", r: ["Moniteur", "Débutant terrifié", "Pilote", "Photographe", "Parachutiste expert", "Plieur", "Ami qui filme"] },
    { l: "Course de rallye", i: "🚙", r: ["Pilote", "Copilote", "Mécanicien", "Commentateur", "Spectateur", "Photographe", "Médecin"] },
    { l: "Salle de jeux d’évasion", i: "🔐", r: ["Animateur", "Joueur", "Chef d’équipe", "Nouveau joueur", "Technicien", "Propriétaire", "Groupe d’amis"] },
    { l: "Vente de garage", i: "🏷️", r: ["Vendeur", "Client négociateur", "Voisin", "Enfant", "Collectionneur", "Chien", "Brocanteur"] },
    { l: "Déménagement", i: "🚛", r: ["Déménageur", "Propriétaire", "Ami qui aide", "Voisin", "Chat stressé", "Livreur", "Concierge"] },
    { l: "Fête d’enfants", i: "🎂", r: ["Parent", "Enfant fêté", "Clown", "Magicien", "Grand-mère", "Invité", "Animateur"] },
    { l: "Réveillon de Noël", i: "🎄", r: ["Grand-mère", "Oncle bavard", "Enfant", "Père Noël", "Cuisinier", "Invité surprise", "Ado sur son téléphone"] },
    { l: "Party de bureau", i: "🥂", r: ["Patron", "Employé", "Stagiaire", "DJ", "Serveur", "Comptable", "Employé ivre"] },
    { l: "Enterrement de vie de garçon", i: "🎉", r: ["Futur marié", "Meilleur ami", "Témoin", "Barman", "Danseuse", "Chauffeur de limousine", "Ami qui s’endort"] },
    { l: "Bal de finissants", i: "🕺", r: ["Finissant", "Cavalière", "Enseignant", "DJ", "Photographe", "Parent", "Couronné roi du bal"] },
    { l: "Camp de vacances", i: "⛺", r: ["Moniteur", "Campeur", "Cuisinier", "Directeur", "Infirmière", "Nouveau campeur", "Sauveteur"] },
    { l: "Retraite fermée", i: "🧘", r: ["Professeur de yoga", "Participant stressé", "Cuisinier", "Organisateur", "Moine", "Masseur", "Touriste"] },
    { l: "Salon de l’auto", i: "🚘", r: ["Vendeur", "Visiteur", "Mannequin", "Mécanicien", "Journaliste", "Collectionneur", "Agent de sécurité"] },
    { l: "Exposition universelle", i: "🌍", r: ["Visiteur", "Guide", "Inventeur", "Exposant", "Journaliste", "Agent de sécurité", "Diplomate"] },
    { l: "Convention de bandes dessinées", i: "🦸", r: ["Dessinateur", "Fan costumé", "Vendeur", "Organisateur", "Vedette invitée", "Photographe", "Agent de sécurité"] },
    { l: "Tournoi de jeux vidéo", i: "🎮", r: ["Joueur professionnel", "Commentateur", "Fan", "Arbitre", "Technicien", "Entraîneur", "Organisateur"] },
    { l: "Salon funéraire", i: "🕯️", r: ["Directeur funéraire", "Famille", "Ami", "Prêtre", "Fleuriste", "Cousin éloigné", "Porteur"] },
    { l: "Cour d’école", i: "🛝", r: ["Élève", "Surveillante", "Directeur", "Brute", "Enfant timide", "Concierge", "Parent"] },
    { l: "Ascenseur en panne", i: "🛗", r: ["Technicien", "Passager claustrophobe", "Concierge", "Livreur", "Femme d’affaires", "Enfant", "Pompier"] },
    { l: "Embouteillage", i: "🚗", r: ["Conducteur pressé", "Policier", "Camionneur", "Cycliste", "Vendeur de fleurs", "Ambulancier", "Touriste"] }
];
// lieux génériques : chaque famille de lieux partage une icône et des rôles
const IMP_FAMILLES = {
    com: ["🛍️", ["Vendeur", "Caissier", "Client indécis", "Gérant", "Livreur", "Client pressé", "Agent de sécurité"], ["Agence immobilière", "Bijouterie de luxe", "Boucherie", "Boutique d’aéroport", "Boutique éphémère", "Boutique ésotérique", "Boutique hors taxes", "Comptoir de prêt sur gages", "Concessionnaire automobile", "Distributrice dans un couloir", "Friperie", "Magasin à un dollar", "Magasin de antiquités", "Magasin de aquariums", "Magasin de cerfs-volants", "Magasin de chaussures", "Magasin de cuisine", "Magasin de électronique", "Magasin de équipement d’escalade", "Magasin de fournitures de bureau", "Magasin de jeux de société", "Magasin de lingerie", "Magasin de modèles réduits", "Magasin d’entrepôt", "Magasin de piscines", "Magasin de produits naturels", "Magasin de télescopes", "Magasin de trains miniatures", "Magasin de uniformes", "Magasin de valises", "Magasin de vêtements", "Nettoyeur à sec", "Pâtisserie", "Poissonnerie", "Salon de bronzage", "Salon de manucure", "Serrurerie", "Supermarché"]],
    resto: ["🍽️", ["Chef", "Serveur", "Client affamé", "Plongeur", "Critique gastronomique", "Couple en rendez-vous", "Livreur"], ["Banquet royal", "Bar à huîtres", "Bar à sushis tournant", "Barbecue géant", "Brasserie", "Brunch du dimanche", "Buffet à volonté", "Cafétéria d’usine", "Comptoir à hot-dogs", "Concours de mangeurs de tartes", "Crêperie", "Cuisine de restaurant en plein rush", "Diner américain", "Friterie", "Pique-nique", "Restaurant brésilien", "Restaurant coréen", "Restaurant de déjeuners", "Restaurant de dim sum", "Restaurant de fondue", "Restaurant de fruits de mer", "Restaurant de gaufres", "Restaurant de raclette", "Restaurant d’hôtel", "Restaurant espagnol", "Restaurant éthiopien", "Restaurant indien", "Restaurant libanais", "Restaurant médiéval", "Restaurant portugais", "Restaurant thaïlandais", "Restaurant tournant", "Restaurant végane", "Restaurant vietnamien", "Soupe populaire", "Stand de beignes", "Taverne", "Traiteur de mariage"]],
    atelier: ["🛠️", ["Artisan", "Apprenti", "Client", "Fournisseur", "Propriétaire", "Visiteur curieux", "Livreur"], ["Atelier d’artiste", "Atelier de chapellerie", "Atelier de costumes de théâtre", "Atelier de couture", "Atelier de décors de cinéma", "Atelier de ébénisterie", "Atelier de forge", "Atelier de gravure", "Atelier de joaillerie", "Atelier de jouets en bois", "Atelier de lutherie", "Atelier de marionnettes", "Atelier de maroquinerie", "Atelier de mécanique de motos", "Atelier de menuiserie", "Atelier de modélisme", "Atelier de mosaïque", "Atelier de peinture", "Atelier de poterie", "Atelier de reliure", "Atelier de réparation de téléphones", "Atelier de réparation de vélos", "Atelier de réparation d’ordinateurs", "Atelier de restauration de meubles", "Atelier de robotique", "Atelier de savonnerie artisanale", "Atelier de sculpture", "Atelier de sérigraphie", "Atelier de soufflage de verre", "Atelier de tapisserie", "Atelier de taxidermie", "Atelier de tissage", "Atelier de vitrail", "Atelier d’impression 3D", "Atelier du forgeron du village", "Cabanon de bricoleur", "Garage de carrosserie", "Laboratoire de photographie argentique"]],
    usine: ["🏭", ["Ouvrier", "Contremaître", "Ingénieur", "Inspecteur", "Livreur", "Directeur", "Stagiaire"], ["Centrale électrique au charbon", "Centrale solaire", "Chaîne de montage", "Cimenterie", "Ferronnerie", "Fonderie", "Imprimerie de journaux", "Laiterie", "Raffinerie", "Scierie", "Sucrerie", "Usine de acier", "Usine de avions", "Usine de ballons", "Usine de boissons gazeuses", "Usine de bonbons", "Usine de céréales", "Usine de chocolat", "Usine de crayons", "Usine de crème glacée", "Usine de croustilles", "Usine de emballages", "Usine de feux d’artifice", "Usine de fromage", "Usine de fusées", "Usine de jouets", "Usine de médicaments", "Usine de meubles", "Usine de panneaux solaires", "Usine de papier", "Usine de pâtes", "Usine de peinture", "Usine de plastique", "Usine de robots", "Usine de traitement des eaux", "Usine de vélos", "Usine de verre", "Usine de vêtements"]],
    musee: ["🏛️", ["Guide", "Gardien", "Touriste", "Conservateur", "Enfant en sortie scolaire", "Photographe", "Voleur"], ["Biennale d’art", "Cabinet de curiosités", "Exposition d’art contemporain", "Exposition de momies", "Galerie de sculptures", "Maison historique", "Musée de cire", "Musée de la magie", "Musée de la médecine", "Musée de la mer", "Musée de la mode", "Musée de la musique", "Musée de la photographie", "Musée de la police", "Musée de la poupée", "Musée de la préhistoire", "Musée de l’automobile", "Musée de l’aviation", "Musée de l’illusion", "Musée des bandes dessinées", "Musée des beaux-arts", "Musée des enfants", "Musée des extraterrestres", "Musée des horreurs", "Musée des insectes", "Musée des inventions", "Musée des pirates", "Musée des pompiers", "Musée des robots", "Musée des transports", "Musée d’histoire", "Musée du cinéma", "Musée du jeu vidéo", "Musée du sport", "Planétarium", "Site archéologique", "Vernissage", "Village historique reconstitué"]],
    ecole: ["🎓", ["Professeur", "Élève", "Directeur", "Élève doué", "Débutant", "Parent", "Concierge"], ["Bureau du directeur", "Casiers de l’école", "Classe d’arts plastiques", "Classe de musique", "Cours de poterie", "Cours de yoga", "Dictée géante", "Échange étudiant", "École de art dramatique", "École de arts martiaux", "École de astronautes", "École de boxe", "École de cirque", "École de coiffure", "École de conduite", "École de espions", "École de gardiens de zoo", "École de langues", "École de mannequins", "École de ninjas", "École de photographie", "École de pilotage", "École de pilotes de course", "École de police", "École de ski", "École de sorciers", "École de super-héros", "École de surf", "Expo-sciences", "Gymnase d’école", "Journée portes ouvertes", "Laboratoire de recherche universitaire", "Pensionnat", "Remise des diplômes", "Salle des professeurs", "Sortie scolaire", "Spectacle de fin d’année", "Toilettes de l’école"]],
    loisir: ["🎯", ["Moniteur", "Participant", "Débutant", "Réceptionniste", "Habitué", "Enfant", "Gérant"], ["Atelier de peinture et vin", "Bar à haches", "Bassin de pêche", "Café de jeux de société", "Chasse au trésor", "Club d’échecs", "Club de modélisme", "Club de photo", "Course à obstacles dans la boue", "Course de drones", "Étang de patinage", "Ferme pédagogique", "Hammam", "Jardin communautaire", "Karting", "Laser tag", "Location de pédalos", "Manège de chevaux de bois", "Module de jeux de restaurant", "Montagnes russes", "Paintball", "Parc à chiens", "Parc d’amusement intérieur", "Planche à pagaie sur un lac", "Promenade en calèche", "Rallye photo", "Randonnée en motoneige", "Salle de billard", "Sauna", "Simulateur de chute libre", "Spa nordique", "Tour d’hélicoptère", "Tyrolienne", "Verger d’autocueillette", "Visite guidée en autobus", "Vol en planeur", "Zoo pour enfants"]],
    sport: ["🏅", ["Athlète", "Entraîneur", "Arbitre", "Spectateur", "Commentateur", "Soigneur", "Mascotte"], ["Ballet aquatique", "Banc des pénalités", "Camp d’entraînement", "Compétition d’haltérophilie", "Concours de bras de fer", "Course de bateaux de vitesse", "Course de lévriers", "Course de montgolfières", "Course de traîneaux à chiens", "Dojo de karaté", "Gala sportif", "Galerie de presse du stade", "Jeux olympiques d’hiver", "Ligue de quilles", "Marathon", "Octogone d’arts martiaux mixtes", "Partie de balle molle", "Partie de hockey de garage", "Patinoire de patinage artistique", "Piscine olympique", "Piste de bobsleigh", "Plongeoir de dix mètres", "Rallye dans le désert", "Régate de voiliers", "Salle d’escrime", "Skatepark", "Stand de tir à l’arc", "Terrain de basketball", "Terrain de cricket", "Terrain de soccer", "Tournoi de badminton", "Tournoi de golf", "Tournoi de ping-pong", "Tremplin de saut à ski", "Triathlon", "Vélodrome", "Vestiaire des joueurs"]],
    nature: ["🌿", ["Randonneur", "Guide", "Photographe", "Biologiste", "Touriste perdu", "Animal sauvage", "Garde forestier"], ["Arbre géant millénaire", "Atoll", "Aurore boréale", "Baie", "Bivouac", "Cabane dans les arbres", "Canyon", "Champ de blé", "Champ de lavande", "Champ de tournesols", "Colline", "Cratère de météorite", "Crique cachée", "Dunes de sable", "Éclipse solaire", "Étang", "Fjord", "Fond de l’océan", "Forêt boréale", "Forêt de bambous", "Fosse abyssale", "Fourmilière géante", "Geyser", "Gouffre", "Lac gelé", "Lagon", "Mangrove", "Nid d’aigle", "Oliveraie", "Plage de galets", "Prairie", "Récif de corail", "Rivière", "Rizière", "Ruche", "Sanctuaire d’oiseaux", "Sentier de randonnée"]],
    maison: ["🏠", ["Parent", "Enfant", "Grand-parent", "Invité", "Chat", "Voisin", "Livreur"], ["Abri antiatomique", "Balcon", "Buanderie", "Cabane de jardin", "Cabane en rondins", "Cabanon", "Chalet de ski", "Chambre des parents", "Colocation", "Cuisine", "Entrée", "Escalier", "Ferme ancestrale", "Garage", "Gazebo", "Hutte", "Igloo de jardin", "Jardin", "Loft", "Maison de campagne", "Maison de retraite pour animaux", "Maison flottante", "Maison intelligente", "Maison mobile", "Manoir", "Niche du chien", "Pièce secrète", "Placard", "Poulailler", "Salle de bain", "Salle de lavage", "Sous-sol", "Terrasse", "Toit de la maison", "Véranda", "Villa", "Yourte"]],
    transport: ["🚆", ["Conducteur", "Passager", "Contrôleur", "Touriste", "Mécanicien", "Passager endormi", "Voleur"], ["Autobus de ville", "Autocar de voyage", "Avion-cargo", "Cabine de pilotage", "Camion à ordures", "Camion de livraison", "Camping-car", "Casse automobile", "Contrôle de sécurité d’aéroport", "Covoiturage", "Dépanneuse", "Escale en pleine nuit", "Funiculaire", "Gare de triage", "Gondole", "Hydravion", "Jet privé", "Locomotive", "Moissonneuse-batteuse", "Monorail", "Passage à niveau", "Piste d’atterrissage", "Poste de douane", "Pousse-pousse", "Quad", "Salon VIP d’aéroport", "Tour de contrôle", "Tracteur", "Train à vapeur", "Train fantôme", "Tramway", "Traversier", "Tuk-tuk", "Tunnel sous la mer", "Voiture de police", "Voiture en panne sur l’autoroute", "Voyage en voiture électrique"]],
    espace: ["🚀", ["Commandant", "Ingénieur", "Pilote", "Scientifique", "Robot", "Médecin", "Extraterrestre"], ["Ambassade extraterrestre", "Anneaux d’une planète", "Arène de combat galactique", "Atelier de réparation de satellites", "Base secrète sur la face cachée de la Lune", "Capsule de cryogénie", "Capsule de sauvetage", "Cargo spatial", "Champ de débris spatiaux", "Cimetière de vaisseaux", "Colonie sous un dôme", "Colonie spatiale", "Combinaison spatiale", "Comète", "Croiseur interstellaire", "École d’astronautes", "Lune d’une planète géante", "Mine de glace sur une comète", "Observatoire lunaire", "Planète désertique", "Planète glacée", "Planète jungle", "Planète océan", "Prison sur un astéroïde", "Rampe de lancement", "Restaurant en orbite", "Satellite espion", "Serre spatiale", "Simulateur d’apesanteur", "Sonde d’exploration", "Station de recherche sur une planète brûlante", "Station météo extraterrestre", "Station-service de l’espace", "Télescope spatial", "Vaisseau de contrebandiers", "Vaisseau génération", "Vaisseau-mère"]],
    fantaisie: ["🐉", ["Héros", "Sorcier", "Garde", "Créature", "Roi", "Paysan", "Voleur"], ["Atelier du Père Noël", "Bal masqué du château", "Bibliothèque magique", "Camp de zombies", "Château de vampire", "Cité des elfes", "Cour du roi", "Crypte", "Donjon de dragon", "École de magie", "Enfer", "Fête des sorcières", "Forêt des fées", "Grotte des pirates", "Guilde des voleurs", "Île au trésor", "Laboratoire de savant fou", "Labyrinthe du minotaure", "Maison de poupée géante", "Maison en pain d’épices", "Manoir mystérieux", "Mine des nains", "Miroir enchanté", "Mont des dieux", "Oubliettes", "Palais des génies", "Pays des bonbons", "Pays des jouets", "Pont du troll", "Purgatoire", "Quartier général de super-héros", "Rêve étrange", "Royaume des glaces", "Royaume des morts", "Royaume sous-marin", "Terrier de lapin magique", "Ville fantôme"]],
    public: ["🏢", ["Employé", "Responsable", "Citoyen", "Agent de sécurité", "Stagiaire", "Visiteur", "Concierge"], ["Ascenseur de bureau", "Banque d’affaires", "Bourse", "Bureau d’assurance", "Bureau de change", "Bureau des passeports", "Cabinet d’avocats", "Centre d’emploi", "Centre de renseignement", "Centre d’urgence 911", "Comptoir vestimentaire", "Conférence de presse", "Conseil d’administration", "Douane portuaire", "Entrevue d’embauche", "Espace de travail partagé", "Firme comptable", "Fourgon blindé", "Machine à café du bureau", "Mairie", "Maison des jeunes", "Notaire", "Open space", "Poste de police de quartier", "Quartier général de l’armée", "Réception d’entreprise", "Salle de crise", "Salle de réunion", "Salle des coffres", "Salle des serveurs", "Salle du conseil municipal", "Service informatique", "Sommet international", "Station météo", "Toit d’un gratte-ciel", "Tour de contrôle du port", "Tribunal des petites créances"]],
    event: ["🎉", ["Organisateur", "Invité", "Animateur", "Photographe", "Serveur", "Invité en retard", "Agent de sécurité"], ["Audition de télé-réalité", "Baptême", "Chasse aux œufs de Pâques", "Concert symphonique", "Concours de sculptures sur glace", "Concours de talents", "Conférence scientifique", "Congrès de dentistes", "Coulisses d’un concert", "Couronnement", "Défilé de carnaval", "Défilé militaire", "Divorce chez l’avocat", "Encan silencieux", "Festival de bière", "Festival de la gastronomie", "Fête de fin d’année", "Gala de bienfaisance", "Lune de miel", "Mariage en plein air", "Mariage royal", "Mariage sur la plage", "Mosh pit", "Pendaison de crémaillère", "Rave dans un entrepôt", "Réveillon du Nouvel An", "Salon de l’habitation", "Salon du livre", "Séance de dédicaces", "Shower de bébé", "Soirée cinéma", "Soirée de jeux", "Soirée pyjama", "Spectacle de magie", "Spectacle de marionnettes", "Spectacle d’humour", "Tournage d’un vidéoclip"]],
    sante: ["🩺", ["Médecin", "Infirmière", "Patient", "Réceptionniste", "Proche inquiet", "Stagiaire", "Concierge"], ["Ambulance en route", "Banque de sang", "Bloc opératoire", "Bureau du psychologue", "Cabinet de pédiatre", "Centre de désintoxication", "Centre de massothérapie", "Centre de recherche sur les virus", "Centre de vaccination", "Chiropraticien", "Clinique de chirurgie esthétique", "Clinique de fertilité", "Clinique de physiothérapie", "Clinique d’optométrie", "Clinique sans rendez-vous", "Collecte de sang", "Hélicoptère médical", "Hôpital de campagne", "Hôpital pour enfants", "Hôpital psychiatrique", "Laboratoire d’analyses", "Laboratoire pharmaceutique", "Morgue", "Pharmacie d’hôpital", "Quarantaine", "Salle d’attente", "Salle de radiologie", "Salle de réveil", "Soins intensifs"]],
    histoire: ["📜", ["Chef", "Guerrier", "Marchand", "Paysan", "Prisonnier", "Espion", "Enfant"], ["Agora grecque", "Atelier d’un inventeur", "Bal costumé d’époque", "Bal de l’époque victorienne", "Base secrète de la guerre froide", "Bateau de croisade", "Bateau de vikings", "Bateau d’explorateur", "Bibliothèque antique", "Bunker de la Seconde Guerre", "Camp de samouraïs", "Camp romain", "Caravane dans le désert", "Caverne préhistorique", "Chantier d’une pyramide", "Débarquement sur la plage", "Diner des années cinquante", "Disco des années soixante-dix", "Expédition polaire", "Festival hippie", "Fort militaire", "Galère antique", "Île de naufragés", "Laboratoire d’alchimiste", "Marché médiéval", "Monastère médiéval", "Palais d’un empereur", "Première mission sur la Lune", "Salle d’arcade des années quatre-vingt", "Siège d’un château", "Temple grec", "Train du Far West", "Tranchée de la Première Guerre", "Usine de la révolution industrielle", "Village amérindien", "Village de pêcheurs ancien", "Village gaulois"]],
    mer: ["🌊", ["Capitaine", "Matelot", "Plongeur", "Pêcheur", "Touriste", "Mécanicien", "Mouette"], ["Base sous-marine", "Bateau à aubes", "Bateau de contrebandiers", "Bateau de sauvetage", "Bateau-mouche", "Bateau-phare", "Bathyscaphe", "Brise-glace", "Cale sèche", "Canot de sauvetage", "Chalutier", "Chantier naval", "Course de voiliers", "Écluse", "Épave de bateau", "Ferme aquacole", "Garde-côte", "Hôtel sous-marin", "Île privée", "Kayak de mer", "Navire de guerre", "Navire de recherche", "Navire fantôme", "Observation des baleines", "Paquebot", "Pêche en haute mer", "Péniche sur un canal", "Phare abandonné", "Plateforme de plongée", "Plongée avec les requins", "Ponton de pêche", "Radeau en pleine mer", "Sous-marin nucléaire", "Station balnéaire", "Terminal de conteneurs", "Voilier", "Yacht de luxe"]],
    ferme: ["🐄", ["Fermier", "Vétérinaire", "Visiteur", "Enfant", "Soigneur", "Livreur", "Animal échappé"], ["Apiculture", "Bergerie", "Champ de maïs", "Champignonnière", "Clinique pour grands animaux", "Concours agricole", "Écurie", "Élevage d’autruches", "Élevage de chiens de traîneau", "Élevage de poulets", "Étable", "Fenaison", "Ferme biologique", "Ferme de lamas", "Ferme équestre", "Ferme laitière", "Ferme urbaine sur un toit", "Foire aux bestiaux", "Grange", "Haras", "Jardin potager collectif", "Kiosque de fruits au bord de la route", "Marché fermier", "Moisson", "Pépinière", "Porcherie", "Ranch", "Récolte des pommes", "Refuge pour chevaux", "Serre de tomates", "Silo à grains", "Tonte des moutons", "Traite des vaches", "Vendanges"]],
    hotel: ["🛏️", ["Réceptionniste", "Client", "Femme de chambre", "Bagagiste", "Gérant", "Touriste", "Cuisinier"], ["Ascenseur d’hôtel", "Auberge de jeunesse", "Bar d’hôtel", "Buanderie d’hôtel", "Bungalow sur l’eau", "Cabane dans les arbres à louer", "Centre de villégiature", "Chalet en location", "Chambre d’hôtel", "Club de vacances", "Cuisine d’hôtel", "Gîte du passant", "Hall d’hôtel", "Hôtel à thème", "Hôtel-boutique", "Hôtel capsule", "Hôtel de casino", "Hôtel de congrès", "Hôtel de glace", "Hôtel de luxe", "Hôtel de montagne", "Hôtel hanté", "Hôtel pour animaux", "Hôtel tout-inclus", "Motel de bord de route", "Palace", "Pension de famille", "Piscine d’hôtel", "Refuge de randonneurs", "Suite présidentielle"]],
    chantier: ["🏗️", ["Ouvrier", "Contremaître", "Ingénieur", "Inspecteur", "Livreur", "Grutier", "Voisin fâché"], ["Asphaltage de rue", "Cabane de chantier", "Carrière de pierre", "Chantier de gratte-ciel", "Chantier de pont", "Chantier de route", "Chantier de tunnel", "Construction de maison", "Démolition d’immeuble", "Déneigement de toit", "Échafaudage", "Égouts", "Forage de puits", "Fosse septique", "Grue de chantier", "Ligne électrique en réparation", "Mine de charbon", "Mine de sel", "Mine d’or", "Peinture d’un pont", "Puits de pétrole", "Rénovation de cuisine", "Station de pompage", "Toiture en réparation", "Tour de télécommunication"]],
    nuit: ["🌙", ["Barman", "Client", "Videur", "DJ", "Serveuse", "Fêtard", "Gérant"], ["After-party", "Bar à cocktails", "Bar à vin", "Bar clandestin", "Bar d’aéroport", "Bar de cinéma", "Bar de motards", "Bar de pêcheurs", "Bar de plage", "Bar de quartier", "Bar laitier", "Bar sur un toit", "Boîte à chansons", "Boîte de nuit souterraine", "Cabaret", "Club de comédie", "Club de jazz", "Club privé", "Fête au chalet", "Fête costumée", "Fête dans un champ", "Fête dans un loft", "Fête de fin de session", "Fête de piscine", "Fête sur un bateau", "Lounge", "Pub irlandais", "Salle de poker", "Salon de cigares"]],
    culte: ["🕍", ["Religieux", "Fidèle", "Visiteur", "Touriste", "Musicien", "Bénévole", "Gardien"], ["Abbaye", "Cathédrale", "Cercle de méditation", "Cérémonie du thé", "Chapelle", "Chorale", "Clocher", "Confessionnal", "Couvent", "Lieu de pèlerinage", "Messe de minuit", "Mosquée", "Pagode", "Presbytère", "Retraite spirituelle", "Sacristie", "Sanctuaire", "Synagogue", "Temple bouddhiste", "Temple hindou"]],
    labo: ["🔬", ["Scientifique", "Assistant", "Stagiaire", "Inspecteur", "Directeur", "Cobaye", "Agent de sécurité"], ["Accélérateur de particules", "Banque de semences", "Bunker de données", "Centre de recherche polaire", "Centre d’essais d’armes", "Centre d’essais de voitures", "Chambre froide", "Laboratoire clandestin", "Laboratoire de botanique", "Laboratoire de chimie", "Laboratoire de cryogénie", "Laboratoire de génétique", "Laboratoire de jouets", "Laboratoire de parfums", "Laboratoire de physique", "Laboratoire de police scientifique", "Laboratoire de robotique", "Laboratoire de saveurs", "Laboratoire de virologie", "Laboratoire d’intelligence artificielle", "Salle blanche", "Soufflerie", "Station de recherche sous-marine", "Station sismique"]]
};
Object.keys(IMP_FAMILLES).forEach(k => { const f = IMP_FAMILLES[k]; f[2].forEach(l => IMP_LIEUX.push({ l: l, i: f[0], r: f[1] })); });
function impNomRole(g, role) { return g && g.espion ? (role === 'impostor' ? "l'Espion" : 'un agent') : (role === 'mrwhite' ? 'le Clandestin' : "l'Infiltré"); }
window.impEspionDevine = function (lieu) {
    if (!lieu) return;
    impUpdate({ 'impostorGame/espionDevine': { lieu: String(lieu).slice(0, 60), at: Date.now() } }).catch(e => console.error(e));
};
window.impEspionGuess = function (lieu) {
    if (!lieu) return;
    impUpdate({ 'impostorGame/guess/word': String(lieu).slice(0, 60), 'impostorGame/guess/sent': true }).catch(e => console.error(e));
};
window.impEspionChoix = function (b) { window.impEspChoisi = b && b.dataset ? b.dataset.l : ''; window.impSig = null; if (window.latestImpData) window.renderImpostorScreen(window.latestImpData); };
window.impEspionBarrer = function (b) {
    const l = b && b.dataset ? b.dataset.l : ''; if (!l) return;
    window.impBarres = window.impBarres || {}; window.impBarres[l] = !window.impBarres[l];
    b.classList.toggle('barre', !!window.impBarres[l]);
};
function impLieuxHtml(g, mode) {
    // mode : 'barrer' (on raye les lieux impossibles), 'choisir' (l'Espion désigne un lieu), sinon simple liste
    const liste = (g.lieux && g.lieux.length ? g.lieux : IMP_LIEUX.map(x => x.l));
    const ic = l => (IMP_LIEUX.find(x => x.l === l) || {}).i || '📍';
    const barres = window.impBarres || {}, choisi = window.impEspChoisi;
    return `<div class="imp-lieux">${liste.map(l => `<button type="button" data-l="${impEsc(l)}" class="imp-lieu${mode === 'barrer' && barres[l] ? ' barre' : ''}${mode === 'choisir' && choisi === l ? ' sel' : ''}"
        ${mode === 'barrer' ? 'onclick="impEspionBarrer(this)"' : mode === 'choisir' ? 'onclick="impEspionChoix(this)"' : 'disabled'}><span>${ic(l)}</span>${impEsc(l)}</button>`).join('')}</div>`;
}
function impEspStyle() {
    if (document.getElementById('imp-esp-style')) return;
    const st = document.createElement('style'); st.id = 'imp-esp-style';
    st.textContent = `.imp-lieux{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:6px;max-width:40rem;margin:0 auto;text-align:left}
.imp-lieu{display:flex;align-items:center;gap:6px;padding:8px 9px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font:600 13px system-ui,sans-serif;cursor:pointer;line-height:1.15}
.imp-lieu:disabled{cursor:default;opacity:.9}.imp-lieu span{font-size:17px}
.imp-lieu.barre{opacity:.35;text-decoration:line-through}.imp-lieu.sel{border-color:#f87171;background:rgba(127,29,29,.45);box-shadow:0 0 12px rgba(248,113,113,.5)}
.imp-carte-lieu{max-width:24rem;margin:0 auto 1rem;padding:1.2rem;border-radius:18px;border:1px solid #334155;background:#0f172a;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.imp-carte-lieu .t{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#94a3b8}
.imp-carte-lieu .v{font-size:30px;font-weight:900;color:#fbbf24;margin:.2rem 0 .6rem}.imp-carte-lieu .r{font-size:20px;font-weight:800;color:#a5f3fc}
.imp-esp-btn{width:100%;max-width:24rem;margin:.5rem auto 0;display:block;padding:.9rem;border-radius:14px;border:0;font:800 15px system-ui,sans-serif;cursor:pointer;color:#fff}
.imp-esp-btn:disabled{opacity:.45;cursor:not-allowed}
.imp-chrono{font:900 40px ui-monospace,monospace;color:#fbbf24;margin:.2rem 0 .6rem}`;
    document.head.appendChild(st);
}

// ---------------------------------------------------------------------
//  LANCEMENT (hôte)
// ---------------------------------------------------------------------
window.startImpostorGame = function() {
    if (!window.isHost) return;

    const names = Object.values(state.players || {}).filter(p => p && p.name && !p.isBot).map(p => p.name);
    if (names.length < 3) {
        if (typeof showToast === 'function') showToast("⚠️ Il faut au moins 3 membres d'équipage pour L'Infiltré !");
        else alert("Il faut au moins 3 membres d'équipage pour L'Infiltré !");
        return;
    }

    // Anti-répétition : l'hôte évite les 200 dernières paires jouées (mémorisées sur son appareil)
    let recentes = [];
    try { recentes = JSON.parse(localStorage.getItem('lmlp-imp-recentes') || '[]'); } catch (e) {}
    const cleP = p => (p.citizen + '|' + p.impostor).toLowerCase();
    const libres = IMPOSTOR_PAIRS.filter(p => recentes.indexOf(cleP(p)) < 0);
    const tirage = libres.length ? libres : IMPOSTOR_PAIRS;
    const pair0 = tirage[Math.floor(Math.random() * tirage.length)];
    const pair = Math.random() < 0.5 ? pair0 : { citizen: pair0.impostor, impostor: pair0.citizen };      // l'Infiltré reçoit l'un ou l'autre mot
    try { localStorage.setItem('lmlp-imp-recentes', JSON.stringify(recentes.concat([cleP(pair0)]).slice(-200))); } catch (e) {}
    const shuffled = impShuffle(names);
    const modeJeu = document.getElementById('setting-impostor-mode')?.value || 'classique';
    const timer0 = Math.max(10, Math.min(90, parseInt(document.getElementById('input-host-timer')?.value, 10) || 30));

    // 🕵️ Variante Espion : un lieu, un rôle chacun, et un Espion qui ne connaît pas le lieu
    if (modeJeu === 'espion') {
        let recL = [];
        try { recL = JSON.parse(localStorage.getItem('lmlp-imp-lieux') || '[]'); } catch (e) {}
        const libresL = IMP_LIEUX.filter(x => recL.indexOf(x.l) < 0);
        const lieu = (libresL.length ? libresL : IMP_LIEUX)[Math.floor(Math.random() * (libresL.length || IMP_LIEUX.length))];
        try { localStorage.setItem('lmlp-imp-lieux', JSON.stringify(recL.concat([lieu.l]).slice(-Math.floor(IMP_LIEUX.length * 0.7)))); } catch (e) {}
        const metiers = impShuffle(lieu.r);
        const rolesE = {};
        rolesE[shuffled[0]] = { role: 'impostor', word: '???' };
        for (let i = 1; i < shuffled.length; i++) rolesE[shuffled[i]] = { role: 'citizen', word: lieu.l, job: metiers[(i - 1) % metiers.length] };
        // 24 lieux possibles montrés à tous, dont le bon
        const autres = impShuffle(IMP_LIEUX.filter(x => x.l !== lieu.l)).slice(0, 23).map(x => x.l);
        const minutes = Math.max(2, Math.min(15, parseInt(document.getElementById('setting-impostor-minutes')?.value, 10) || 6));
        window.mettreAJourSalonFirebase(impRoom(), {
            status: 'IN_GAME', selectedMode: 'impostor',
            'settings/timer': timer0, 'settings/impostorMode': 'espion', 'settings/impostorMinutes': minutes,
            impostorGame: {
                status: 'WORD_REVEAL', espion: true, incognito: false, minutes: minutes,
                pair: { citizen: lieu.l, impostor: '???' }, lieux: impShuffle(autres.concat([lieu.l])),
                roles: rolesE, turnOrder: impShuffle(names), premier: names[Math.floor(Math.random() * names.length)],
                currentTurnIndex: 0, currentRound: 1, maxRounds: 1, roundTimer: timer0, turnStart: 0, startedAt: Date.now()
            }
        });
        return;
    }

    // 🕶️ Mode incognito : l'Infiltré reçoit un mot proche… mais personne ne sait qui l'a, pas même lui
    const incognito = modeJeu === 'incognito';
    const roles = {};
    roles[shuffled[0]] = { role: 'impostor', word: pair.impostor };
    let start = 1;
    if (names.length >= 5 && !incognito) {         // Mr. White à partir de 5 joueurs (pas en incognito : sans mot, il se saurait différent)
        roles[shuffled[1]] = { role: 'mrwhite', word: '???' };
        start = 2;
    }
    for (let i = start; i < shuffled.length; i++) roles[shuffled[i]] = { role: 'citizen', word: pair.citizen };

    const rounds = Math.max(1, Math.min(5, parseInt(document.getElementById('setting-impostor-rounds')?.value, 10) || 2));
    const timer = Math.max(10, Math.min(90, parseInt(document.getElementById('input-host-timer')?.value, 10) || 30));

    window.mettreAJourSalonFirebase(impRoom(), {
        status: 'IN_GAME',
        selectedMode: 'impostor',
        'settings/timer': timer,
        'settings/impostorRounds': rounds,
        'settings/impostorMode': incognito ? 'incognito' : 'classique',
        impostorGame: {
            status: 'WORD_REVEAL',
            incognito: incognito,
            pair: pair,
            roles: roles,
            turnOrder: impShuffle(names),          // ordre de jeu indépendant des rôles
            currentTurnIndex: 0,
            currentRound: 1,
            maxRounds: rounds,
            roundTimer: timer,
            turnStart: 0,
            startedAt: Date.now()
        }
    });
};

// ---------------------------------------------------------------------
//  ACTIONS DES JOUEURS (chacun n'écrit que ses propres données)
// ---------------------------------------------------------------------
window.setImpostorReadyForWriting = function() {
    impUpdate({ [`impostorGame/readyToWriting/${impMe()}`]: true }).catch(e => console.error(e));
};
// Dernière chance de l'Infiltré démasqué : il propose le mot de l'équipage
const IMP_GUESS_SECONDS = 30;
function impMotCle(v) {
    return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^((les|le|la|une|un|des)\s+|l['’]\s*)/, '').replace(/[^a-z0-9]/g, '').replace(/(s|x)$/, '');
}
window.submitImpostorGuess = function() {
    const el = document.getElementById('imp-guess-input');
    const mot = el ? el.value.trim().slice(0, 40) : '';
    if (!mot) { if (el) el.focus(); return; }
    impUpdate({ 'impostorGame/guess/word': mot, 'impostorGame/guess/sent': true }).catch(e => console.error(e));
};
window.setImpostorReadyForVote = function() {
    impUpdate({ [`impostorGame/readyToVote/${impMe()}`]: true }).catch(e => console.error(e));
};
window.setImpostorReadyForMenu = function() {
    impUpdate({ [`impostorGame/readyToMenu/${impMe()}`]: true }).catch(e => console.error(e));
};

window.submitImpostorClue = function(auto) {
    const data = window.latestImpData;
    if (!data || !data.impostorGame || data.impostorGame.status !== 'WRITING') return;
    const g = data.impostorGame;
    const me = impMe();
    const order = impList(g.turnOrder);
    if (order[g.currentTurnIndex || 0] !== me) return;

    const input = document.getElementById('input-impostor-clue');
    let clue = input ? input.value.trim() : '';
    if (!clue) {
        if (auto !== true) { alert("Veuillez écrire un indice valide !"); return; }
        clue = "(Temps écoulé)";
    }
    const round = g.currentRound || 1;
    if (input) input.disabled = true;
    impUpdate({ [`impostorGame/writingData/${round}/${me}`]: clue.slice(0, 40) })
        .catch(e => { if (input) input.disabled = false; console.error(e); });
};

window.submitImpostorVote = function(btn) {
    const target = (btn && btn.dataset) ? btn.dataset.target : btn;
    if (!target) return;
    impUpdate({ [`impostorGame/votes/${impMe()}`]: target }).catch(e => console.error(e));
};

// ---------------------------------------------------------------------
//  HÔTE : fait avancer les phases
// ---------------------------------------------------------------------
function impHostAdvance(data) {
    if (!window.isHost || !data || !data.impostorGame) return;
    const g = data.impostorGame;
    const present = impHumans(data);
    if (!present.length) return;
    const now = Date.now();
    const round = g.currentRound || 1;
    const idx = g.currentTurnIndex || 0;

    const key = `${g.startedAt}:${g.status}:${round}:${idx}`;
    if (window.impLock === key) return;
    const send = (updates) => {
        window.impLock = key;
        impUpdate(updates).catch(e => { window.impLock = null; console.error('Transition Imposteur impossible :', e); });
    };

    if (g.status === 'WORD_REVEAL') {
        const ready = g.readyToWriting || {};
        if (present.every(n => ready[n])) {
            if (g.espion) send({ 'impostorGame/status': 'DISCUSSION', 'impostorGame/questionsFin': now + (g.minutes || 6) * 60000 });
            else send({ 'impostorGame/status': 'WRITING', 'impostorGame/currentRound': 1,
                   'impostorGame/currentTurnIndex': 0, 'impostorGame/turnStart': now });
        }

    } else if (g.status === 'WRITING') {
        const order = impList(g.turnOrder);
        const active = order[idx];
        const clues = (g.writingData && g.writingData[round]) || {};
        const absent = !present.includes(active);
        const timedOut = g.turnStart && (now - g.turnStart) > ((g.roundTimer || 30) + 4) * 1000;

        if (clues[active] || absent || timedOut) {
            const updates = {};
            if (!clues[active] && !absent) updates[`impostorGame/writingData/${round}/${active}`] = "(Temps écoulé)";
            let ni = idx + 1;
            if (ni >= order.length) {
                if (round < (g.maxRounds || 2)) {
                    updates['impostorGame/currentRound'] = round + 1;
                    ni = 0;
                } else {
                    updates['impostorGame/status'] = 'DISCUSSION';
                }
            }
            updates['impostorGame/currentTurnIndex'] = ni;
            updates['impostorGame/turnStart'] = now;
            send(updates);
        }

    } else if (g.status === 'DISCUSSION') {
        const ready = g.readyToVote || {};
        if (g.espion && g.espionDevine && g.espionDevine.lieu) {
            // l'Espion a tenté sa chance pendant les questions
            const espion = Object.keys(g.roles || {}).find(n => g.roles[n].role === 'impostor') || '';
            const lieu = (g.pair && g.pair.citizen) || '', ok = impMotCle(g.espionDevine.lieu) === impMotCle(lieu);
            const msg = ok ? `${espion} était l'Espion et a deviné le lieu (« ${lieu} ») : victoire de l'Espion !`
                : `${espion} était l'Espion et s'est trompé : il a dit « ${g.espionDevine.lieu} », c'était « ${lieu} ». Victoire des agents !`;
            send({ 'impostorGame/status': 'SUMMARY', 'impostorGame/winnerMessage': msg, 'impostorGame/ejecte': { name: espion, role: 'impostor', sauve: ok, devine: true } });
        } else if (present.every(n => ready[n]) || (g.espion && g.questionsFin && now > g.questionsFin)) send({ 'impostorGame/status': 'VOTE' });

    } else if (g.status === 'VOTE') {
        const votes = g.votes || {};
        if (present.every(n => votes[n])) {
            const counts = {};
            present.forEach(n => { counts[votes[n]] = (counts[votes[n]] || 0) + 1; });
            const max = Math.max(...Object.values(counts));
            const top = Object.keys(counts).filter(k => counts[k] === max);
            let msg;
            if (top.length > 1) {
                msg = g.espion ? `Égalité des votes (${top.join(', ')}) : personne n'est arrêté, l'Espion gagne !` : `Égalité des votes (${top.join(', ')}) : le sas reste fermé, l'Infiltré gagne !`;
            } else {
                const r = (g.roles[top[0]] || {}).role;
                msg = g.espion ? (r === 'impostor' ? `Victoire des agents ! ${top[0]} était l'Espion !` : `Victoire de l'Espion ! ${top[0]} était un agent innocent.`)
                    : (r === 'impostor' || r === 'mrwhite')
                    ? `Victoire de l'équipage ! ${top[0]} était ${r === 'mrwhite' ? 'le Clandestin' : "l'Infiltré"} !`
                    : `Victoire de l'Infiltré ! ${top[0]} était un membre d'équipage innocent.`;
            }
            // joueur expulsé par le sas (vide en cas d'égalité) : sert à l'animation d'éjection chez tout le monde
            const ejecte = top.length > 1 ? { name: '', egalite: top.join(', ') } : { name: top[0], role: (g.roles[top[0]] || {}).role || 'citizen' };
            const demasque = top.length === 1 && (ejecte.role === 'impostor' || ejecte.role === 'mrwhite') && present.indexOf(top[0]) >= 0;
            if (demasque) {
                // Dernière chance : l'Infiltré démasqué peut encore gagner en devinant le mot de l'équipage
                send({ 'impostorGame/status': 'GUESS', 'impostorGame/guess': { name: top[0], role: ejecte.role, at: Date.now(), word: '' } });
            } else send({ 'impostorGame/status': 'SUMMARY', 'impostorGame/winnerMessage': msg, 'impostorGame/ejecte': ejecte });
        }

    } else if (g.status === 'GUESS') {
        const q = g.guess || {};
        const fini = !!q.sent || present.indexOf(q.name) < 0 || Date.now() - (q.at || 0) > (IMP_GUESS_SECONDS + 1) * 1000;
        if (fini) {
            const mot = (g.pair && g.pair.citizen) || '';
            const ok = !!q.word && impMotCle(q.word) === impMotCle(mot);
            const qui = impNomRole(g, q.role);
            const msg = g.espion ? (ok ? `${q.name} était l'Espion... mais il a deviné le lieu (« ${mot} ») : il s'échappe et gagne !`
                    : `Victoire des agents ! ${q.name} était l'Espion et n'a pas trouvé le lieu (« ${mot} »)${q.word ? ' : il a dit « ' + q.word + ' »' : ''}.`)
                : ok
                ? `${q.name} était ${qui}... mais il a deviné le mot de l'équipage (« ${mot} ») : il s'échappe et gagne !`
                : `Victoire de l'équipage ! ${q.name} était ${qui} et n'a pas trouvé le mot (« ${mot} »)${q.word ? ' : il a proposé « ' + q.word + ' »' : ''}.`;
            send({ 'impostorGame/status': 'SUMMARY', 'impostorGame/winnerMessage': msg, 'impostorGame/ejecte': { name: q.name, role: q.role, sauve: ok } });
        }

    } else if (g.status === 'SUMMARY') {
        const ready = g.readyToMenu || {};
        if (present.every(n => ready[n])) {
            const updates = { status: 'LOBBY', impostorGame: null, lobbyReturn: null };
            Object.keys(data.players || {}).forEach(k => { updates[`players/${k}/isReady`] = false; });
            send(updates);
        }
    }
}

// Horloge : affichage du temps restant + envoi automatique de l'indice + garde-fous de l'hôte
function impTick() {
    const data = window.latestImpData;
    if (!data || !data.impostorGame || data.status !== 'IN_GAME') {
        clearInterval(window.impostorTimerInterval);
        window.impostorTimerInterval = null;
        return;
    }
    const g = data.impostorGame;
    if (g.status === 'WRITING') {
        const left = Math.max(0, Math.ceil((g.roundTimer || 30) - (Date.now() - window.impLocalTurnStart) / 1000));
        const el = document.getElementById('impostor-timer-display');
        if (el) el.innerText = left + 's';
        const order = impList(g.turnOrder);
        const me = impMe();
        if (left <= 0 && order[g.currentTurnIndex || 0] === me && window.impAutoSentKey !== window.impTurnKey) {
            window.impAutoSentKey = window.impTurnKey;
            window.submitImpostorClue(true);
        }
    }
    if (g.status === 'DISCUSSION' && g.espion && g.questionsFin) {
        const el = document.getElementById('imp-esp-left');
        if (el) { const r = Math.max(0, Math.ceil((g.questionsFin - Date.now()) / 1000)); el.innerText = Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0'); }
    }
    if (g.status === 'GUESS' && g.guess) {
        const el = document.getElementById('imp-guess-left');
        if (el) el.innerText = Math.max(0, Math.ceil(IMP_GUESS_SECONDS - (Date.now() - (g.guess.at || 0)) / 1000)) + ' s';
    }
    if (window.isHost) impHostAdvance(data);
}

// ---------------------------------------------------------------------
//  RAPPEL DU MOT : petit bouton en jeu (on peut oublier son mot en cours de partie)
// ---------------------------------------------------------------------
function impBoutonMot(g, myRole) {
    const ecran = document.getElementById('screen-impostor');
    let b = document.getElementById('imp-mot-btn');
    const utile = ecran && myRole && ['WRITING', 'DISCUSSION', 'VOTE', 'GUESS'].indexOf(g.status) >= 0;
    if (!utile) { if (b) b.remove(); const p = document.getElementById('imp-mot-carte'); if (p) p.remove(); return; }
    if (!b) {
        b = document.createElement('button'); b.id = 'imp-mot-btn'; b.type = 'button';
        b.innerHTML = '👁 Mon mot';
        b.style.cssText = 'position:fixed;right:14px;bottom:16px;z-index:60;padding:10px 16px;border-radius:999px;border:1px solid rgba(251,191,36,.7);background:rgba(15,23,42,.92);color:#fde68a;font:800 14px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.5);cursor:pointer';
        b.onclick = () => impMontrerMot();
        ecran.appendChild(b);
    }
    window.impMotInfo = { incognito: !!g.incognito, espion: !!g.espion, role: myRole.role, word: myRole.word, job: myRole.job };
    b.innerHTML = g.espion ? '👁 Mon lieu' : '👁 Mon mot';
}
function impMontrerMot() {
    const ecran = document.getElementById('screen-impostor'), info = window.impMotInfo;
    if (!ecran || !info) return;
    let c = document.getElementById('imp-mot-carte');
    if (c) { c.remove(); clearTimeout(window.impMotT); return; }      // second appui : on cache
    let titre, mot;
    if (info.espion) { titre = info.role === 'impostor' ? "🕵️ Tu es l'Espion" : '📍 Lieu · ' + (info.job || ''); mot = info.role === 'impostor' ? 'Lieu inconnu' : info.word; }
    else if (info.incognito) { titre = '🕶️ Ton mot de passe'; mot = info.word; }
    else if (info.role === 'impostor') { titre = "🥷 Tu es l'Infiltré · ton mot"; mot = info.word; }
    else if (info.role === 'mrwhite') { titre = '👻 Tu es le Clandestin'; mot = 'Aucun mot'; }
    else { titre = "🧑‍🚀 Membre d'équipage · ton mot"; mot = info.word; }
    c = document.createElement('div'); c.id = 'imp-mot-carte';
    c.style.cssText = 'position:fixed;right:14px;bottom:70px;z-index:61;min-width:200px;max-width:80vw;padding:14px 18px;border-radius:16px;border:1px solid rgba(251,191,36,.6);background:#0f172a;box-shadow:0 10px 30px rgba(0,0,0,.6);text-align:center;font-family:system-ui,sans-serif';
    c.innerHTML = `<div style="font-size:12px;color:#94a3b8;margin-bottom:4px">${impEsc(titre)}</div><div style="font-size:28px;font-weight:900;color:#fbbf24;letter-spacing:.04em">${impEsc(mot)}</div><div style="font-size:11px;color:#64748b;margin-top:6px">Cache ton écran 😉 · disparaît dans 4 s</div>`;
    c.onclick = () => c.remove();
    ecran.appendChild(c);
    clearTimeout(window.impMotT);
    window.impMotT = setTimeout(() => { const x = document.getElementById('imp-mot-carte'); if (x) x.remove(); }, 4000);
}

// ---------------------------------------------------------------------
//  AFFICHAGE
// ---------------------------------------------------------------------
window.renderImpostorScreen = function(data) {
    const mainArea = document.getElementById('impostor-main-area');
    const timerEl = document.getElementById('impostor-timer');
    if (!mainArea) return;

    const g = data.impostorGame;
    if (!g) {
        mainArea.innerHTML = `<div class="text-xl font-bold text-slate-400">Préparation de la partie en cours...</div>`;
        return;
    }
    window.latestImpData = data;
    if (!window.impostorTimerInterval) window.impostorTimerInterval = setInterval(impTick, 1000);

    const me = impMe();
    const myRole = g.roles ? g.roles[me] : null;
    impBoutonMot(g, myRole);
    const present = impHumans(data);
    const round = g.currentRound || 1;
    const idx = g.currentTurnIndex || 0;
    const order = impList(g.turnOrder);

    // Le chrono local repart à chaque changement de tour
    if (g.status === 'WRITING') {
        const tk = `${g.startedAt}:${round}:${idx}`;
        if (window.impTurnKey !== tk) { window.impTurnKey = tk; window.impLocalTurnStart = Date.now(); }
        if (timerEl) {
            const left = Math.max(0, Math.ceil((g.roundTimer || 30) - (Date.now() - window.impLocalTurnStart) / 1000));
            timerEl.innerHTML = `Tour ${round} / ${g.maxRounds} - <span id="impostor-timer-display" class="text-amber-400 font-black">${left}s</span>`;
        }
    } else if (timerEl) {
        timerEl.innerText = g.espion ? ({ WORD_REVEAL: '🕵️ Variante Espion', DISCUSSION: 'Questions', VOTE: 'Accusation', GUESS: 'Dernière chance', SUMMARY: 'Rapport de mission' }[g.status] || '') : { WORD_REVEAL: 'Transmission du mot de passe', DISCUSSION: 'Conseil de bord', VOTE: 'Sas d\'éjection', GUESS: 'Dernière chance', SUMMARY: 'Rapport de mission' }[g.status] || '';
    }

    if (!myRole) {
        mainArea.innerHTML = `<div class="p-6 bg-red-500/20 border border-red-500 rounded-xl text-red-400 font-bold">Vous n'avez pas de rôle dans cette partie. Attendez la prochaine.</div>`;
        if (window.isHost) impHostAdvance(data);
        return;
    }

    // On ne reconstruit l'HTML que si quelque chose de pertinent a changé (sinon le champ de saisie est effacé)
    const sig = JSON.stringify([g.startedAt, g.status, round, idx, g.writingData || null, g.readyToWriting || null,
        g.readyToVote || null, g.votes || null, g.readyToMenu || null, g.winnerMessage || null, g.guess ? [g.guess.name, !!g.guess.sent] : null, present, g.espionDevine || null]);
    if (sig !== window.impSig) {
        window.impSig = sig;
        impBuildHtml(mainArea, g, me, myRole, present, order, round, idx);
    }
    if (window.isHost) impHostAdvance(data);
};

function impBuildHtml(mainArea, g, me, myRole, present, order, round, idx) {
    const btnWait = '<i class="fa-solid fa-hourglass-half animate-spin"></i> En attente des autres...';
    if (g.espion && impEspionHtml(mainArea, g, me, myRole, present, btnWait)) return;

    if (g.status === 'WORD_REVEAL') {
        let roleDesc, word;
        if (g.incognito) {      // 🕶️ même message pour tous : personne ne sait s'il est l'Infiltré
            roleDesc = "🕶️ <span class='text-cyan-300 font-black'>MODE INCOGNITO</span> : l'un de vous a reçu un mot <b>différent</b>… et ne le sait pas. C'est peut-être vous ! Écoutez bien les indices des autres.";
            word = myRole.word;
        } else if (myRole.role === 'impostor') {
            roleDesc = "Vous êtes l'<span class='text-red-400 font-black'>INFILTRÉ</span> ! Votre mot est proche de celui de l'équipage : bluffez pour rester à bord.";
            word = myRole.word;
        } else if (myRole.role === 'mrwhite') {
            roleDesc = "Vous êtes le <span class='text-purple-400 font-black'>CLANDESTIN</span> ! Vous n'avez pas de mot, fondez-vous dans l'équipage.";
            word = "??? (Aucun mot)";
        } else {
            roleDesc = "Vous êtes un <span class='text-emerald-400 font-black'>MEMBRE D'ÉQUIPAGE</span>.";
            word = myRole.word;
        }
        const ready = !!(g.readyToWriting && g.readyToWriting[me]);
        mainArea.innerHTML = `
            <h3 class="text-2xl font-black text-white mb-2">${g.incognito ? 'Votre mot de passe' : 'Votre Rôle Secret'}</h3>
            <p class="text-sm text-slate-300 mb-6">${roleDesc}</p>
            <div class="p-6 bg-slate-900 border border-slate-700 rounded-2xl max-w-sm mx-auto mb-6 shadow-xl">
                <span class="text-xs text-slate-400 uppercase font-mono block mb-1">Votre mot secret :</span>
                <span class="text-3xl font-black text-amber-400 tracking-wider">${impEsc(word)}</span>
            </div>
            <button ${ready ? 'disabled' : ''} onclick="setImpostorReadyForWriting()" class="w-full max-w-sm mx-auto py-3.5 rounded-xl font-bold uppercase transition-all shadow-lg ${ready ? 'bg-slate-800 text-slate-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500 text-white'}">
                ${ready ? btnWait : "Aller à la phase d'écriture"}
            </button>`;

    } else if (g.status === 'WRITING') {
        const active = order[idx];
        const isMyTurn = active === me;
        const clues = (g.writingData && g.writingData[round]) || {};

        const list = order.map((n, i) => {
            const isCurrent = i === idx;
            let status, text;
            if (clues[n]) {
                status = '<i class="fa-solid fa-check text-emerald-400"></i>';
                text = `<span class="text-white font-bold">"${impEsc(clues[n])}"</span>`;
            } else if (i < idx) {
                status = '<i class="fa-solid fa-minus text-slate-500"></i>';
                text = '<span class="text-slate-500 italic">—</span>';
            } else if (isCurrent) {
                status = '<i class="fa-solid fa-pen text-amber-400 animate-pulse"></i>';
                text = '<span class="text-amber-400 italic">En train d\'écrire...</span>';
            } else {
                status = '<i class="fa-solid fa-clock text-slate-500"></i>';
                text = '<span class="text-slate-500 italic">En attente</span>';
            }
            return `<div class="p-3 rounded-xl border ${isCurrent ? 'bg-amber-500/10 border-amber-500/50' : 'bg-slate-900 border-slate-800'} flex justify-between items-center text-sm shadow-sm">
                <div class="flex items-center gap-2">${status} <span class="font-bold ${isCurrent ? 'text-amber-400' : 'text-slate-300'}">${impEsc(n)}</span></div>
                <div>${text}</div></div>`;
        }).join('');

        const inputHtml = isMyTurn ? `
            <div class="max-w-md mx-auto space-y-3 mt-6">
                <div class="text-emerald-400 font-bold text-sm mb-2 animate-pulse"><i class="fa-solid fa-keyboard"></i> C'est à votre tour !</div>
                <input type="text" id="input-impostor-clue" maxlength="40" autocomplete="off" placeholder="Votre mot indice..."
                    onkeydown="if(event.key==='Enter') submitImpostorClue()"
                    class="w-full bg-slate-900 border border-emerald-500 rounded-xl px-4 py-3 text-white text-center focus:outline-none focus:border-emerald-400 font-mono text-lg shadow-[0_0_15px_rgba(16,185,129,0.2)]">
                <button onclick="submitImpostorClue()" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 rounded-xl shadow-lg transition">Soumettre mon Indice</button>
            </div>` : `
            <div class="max-w-md mx-auto mt-6 p-4 rounded-xl bg-slate-900/50 border border-slate-800 text-slate-400 text-sm">
                <i class="fa-solid fa-hourglass-half animate-spin"></i> En attente de <strong class="text-amber-400">${impEsc(active)}</strong>...
            </div>`;

        mainArea.innerHTML = `
            <h3 class="text-2xl font-black text-indigo-300 mb-2">Phase d'Écriture</h3>
            <p class="text-xs text-slate-400 mb-4">Chaque joueur écrit un mot à tour de rôle pour prouver son identité.</p>
            <div class="max-w-md mx-auto space-y-2 mb-4">${list}</div>${inputHtml}`;
        const inp = document.getElementById('input-impostor-clue');
        if (inp) inp.focus();

    } else if (g.status === 'DISCUSSION') {
        let html = '';
        for (let r = 1; r <= (g.maxRounds || 1); r++) {
            const rd = g.writingData && g.writingData[r];
            if (!rd) continue;
            html += `<div class="text-sm font-bold text-indigo-400 mb-2 mt-4">--- Tour ${r} ---</div>`;
            order.forEach(n => {
                if (rd[n]) html += `<div class="p-3 bg-slate-900 rounded-xl mb-2 flex justify-between text-sm font-mono border border-slate-800"><span class="text-slate-400">${impEsc(n)}:</span> <strong class="text-white text-base">"${impEsc(rd[n])}"</strong></div>`;
            });
        }
        const ready = !!(g.readyToVote && g.readyToVote[me]);
        mainArea.innerHTML = `
            <h3 class="text-2xl font-black text-indigo-300 mb-2">Ouvrez le débat !</h3>
            <p class="text-sm text-slate-400 mb-4">Voici tous les indices écrits :</p>
            <div class="max-w-3xl mx-auto w-full bg-slate-950/80 border border-slate-800 p-6 rounded-2xl overflow-y-auto mb-6 text-left space-y-2 min-h-[250px] shadow-inner">
                ${html || '<span class="text-slate-500 italic">Aucun indice enregistré.</span>'}
            </div>
            <button ${ready ? 'disabled' : ''} onclick="setImpostorReadyForVote()" class="w-full max-w-sm mx-auto py-3.5 rounded-xl font-bold uppercase transition-all shadow-lg ${ready ? 'bg-slate-800 text-slate-400 cursor-not-allowed' : 'bg-cyan-600 hover:bg-cyan-500 text-white'}">
                ${ready ? btnWait : 'Ouvrir le sas d\'éjection'}
            </button>`;

    } else if (g.status === 'VOTE') {
        const myVote = g.votes ? g.votes[me] : null;
        if (myVote) {
            mainArea.innerHTML = `
                <h3 class="text-3xl font-black text-emerald-400 mb-4"><i class="fa-solid fa-check-circle"></i> Vote verrouillé</h3>
                <p class="text-lg text-slate-300 mb-6">Vous voulez éjecter <strong class="text-white">${impEsc(myVote)}</strong>.</p>
                <div class="max-w-md mx-auto p-5 bg-slate-900 rounded-2xl border border-slate-700 text-amber-400 animate-pulse font-bold text-lg shadow-lg">
                    <i class="fa-solid fa-hourglass-half"></i> En attente du vote du reste de l'équipage...
                </div>`;
        } else {
            const buttons = present.filter(p => p !== me).map(p => `
                <button data-target="${impEsc(p)}" onclick="submitImpostorVote(this)" class="p-4 bg-slate-900 hover:bg-red-500/20 border border-slate-700 hover:border-red-500 rounded-xl font-bold text-base transition text-white shadow-md">
                    🚪 Éjecter ${impEsc(p)}
                </button>`).join('');
            mainArea.innerHTML = `
                <h3 class="text-3xl font-black text-red-400 mb-2">Qui passe par le sas ?</h3>
                <p class="text-sm text-slate-400 mb-8">Désignez le membre d'équipage que vous suspectez d'être l'Infiltré ou le Clandestin.</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg mx-auto">${buttons}</div>`;
        }

    } else if (g.status === 'GUESS') {
        const q = g.guess || {}, qui = q.role === 'mrwhite' ? 'le Clandestin' : "l'Infiltré";
        const reste = `<span id="imp-guess-left" style="font-family:monospace;font-weight:800;color:#fbbf24">${IMP_GUESS_SECONDS} s</span>`;
        if (q.name === me) {
            mainArea.innerHTML = `
                <h3 style="font-size:1.7rem;font-weight:900;color:#f87171;margin-bottom:.4rem">${g.incognito ? '🕶️ Surprise : vous étiez l’Infiltré !' : '🚨 Vous êtes démasqué !'}</h3>
                <p style="color:#e2e8f0;margin-bottom:1rem">Dernière chance avant le sas : devinez le <b>mot de l'équipage</b> et vous vous échappez. ${reste}</p>
                ${q.sent ? '<div style="color:#94a3b8"><i class="fa-solid fa-hourglass-half"></i> Proposition envoyée...</div>' : `
                <div style="display:flex;gap:.5rem;max-width:26rem;margin:0 auto">
                    <input id="imp-guess-input" type="text" maxlength="40" autocomplete="off" placeholder="Le mot de l'équipage..." onkeydown="if(event.key==='Enter') submitImpostorGuess()" style="flex:1;min-width:0;background:#0f172a;border:1px solid #f87171;border-radius:12px;padding:.8rem 1rem;color:#fff;font-size:16px">
                    <button onclick="submitImpostorGuess()" style="padding:.8rem 1.1rem;border-radius:12px;border:0;background:#dc2626;color:#fff;font-weight:800;cursor:pointer;font-family:inherit">Tenter</button>
                </div>
                <p style="font-size:.8rem;color:#94a3b8;margin-top:.8rem">Les accents, les majuscules et le pluriel ne comptent pas.</p>`}`;
            const champ = document.getElementById('imp-guess-input'); if (champ) champ.focus();
        } else {
            mainArea.innerHTML = `
                <h3 style="font-size:1.7rem;font-weight:900;color:#6ee7b7;margin-bottom:.4rem">🚨 ${impEsc(q.name)} est démasqué !</h3>
                <p style="color:#e2e8f0;margin-bottom:.6rem">C'était bien ${qui}. Mais il lui reste une <b>dernière chance</b> : s'il devine votre mot, il s'échappe et gagne.</p>
                <div style="display:inline-block;padding:.9rem 1.4rem;border-radius:14px;border:1px dashed #fbbf24;background:rgba(69,26,3,.4);color:#fde68a;font-weight:700">
                    <i class="fa-solid fa-hourglass-half animate-spin"></i> ${impEsc(q.name)} cherche le mot de l'équipage... ${reste}</div>`;
        }

    } else if (g.status === 'SUMMARY') {
        const roleName = { impostor: 'Infiltré', mrwhite: 'Clandestin', citizen: 'Équipage' };
        if (window.impSasVu !== g.startedAt) { window.impSasVu = g.startedAt; impSas(g, roleName); }      // animation du sas, une fois par partie
        const rows = Object.entries(g.roles || {}).map(([n, info]) => `
            <div class="p-3 bg-slate-900 border border-slate-800 rounded-xl flex justify-between items-center text-sm shadow-sm">
                <div><strong class="text-white">${impEsc(n)}</strong> <span class="text-slate-400">(${roleName[info.role] || info.role})</span></div>
                <span class="font-mono text-amber-400 font-bold">Mot : ${impEsc(info.word)}</span>
            </div>`).join('');
        const ready = !!(g.readyToMenu && g.readyToMenu[me]);
        mainArea.innerHTML = `
            <h3 class="text-3xl font-black bg-gradient-to-r from-amber-300 to-yellow-500 bg-clip-text text-transparent mb-2">Rapport de mission</h3>
            <div class="p-4 bg-indigo-500/10 border border-indigo-500/30 rounded-2xl text-indigo-300 font-bold text-base mb-6 max-w-xl mx-auto">${impEsc(g.winnerMessage || 'Partie terminée.')}</div>
            <div class="max-w-xl mx-auto space-y-2 mb-8 text-left max-h-64 overflow-y-auto pr-2">${rows}</div>
            <button ${ready ? 'disabled' : ''} onclick="setImpostorReadyForMenu()" class="w-full max-w-sm mx-auto py-3.5 rounded-xl font-bold uppercase transition-all shadow-lg ${ready ? 'bg-slate-800 text-slate-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500 text-white'}">
                ${ready ? '<i class="fa-solid fa-hourglass-half animate-spin"></i> En attente du menu...' : 'Retour au salon'}
            </button>`;
    }
}

// ---------- Variante Espion : écrans propres (retourne true si l'écran a été construit) ----------
function impEspionHtml(mainArea, g, me, myRole, present, btnWait) {
    impEspStyle();
    const espion = myRole.role === 'impostor', lieu = (g.pair && g.pair.citizen) || '';
    const ic = (IMP_LIEUX.find(x => x.l === lieu) || {}).i || '📍';
    if (window.impEspSess !== g.startedAt) { window.impEspSess = g.startedAt; window.impBarres = {}; window.impEspChoisi = ''; window.impEspOuvert = false; }
    const carte = espion
        ? `<div class="imp-carte-lieu" style="border-color:#f87171"><div class="t">Ton rôle secret</div><div class="v" style="color:#f87171">🕵️ ESPION</div><div style="color:#e2e8f0;font-size:14px">Tu ne connais pas le lieu. Écoute les questions et les réponses pour le deviner… sans te faire repérer.</div></div>`
        : `<div class="imp-carte-lieu"><div class="t">Le lieu</div><div class="v">${ic} ${impEsc(lieu)}</div><div class="t">Ton rôle</div><div class="r">${impEsc(myRole.job || '')}</div></div>`;
    const bouton = (fait, onclick, txt, coul) => `<button ${fait ? 'disabled' : ''} onclick="${onclick}" class="imp-esp-btn" style="background:${fait ? '#1e293b' : coul}">${fait ? btnWait : txt}</button>`;
    if (g.status === 'WORD_REVEAL') {
        const ready = !!(g.readyToWriting && g.readyToWriting[me]);
        mainArea.innerHTML = `<h3 class="text-2xl font-black text-white mb-3">🕵️ Mode Espion</h3>${carte}
            ${bouton(ready, 'setImpostorReadyForWriting()', 'J’ai compris, on commence', '#4f46e5')}`;
        return true;
    }
    if (g.status === 'DISCUSSION') {
        const ready = !!(g.readyToVote && g.readyToVote[me]), r = Math.max(0, Math.ceil(((g.questionsFin || Date.now()) - Date.now()) / 1000));
        const devine = espion ? (window.impEspOuvert
            ? `<div style="margin-top:1rem;padding:1rem;border-radius:16px;border:1px solid #f87171;background:rgba(69,10,10,.4)">
                <div style="font-weight:900;color:#fca5a5;margin-bottom:.5rem">🎯 Où êtes-vous ? Une seule tentative : si tu te trompes, tu perds.</div>
                ${impLieuxHtml(g, 'choisir')}
                <div style="display:flex;gap:.5rem;max-width:24rem;margin:.7rem auto 0"><button class="imp-esp-btn" style="margin:0;background:#334155" onclick="window.impEspOuvert=false;window.impEspChoisi='';window.impSig=null;renderImpostorScreen(latestImpData)">Annuler</button>
                <button class="imp-esp-btn" style="margin:0;background:#dc2626" ${window.impEspChoisi ? '' : 'disabled'} onclick="impEspionDevine(window.impEspChoisi)">Valider ${window.impEspChoisi ? '« ' + impEsc(window.impEspChoisi) + ' »' : ''}</button></div></div>`
            : `<button class="imp-esp-btn" style="background:#b91c1c" onclick="window.impEspOuvert=true;window.impSig=null;renderImpostorScreen(latestImpData)">🎯 Je sais où on est !</button>`) : '';
        mainArea.innerHTML = `<div style="font-size:12px;color:#94a3b8;letter-spacing:.12em;text-transform:uppercase">Temps de questions</div>
            <div class="imp-chrono" id="imp-esp-left">${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}</div>
            <div style="max-width:26rem;margin:0 auto .8rem;padding:.8rem 1rem;border-radius:14px;background:rgba(30,27,75,.6);border:1px solid #6366f1;color:#e0e7ff;font-size:14px;line-height:1.45">
                🎤 <b>${impEsc(g.premier || '')}</b> pose la première question à quelqu’un, à voix haute. Celui qui répond pose la question suivante.</div>
            ${espion ? '' : `<div style="font-size:13px;color:#94a3b8;margin-bottom:.6rem">${ic} <b style="color:#fbbf24">${impEsc(lieu)}</b> · ${impEsc(myRole.job || '')}</div>`}
            ${devine}
            ${window.impEspOuvert ? '' : `<div style="font-size:12px;color:#94a3b8;margin:1rem 0 .4rem">Lieux possibles${espion ? ' (touche pour rayer)' : ''} :</div>${impLieuxHtml(g, espion ? 'barrer' : '')}`}
            ${bouton(ready, 'setImpostorReadyForVote()', '🗳️ On passe au vote', '#0891b2')}`;
        return true;
    }
    if (g.status === 'VOTE') {
        const myVote = g.votes ? g.votes[me] : null;
        if (myVote) mainArea.innerHTML = `<h3 class="text-3xl font-black text-emerald-400 mb-4">✅ Vote verrouillé</h3><p class="text-lg text-slate-300 mb-6">Tu accuses <strong class="text-white">${impEsc(myVote)}</strong>.</p>
            <div class="max-w-md mx-auto p-5 bg-slate-900 rounded-2xl border border-slate-700 text-amber-400 font-bold">⏳ En attente des autres votes...</div>`;
        else mainArea.innerHTML = `<h3 class="text-3xl font-black text-red-400 mb-2">Qui est l’Espion ?</h3><p class="text-sm text-slate-400 mb-6">Désigne la personne qui ne semblait pas connaître le lieu.</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">${present.filter(p => p !== me).map(p => `<button data-target="${impEsc(p)}" onclick="submitImpostorVote(this)" class="p-4 bg-slate-900 border border-slate-700 rounded-xl font-bold text-base text-white">🕵️ Accuser ${impEsc(p)}</button>`).join('')}</div>`;
        return true;
    }
    if (g.status === 'GUESS') {
        const q = g.guess || {};
        const reste = `<span id="imp-guess-left" style="font-family:monospace;font-weight:800;color:#fbbf24">${IMP_GUESS_SECONDS} s</span>`;
        if (q.name === me) mainArea.innerHTML = `<h3 style="font-size:1.6rem;font-weight:900;color:#f87171;margin-bottom:.4rem">🚨 Tu es démasqué !</h3>
            <p style="color:#e2e8f0;margin-bottom:.8rem">Dernière chance : trouve le <b>lieu</b> et tu gagnes quand même. ${reste}</p>
            ${q.sent ? '<div style="color:#94a3b8">⏳ Réponse envoyée...</div>' : impLieuxHtml(g, 'choisir') + `<button class="imp-esp-btn" style="background:#dc2626" ${window.impEspChoisi ? '' : 'disabled'} onclick="impEspionGuess(window.impEspChoisi)">Valider ${window.impEspChoisi ? '« ' + impEsc(window.impEspChoisi) + ' »' : ''}</button>`}`;
        else mainArea.innerHTML = `<h3 style="font-size:1.6rem;font-weight:900;color:#6ee7b7;margin-bottom:.4rem">🚨 ${impEsc(q.name)} était l’Espion !</h3>
            <p style="color:#e2e8f0;margin-bottom:.6rem">Dernière chance pour lui : s’il devine le lieu, il gagne quand même.</p>
            <div style="display:inline-block;padding:.9rem 1.4rem;border-radius:14px;border:1px dashed #fbbf24;color:#fde68a;font-weight:700">⏳ ${impEsc(q.name)} cherche le lieu... ${reste}</div>`;
        return true;
    }
    if (g.status === 'SUMMARY') {
        if (window.impSasVu !== g.startedAt) { window.impSasVu = g.startedAt; impSas(g, {}); }
        const rows = Object.entries(g.roles || {}).map(([n, info]) => `<div class="p-3 bg-slate-900 border border-slate-800 rounded-xl flex justify-between items-center text-sm">
            <strong class="text-white">${impEsc(n)}</strong><span class="font-mono font-bold" style="color:${info.role === 'impostor' ? '#f87171' : '#fbbf24'}">${info.role === 'impostor' ? '🕵️ Espion' : impEsc(info.job || '')}</span></div>`).join('');
        const ready = !!(g.readyToMenu && g.readyToMenu[me]);
        mainArea.innerHTML = `<h3 class="text-3xl font-black text-amber-300 mb-2">Rapport de mission</h3>
            <div class="p-4 rounded-2xl text-indigo-200 font-bold mb-3 max-w-xl mx-auto" style="background:rgba(99,102,241,.12);border:1px solid rgba(99,102,241,.4)">${impEsc(g.winnerMessage || 'Partie terminée.')}</div>
            <div style="margin-bottom:1rem;font-size:15px;color:#e2e8f0">Le lieu était : <b style="color:#fbbf24">${ic} ${impEsc(lieu)}</b></div>
            <div class="max-w-xl mx-auto space-y-2 mb-6 text-left">${rows}</div>
            ${bouton(ready, 'setImpostorReadyForMenu()', 'Retour au salon', '#4f46e5')}`;
        return true;
    }
    return false;
}

// ---------- Sas d'éjection : le joueur désigné est expulsé dans l'espace, puis son rôle est révélé ----------
function impSas(g, roleName) {
    if (typeof document === 'undefined') return;
    if (!document.getElementById('imp-sas-style')) {
        const st = document.createElement('style'); st.id = 'imp-sas-style';
        st.textContent = `
#imp-sas{position:fixed;inset:0;z-index:10020;overflow:hidden;background:radial-gradient(circle at 50% 45%,#0b1a30 0%,#02040a 75%);display:flex;align-items:center;justify-content:center;animation:impSasFond 5.2s ease forwards}
#imp-sas .etoiles{position:absolute;inset:-50%;background-image:radial-gradient(1.5px 1.5px at 20% 30%,#fff,transparent),radial-gradient(1px 1px at 70% 60%,#cbd5e1,transparent),radial-gradient(1.5px 1.5px at 45% 80%,#fff,transparent),radial-gradient(1px 1px at 85% 15%,#e2e8f0,transparent),radial-gradient(1px 1px at 10% 70%,#fff,transparent);background-size:260px 260px;animation:impEtoiles 5.2s linear forwards}
#imp-sas .porte{position:absolute;top:0;bottom:0;width:50%;background:repeating-linear-gradient(0deg,#1e293b 0 38px,#172033 38px 42px);border:3px solid #475569;box-shadow:inset 0 0 60px rgba(0,0,0,.7)}
#imp-sas .porte.g{left:0;animation:impPorteG 5.2s ease-in-out forwards}
#imp-sas .porte.d{right:0;animation:impPorteD 5.2s ease-in-out forwards}
#imp-sas .porte::after{content:"⚠ SAS";position:absolute;top:50%;font-weight:900;letter-spacing:.2em;color:#fbbf24;font-size:22px;transform:translateY(-50%)}
#imp-sas .porte.g::after{right:18px}#imp-sas .porte.d::after{left:18px}
#imp-sas .corps{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;animation:impCorps 5.2s ease-in forwards}
#imp-sas .corps img,#imp-sas .corps .rond{width:110px;height:110px;border-radius:50%;border:4px solid #f87171;object-fit:cover;background:#0f172a;display:flex;align-items:center;justify-content:center;font-size:52px;font-weight:900;color:#f87171;box-shadow:0 0 30px rgba(248,113,113,.7)}
#imp-sas .corps b{color:#fff;font-size:20px;letter-spacing:.06em}
#imp-sas .verdict{position:absolute;left:0;right:0;bottom:16%;text-align:center;font-weight:900;font-size:24px;letter-spacing:.08em;padding:0 16px;opacity:0;animation:impVerdict 5.2s ease forwards}
#imp-sas .alerte{position:absolute;left:0;right:0;top:12%;text-align:center;font-weight:900;letter-spacing:.3em;color:#f87171;font-size:18px;animation:impAlerte .5s steps(2) 5}
@keyframes impPorteG{0%,18%{transform:translateX(0)}34%,100%{transform:translateX(-101%)}}
@keyframes impPorteD{0%,18%{transform:translateX(0)}34%,100%{transform:translateX(101%)}}
@keyframes impCorps{0%,30%{transform:scale(1) rotate(0);opacity:1}62%{transform:scale(.16) rotate(540deg) translate(120px,-320px);opacity:.9}70%,100%{transform:scale(0) rotate(720deg) translate(200px,-600px);opacity:0}}
@keyframes impVerdict{0%,62%{opacity:0;transform:scale(.7)}70%,90%{opacity:1;transform:scale(1)}100%{opacity:0}}
@keyframes impAlerte{0%{opacity:1}100%{opacity:.15}}
@keyframes impEtoiles{0%{transform:scale(1)}100%{transform:scale(1.5) rotate(8deg)}}
@keyframes impSasFond{0%,90%{opacity:1}100%{opacity:0}}`;
        document.head.appendChild(st);
    }
    const old = document.getElementById('imp-sas'); if (old) old.remove();
    const e = g.ejecte || {};
    const ov = document.createElement('div'); ov.id = 'imp-sas';
    if (!e.name) {
        // égalité : personne n'est expulsé
        ov.innerHTML = `<div class="etoiles"></div><div class="porte g" style="animation:none"></div><div class="porte d" style="animation:none"></div>
            <div class="verdict" style="bottom:42%;color:#fbbf24;animation:impVerdict 3.4s ease forwards;animation-delay:-2s">ÉGALITÉ DES VOTES<br><span style="font-size:15px;color:#e2e8f0">Le sas reste fermé : l'Infiltré est toujours à bord.</span></div>`;
        document.body.appendChild(ov);
        setTimeout(() => ov.remove(), 3000);
        return;
    }
    if (e.sauve) {
        // le mot a été deviné : le sas ne s'ouvre pas
        ov.innerHTML = `<div class="etoiles"></div><div class="porte g" style="animation:none"></div><div class="porte d" style="animation:none"></div>
            <div class="verdict" style="bottom:40%;color:#f87171;animation:impVerdict 3.6s ease forwards;animation-delay:-2s">${impEsc(e.name)} A DEVINÉ ${g.espion ? 'LE LIEU' : 'LE MOT'} !<br><span style="font-size:15px;color:#e2e8f0">${g.espion ? "L'Espion gagne la partie." : `Le sas reste fermé : ${e.role === 'mrwhite' ? 'le Clandestin' : "l'Infiltré"} s'échappe et gagne.`}</span></div>`;
        document.body.appendChild(ov);
        if (typeof window.sfx === 'function') window.sfx('coule');
        setTimeout(() => ov.remove(), 3300);
        return;
    }
    const room = window.currentRoom || {}, pl = (room.players || {})[e.name] || {};
    const src = pl.avatar && pl.avatar.src;
    const coupable = e.role === 'impostor' || e.role === 'mrwhite';
    const visage = document.createElement(src ? 'img' : 'div');
    if (src) visage.src = src; else { visage.className = 'rond'; visage.textContent = String(e.name).charAt(0).toUpperCase(); }
    ov.innerHTML = `<div class="etoiles"></div><div class="corps"><b></b></div><div class="porte g"></div><div class="porte d"></div><div class="alerte">ÉJECTION EN COURS</div><div class="verdict"></div>`;
    ov.querySelector('.corps').insertBefore(visage, ov.querySelector('.corps b'));
    ov.querySelector('.corps b').textContent = e.name;
    const v = ov.querySelector('.verdict');
    v.style.color = coupable ? '#6ee7b7' : '#f87171';
    v.textContent = e.name + (coupable ? ' était ' + impNomRole(g, e.role) + ' !' : (g.espion ? ' était un agent innocent...' : " était un membre d'équipage innocent..."));
    document.body.appendChild(ov);
    if (typeof window.sfx === 'function') {
        window.sfx('alarme');                               // alerte d'éjection
        setTimeout(() => window.sfx('sas'), 900);           // les portes s'ouvrent (18 % de 5,2 s)
        setTimeout(() => window.sfx(coupable ? 'victoire' : 'coule'), 3500);
    }
    setTimeout(() => ov.remove(), 5200);
}
