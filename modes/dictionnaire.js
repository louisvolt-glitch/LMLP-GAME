// =====================================================================
//  MODE « ARCHIVES TRUQUÉES » (dictionnaire menteur)
//  L'ordinateur de bord ARCHIV-9 a retrouvé un mot oublié de la vieille langue terrienne.
//  1) ÉCRIRE  : chacun invente une fausse définition crédible (ou déclare connaître le mot).
//  2) VOTER   : les fausses définitions sont mélangées avec la vraie ; chacun vote pour celle
//               qu'il croit officielle (et peut donner un coup de cœur 😂 à la plus drôle).
//  3) RÉVÉLER : les définitions sont dévoilées une à une, la vraie en dernier.
//  Points : +2 si on trouve la vraie définition, +1 par joueur piégé par sa définition,
//           +1 par coup de cœur reçu, +3 si on a écrit (presque) la vraie définition.
//  Données Firebase : salons/<code>/dicoGame ; scores dans players/<nom>/score.
//  Mots : modes/dictionnaire-mots.js (window.DM_MOTS)
// =====================================================================

const DM = { REVELE_CARTE: 3.1, REVELE_FIN: 8, ECRIRE_DEF: 75, MAX_TXT: 140 };
const DM_LETTRES = 'ABCDEFGHIJKLMNOP';
// types de questions (l'hôte choisit lesquels mélanger) ; contenus dans dictionnaire-mots.js
const DM_CATS = {
    mot:       { n: 'Mots rares', i: '📜', q: 'Que signifie ce mot ?', p: 'VOTRE FAUSSE DÉFINITION', ph: 'Inventez une définition assez crédible pour tromper l’équipage…', a: '💡 Imitez le style d’un dictionnaire : court, sérieux, précis.' },
    expr:      { n: 'Expressions', i: '💬', q: 'Que veut dire cette expression ?', p: 'VOTRE FAUSSE EXPLICATION', ph: 'Que veut dire cette expression, selon vous ?', a: '💡 Expliquez le sens comme un dictionnaire des expressions.' },
    sigle:     { n: 'Sigles', i: '🔤', q: 'Que signifie ce sigle ?', p: 'CE QUE SIGNIFIENT LES LETTRES', ph: 'Inventez ce que veulent dire les lettres…', a: '💡 Une lettre = un mot important, comme un vrai organisme.' },
    invention: { n: 'Inventions insolites', i: '⚙️', q: 'À quoi sert cette invention ?', p: 'SON UTILITÉ (INVENTÉE)', ph: 'À quoi servait ce drôle d’objet ?', a: '💡 Décrivez l’objet comme dans un catalogue de brevets.' }
};
const DM_NOMS_PROPRES = ['Québec', 'Montréal', 'Laval', 'Longueuil', 'Gatineau', 'Sherbrooke', 'Saguenay', 'Chicoutimi', 'Trois-Rivières', 'Outaouais', 'Gaspésie', 'Canada', 'Radio-Canada', 'France', 'Europe', 'Atlantique', 'Nord', 'Sud', 'Est', 'Ouest', 'Paris', 'Terre', 'Lune', 'Mars'];
const dmC = { cle: '', ticker: null, data: null, lock: '', fini: '', saisie: '', etapeSon: -1 };

// ------------------------------- Utilitaires -------------------------------
function dmMe() { return window.myPlayerKey || (window.state && state.username); }
function dmSalon() { return window.currentCodeSalon || (window.state && state.roomCode); }
function dmEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function dmMelange(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function dmArr(v) { return Array.isArray(v) ? v.filter(x => x != null) : Object.keys(v || {}).sort((a, b) => a - b).map(k => v[k]); }
function dmHumains(data) { return Object.values((data && data.players) || {}).filter(p => p && p.name && !p.isBot); }
function dmEcrire(upd) { const c = dmSalon(); if (!c || !window.update) return Promise.resolve(); return window.update(window.ref(window.db, 'salons/' + c), upd).catch(e => console.error('Archives truquées :', e)); }
function dmEcoule(g) { return (Date.now() - (g.t0 || 0)) / 1000; }
function dmHTML(el, h) { if (el && el._h !== h) { el._h = h; el.innerHTML = h; } }
function dmNorm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function dmLev(a, b) {
    if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
    }
    return prev[b.length];
}
// définition (presque) identique à la vraie ?
function dmProche(a, b) { const x = dmNorm(a), y = dmNorm(b); if (!x || !y) return false; return x === y || dmLev(x, y) / Math.max(x.length, y.length) < 0.22; }
// Même présentation pour toutes les définitions (la vraie ne se repère pas à sa forme) :
// espaces, apostrophes ’, guillemets « », espaces de ponctuation, majuscule au début, point à la fin (sauf sigles)
function dmUniformiser(t, cat, joueur) {
    let s = String(t || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/[\u2018\u2019'`´]/g, '’');
    let ouvert = false; s = s.replace(/["\u201c\u201d]/g, () => (ouvert = !ouvert) ? '« ' : ' »');
    s = s.replace(/«\s*/g, '« ').replace(/\s*»/g, ' »').replace(/\.{3}/g, '…');
    s = s.replace(/\s+([,.…)])/g, '$1').replace(/\(\s+/g, '(');
    s = s.replace(/\s*([;:!?])/g, ' $1').replace(/([;:!?,])(?=[^\s»)!?.,;:\d])/g, '$1 ');
    s = s.replace(/\)(?=[A-Za-zÀ-ÿ0-9])/g, ') ').replace(/\s+/g, ' ').trim();
    if (cat === 'sigle') {
        // « Super Poulet Contre l’Apocalypse » → « Super poulet contre l’apocalypse » (comme un vrai nom d'organisme)
        const mots = s.split(' '), longs = mots.filter(m => m.replace(/[^A-Za-zÀ-ÿ]/g, '').length > 3);
        if (joueur && longs.length >= 2 && longs.filter(m => /^[A-ZÀ-Ý]/.test(m)).length / longs.length >= 0.8)
            s = mots.map((m, i) => i === 0 || DM_NOMS_PROPRES.indexOf(m.replace(/[^A-Za-zÀ-ÿ-]/g, '')) >= 0 ? m : m.toLowerCase()).join(' ');
        s = s.replace(/[\s.;,:]+$/, '');
    } else if (!/[.!?…]$/.test(s) && !/[.!?…] »$/.test(s)) s = s.replace(/[\s;,:]+$/, '') + '.';
    s = s.replace(/^([«\s(]*)([a-zà-ÿ])/, (m, a, b) => a + b.toUpperCase());
    return s.slice(0, DM.MAX_TXT + 10);
}
// Leurre de sigle : un faux nom d'organisme qui respecte les lettres (ex. SÉPAQ → « Service des études patrimoniales… »)
const DM_SIGLE_DEBUT = { A: ['Agence', 'Association', 'Alliance', 'Académie'], B: ['Bureau', 'Banque', 'Brigade'], C: ['Centre', 'Conseil', 'Comité', 'Commission', 'Coopérative'], D: ['Direction', 'Département', 'Division'],
    E: ['École', 'Équipe', 'Entreprise'], F: ['Fédération', 'Fondation', 'Fonds'], G: ['Groupe', 'Guilde'], H: ['Habitation', 'Hôpital'], I: ['Institut', 'Initiative'], J: ['Jeunesse'], L: ['Ligue', 'Laboratoire'], M: ['Mouvement', 'Maison', 'Ministère'],
    N: ['Noyau', 'Numéro'], O: ['Office', 'Organisation', 'Observatoire'], P: ['Programme', 'Plan', 'Pôle'], Q: ['Quartier'], R: ['Régie', 'Réseau', 'Regroupement'], S: ['Société', 'Service', 'Syndicat'], T: ['Tribunal', 'Table'], U: ['Union', 'Université'], V: ['Village'], Z: ['Zone'] };
const DM_SIGLE_MOTS = { A: ['aide', 'animaux', 'affaires', 'activités', 'agriculture', 'aérospatiale', 'amateurs'], B: ['bénévoles', 'bois', 'bien-être', 'bibliothèques', 'bateaux'], C: ['culture', 'citoyens', 'commerce', 'construction', 'consommateurs', 'collectivités'],
    D: ['développement', 'défense', 'droits', 'données', 'déneigement'], E: ['études', 'entreprises', 'environnement', 'énergie', 'éducation', 'établissements', 'échanges'], F: ['familles', 'forêts', 'formation', 'fromagers', 'festivals'], G: ['gestion', 'grands espaces', 'génie', 'glaciers'],
    H: ['habitation', 'hockey', 'hiver', 'horticulture'], I: ['innovation', 'industrie', 'information', 'immigration'], J: ['jeunes', 'justice', 'jardins'], K: ['kayak'], L: ['loisirs', 'logement', 'langue', 'lacs'], M: ['municipalités', 'marchés', 'mobilité', 'musique', 'montagnes'],
    N: ['nature', 'navigation', 'neige'], O: ['organismes', 'oiseaux', 'ouvriers', 'observation'], P: ['protection', 'patrimoine', 'prévention', 'planification', 'pêche', 'parcs'], Q: ['Québec'], R: ['recherche', 'ressources', 'retraite', 'routes', 'régions'],
    S: ['santé', 'sécurité', 'sports', 'services', 'solidarité', 'sentiers'], T: ['transport', 'travail', 'tourisme', 'territoire', 'technologies'], U: ['urbanisme', 'usagers', 'urgences'], V: ['villes', 'véhicules', 'vacances', 'vélo'], W: ['wagons'], X: ['xylophones'], Y: ['yachts'], Z: ['zones'] };
function dmSigleLeurre(sigle) {
    const L = String(sigle).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '').split('');
    const pioche = t => t[Math.floor(Math.random() * t.length)];
    let out = pioche(DM_SIGLE_DEBUT[L[0]] || DM_SIGLE_MOTS[L[0]] || [L[0]]);
    const pris = new Set();
    L.slice(1).forEach((l, i) => {
        if (l === 'Q') { out += ' du Québec'; return; }
        const choix = (DM_SIGLE_MOTS[l] || [l.toLowerCase()]).filter(w => !pris.has(w)), w = pioche(choix.length ? choix : DM_SIGLE_MOTS[l] || [l.toLowerCase()]);
        pris.add(w);
        const et = i > 0 && Math.random() < .3 && !/ du Québec$/.test(out);
        out += et ? ' et ' + w : /^[aeiouyhéèêàâîôû]/i.test(w) ? ' d’' + w : ' de ' + w;
    });
    return out;
}
function dmAvatar(n) { const p = dmHumains(window.currentRoom).find(x => x.name === n); return p && p.avatar && p.avatar.src ? p.avatar.src : null; }
function dmCouleur(n) { let h = 0; for (const ch of String(n)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h},70%,62%)`; }
function dmPastille(n, s) {
    s = s || 28; const src = dmAvatar(n), st = `width:${s}px;height:${s}px;border-radius:50%;flex-shrink:0;border:2px solid ${dmCouleur(n)}`;
    return src ? `<img src="${dmEsc(src)}" alt="" title="${dmEsc(n)}" style="${st};object-fit:cover">`
        : `<span title="${dmEsc(n)}" style="${st};display:inline-flex;align-items:center;justify-content:center;background:#1e293b;color:#e2e8f0;font-weight:800;font-size:${Math.round(s * .45)}px">${dmEsc(String(n).charAt(0).toUpperCase())}</span>`;
}
function dmArchiviste(s) { s = s || 28; return `<span title="ARCHIV-9" style="width:${s}px;height:${s}px;border-radius:50%;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;background:#082f49;border:2px solid #22d3ee;font-size:${Math.round(s * .55)}px">🤖</span>`; }
function dmSon(n) { if (typeof window.sfx === 'function') window.sfx(n); }
function dmMuet() { return typeof sysSon !== 'undefined' && !sysSon.on; }
// tic-tac : un coup de l'horloge (son d'origine de l'Expédition)
let dmHorloge = null;
function dmTic() {
    if (dmMuet()) return;
    try {
        if (!dmHorloge) { dmHorloge = new Audio('./expedition-visuel/sound/11325622-clock-ticking-sound-effect-240503.mp3'); dmHorloge.volume = .7; }
        dmHorloge.currentTime = .25; const p = dmHorloge.play(); if (p && p.catch) p.catch(() => {});
        clearTimeout(dmHorloge._t); dmHorloge._t = setTimeout(() => { try { dmHorloge.pause(); } catch (e) {} }, 550);
    } catch (e) {}
}
// « glitch » sonore : grésillements numériques quand une archive apparaît
function dmGlitch() {
    if (dmMuet() || typeof sysCtx !== 'function' || typeof sysNote !== 'function') return;
    try {
        const c = sysCtx(); if (!c) return;
        for (let i = 0; i < 9; i++) sysNote(c, 180 + Math.random() * 2400, i * 0.035 + Math.random() * 0.02, 0.03, i % 2 ? 'square' : 'sawtooth', 0.05);
        if (typeof sysBruit === 'function') { sysBruit(c, 0, 0.12, 3200, 0.18, 600); sysBruit(c, 0.2, 0.08, 1800, 0.12, 4000); }
    } catch (e) {}
}
function dmDefs(g, r) { return ((g.defs || {})['r' + (r || g.manche)]) || {}; }
function dmVotes(g, r) { return ((g.votes || {})['r' + (r || g.manche)]) || {}; }
function dmOpts(g, r) { return dmArr((g.opts || {})['r' + (r || g.manche)]); }
function dmRes(g, r) { return ((g.res || {})['r' + (r || g.manche)]) || {}; }
function dmMot(g, r) { return dmArr(g.mots)[(r || g.manche) - 1] || ['?', '', '', 'mot']; }
function dmCat(g, r) { return DM_CATS[dmMot(g, r)[3]] ? dmMot(g, r)[3] : 'mot'; }
function dmErudits(g, r) { return dmArr((g.erudits || {})['r' + (r || g.manche)]); }
// ne vote pas : connaît le mot, ou a écrit la vraie définition
function dmExclu(g, n) { return !!(dmDefs(g)[n] || {}).sait || dmErudits(g).indexOf(n) >= 0; }
function dmDureeVote(nb) { return Math.max(25, Math.min(60, 14 + nb * 5)); }
function dmDureeRevele(nb) { return nb * DM.REVELE_CARTE + 1.2 + DM.REVELE_FIN; }

// ------------------------------- Lancement (hôte) -------------------------------
window.startDictionnaireGame = function () {
    if (!window.isHost) return;
    const code = dmSalon(); if (!code || !window.mettreAJourSalonFirebase) return;
    const noms = Object.values(state.players || {}).filter(p => p && p.name && !p.isBot).map(p => p.name);
    if (noms.length < 2) { if (typeof showToast === 'function') showToast('⚠️ Il faut au moins 2 joueurs pour Archives truquées !'); return; }
    const nb = Math.max(3, Math.min(15, parseInt(document.getElementById('setting-dico-nb')?.value, 10) || 6));
    const tE = Math.max(30, Math.min(180, parseInt(document.getElementById('input-host-timer')?.value, 10) || DM.ECRIRE_DEF));
    // mots pas encore joués sur cet appareil en priorité
    let vus = []; try { vus = JSON.parse(localStorage.getItem('lmlp-dico-vus') || '[]'); } catch (e) {}
    const Q = window.DM_QUESTIONS || { mot: window.DM_MOTS || [] };
    let cats = [...document.querySelectorAll('.dm-cat-cb:checked')].map(c => c.value).filter(c => Q[c] && Q[c].length);
    if (!cats.length) cats = ['mot'];
    // une pioche par type (mots pas encore joués sur cet appareil en priorité), puis on alterne les types au hasard
    const pioches = {};
    cats.forEach(c => { const t = dmMelange(Q[c]).map(e => [e[0], e[1], e[2], c]); pioches[c] = t.filter(e => vus.indexOf(c + ':' + e[0]) < 0).concat(t.filter(e => vus.indexOf(c + ':' + e[0]) >= 0)); });
    const mots = []; let tour = dmMelange(cats);
    while (mots.length < nb && cats.some(c => pioches[c].length)) {
        if (!tour.length) tour = dmMelange(cats);
        const c = tour.shift(); if (pioches[c].length) mots.push(pioches[c].shift());
    }
    try { localStorage.setItem('lmlp-dico-vus', JSON.stringify(vus.concat(mots.map(m => m[3] + ':' + m[0])).slice(-250))); } catch (e) {}
    // sabotage d'ARCHIV-9 : une fois par partie, à partir du 2e mot (3 joueurs ou plus)
    const sabotage = mots.length >= 3 && noms.length >= 3 ? 2 + Math.floor(Math.random() * (mots.length - 1)) : 0;
    const g = { status: 'PLAYING', phase: 'ECRIRE', manche: 1, nb: mots.length, mots: mots, cats: cats, sabotage: sabotage, tE: tE, t0: Date.now(), startedAt: Date.now(), joueurs: noms };
    const upd = { status: 'IN_GAME', selectedMode: 'dictionnaire', 'settings/timer': tE, dicoGame: g };
    Object.values(state.players || {}).forEach(p => { if (p && p.name) upd[`players/${p.name}/score`] = 0; });
    window.mettreAJourSalonFirebase(code, upd);
};

// ------------------------------- Hôte : enchaînement des phases -------------------------------
function dmHote() {
    const data = window.currentRoom, g = data && data.dicoGame;
    if (!window.isHost || !g || g.status !== 'PLAYING' || data.status !== 'IN_GAME' || data.selectedMode !== 'dictionnaire') return;
    const t = dmEcoule(g), cle = g.manche + ':' + g.phase;
    if (dmC.lock === cle) return;
    const presents = dmHumains(data).map(p => p.name).filter(n => dmArr(g.joueurs).indexOf(n) >= 0);
    if (g.phase === 'ECRIRE') {
        const d = dmDefs(g), tous = presents.length && presents.every(n => d[n]);
        if ((tous && t > 1) || t > g.tE + 1.5) { dmC.lock = cle; dmOuvrirVote(g, data); }
    } else if (g.phase === 'VOTER') {
        const v = dmVotes(g), votants = presents.filter(n => !dmExclu(g, n));
        const tous = votants.every(n => v[n] && v[n].v);
        if ((tous && t > 1.5) || t > dmDureeVote(dmOpts(g).length) + 1.5) { dmC.lock = cle; dmReveler(g, data); }
    } else if (g.phase === 'REVELER') {
        if (t > dmDureeRevele(dmOpts(g).length)) { dmC.lock = cle; dmSuivant(g); }
    }
}
// fausses définitions + vraie, mélangées (avec des leurres d'ARCHIV-9 s'il y a trop peu de joueurs)
function dmOuvrirVote(g, data) {
    const mot = dmMot(g), cat = dmCat(g), d = dmDefs(g), opts = [], erudits = [];
    Object.keys(d).forEach(n => {
        const txt = dmUniformiser((d[n] && d[n].t || '').trim(), cat, true);
        if (!txt || (d[n] && d[n].sait)) return;
        if (dmProche(txt, mot[2]) || (cat === 'sigle' && dmNorm(txt) === dmNorm(mot[2]))) { erudits.push(n); return; }          // a écrit la vraie définition
        const meme = opts.find(o => dmNorm(o.t) === dmNorm(txt));
        if (meme) meme.a.push(n); else opts.push({ t: txt.slice(0, DM.MAX_TXT), a: [n] });
    });
    const Q = (window.DM_QUESTIONS || {})[cat] || window.DM_MOTS || [];
    const leurres = dmMelange(Q.filter(m => m[0] !== mot[0] && m[1] === mot[1])).concat(dmMelange(Q.filter(m => m[0] !== mot[0] && m[1] !== mot[1])));
    let k = 0;
    const ajouterLeurre = sab => {
        if (cat === 'sigle') { const t = dmUniformiser(dmSigleLeurre(mot[0]), cat); opts.push(Object.assign({ t: t, a: ['#'] }, sab ? { sab: 1 } : {})); return; }
        for (; k < leurres.length; k++) { const t = dmUniformiser(leurres[k][2], cat); if (!opts.some(o => dmNorm(o.t) === dmNorm(t))) { opts.push(Object.assign({ t: t, a: ['#'] }, sab ? { sab: 1 } : {})); k++; return; } } };
    while (opts.length < 2 && (cat === 'sigle' || k < leurres.length)) ajouterLeurre(false);
    if (g.sabotage === g.manche) ajouterLeurre(true);      // ARCHIV-9 glisse un leurre parmi les définitions des joueurs
    opts.push({ t: dmUniformiser(mot[2], cat), a: [], vrai: 1 });
    const liste = dmMelange(opts).map((o, i) => Object.assign(o, { id: DM_LETTRES[i] }));
    dmEcrire({ [`dicoGame/opts/r${g.manche}`]: liste, [`dicoGame/erudits/r${g.manche}`]: erudits.length ? erudits : null, 'dicoGame/phase': 'VOTER', 'dicoGame/t0': Date.now() });
}
function dmReveler(g, data) {
    const opts = dmOpts(g), v = dmVotes(g), joueurs = dmArr(g.joueurs), erudits = dmArr((g.erudits || {})['r' + g.manche]);
    const p = {}; joueurs.forEach(n => p[n] = { pts: 0, trouve: 0, pieges: 0, coeurs: 0, erudit: 0 });
    const parId = {}; opts.forEach(o => parId[o.id] = o);
    Object.keys(v).forEach(n => {
        const o = parId[v[n].v], c = parId[v[n].c];
        if (o && p[n] && !dmExclu(g, n)) {
            if (o.vrai) { p[n].trouve = 1; p[n].pts += 2; }
            else dmArr(o.a).forEach(a => { if (a !== n && p[a]) { p[a].pieges++; p[a].pts += 1; } });
        }
        if (c && !c.vrai && !dmExclu(g, n)) dmArr(c.a).forEach(a => { if (a !== n && p[a]) { p[a].coeurs++; p[a].pts += 1; } });
    });
    erudits.forEach(n => { if (p[n]) { p[n].erudit = 1; p[n].pts += 3; } });
    const upd = { 'dicoGame/phase': 'REVELER', 'dicoGame/t0': Date.now(), [`dicoGame/res/r${g.manche}`]: p };
    dmHumains(data).forEach(pl => { if (p[pl.name]) upd[`players/${pl.name}/score`] = (pl.score || 0) + p[pl.name].pts; });
    dmEcrire(upd);
}
function dmSuivant(g) {
    if (g.manche >= g.nb) { dmEcrire({ 'dicoGame/status': 'FINISHED', 'dicoGame/phase': 'FIN' }); return; }
    dmEcrire({ 'dicoGame/manche': g.manche + 1, 'dicoGame/phase': 'ECRIRE', 'dicoGame/t0': Date.now() });
}
window.dmPasser = function () {
    const g = window.currentRoom && window.currentRoom.dicoGame;
    if (!window.isHost || !g || g.phase !== 'REVELER') return;
    dmC.lock = g.manche + ':REVELER'; dmSuivant(g);
};

// ------------------------------- Actions des joueurs -------------------------------
window.dmEnvoyer = function () {
    const g = window.currentRoom && window.currentRoom.dicoGame, me = dmMe(), ta = document.getElementById('dm-saisie');
    if (!g || g.phase !== 'ECRIRE' || !ta) return;
    const brut = ta.value.replace(/\s+/g, ' ').trim().slice(0, DM.MAX_TXT);
    const txt = dmUniformiser(brut, dmCat(g), true);
    if (brut.length < 3) { ta.classList.add('dm-erreur'); setTimeout(() => ta.classList.remove('dm-erreur'), 500); dmSon('erreur'); return; }
    dmC.saisie = ''; dmSon('sonar');
    dmEcrire({ [`dicoGame/defs/r${g.manche}/${me}`]: { t: txt } });
};
window.dmJeSais = function () {
    const g = window.currentRoom && window.currentRoom.dicoGame, me = dmMe();
    if (!g || g.phase !== 'ECRIRE') return;
    if (!confirm('Vous connaissez déjà la réponse ? Vous ne pourrez ni écrire ni voter pour cette manche.')) return;
    dmEcrire({ [`dicoGame/defs/r${g.manche}/${me}`]: { sait: 1 } });
};
window.dmModifier = function () {
    const g = window.currentRoom && window.currentRoom.dicoGame, me = dmMe(), d = g && dmDefs(g)[me];
    if (!g || g.phase !== 'ECRIRE') return;
    dmC.saisie = (d && d.t) || '';
    dmEcrire({ [`dicoGame/defs/r${g.manche}/${me}`]: null });
};
window.dmVoter = function (id) {
    const g = window.currentRoom && window.currentRoom.dicoGame, me = dmMe();
    if (!g || g.phase !== 'VOTER' || dmArr(g.joueurs).indexOf(me) < 0) return;
    const o = dmOpts(g).find(x => x.id === id); if (!o || dmArr(o.a).indexOf(me) >= 0) return;
    if (dmExclu(g, me)) return;
    dmSon('clic'); dmEcrire({ [`dicoGame/votes/r${g.manche}/${me}/v`]: id });
};
window.dmCoeur = function (id, ev) {
    if (ev) ev.stopPropagation();
    const g = window.currentRoom && window.currentRoom.dicoGame, me = dmMe();
    if (!g || g.phase !== 'VOTER' || dmArr(g.joueurs).indexOf(me) < 0) return;
    const o = dmOpts(g).find(x => x.id === id); if (!o || dmArr(o.a).indexOf(me) >= 0) return;
    const deja = (dmVotes(g)[me] || {}).c === id;
    dmSon('argent'); dmEcrire({ [`dicoGame/votes/r${g.manche}/${me}/c`]: deja ? null : id });
};

// ------------------------------- Affichage -------------------------------
window.renderDictionnaireScreen = function (data) {
    dmC.data = data;
    const g = data && data.dicoGame; if (!g) return;
    dmStyle();
    if (g.status === 'FINISHED') { dmFin(data, g); return; }
    try { dmMaj(data, g); } catch (e) { console.error('Archives truquées (affichage) :', e); }
    if (!dmC.ticker) dmC.ticker = setInterval(dmBoucle, 200);
};
function dmBoucle() {
    try {
        const data = window.currentRoom, g = data && data.dicoGame;
        if (!g || data.status !== 'IN_GAME' || data.selectedMode !== 'dictionnaire') { clearInterval(dmC.ticker); dmC.ticker = null; return; }
        if (g.status !== 'PLAYING') return;
        if (window.isHost) dmHote();
        dmMaj(data, g);
    } catch (e) { console.error('Archives truquées (boucle) :', e); }
}
function dmMaj(data, g) {
    const cle = g.startedAt + ':' + g.manche + ':' + g.phase;
    if (dmC.cle !== cle || !document.getElementById('dm-root')) {
        dmC.cle = cle; dmC.etapeSon = -1;
        if (typeof showScreen === 'function') showScreen('screen-generic-game');
        const t = document.getElementById('generic-game-title'); if (t) t.innerText = '📜 Archives truquées';
        const zone = document.getElementById('generic-game-content'); if (!zone) return;
        zone.innerHTML = `<div id="dm-root"><div class="dm-entete"><div><div class="dm-sur">ARCHIVES TRUQUÉES · ${dmEsc(({ ECRIRE: 'RÉDACTION', VOTER: 'VOTE', REVELER: 'RÉVÉLATION' })[g.phase] || '')}</div>
            <div class="dm-manche">Archive ${g.manche} / ${g.nb}</div></div><div class="dm-chrono" id="dm-chrono"></div></div>
            <div class="dm-barre"><i id="dm-temps"></i></div>
            ${dmCarteMot(g)}<div id="dm-zone"></div><div class="dm-equipage" id="dm-equipage"></div></div>`;
        if (g.phase === 'ECRIRE') { dmSon(g.manche > 1 ? 'tour' : 'depart'); setTimeout(dmGlitch, 180); }
        if (g.phase === 'VOTER') dmSon('carte');
    }
    const t = dmEcoule(g), nbO = dmOpts(g).length;
    const duree = g.phase === 'ECRIRE' ? g.tE : g.phase === 'VOTER' ? dmDureeVote(nbO) : dmDureeRevele(nbO);
    const reste = Math.max(0, Math.ceil(duree - t));
    const ch = document.getElementById('dm-chrono'); if (ch) { const s = g.phase === 'REVELER' ? '' : '⏱ ' + reste + ' s'; if (ch.textContent !== s) ch.textContent = s; ch.classList.toggle('dm-urgent', g.phase !== 'REVELER' && reste <= 10); }
    if (g.phase !== 'REVELER' && reste <= 10 && reste > 0 && dmC.dernierTic !== cle + ':' + reste) { dmC.dernierTic = cle + ':' + reste; dmTic(); }
    const gt = document.getElementById('generic-game-timer'); if (gt) gt.innerText = g.phase === 'REVELER' ? 'Révélation' : reste + 's';
    const br = document.getElementById('dm-temps'); if (br) br.style.width = Math.max(0, 100 - 100 * t / duree) + '%';
    if (g.phase === 'ECRIRE') dmEcranEcrire(data, g);
    else if (g.phase === 'VOTER') dmEcranVoter(data, g);
    else if (g.phase === 'REVELER') dmEcranReveler(data, g, t);
    dmEquipage(data, g);
}
function dmCarteMot(g) {
    const m = dmMot(g), C = DM_CATS[dmCat(g)], num = (0x1A2F + g.manche * 97 + (g.startedAt % 1000)).toString(16).toUpperCase();
    return `<div class="dm-carte"><div class="dm-scan"></div>
        <div class="dm-ref">FICHIER RÉCUPÉRÉ N° 0x${num} · ${C.i} ${dmEsc(C.n.toUpperCase())}</div>
        <div class="dm-mot${m[0].length > 18 ? ' long' : ''}">${dmEsc(m[0])}</div><div class="dm-nature">${dmEsc(m[1])}</div>
        <div class="dm-question">${dmEsc(C.q)}</div></div>`;
}
// ---- 1) rédaction ----
function dmEcranEcrire(data, g) {
    const zone = document.getElementById('dm-zone'); if (!zone) return;
    const me = dmMe(), d = dmDefs(g)[me], joue = dmArr(g.joueurs).indexOf(me) >= 0;
    const etat = !joue ? 'spec' : !d ? 'saisie' : d.sait ? 'sait' : 'envoye';
    if (zone.dataset.etat === etat && etat === 'saisie') return;      // ne pas effacer ce que le joueur tape
    zone.dataset.etat = etat;
    if (etat === 'spec') { dmHTML(zone, `<div class="dm-info">👁️ Vous observez cette manche : l’équipage rédige ses fausses définitions.</div>`); return; }
    if (etat === 'sait') { dmHTML(zone, `<div class="dm-info">🎓 Vous connaissez ce mot : vous ne rédigez pas et ne votez pas pour cette manche. Pas de triche, explorateur !</div>`); return; }
    if (etat === 'envoye') {
        dmHTML(zone, `<div class="dm-envoye"><div class="dm-sur" style="color:#6ee7b7">✓ DÉFINITION TRANSMISE À ARCHIV-9</div>
            <div class="dm-def-moi">« ${dmEsc(d.t)} »</div><button class="dm-btn2" onclick="dmModifier()">✏️ Modifier</button>
            <div class="dm-attente">En attente du reste de l’équipage…</div></div>`);
        return;
    }
    zone._h = '';
    zone.innerHTML = `<div class="dm-saisie-boite">
        <label class="dm-sur" for="dm-saisie">${DM_CATS[dmCat(g)].p}</label>
        <textarea id="dm-saisie" maxlength="${DM.MAX_TXT}" rows="3" placeholder="${dmEsc(DM_CATS[dmCat(g)].ph)}"></textarea>
        <div class="dm-ligne"><span class="dm-astuce">${dmEsc(DM_CATS[dmCat(g)].a)}</span><span id="dm-compte">0 / ${DM.MAX_TXT}</span></div>
        <div class="dm-ligne"><button class="dm-btn2" onclick="dmJeSais()">🎓 Je connais la réponse</button><button class="dm-btn" onclick="dmEnvoyer()">Transmettre ⟶</button></div></div>`;
    const ta = document.getElementById('dm-saisie');
    ta.value = dmC.saisie || '';
    const cpt = () => { dmC.saisie = ta.value; const c = document.getElementById('dm-compte'); if (c) c.textContent = ta.value.length + ' / ' + DM.MAX_TXT; };
    ta.addEventListener('input', cpt); cpt();
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); window.dmEnvoyer(); } });
    if (!('ontouchstart' in window)) setTimeout(() => ta.focus(), 50);
}
// ---- 2) vote ----
function dmEcranVoter(data, g) {
    const zone = document.getElementById('dm-zone'); if (!zone) return;
    const me = dmMe(), opts = dmOpts(g), v = dmVotes(g)[me] || {}, joue = dmArr(g.joueurs).indexOf(me) >= 0, sait = (dmDefs(g)[me] || {}).sait, erudit = dmErudits(g).indexOf(me) >= 0;
    const peut = joue && !sait && !erudit;
    const consigne = !joue ? '👁️ Vous observez le vote.' : erudit ? '🎓 Bravo : vous avez écrit la vraie définition (+3) ! Vous ne votez pas cette manche.' : sait ? '🎓 Vous connaissez ce mot : vous ne votez pas cette manche.'
        : v.v ? '✓ Vote enregistré : vous pouvez encore changer d’avis.' : 'Laquelle est la <b>vraie</b> réponse ? Touchez-la pour voter.';
    dmHTML(zone, `<div class="dm-consigne">${consigne}${peut ? ' <span class="dm-astuce">😂 = coup de cœur pour la plus drôle (+1 à son auteur)</span>' : ''}</div>
        <div class="dm-liste">${opts.map(o => {
            const moi = dmArr(o.a).indexOf(me) >= 0, choisi = v.v === o.id, coeur = v.c === o.id;
            return `<div class="dm-opt${choisi ? ' choisi' : ''}${moi ? ' moi' : ''}${peut && !moi ? ' cliquable' : ''}" ${peut && !moi ? `onclick="dmVoter('${o.id}')"` : ''}>
                <span class="dm-lettre">${o.id}</span><span class="dm-texte">${dmEsc(o.t)}${moi ? '<em class="dm-votre"> (votre définition)</em>' : ''}</span>
                ${peut && !moi ? `<button class="dm-coeur${coeur ? ' actif' : ''}" title="Coup de cœur" onclick="dmCoeur('${o.id}', event)">😂</button>` : ''}</div>`;
        }).join('')}</div>`);
}
// ---- 3) révélation ----
function dmEcranReveler(data, g, t) {
    const zone = document.getElementById('dm-zone'); if (!zone) return;
    const opts = dmOpts(g), v = dmVotes(g), res = dmRes(g), me = dmMe();
    const voix = id => Object.keys(v).filter(n => v[n] && v[n].v === id);
    const coeurs = id => Object.keys(v).filter(n => v[n] && v[n].c === id).length;
    // ordre : les leurres et fausses définitions par nombre de voix croissant, la vraie en dernier
    const ordre = opts.filter(o => !o.vrai).sort((a, b) => voix(a.id).length - voix(b.id).length).concat(opts.filter(o => o.vrai));
    const etape = Math.floor((t - 0.6) / DM.REVELE_CARTE), fin = t > ordre.length * DM.REVELE_CARTE + 1.2;
    if (etape !== dmC.etapeSon && etape >= 0 && etape < ordre.length) {
        dmC.etapeSon = etape;
        if (ordre[etape].sab) { dmGlitch(); dmSon('alarme'); }
        else dmSon(ordre[etape].vrai ? 'victoire' : (voix(ordre[etape].id).length ? 'touche' : 'clic'));
    }
    const cartes = ordre.map((o, i) => {
        if (i > etape) return `<div class="dm-opt cache"><span class="dm-lettre">${o.id}</span><span class="dm-texte">${dmEsc(o.t)}</span></div>`;
        const vx = voix(o.id), c = coeurs(o.id), auteurs = dmArr(o.a);
        const qui = o.vrai ? `<span class="dm-officiel">✅ DÉFINITION OFFICIELLE</span>`
            : o.sab ? `<span class="dm-auteur dm-sabotage">${dmArchiviste(24)} 💀 SABOTAGE D’ARCHIV-9 : leurre glissé parmi vos définitions !</span>`
            : auteurs[0] === '#' ? `<span class="dm-auteur">${dmArchiviste(24)} leurre d’ARCHIV-9</span>`
            : `<span class="dm-auteur">${auteurs.map(a => dmPastille(a, 24)).join('')} écrite par <b>${auteurs.map(dmEsc).join(' et ')}</b></span>`;
        return `<div class="dm-opt revele${o.vrai ? ' vraie' : ''}${o.sab ? ' sab' : ''}${i === etape && !fin ? ' focus' : ''}">
            <span class="dm-lettre">${o.id}</span><div class="dm-texte">${dmEsc(o.t)}<div class="dm-meta">${qui}
            <span class="dm-voix">${vx.length ? `${o.vrai ? 'trouvée par' : 'a piégé'} ${vx.map(n => dmPastille(n, 22)).join('')}` : (o.vrai ? '<i>personne ne l’a trouvée !</i>' : '<i>aucune voix</i>')}${c ? ` · 😂×${c}` : ''}</span></div></div></div>`;
    }).join('');
    const erud = dmArr((g.erudits || {})['r' + g.manche]);
    let bilan = '';
    if (fin) {
        const L = dmArr(g.joueurs).map(n => ({ n: n, r: res[n] || {}, s: ((dmHumains(data).find(p => p.name === n) || {}).score) || 0 })).sort((a, b) => b.s - a.s);
        bilan = `<div class="dm-bilan"><div class="dm-sur">RAPPORT D’ARCHIV-9</div>
            ${erud.length ? `<div class="dm-info" style="margin:6px 0">🎓 ${erud.map(dmEsc).join(', ')} ${erud.length > 1 ? 'ont' : 'a'} écrit la vraie définition : +3 !</div>` : ''}
            ${L.map(x => `<div class="dm-score${x.n === me ? ' moi' : ''}">${dmPastille(x.n, 26)}<b>${dmEsc(x.n)}</b>
                <span class="dm-detail">${[x.r.trouve ? '📚 trouvée +2' : '', x.r.pieges ? `🎭 ${x.r.pieges} piégé${x.r.pieges > 1 ? 's' : ''} +${x.r.pieges}` : '', x.r.coeurs ? `😂 +${x.r.coeurs}` : '', x.r.erudit ? '🎓 +3' : ''].filter(Boolean).join(' · ') || '—'}</span>
                <span class="dm-gain">+${x.r.pts || 0}</span><span class="dm-total">${x.s}</span></div>`).join('')}
            <div class="dm-ligne" style="justify-content:center;margin-top:8px"><span class="dm-astuce">${g.manche >= g.nb ? 'Résultats finaux' : 'Mot suivant'} dans <b id="dm-suite"></b> s</span>
            ${window.isHost ? '<button class="dm-btn" onclick="dmPasser()">Passer ⏭</button>' : ''}</div></div>`;
    }
    dmHTML(zone, `<div class="dm-liste">${cartes}</div>${bilan}`);
    const s = document.getElementById('dm-suite'); if (s) s.textContent = Math.max(0, Math.ceil(dmDureeRevele(opts.length) - t));
}
// ---- statut de l'équipage ----
function dmEquipage(data, g) {
    const el = document.getElementById('dm-equipage'); if (!el) return;
    if (g.phase === 'REVELER') { dmHTML(el, ''); return; }
    const d = dmDefs(g), v = dmVotes(g), presents = new Set(dmHumains(data).map(p => p.name));
    dmHTML(el, dmArr(g.joueurs).map(n => {
        const ok = g.phase === 'ECRIRE' ? !!d[n] : dmExclu(g, n) || !!(v[n] && v[n].v);
        const txt = !presents.has(n) ? 'absent' : g.phase === 'ECRIRE' ? (d[n] ? (d[n].sait ? '🎓 connaît' : '✓ prêt') : '✍️ écrit…') : (dmExclu(g, n) ? '🎓' : ok ? '✓ a voté' : '🤔 hésite…');
        return `<span class="dm-membre${ok ? ' ok' : ''}${presents.has(n) ? '' : ' absent'}">${dmPastille(n, 22)}${dmEsc(n)} <i>${txt}</i></span>`;
    }).join(''));
}

// ------------------------------- Fin de partie -------------------------------
function dmFin(data, g) {
    const cle = String(g.startedAt);
    if (dmC.fini === cle) return; dmC.fini = cle;
    clearInterval(dmC.ticker); dmC.ticker = null;
    const joueurs = dmArr(g.joueurs), tot = {};
    joueurs.forEach(n => tot[n] = { pieges: 0, trouve: 0, coeurs: 0 });
    let meilleure = null;
    for (let r = 1; r <= g.nb; r++) {
        const res = dmRes(g, r), v = dmVotes(g, r);
        Object.keys(res).forEach(n => { if (tot[n]) { tot[n].pieges += res[n].pieges || 0; tot[n].trouve += res[n].trouve || 0; tot[n].coeurs += res[n].coeurs || 0; } });
        dmOpts(g, r).forEach(o => {
            if (o.vrai || dmArr(o.a)[0] === '#') return;
            const n = Object.keys(v).filter(x => v[x] && v[x].v === o.id).length;
            if (n && (!meilleure || n > meilleure.n)) meilleure = { n: n, t: o.t, a: dmArr(o.a), mot: (dmArr(g.mots)[r - 1] || [])[0] };
        });
    }
    const scores = {}; dmHumains(data).forEach(p => scores[p.name] = p.score || 0);
    const L = joueurs.map(n => ({ n: n, s: scores[n] || 0 })).sort((a, b) => b.s - a.s);
    const prix = (cle2, titre, icone) => { const best = joueurs.slice().sort((a, b) => tot[b][cle2] - tot[a][cle2])[0]; return best && tot[best][cle2] ? `<div class="dm-prix">${icone} <b>${titre}</b> ${dmPastille(best, 22)} ${dmEsc(best)} <span>(${tot[best][cle2]})</span></div>` : ''; };
    const podium = [1, 0, 2].map(i => L[i]).map((p, k) => !p ? '<div></div>' : `<div style="display:flex;flex-direction:column;align-items:center;gap:6px">
        ${['🥈', '🥇', '🥉'][k]}${dmPastille(p.n, [46, 60, 40][k])}<b style="font-size:13px">${dmEsc(p.n)}</b>
        <div style="width:100%;height:${[70, 100, 50][k]}px;border-radius:10px 10px 0 0;display:flex;justify-content:center;padding-top:6px;font:900 15px ui-monospace,monospace;background:linear-gradient(180deg,${['#94a3b8', '#22d3ee', '#b45309'][k]},rgba(15,23,42,.6));color:#0b0b14">${p.s} pts</div></div>`).join('');
    const lb = document.getElementById('final-leaderboard');
    if (lb) lb.innerHTML = `<div style="text-align:left;color:#e2e8f0">
        <div style="text-align:center;font:800 10px ui-monospace,monospace;letter-spacing:.24em;color:#67e8f9;margin-bottom:10px">📜 ARCHIVES TRUQUÉES : FIN DE LA SESSION</div>
        <div style="display:grid;grid-template-columns:1fr 1.15fr 1fr;gap:10px;align-items:end;max-width:420px;margin:0 auto 12px">${podium}</div>
        <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:12px">${L.slice(3).map((p, k) => `<div style="display:flex;justify-content:space-between;padding:6px 10px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;font-size:12px"><span>#${k + 4} ${dmEsc(p.n)}</span><b style="color:#67e8f9">${p.s} pts</b></div>`).join('')}</div>
        <div style="display:flex;flex-direction:column;gap:5px">${prix('pieges', 'Maître menteur', '🎭')}${prix('trouve', 'Dictionnaire vivant', '📚')}${prix('coeurs', 'Plume d’or', '😂')}</div>
        ${meilleure ? `<div style="margin-top:10px;padding:10px 12px;border-radius:12px;border:1px solid rgba(167,139,250,.5);background:rgba(76,29,149,.18);font-size:12px">
            <div style="font:800 10px ui-monospace,monospace;letter-spacing:.2em;color:#c4b5fd;margin-bottom:4px">LE PLUS GROS MENSONGE</div>
            <b>${dmEsc(meilleure.mot || '')}</b> : « ${dmEsc(meilleure.t)} »<br><span style="color:#94a3b8">par ${meilleure.a.map(dmEsc).join(' et ')}, a piégé ${meilleure.n} joueur${meilleure.n > 1 ? 's' : ''}</span></div>` : ''}</div>`;
    if (typeof showScreen === 'function') showScreen('screen-results');
    dmSon('victoire');
}

// ------------------------------- Style -------------------------------
function dmStyle() {
    if (document.getElementById('dm-style')) return;
    const st = document.createElement('style'); st.id = 'dm-style';
    st.textContent = `
    #dm-root{width:100%;max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:12px;color:#e2e8f0}
    #dm-root .dm-entete{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(2,6,23,.75);border:1px solid rgba(34,211,238,.35)}
    #dm-root .dm-sur{font:800 10px ui-monospace,monospace;letter-spacing:.24em;color:#67e8f9}
    #dm-root .dm-manche{font:900 16px system-ui,sans-serif;color:#f8fafc;margin-top:2px}
    #dm-root .dm-chrono{font:900 22px ui-monospace,monospace;color:#fbbf24}
    #dm-root .dm-chrono.dm-urgent{color:#f87171;animation:dmPulse .8s infinite}
    #dm-root .dm-barre{height:4px;border-radius:99px;background:#0f172a;overflow:hidden;margin-top:-6px}
    #dm-root .dm-barre i{display:block;height:100%;background:linear-gradient(90deg,#22d3ee,#a78bfa);transition:width .25s linear}
    #dm-root .dm-carte{position:relative;overflow:hidden;text-align:center;padding:20px 16px 18px;border-radius:18px;background:radial-gradient(ellipse at 50% 0%,rgba(14,116,144,.35),rgba(2,6,23,.92) 70%);border:1px solid rgba(103,232,249,.5);box-shadow:0 0 30px rgba(34,211,238,.15),inset 0 0 30px rgba(34,211,238,.08)}
    #dm-root .dm-scan{position:absolute;left:0;right:0;height:40%;background:linear-gradient(180deg,transparent,rgba(103,232,249,.12),transparent);animation:dmScan 3.2s linear infinite;pointer-events:none}
    #dm-root .dm-ref{font:700 9px ui-monospace,monospace;letter-spacing:.2em;color:#7dd3fc;opacity:.8}
    #dm-root .dm-mot{font:900 clamp(30px,6.5vw,54px)/1.1 Georgia,'Times New Roman',serif;letter-spacing:.03em;color:#f0fdff;text-shadow:0 0 18px rgba(34,211,238,.6);margin:10px 0 4px;animation:dmGlitch 4s infinite;word-break:break-word}
    #dm-root .dm-nature{font:italic 600 14px Georgia,serif;color:#a5b4fc}
    #dm-root .dm-mot.long{font-size:clamp(22px,4.6vw,38px)}
    #dm-root .dm-question{margin-top:8px;font:700 13px system-ui,sans-serif;color:#e0f2fe;opacity:.85}
    #dm-root .dm-opt.sab{border-color:#f43f5e;background:rgba(76,5,25,.55);animation:dmApparait .5s ease both,dmGlitchBox .35s steps(2) 3}
    #dm-root .dm-sabotage{color:#fda4af;font-weight:900;letter-spacing:.03em}
    #dm-root .dm-saisie-boite,#dm-root .dm-envoye,#dm-root .dm-bilan{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:16px;background:rgba(2,6,23,.72);border:1px solid #1e3a5f}
    #dm-root textarea{width:100%;resize:none;padding:12px 14px;border-radius:12px;background:#020617;border:1px solid rgba(103,232,249,.45);color:#f8fafc;font:500 16px Georgia,serif;outline:none}
    #dm-root textarea:focus{border-color:#22d3ee;box-shadow:0 0 0 3px rgba(34,211,238,.18)}
    #dm-root textarea.dm-erreur{animation:dmSecoue .4s;border-color:#f87171}
    #dm-root .dm-ligne{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
    #dm-root .dm-astuce{font-size:11.5px;color:#94a3b8}
    #dm-root #dm-compte{font:700 11px ui-monospace,monospace;color:#64748b}
    #dm-root .dm-btn{padding:10px 18px;border-radius:12px;border:none;background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;font-weight:900;letter-spacing:.04em;cursor:pointer;box-shadow:0 0 18px rgba(34,211,238,.3)}
    #dm-root .dm-btn:hover{filter:brightness(1.15)}
    #dm-root .dm-btn2{padding:8px 14px;border-radius:12px;border:1px solid #334155;background:rgba(15,23,42,.8);color:#cbd5e1;font-weight:700;font-size:12.5px;cursor:pointer;align-self:flex-start}
    #dm-root .dm-btn2:hover{border-color:#67e8f9;color:#67e8f9}
    #dm-root .dm-def-moi{font:500 16px Georgia,serif;color:#e0f2fe}
    #dm-root .dm-attente,#dm-root .dm-info{font-size:12.5px;color:#94a3b8}
    #dm-root .dm-info{padding:12px 14px;border-radius:14px;background:rgba(2,6,23,.7);border:1px dashed #334155;text-align:center}
    #dm-root .dm-consigne{text-align:center;font-size:13.5px;color:#e2e8f0}
    #dm-root .dm-consigne .dm-astuce{display:block;margin-top:2px}
    #dm-root .dm-liste{display:flex;flex-direction:column;gap:8px}
    #dm-root .dm-opt{position:relative;display:flex;align-items:flex-start;gap:12px;padding:12px 14px;border-radius:14px;background:rgba(15,23,42,.85);border:1px solid #1e293b;transition:transform .15s,border-color .2s,box-shadow .2s,opacity .3s}
    #dm-root .dm-opt.cliquable{cursor:pointer}
    #dm-root .dm-opt.cliquable:hover{border-color:#67e8f9;transform:translateX(3px)}
    #dm-root .dm-opt.choisi{border-color:#22d3ee;background:rgba(8,47,73,.85);box-shadow:0 0 0 2px rgba(34,211,238,.35),0 0 22px rgba(34,211,238,.2)}
    #dm-root .dm-opt.moi{opacity:.55}
    #dm-root .dm-opt.cache{opacity:.35;filter:blur(.6px)}
    #dm-root .dm-opt.revele{animation:dmApparait .5s ease both}
    #dm-root .dm-opt.focus{border-color:#a78bfa;box-shadow:0 0 22px rgba(167,139,250,.35)}
    #dm-root .dm-opt.vraie{border-color:#34d399;background:rgba(6,78,59,.45);box-shadow:0 0 28px rgba(52,211,153,.35)}
    #dm-root .dm-lettre{flex-shrink:0;width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font:900 15px ui-monospace,monospace;background:#020617;border:1px solid #334155;color:#67e8f9}
    #dm-root .dm-opt.choisi .dm-lettre{background:#22d3ee;color:#020617;border-color:#22d3ee}
    #dm-root .dm-opt.vraie .dm-lettre{background:#34d399;color:#022c22;border-color:#34d399}
    #dm-root .dm-texte{flex:1;font:500 15.5px/1.35 Georgia,serif;color:#f1f5f9;padding-top:4px}
    #dm-root .dm-votre{font:italic 12px system-ui,sans-serif;color:#94a3b8}
    #dm-root .dm-coeur{flex-shrink:0;font-size:18px;width:38px;height:34px;border-radius:10px;border:1px solid #334155;background:#020617;cursor:pointer;filter:grayscale(1);opacity:.55;transition:all .15s}
    #dm-root .dm-coeur:hover{opacity:1;filter:none}
    #dm-root .dm-coeur.actif{filter:none;opacity:1;border-color:#fbbf24;background:rgba(251,191,36,.15);transform:scale(1.08)}
    #dm-root .dm-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 12px;margin-top:8px;font:600 12px system-ui,sans-serif;color:#cbd5e1}
    #dm-root .dm-meta span{display:inline-flex;align-items:center;gap:4px}
    #dm-root .dm-officiel{color:#6ee7b7;font-weight:900;letter-spacing:.06em}
    #dm-root .dm-voix i{color:#64748b}
    #dm-root .dm-score{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;background:#0b1222;font-size:13px}
    #dm-root .dm-score.moi{border:1px solid rgba(103,232,249,.4)}
    #dm-root .dm-detail{flex:1;font-size:11.5px;color:#94a3b8}
    #dm-root .dm-gain{font:900 14px ui-monospace,monospace;color:#6ee7b7;min-width:34px;text-align:right}
    #dm-root .dm-total{font:800 13px ui-monospace,monospace;color:#67e8f9;min-width:34px;text-align:right}
    #dm-root .dm-equipage{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
    #dm-root .dm-membre{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border-radius:99px;background:rgba(15,23,42,.8);border:1px solid #1e293b;font-size:12px}
    #dm-root .dm-membre i{font-style:normal;color:#94a3b8;font-size:11px}
    #dm-root .dm-membre.ok{border-color:rgba(52,211,153,.5)}
    #dm-root .dm-membre.ok i{color:#6ee7b7}
    #dm-root .dm-membre.absent{opacity:.4}
    .dm-prix{display:flex;align-items:center;gap:7px;padding:7px 10px;border-radius:10px;background:#0b1222;font-size:12.5px}
    .dm-prix span{color:#94a3b8}
    @keyframes dmScan{from{top:-40%}to{top:100%}}
    @keyframes dmGlitch{0%,92%,100%{transform:none;opacity:1}93%{transform:translateX(-2px) skewX(-4deg);opacity:.8}95%{transform:translateX(2px);opacity:.9}97%{transform:none;opacity:.7}}
    @keyframes dmApparait{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
    @keyframes dmPulse{50%{opacity:.5}}
    @keyframes dmGlitchBox{0%{transform:translate(-3px,1px) skewX(-6deg);filter:hue-rotate(90deg)}50%{transform:translate(3px,-1px);filter:none}100%{transform:none}}
    @keyframes dmSecoue{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
    @media (max-width:640px){#dm-root .dm-texte{font-size:14.5px}#dm-root .dm-opt{padding:10px 11px;gap:9px}}`;
    document.head.appendChild(st);
}
