// =====================================================================
//  ÉCRAN TÉLÉ (spectateur d'affichage)
//  Sur la télé : accueil → code du salon → « 📺 Écran télé ». La télé ne joue pas : elle n'est pas dans la
//  liste des joueurs, elle écoute le salon et affiche le jeu en grand pendant que tout le monde joue sur
//  son téléphone. Dans le salon, elle montre un QR code et le code pour rejoindre.
//  Vues détaillées : Quiz (Examen de l'Académie) et tous les modes du moteur « manches »
//  (Calcul de trajectoire, Liaison psychique, Marché noir, Simulateur de pilotage, Code d'accès du sas,
//  Conseil de bord). Les autres modes ont une vue générale (jeu en cours + scores en direct).
//  Données : salons/<code>/teles/<id> (présence de la télé).
// =====================================================================

const TV = { code: '', id: '', data: null, arret: null, ticker: null, cle: '', cleanups: [], mchCle: '', qrUrl: '', reveilEcran: null };
const TV_QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
const TV_SANS_DIRECT = { reflexes: '⚡ Les pilotes réagissent sur leur téléphone…' };      // manches où la télé n'imite pas le jeu

function tvEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function tvArr(v) { return Array.isArray(v) ? v.filter(x => x != null) : Object.values(v || {}); }
function tvJoueurs(d) { return Object.values((d && d.players) || {}).filter(p => p && p.name && !p.isBot); }
function tvHTML(el, h) { if (el && el._h !== h) { el._h = h; el.innerHTML = h; } }
function tvAvatar(d, n, s) {
    const p = tvJoueurs(d).find(x => x.name === n), src = p && p.avatar && p.avatar.src; s = s || 44;
    let h = 0; for (const ch of String(n)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    const st = `width:${s}px;height:${s}px;border-radius:50%;flex-shrink:0;border:3px solid hsl(${h},70%,60%)`;
    return src ? `<img src="${tvEsc(src)}" alt="" style="${st};object-fit:cover">`
        : `<span style="${st};display:inline-flex;align-items:center;justify-content:center;background:#1e293b;color:#e2e8f0;font-weight:900;font-size:${Math.round(s * .45)}px">${tvEsc(String(n).charAt(0).toUpperCase())}</span>`;
}
// nom, icône et description d'un mode, lus sur son bouton dans la bibliothèque des protocoles
function tvInfoMode(cle) {
    const b = document.getElementById('protocol-btn-' + cle), o = b && b.getAttribute('onclick') || '';
    const m = o.match(/selectProtocol\('((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'/);
    return m ? { n: m[1], i: m[2], d: m[3] } : { n: cle || 'Jeu', i: '🎮', d: '' };
}
function tvUrlRejoindre(code) { return location.origin + location.pathname + '?salon=' + encodeURIComponent(code); }

// ------------------------------- Connexion de la télé -------------------------------
window.devenirEcranTele = function () {
    const champ = document.getElementById('input-room');
    const code = (champ && champ.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) { alert('Entrez d’abord le code du salon à afficher sur la télé.'); if (champ) champ.focus(); return; }
    if (!window.get || !window.db) return;
    window.get(window.ref(window.db, 'salons/' + code)).then(snap => {
        if (!snap.exists()) { alert('Salon introuvable.'); return; }
        tvDemarrer(code);
    }).catch(err => { console.error('Écran télé :', err); alert('Connexion impossible.'); });
};
function tvDemarrer(code) {
    TV.code = code; TV.id = 'tv' + Math.random().toString(36).slice(2, 8);
    TV.sonDes = Date.now() + 2500; TV.sons = {}; TV.cpt = {};      // pas de rafale de sons à la connexion
    window.estTele = true;
    try { localStorage.setItem('lmlp-tele', code); localStorage.setItem('lmlp-tele-dernier', code); } catch (e) {}
    const presence = window.ref(window.db, 'salons/' + code + '/teles/' + TV.id);
    window.set(presence, { t: Date.now() }).catch(() => {});
    try { window.onDisconnect(presence).remove(); } catch (e) {}
    tvStyle(); tvCadre(); document.body.classList.add('tv-pret');
    TV.activite = Date.now();
    TV.arret = window.onValue(window.ref(window.db, 'salons/' + code), snap => { TV.data = snap.val(); TV.activite = Date.now(); tvVeille(false); tvRendu(); });
    // 📡 Connexion : bandeau si le Wi-Fi coupe, retour automatique au salon quand il revient
    TV.coupe = false;
    TV.arretCnx = window.onValue(window.ref(window.db, '.info/connected'), s => {
        if (s.val() === true) {
            if (TV.coupe) { window.set(presence, { t: Date.now() }).catch(() => {}); try { window.onDisconnect(presence).remove(); } catch (e) {} }
            TV.coupe = false; TV.coupeDepuis = 0; clearTimeout(TV.coupeT); tvBandeau(false);
        } else {
            TV.coupe = true; TV.coupeDepuis = TV.coupeDepuis || Date.now(); clearTimeout(TV.coupeT);
            TV.coupeT = setTimeout(() => { if (TV.coupe) tvBandeau(true); }, 2500);
        }
    });
    TV.ticker = setInterval(tvTic, 250);
    // garder l'écran allumé
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => TV.reveilEcran = l).catch(() => {}); } catch (e) {}
    tvChargerQR();
}
window.quitterEcranTele = function () {
    try { if (TV.arret) TV.arret(); } catch (e) {}
    try { if (TV.arretCnx) TV.arretCnx(); } catch (e) {}
    clearInterval(TV.ticker); TV.ticker = null; clearTimeout(TV.coupeT); TV.coupe = false;
    tvTutoFermer();
    ['tv-ambiance', 'tv-pause', 'tv-ecovue', 'tv-bandeau', 'tv-confirme', 'tv-neige', 'tv-equipe', 'tv-ms-finale'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
    tvNettoyer();
    if (TV.code && TV.id) window.update(window.ref(window.db, 'salons/' + TV.code + '/teles'), { [TV.id]: null }).catch(() => {});
    try { localStorage.removeItem('lmlp-tele'); } catch (e) {}
    try { if (TV.reveilEcran) TV.reveilEcran.release(); } catch (e) {}
    window.estTele = false; TV.code = ''; TV.data = null; TV.cle = '';
    const r = document.getElementById('tele-root'); if (r) r.remove();
    document.body.classList.remove('tv-direct');
    if (TV_APPLI) tvAccueil(false);      // dans l'app Google TV, on revient à l'écran « code du salon »
};
window.tvPleinEcran = function () { const el = document.documentElement; if (!document.fullscreenElement) { if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); } else if (document.exitFullscreen) document.exitFullscreen(); };
function tvChargerQR() {
    if (window.qrcode) return Promise.resolve(true);
    const charger = typeof sysChargerScript === 'function' ? sysChargerScript(TV_QR_LIB)
        : new Promise((ok, ko) => { const s = document.createElement('script'); s.src = TV_QR_LIB; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    return charger.then(() => { TV.qrUrl = ''; tvRendu(); return true; }).catch(() => false);
}
function tvQR(url) {
    if (!window.qrcode) return `<div class="tv-qr-txt">${tvEsc(url)}</div>`;
    try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag(8, 2); }
    catch (e) { return `<div class="tv-qr-txt">${tvEsc(url)}</div>`; }
}

// ------------------------------- Cadre et rendu -------------------------------
function tvCadre() {
    let r = document.getElementById('tele-root');
    if (!r) { r = document.createElement('div'); r.id = 'tele-root'; document.body.appendChild(r); }
    r.innerHTML = `<div class="tv-etoiles"></div>
        <div class="tv-barre"><div class="tv-logo">📺 <b>ÉCRAN TÉLÉ</b> · POSTE DE COMMANDEMENT</div>
            <div class="tv-barre-d"><span class="tv-code-mini">Code du salon : <b id="tv-code-mini"></b></span>
            ${TV_APPLI ? '' : '<button onclick="tvPleinEcran()" title="Plein écran">⛶</button>'}<button onclick="quitterEcranTele()" title="Quitter l’écran télé">✕</button></div></div>
        <div id="tv-scene"></div>`;
    tvZoom();
}
// Sur une télé, la page fait souvent ~960 px de large : on agrandit la mise en page à 1600 px puis on la réduit à l'écran
function tvZoom() {
    const z = String(Math.min(1, (window.innerWidth || 1600) / 1600) * (TV.echelle || 1));      // × taille du texte choisie à la télécommande
    document.querySelectorAll('#tele-root > .tv-barre, #tele-root > #tv-scene, #tele-root > .tv-accueil, .tv-z').forEach(el => { el.style.zoom = z; });
}
window.addEventListener('resize', tvZoom);
function tvNettoyer() { const f = TV.cleanups; TV.cleanups = []; f.forEach(fn => { try { fn(); } catch (e) {} }); }
function tvRendu() {
    const r = document.getElementById('tele-root'); if (!r) return;
    const d = TV.data, scene = document.getElementById('tv-scene');
    const cm = document.getElementById('tv-code-mini'); if (cm) cm.textContent = TV.code;
    if (!d) { tvScene('ferme', () => `<div class="tv-centre"><div class="tv-gros">🛰️</div><h1>Salon fermé</h1><p>Le salon ${tvEsc(TV.code)} n’existe plus.</p><button class="tv-btn" onclick="quitterEcranTele()">Retour à l’accueil</button></div>`); return; }
    window.mchData = d;      // avatars utilisés par les révélations du moteur « manches »
    tvHorloge(d); tvAmbiance(d);
    if (d.status !== 'IN_GAME') { tvQuitterDirect(); try { tvSons(d); } catch (e) {} tvSalon(d); try { tvTutoSalon(d); } catch (e) {} return; }
    tvTutoJeu(d);
    const mode = d.selectedMode;
    if (TV_DIRECT[mode]) { tvDirect(d, mode); return; }      // ces jeux jouent déjà leurs propres sons
    tvQuitterDirect();
    try { tvSons(d); } catch (e) {}
    try {
        if (mode === 'quiz') tvQuiz(d);
        else if (d.mancheGame && d.mancheGame.mode === mode && window.MANCHES_MODES && window.MANCHES_MODES[mode]) tvManches(d);
        else if (TV_VUES[mode]) TV_VUES[mode](d);
        else tvGeneral(d);
    } catch (e) { console.error('Écran télé :', e); tvGeneral(d); }
}
// change de scène seulement si la clé change (sinon mise à jour fine par chaque vue)
function tvScene(cle, construire) {
    const scene = document.getElementById('tv-scene'); if (!scene) return null;
    if (TV.cle !== cle) { tvNettoyer(); TV.cle = cle; scene.innerHTML = construire(); scene.className = 'tv-anim'; void scene.offsetWidth; scene.className = ''; }
    return scene;
}
function tvTic() {
    const d = TV.data; if (!d) return;
    if (d.status === 'IN_GAME' && d.selectedMode === 'desamorcage') { tvDsTic(); }
    let urgence = false;
    document.querySelectorAll('[data-tv-fin]').forEach(el => {
        const fin = +el.getAttribute('data-tv-fin'), s = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
        const t = '⏱ ' + (s >= 100 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : s + ' s'); if (el.textContent !== t) el.textContent = t;
        el.classList.toggle('tv-urgent', s <= 5);
        if (s > 0 && s <= 10 && !document.body.classList.contains('tv-direct')) tvSonUnique('tic:' + fin + ':' + s, () => tvTicTac(s));
        if (s > 0 && s <= 5 && el.offsetParent) urgence = true;
    });
    const a = document.getElementById('tv-ambiance'); if (a && d.selectedMode !== 'desamorcage') a.classList.toggle('urgence', urgence && !(d.status === 'IN_GAME' && d.pause));
    if (d.status !== 'IN_GAME') { try { tvTutoSalon(d); } catch (e) {} }
    // écran de veille : salon sans activité depuis 10 minutes
    if (d.status !== 'IN_GAME' && Date.now() - (TV.activite || Date.now()) > TV_VEILLE) tvVeille(true);
    // Wi-Fi coupé depuis plus de 90 s : on recharge la page (l'app revient toute seule au dernier salon)
    if (TV.coupe && TV.coupeDepuis && Date.now() - TV.coupeDepuis > 90000 && navigator.onLine !== false) { TV.coupeDepuis = 0; try { localStorage.setItem('lmlp-tele-dernier', TV.code); } catch (e) {} location.reload(); }
}

// ---------- Salon : QR code, code, joueurs et jeu choisi ----------
function tvSalon(d) {
    const url = tvUrlRejoindre(TV.code);
    tvScene('salon', () => `<div class="tv-salon">
        <div class="tv-rejoindre"><div class="tv-sur">REJOIGNEZ L’ÉQUIPAGE</div>
            <div class="tv-qr" id="tv-qr"></div>
            <div class="tv-etape">📱 Scannez avec votre téléphone<br>ou allez sur <b>${tvEsc(location.host + location.pathname)}</b></div>
            <div class="tv-sur" style="margin-top:14px">CODE DU SALON</div><div class="tv-code">${tvEsc(TV.code)}</div></div>
        <div class="tv-droite"><div id="tv-mode"></div><div class="tv-sur">ÉQUIPAGE À BORD</div><div class="tv-equipage" id="tv-equipage"></div></div></div>`);
    const qr = document.getElementById('tv-qr');
    const cleQR = url + (window.qrcode ? '1' : '0');
    if (qr && qr.dataset.cle !== cleQR) { qr.dataset.cle = cleQR; qr.innerHTML = tvQR(url); }      // redessiné aussi quand l'écran du salon est reconstruit (retour de partie)
    const J = tvJoueurs(d);
    tvHTML(document.getElementById('tv-equipage'), J.length ? J.map(p => `<div class="tv-membre${p.isReady ? ' pret' : ''}${p.absent ? ' veille' : ''}">${tvAvatar(d, p.name, 64)}<b>${tvEsc(p.name)}</b><span>${p.absent ? '💤 En veille' : p.isHost ? '👑 Hôte' : p.isReady ? '✅ Prêt' : '⏳'}</span></div>`).join('')
        : '<div class="tv-vide">En attente des premiers joueurs…</div>');
    const m = d.selectedMode, info = tvInfoMode(m), P = (typeof protocolData !== 'undefined' && protocolData[m]) || {};
    tvHTML(document.getElementById('tv-mode'), m ? `<div class="tv-carte-mode"><div class="tv-mode-i">${info.i}</div><div><div class="tv-sur">PROTOCOLE SÉLECTIONNÉ</div><h2>${tvEsc(info.n)}</h2><p>${tvEsc(info.d)}</p>
        ${P.rules ? `<ul>${tvArr(P.rules).slice(0, 4).map(r => `<li>${tvEsc(r)}</li>`).join('')}</ul>` : ''}
        <div class="tv-tags">${P.players ? `<span>👥 ${tvEsc(P.players)}</span>` : ''}${P.duration ? `<span>⏱ ${tvEsc(P.duration)}</span>` : ''}</div>
        ${(() => { const R = tvReglages(d, m); return R.length ? `<div class="tv-reglages"><span class="tv-sur">⚙️ RÉGLAGES DE L’HÔTE</span>${R.map(x => `<span>${tvEsc(x)}</span>`).join('')}</div>` : ''; })()}</div></div>`
        : `<div class="tv-carte-mode"><div class="tv-mode-i">🛰️</div><div><h2>En attente d’un protocole</h2><p>L’hôte choisit le jeu sur son appareil.</p></div></div>`);
    // tout doit tenir à l'écran : on compacte par étapes (règles plus petites, équipage plus serré…)
    const sal = document.querySelector('#tv-scene .tv-salon'), root = document.getElementById('tele-root');
    if (sal && root) {
        sal.classList.remove('c1', 'c2', 'c3', 'c4');
        for (const c of ['c1', 'c2', 'c3', 'c4']) { if (root.scrollHeight <= root.clientHeight + 2) break; sal.classList.add(c); }
    }
}
// Réglages choisis par l'hôte, en mots (on reprend le texte des menus de l'hôte quand il existe)
function tvOpt(id, v) {
    if (v == null || v === '') return '';
    const o = document.querySelector('#' + id + ' option[value="' + String(v).replace(/"/g, '') + '"]');
    return o ? o.textContent.replace(/\s+/g, ' ').trim() : String(v);
}
function tvReglages(d, m) {
    const S = d.settings || {}, P = (typeof protocolData !== 'undefined' && protocolData[m]) || {}, R = [];
    const MANCHES = { estimation: 1, telepathie: 1, encheres: 1, reflexes: 1, memoire: 1, conseil: 1 };
    const t = Number(S.timer);
    if (m === 'quiz') {
        R.push((S.questionsCount || 10) + ' questions');
        const cats = tvArr(S.categories), meta = window.categoriesMeta || [];
        if (cats.length) { const n = cats.map(k => (meta.find(c => c.key === k) || {}).name || k); R.push('📚 ' + (n.length > 4 ? n.slice(0, 4).join(', ') + ' +' + (n.length - 4) : n.join(', '))); }
    }
    else if (m === 'geoguessr') R.push((S.geoRounds || 5) + ' capsules');
    else if (m === 'cine') R.push((S.cineRounds || 5) + ' bobines');
    else if (m === 'petitsbac') { R.push((S.bacRounds || 3) + ' signaux'); R.push((S.bacCategories || 5) + ' catégories par signal'); let c = null; try { c = S.bacChoix ? JSON.parse(S.bacChoix) : null; } catch (e) {} if (c && typeof window.bacChoixResume === 'function') { const r = window.bacChoixResume(c); R.push('📂 ' + r.nb + ' catégories possibles' + (r.perso ? ' (dont ' + r.perso + ' de l’hôte)' : '')); } }
    else if (m === 'impostor' && S.impostorMode === 'espion') R.push('🕵️ Variante Espion : ' + (S.impostorMinutes || 6) + ' min de questions');
    else if (m === 'impostor') { R.push((S.impostorRounds || 2) + ' tours d’indices'); if (S.impostorMode === 'incognito') R.push('🕶️ Incognito : personne ne sait qui est l’Infiltré'); }
    else if (m === 'anomaly') { R.push((S.anomalyStages || 8) + ' sorties'); R.push(tvOpt('setting-anomaly-theme', S.anomalyTheme)); }
    else if (MANCHES[m]) R.push((S.manchesRounds || 6) + ' manches');
    else if (m === 'magnat') { R.push(Number(S.magnatMinutes) ? S.magnatMinutes + ' min' : 'Sans limite de temps'); R.push('Événements : ' + tvOpt('setting-magnat-events', S.magnatEvents)); }
    else if (m === 'bataille') { if (S.bsDuel1 && S.bsDuel2) R.push('⚔️ ' + S.bsDuel1 + ' contre ' + S.bsDuel2); R.push(tvOpt('setting-bataille-again', S.bsAgain)); }
    else if (m === 'missive') R.push('Objectif : ' + tvOpt('setting-missive-goal', S.msGoal));
    else if (m === 'machines') { R.push(tvOpt('setting-machines-obj', S.smObj)); R.push(tvOpt('setting-machines-ship', S.smShip)); R.push(tvOpt('setting-machines-diff', S.smDiff)); }
    else if (m === 'dessin') { R.push((S.dvTours || 2) + ' tours'); R.push(tvOpt('setting-dessin-theme', S.dvTheme)); R.push(tvOpt('setting-dessin-mode', S.dvMode)); }
    else if (m === 'desamorcage') { R.push(tvOpt('setting-ds-niveau', S.dsNiveau)); R.push(tvOpt('setting-ds-mode', S.dsMode)); if (S.dsDem) R.push('💣 Démineur : ' + S.dsDem); }
    else if (m === 'expedition') R.push((S.exNb || 5) + ' expéditions');
    else if (m === 'dictionnaire') {
        R.push((S.dmNb || 6) + ' archives');
        const cats = String(S.dmCats || 'mot').split(',').filter(Boolean).map(v => { const cb = document.querySelector('.dm-cat-cb[value="' + v + '"]'), l = cb && cb.closest('label'); return l ? l.textContent.replace(/\s+/g, ' ').trim() : v; });
        if (cats.length) R.push('📂 ' + cats.join(', '));
    }
    if (t && !P.noTimer && m !== 'magnat' && m !== 'bataille' && m !== 'missive' && m !== 'machines' && m !== 'desamorcage')
        R.push('⏱ ' + t + ' s' + ({ quiz: ' par question', dictionnaire: ' pour écrire', expedition: ' pour choisir', impostor: ' par indice', petitsbac: ' par signal', dessin: ' par dessin' }[m] || ' par manche'));
    return R.filter(Boolean);
}

// ---------- Vue générale (modes sans vue télé détaillée) ----------
function tvGeneral(d) {
    const info = tvInfoMode(d.selectedMode);
    tvScene('gen:' + d.selectedMode, () => `<div class="tv-centre"><div class="tv-gros">${info.i}</div><div class="tv-sur">PARTIE EN COURS</div><h1>${tvEsc(info.n)}</h1>
        <p>La partie se joue sur vos téléphones.</p><div class="tv-scores" id="tv-scores"></div></div>`);
    tvHTML(document.getElementById('tv-scores'), tvTableau(d));
}
function tvTableau(d, gains) {
    return tvJoueurs(d).sort((a, b) => (b.score || 0) - (a.score || 0)).map((p, i) => `<div class="tv-ligne">
        <span class="tv-rang">${i + 1}</span>${tvAvatar(d, p.name, 40)}<b>${tvEsc(p.name)}</b>
        ${gains && gains[p.name] != null ? `<span class="tv-gain">+${gains[p.name]}</span>` : ''}<span class="tv-pts">${p.score || 0}</span></div>`).join('');
}
function tvPodium(d, titre) {
    const L = tvJoueurs(d).sort((a, b) => (b.score || 0) - (a.score || 0));
    const col = (p, k) => !p ? '<div></div>' : `<div class="tv-pod" style="animation-delay:${[.6, 1.1, .2][k]}s">${['🥈', '🥇', '🥉'][k]}<span class="tv-av-pod">${tvAvatar(d, p.name, [80, 104, 70][k])}${TV_FETES ? '<span class="tv-bonnet"></span>' : ''}</span><b>${tvEsc(p.name)}</b>
        <div class="tv-pod-b" style="height:${[120, 170, 90][k]}px;background:linear-gradient(180deg,${['#94a3b8', '#22d3ee', '#b45309'][k]},rgba(15,23,42,.6))">${p.score || 0}</div></div>`;
    return `<div class="tv-centre"><div class="tv-sur">${tvEsc(titre || 'FIN DE LA PARTIE')}</div><h1>🏆 Classement final</h1>
        <div class="tv-podium">${[L[1], L[0], L[2]].map(col).join('')}</div>
        <div class="tv-scores">${L.slice(3).map((p, i) => `<div class="tv-ligne"><span class="tv-rang">${i + 4}</span>${tvAvatar(d, p.name, 36)}<b>${tvEsc(p.name)}</b><span class="tv-pts">${p.score || 0}</span></div>`).join('')}</div></div>`;
}

// ---------- Moteur « manches » ----------
function tvManches(d) {
    const g = d.mancheGame, def = window.MANCHES_MODES[g.mode], info = tvInfoMode(g.mode);
    const rd = tvArr(g.rounds)[g.round - 1] || {}, sess = g.mode + ':' + g.startedAt;
    if (g.status === 'FINISHED') { tvScene('fin:' + sess, () => tvPodium(d, info.n.toUpperCase())); return; }
    const J = tvJoueurs(d), noms = J.map(p => p.name), answers = (g.answers && g.answers['r' + g.round]) || {};
    const entete = `<div class="tv-entete"><div><div class="tv-sur">${info.i} ${tvEsc(info.n.toUpperCase())}</div><h2>Manche ${g.round} / ${g.maxRounds}${g.maxRounds > 1 && g.round >= g.maxRounds ? ' <span class="tv-finale">🔥 FINALE · POINTS DOUBLÉS</span>' : ''}</h2></div>`;
    if (g.phase === 'REVEAL') {
        const res = ((g.results && g.results['r' + g.round]) || {}), p = res.p || {};
        const sc = tvScene('rev:' + sess + ':' + g.round, () => `${entete}<div class="tv-chrono" data-tv-fin="${(g.revealAt || Date.now()) + (def.revealSeconds || 8) * 1000}"></div></div>
            <div class="tv-deux"><div class="tv-jeu tv-lecture" id="tv-rev"></div><div class="tv-cote"><div class="tv-sur">CLASSEMENT</div><div class="tv-scores" id="tv-scores"></div></div></div>`);
        const ans = {}; noms.forEach(n => { if (answers[n]) ans[n] = { a: answers[n].a == null ? '' : answers[n].a, tl: Number(answers[n].tl) || 0 }; });
        const zr = document.getElementById('tv-rev');
        if (zr && !zr._fait) { zr._fait = 1; try { zr.innerHTML = def.renderReveal({ rd: rd, answers: ans, res: p, info: res.info || {}, me: '', names: noms, g: g }) || ''; } catch (e) { console.error('Télé (révélation) :', e); } if (typeof window.sfx === 'function') window.sfx('carte'); }
        const gains = {}; Object.keys(p).forEach(n => gains[n] = (p[n] && p[n].pts) || 0);
        tvHTML(document.getElementById('tv-scores'), tvTableau(d, gains));
        return;
    }
    // manche en cours : la question telle que la voient les joueurs (sans pouvoir répondre) + qui a répondu
    const timer = Number(rd.t) || Number(g.timer) || 20;
    tvScene('ans:' + sess + ':' + g.round, () => `${entete}<div class="tv-chrono" data-tv-fin="${(g.roundStartedAt || Date.now()) + timer * 1000}"></div></div>
        <div class="tv-deux"><div class="tv-jeu tv-lecture" id="tv-jeu"></div><div class="tv-cote"><div class="tv-sur">RÉPONSES REÇUES</div><div class="tv-recus" id="tv-recus"></div></div></div>`);
    const zj = document.getElementById('tv-jeu');
    if (zj && !zj._fait) {
        zj._fait = 1;
        if (TV_SANS_DIRECT[g.mode]) zj.innerHTML = `<div class="tv-centre" style="padding:40px 0"><div class="tv-gros">${info.i}</div><p style="font-size:26px">${tvEsc(TV_SANS_DIRECT[g.mode])}</p></div>`;
        else {
            const ctx = { g: g, data: d, rd: rd, round: g.round, me: '📺', timer: timer, el: zj, names: noms,
                timeLeft: () => Math.max(0, Math.ceil(((g.roundStartedAt || 0) + timer * 1000 - Date.now()) / 1000)),
                isOpen: () => false, onCleanup: fn => TV.cleanups.push(fn), submit: () => {} };
            try { def.renderPlay(ctx); } catch (e) { console.error('Télé (manche) :', e); }
        }
        if (g.round > 1 && typeof window.sfx === 'function') window.sfx('tour');
    }
    tvHTML(document.getElementById('tv-recus'), J.map(p => `<div class="tv-recu${answers[p.name] ? ' ok' : ''}">${tvAvatar(d, p.name, 40)}<b>${tvEsc(p.name)}</b><span>${answers[p.name] ? '✅' : '…'}</span></div>`).join(''));
}

// ---------- Quiz (Examen de l'Académie) : chaque joueur a sa propre question ----------
const TV_GRADES = { easy: ['CADET', '#4ade80'], medium: ['OFFICIER', '#fbbf24'], hard: ['COMMANDANT', '#f87171'] };
function tvQuiz(d) {
    const q = d.quizGame || {}, idx = q.currentIndex || 0, total = (d.settings && +d.settings.questionsCount) || 10;
    const seq = tvArr(d.categoriesSequence || (d.settings && d.settings.categories));
    const meta = (window.categoriesMeta || []).find(c => c.key === seq[idx % Math.max(1, seq.length)]);
    const J = tvJoueurs(d);
    if (idx >= total) { tvScene('quiz-fin:' + total, () => tvPodium(d, 'EXAMEN DE L’ACADÉMIE')); return; }
    tvScene('quiz:' + idx, () => `<div class="tv-entete"><div><div class="tv-sur">🎓 EXAMEN DE L’ACADÉMIE</div><h2>Question ${idx + 1} / ${total}${meta ? ` · <span style="color:#67e8f9">${tvEsc(meta.name)}</span>` : ''}</h2></div></div>
        <div class="tv-deux"><div class="tv-jeu" id="tv-quiz"></div><div class="tv-cote"><div class="tv-sur">CLASSEMENT</div><div class="tv-scores" id="tv-scores"></div></div></div>`);
    const diff = q.difficultiesChosen || {}, rep = q.currentRoundAnswers || {};
    TV.quizSerie = TV.quizSerie || {};
    Object.keys(rep).forEach(n => { const r = rep[n]; if (r && r.serie != null) TV.quizSerie[n] = r.isCorrect ? Number(r.serie) || 0 : 0; });
    const feu = n => (TV.quizSerie[n] || 0) >= 2 ? `<span class="tv-feu">🔥 ${TV.quizSerie[n]}</span>` : '';
    const tous = J.length && J.every(p => rep[p.name]);
    tvHTML(document.getElementById('tv-quiz'), tous
        ? `<div class="tv-sur" style="margin-bottom:10px">CORRECTION</div>` + J.map(p => {
            const r = rep[p.name], qo = r.questionObj || {}, ok = r.isCorrect, g = TV_GRADES[qo.difficulty] || TV_GRADES.easy;
            return `<div class="tv-corr ${ok ? 'ok' : 'ko'}">${tvAvatar(d, p.name, 48)}<div><div class="tv-corr-q"><b>${tvEsc(p.name)}</b> <span class="tv-grade" style="color:${g[1]}">${g[0]}</span>${feu(p.name)} · ${tvEsc(qo.q || '')}</div>
                <div class="tv-corr-r">${ok ? '✅' : '❌'} ${tvEsc((qo.opts || [])[r.choice] || '—')}${!ok && qo.opts ? ` <span>· bonne réponse : <b>${tvEsc(qo.opts[qo.correct])}</b></span>` : ''}</div></div>
                <div class="tv-gain">${ok ? '+' + (r.pointEarned || 0) : '+0'}</div></div>`; }).join('')
        : `<div class="tv-sur" style="margin-bottom:10px">LES CADETS PASSENT L’EXAMEN</div><div class="tv-grille">` + J.map(p => {
            const g = TV_GRADES[diff[p.name]], r = rep[p.name];
            return `<div class="tv-cadet${r ? ' fini' : ''}">${tvAvatar(d, p.name, 72)}<b>${tvEsc(p.name)}</b>
                <span class="tv-grade" style="color:${g ? g[1] : '#94a3b8'}">${g ? g[0] : 'choisit son grade…'}</span>${feu(p.name)}<span>${r ? '✍️ réponse envoyée' : g ? '🤔 réfléchit…' : ''}</span></div>`; }).join('') + '</div>');
    tvHTML(document.getElementById('tv-scores'), tvTableau(d));
}

// =====================================================================
//  VUES « EN DIRECT » : jeux visuels déjà prévus pour les spectateurs (plateau, épave, cartes, vaisseau…).
//  La télé affiche le vrai écran du jeu, en spectateur (aucune action possible), avec une barre télé discrète.
// =====================================================================
const TV_NOM = '📺 Télé';
const TV_DIRECT = {
    magnat: d => { tvEcranJeu('screen-generic-game'); window.renderMagnatScreen(d); },
    bataille: d => { tvEcranJeu('screen-generic-game'); window.renderBatailleScreen(d); },
    machines: d => { tvEcranJeu('screen-generic-game'); window.renderMachinesScreen(d); },
    expedition: d => window.renderExpeditionScreen(d),
    dictionnaire: d => window.renderDictionnaireScreen(d),
    dessin: d => window.renderDessinScreen(d),
    codenames: d => { tvEcranJeu('screen-codenames'); window.renderCodenamesScreen(d); }
};
const TV_RES = {};
function tvEcranJeu(id) { if (TV.ecranDirect !== id && typeof showScreen === 'function') { TV.ecranDirect = id; showScreen(id); } }
function tvRessources(mode) {
    const L = (typeof SYS_RESSOURCES !== 'undefined' && SYS_RESSOURCES[mode]) || [];
    if (!L.length || TV_RES[mode] === 'ok') return true;
    if (TV_RES[mode] !== 'cours' && typeof sysChargerScript === 'function') {
        TV_RES[mode] = 'cours';
        L.reduce((p, src) => p.then(() => sysChargerScript(src)), Promise.resolve())
            .then(() => { TV_RES[mode] = 'ok'; if (typeof sysRes !== 'undefined') sysRes[mode] = 'ok'; tvRendu(); })
            .catch(() => { TV_RES[mode] = 'ok'; tvRendu(); });
    }
    return false;
}
function tvDirect(d, mode) {
    const r = document.getElementById('tele-root'); if (!r) return;
    // identité de spectateur : le jeu s'affiche sans permettre d'agir
    window.estSpectateur = true; window.isHost = false; window.myPlayerKey = TV_NOM;
    window.currentRoom = d; window.currentCodeSalon = TV.code;
    if (window.state) { state.username = TV_NOM; state.roomCode = TV.code; state.players = d.players || {}; state.selectedMode = mode; }
    if (!tvRessources(mode)) {
        r.classList.remove('tv-direct'); document.body.classList.remove('tv-direct');
        const info = tvInfoMode(mode);
        tvScene('charge:' + mode, () => `<div class="tv-centre"><div class="tv-gros">${info.i}</div><h1>${tvEsc(info.n)}</h1><p>Chargement du jeu sur la télé…</p></div>`);
        return;
    }
    if (TV.cle !== 'direct:' + mode) { tvNettoyer(); TV.cle = 'direct:' + mode; TV.ecranDirect = ''; const sc = document.getElementById('tv-scene'); if (sc) sc.innerHTML = ''; }
    r.classList.add('tv-direct'); document.body.classList.add('tv-direct');
    try { TV_DIRECT[mode](d); } catch (e) { console.error('Écran télé (' + mode + ') :', e); }
    tvZoomDirect(mode);
}
// Taille du texte (▲▼) sur les jeux affichés tels quels
const TV_ZOOM_DIRECT = { machines: { sel: '#sm-root', plein: true }, codenames: { sel: '#screen-codenames' }, dessin: { sel: '#generic-game-content' }, dictionnaire: { sel: '#generic-game-content' } };
function tvZoomDirect(mode) {
    const Z = TV_ZOOM_DIRECT[mode]; if (!Z) return;
    const el = document.querySelector(Z.sel); if (!el) return;
    const e = TV.echelle || 1;
    if (e === 1) { if (el.dataset.tvZoom) { el.style.zoom = ''; if (Z.plein) { el.style.right = el.style.bottom = el.style.width = el.style.height = ''; } delete el.dataset.tvZoom; } return; }
    if (el.dataset.tvZoom === String(e)) return;
    el.dataset.tvZoom = String(e); el.style.zoom = String(e);
    if (Z.plein) { el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.width = (100 / e) + 'vw'; el.style.height = (100 / e) + 'vh'; }      // l'écran plein reste plein
}
function tvZoomDirectRemettre() {
    document.querySelectorAll('[data-tv-zoom]').forEach(el => { el.style.zoom = ''; el.style.right = el.style.bottom = el.style.width = el.style.height = ''; delete el.dataset.tvZoom; });
}
function tvQuitterDirect() {
    tvZoomDirectRemettre();
    const r = document.getElementById('tele-root');
    if (r && r.classList.contains('tv-direct')) { r.classList.remove('tv-direct'); TV.cle = ''; TV.ecranDirect = ''; }
    document.body.classList.remove('tv-direct');
}

// =====================================================================
//  VUES SUR MESURE (jeux où l'écran des joueurs est personnel ou secret)
// =====================================================================
const TV_VUES = {};
function tvEntete(icone, titre, sous, fin) {
    return `<div class="tv-entete"><div><div class="tv-sur">${icone} ${tvEsc(titre)}</div><h2>${sous}</h2></div>${fin ? `<div class="tv-chrono" data-tv-fin="${fin}"></div>` : ''}</div>`;
}

// ---------- L'Infiltré : les rôles et les mots restent secrets jusqu'au verdict ----------
TV_VUES.impostor = function (d) {
    const g = d.impostorGame; if (!g) { tvGeneral(d); return; }
    if (g.espion) { tvEspion(d, g); return; }
    const ordre = tvArr(g.turnOrder), R = g.currentRound || 1, max = g.maxRounds || 1, ecrit = g.writingData || {};
    const actif = ordre[g.currentTurnIndex || 0];
    const tableau = () => `<div class="tv-indices"><div class="tv-ind-ligne tv-ind-tete"><span></span>${Array.from({ length: max }, (_, k) => `<span>Tour ${k + 1}</span>`).join('')}</div>
        ${ordre.map(n => `<div class="tv-ind-ligne${g.status === 'WRITING' && n === actif ? ' actif' : ''}"><span class="tv-ind-nom">${tvAvatar(d, n, 40)}<b>${tvEsc(n)}</b></span>
        ${Array.from({ length: max }, (_, k) => { const c = (ecrit[k + 1] || {})[n]; return `<span class="tv-ind-mot${c ? '' : ' vide'}">${c ? tvEsc(c) : (g.status === 'WRITING' && k + 1 === R && n === actif ? '✍️…' : '—')}</span>`; }).join('')}</div>`).join('')}</div>`;
    const prets = (o, txt) => `<div class="tv-prets">${tvJoueurs(d).map(p => `<span class="${(o || {})[p.name] ? 'ok' : ''}">${tvAvatar(d, p.name, 30)} ${tvEsc(p.name)} ${(o || {})[p.name] ? '✅' : txt}</span>`).join('')}</div>`;
    let corps, sous, fin = 0;
    if (g.status === 'WORD_REVEAL') { sous = g.incognito ? '🕶️ Mode incognito : chacun découvre son mot' : '🤫 Chacun découvre son mot secret'; corps = `<div class="tv-centre"><div class="tv-gros">${g.incognito ? '🕶️' : '🤫'}</div><p>${g.incognito ? 'L’un de vous a reçu un mot différent… et ne le sait pas. C’est peut-être vous !' : 'Regardez votre téléphone… sans le montrer à personne !'}</p>${prets(g.readyToWriting, '⏳')}</div>`; }
    else if (g.status === 'WRITING') { sous = `Tour d’indices ${R} / ${max}`; fin = (g.turnStart || Date.now()) + (g.roundTimer || 30) * 1000;
        corps = `<div class="tv-tour">${tvAvatar(d, actif, 90)}<div><div class="tv-sur">À TOI DE JOUER</div><h1>${tvEsc(actif || '')}</h1><p>écrit un indice en un mot…</p></div></div>${tableau()}`; }
    else if (g.status === 'DISCUSSION') { sous = '🗣️ Débat : qui est l’Infiltré ?'; corps = tableau() + prets(g.readyToVote, '💬'); }
    else if (g.status === 'VOTE') { sous = '🗳️ Vote pour éjecter un membre d’équipage'; corps = tableau() + prets(g.votes, '🤔'); }
    else if (g.status === 'GUESS') { const q = g.guess || {}; sous = '🎯 Dernière chance'; fin = (q.at || Date.now()) + 30000;
        corps = `<div class="tv-tour">${tvAvatar(d, q.name, 90)}<div><div class="tv-sur">DÉMASQUÉ !</div><h1>${tvEsc(q.name || '')}</h1><p>tente de deviner le mot de l’équipage pour se sauver…</p></div></div>${tableau()}`; }
    else { const roles = g.roles || {}, pair = g.pair || {}, ej = g.ejecte || {}; sous = '📋 Verdict';
        corps = `<div class="tv-verdict">${tvEsc(g.winnerMessage || '')}</div>
            <div class="tv-mots"><div><div class="tv-sur">MOT DE L’ÉQUIPAGE</div><b>${tvEsc(pair.citizen || '')}</b></div><div><div class="tv-sur" style="color:#f87171">MOT DE L’INFILTRÉ</div><b style="color:#fca5a5">${tvEsc(pair.impostor || '')}</b></div></div>
            <div class="tv-roles">${ordre.map(n => { const r = roles[n] || {}; return `<div class="tv-role ${r.role || ''}">${tvAvatar(d, n, 56)}<b>${tvEsc(n)}</b><span>${r.role === 'impostor' ? '🥷 Infiltré' : r.role === 'mrwhite' ? '👻 Mr. White' : '🧑‍🚀 Équipage'}</span>${n === ej.name ? '<em>éjecté</em>' : ''}</div>`; }).join('')}</div>`; }
    const cle = 'imp:' + g.startedAt + ':' + g.status + ':' + R + ':' + (g.currentTurnIndex || 0);
    tvScene(cle, () => `${tvEntete('🥷', 'L’INFILTRÉ', sous, fin)}<div id="tv-imp"></div>`);
    tvHTML(document.getElementById('tv-imp'), corps);
};

// ---------- L'Infiltré, variante Espion : le chrono des questions, qui commence, et les lieux possibles ----------
function tvEspion(d, g) {
    const ordre = tvArr(g.turnOrder), lieux = tvArr(g.lieux), lieu = (g.pair || {}).citizen || '';
    const ic = l => ((typeof IMP_LIEUX !== 'undefined' && IMP_LIEUX.find(x => x.l === l)) || {}).i || '📍';
    const grille = (montrer) => `<div class="tv-esp-lieux">${lieux.map(l => `<span class="${montrer && l === lieu ? 'bon' : ''}">${ic(l)} ${tvEsc(l)}</span>`).join('')}</div>`;
    const prets = (o, txt) => `<div class="tv-prets">${tvJoueurs(d).map(p => `<span class="${(o || {})[p.name] ? 'ok' : ''}">${tvAvatar(d, p.name, 30)} ${tvEsc(p.name)} ${(o || {})[p.name] ? '✅' : txt}</span>`).join('')}</div>`;
    let corps, sous, fin = 0;
    if (g.status === 'WORD_REVEAL') { sous = '🤫 Chacun découvre le lieu et son rôle… sauf l’Espion';
        corps = `<div class="tv-centre"><div class="tv-gros">🕵️</div><p>Regardez votre téléphone sans le montrer. L’un de vous est l’<b>Espion</b> : il ne connaît pas le lieu.</p>${prets(g.readyToWriting, '⏳')}</div>`; }
    else if (g.status === 'DISCUSSION') { sous = '🎤 Questions à voix haute, à tour de rôle'; fin = g.questionsFin || 0;
        corps = `<div class="tv-tour">${tvAvatar(d, g.premier, 80)}<div><div class="tv-sur">PREMIÈRE QUESTION</div><h1>${tvEsc(g.premier || '')}</h1><p>pose une question à quelqu’un. Celui qui répond pose la suivante.</p></div></div>
            <div class="tv-sur" style="text-align:center;margin:10px 0 6px">LIEUX POSSIBLES</div>${grille(false)}${prets(g.readyToVote, '💬')}`; }
    else if (g.status === 'VOTE') { sous = '🗳️ Qui est l’Espion ?'; corps = `${grille(false)}${prets(g.votes, '🤔')}`; }
    else if (g.status === 'GUESS') { const q = g.guess || {}; sous = '🎯 Dernière chance de l’Espion'; fin = (q.at || Date.now()) + 30000;
        corps = `<div class="tv-tour">${tvAvatar(d, q.name, 90)}<div><div class="tv-sur">DÉMASQUÉ !</div><h1>${tvEsc(q.name || '')}</h1><p>était l’Espion… s’il devine le lieu, il gagne quand même.</p></div></div>${grille(false)}`; }
    else { const roles = g.roles || {}, ej = g.ejecte || {}; sous = '📋 Verdict';
        corps = `<div class="tv-verdict">${tvEsc(g.winnerMessage || '')}</div>
            <div class="tv-mots"><div><div class="tv-sur">LE LIEU</div><b>${ic(lieu)} ${tvEsc(lieu)}</b></div></div>
            <div class="tv-roles">${ordre.map(n => { const r = roles[n] || {}; return `<div class="tv-role ${r.role || ''}">${tvAvatar(d, n, 56)}<b>${tvEsc(n)}</b><span>${r.role === 'impostor' ? '🕵️ Espion' : tvEsc(r.job || 'Agent')}</span>${n === ej.name && !ej.devine ? '<em>accusé</em>' : ''}</div>`; }).join('')}</div>`; }
    const cle = 'esp:' + g.startedAt + ':' + g.status;
    tvScene(cle, () => `${tvEntete('🕵️', 'L’INFILTRÉ · ESPION', sous, fin)}<div id="tv-imp"></div>`);
    tvHTML(document.getElementById('tv-imp'), corps);
}

// ---------- Transmission codée (petit bac) ----------
TV_VUES.petitsbac = function (d) {
    const g = d.bacGame; if (!g) { tvGeneral(d); return; }
    if (g.status === 'FINISHED') { tvScene('bac-fin:' + g.startedAt, () => tvPodium(d, 'TRANSMISSION CODÉE')); return; }
    const R = Number(g.currentRound) || 1, rd = tvArr(g.rounds)[R - 1] || { letter: '?', categories: [] }, cats = tvArr(rd.categories);
    const J = tvJoueurs(d), rep = (g.answers || {})[R] || {};
    const sous = `Signal ${R} / ${g.maxRounds || 1}`;
    if (g.status === 'PLAYING') {
        tvScene('bac:' + g.startedAt + ':' + R + ':P', () => `${tvEntete('📡', 'TRANSMISSION CODÉE', sous, (g.roundStart || Date.now()) + (Number(g.timer) || 60) * 1000)}
            <div class="tv-deux"><div class="tv-jeu"><div class="tv-centre"><div class="tv-sur">LETTRE DU SIGNAL</div><div class="tv-lettre">${tvEsc(rd.letter)}</div>
            <div class="tv-cats">${cats.map(c => `<span>${tvEsc(c)}</span>`).join('')}</div><div id="tv-stop"></div></div></div>
            <div class="tv-cote"><div class="tv-sur">TRANSMISSIONS REÇUES</div><div class="tv-recus" id="tv-recus"></div></div></div>`);
        tvHTML(document.getElementById('tv-stop'), g.stopCalled === R ? '<div class="tv-stop">🛑 STOP ! Quelqu’un a tout trouvé : dernières secondes !</div>' : '');
        tvHTML(document.getElementById('tv-recus'), J.map(p => `<div class="tv-recu${rep[p.name] ? ' ok' : ''}">${tvAvatar(d, p.name, 40)}<b>${tvEsc(p.name)}</b><span>${rep[p.name] ? '✅' : '✍️'}</span></div>`).join(''));
        return;
    }
    const sc = (g.roundScores || {})[R] || {}, votes = ((g.votesDone || {})[R]) || {};
    const grille = J.map(p => `<th>${tvAvatar(d, p.name, 34)}<br>${tvEsc(p.name)}</th>`).join('');
    const lignes = cats.map((c, ci) => `<tr><td class="tv-cat">${tvEsc(c)}</td>${J.map(p => {
        if (g.status === 'ROUND_SCORES') { const x = ((sc[p.name] || {}).cells || {})[ci] || {}; return !x.word ? '<td class="vide">—</td>' : x.valid ? `<td class="ok">${tvEsc(x.word)} <i>+${x.pts}</i></td>` : `<td class="ko">${tvEsc(x.word)}</td>`; }
        const w = (((rep[p.name] || {}).words) || {})[ci]; return w ? `<td>${tvEsc(w)}</td>` : '<td class="vide">—</td>'; }).join('')}</tr>`).join('');
    const totaux = g.status === 'ROUND_SCORES' ? `<tr class="tv-tot"><td>Manche</td>${J.map(p => `<td>+${(sc[p.name] || {}).total || 0}</td>`).join('')}</tr><tr class="tv-tot2"><td>Total</td>${J.map(p => `<td>${p.score || 0}</td>`).join('')}</tr>` : '';
    tvScene('bac:' + g.startedAt + ':' + R + ':' + g.status, () => `${tvEntete('📡', 'TRANSMISSION CODÉE', sous + ' · lettre ' + tvEsc(rd.letter) + (g.status === 'VOTING' ? ' · 🗳️ validation des mots' : ' · 📊 résultats'))}
        <div class="tv-jeu" style="zoom:1"><table class="tv-bac"><thead><tr><th></th>${grille}</tr></thead><tbody id="tv-bac-corps"></tbody></table><div id="tv-bac-votes"></div></div>`);
    tvHTML(document.getElementById('tv-bac-corps'), lignes + totaux);
    tvHTML(document.getElementById('tv-bac-votes'), g.status === 'VOTING' ? `<div class="tv-prets">${J.map(p => `<span class="${votes[p.name] ? 'ok' : ''}">${tvAvatar(d, p.name, 30)} ${tvEsc(p.name)} ${votes[p.name] ? '✅ a voté' : '🤔'}</span>`).join('')}</div>` : '');
};

// ---------- Atterrissage d'urgence (Street View en grand, puis carte des impacts) ----------
TV_VUES.geoguessr = function (d) {
    const locs = tvArr(d.activeLocations), r = Number(d.currentRound) || 0, total = Number(d.settings && (d.settings.geoRounds || d.settings.rounds)) || locs.length || 5;
    if (r >= total) { tvScene('geo-fin', () => tvPodium(d, 'ATTERRISSAGE D’URGENCE')); return; }
    const loc = locs[r] || {}, J = tvJoueurs(d), gs = (d.geoGame && d.geoGame.guesses) || {};
    const fait = n => gs[n] && gs[n].submitted && (gs[n].round == null || gs[n].round === r);
    const tous = J.length && J.every(p => fait(p.name));
    const cle = 'geo:' + r + ':' + (tous ? 'R' : 'P');
    const sc = tvScene(cle, () => `${tvEntete('🛰️', 'ATTERRISSAGE D’URGENCE', `Capsule ${r + 1} / ${total}${tous ? ' · 📍 point d’impact' : ' · où sommes-nous ?'}`)}
        <div class="tv-deux"><div class="tv-geo" id="tv-geo"><div class="tv-centre" style="padding-top:120px"><p>Connexion aux satellites…</p></div></div>
        <div class="tv-cote"><div class="tv-sur">${tous ? 'DISTANCES' : 'CAPSULES POSÉES'}</div><div class="tv-recus" id="tv-recus"></div></div></div>`);
    if (tous) {
        const L = J.map(p => ({ n: p.name, g: gs[p.name] || {} })).sort((a, b) => (a.g.dist == null ? 1e9 : a.g.dist) - (b.g.dist == null ? 1e9 : b.g.dist));
        tvHTML(document.getElementById('tv-recus'), L.map((x, i) => `<div class="tv-recu ok"><span class="tv-rang">${i + 1}</span>${tvAvatar(d, x.n, 40)}<b>${tvEsc(x.n)}</b><span>${x.g.guess ? Math.round(x.g.dist) + ' km' : '—'}</span><span class="tv-gain">+${x.g.pts || 0}</span></div>`).join(''));
    } else tvHTML(document.getElementById('tv-recus'), J.map(p => `<div class="tv-recu${fait(p.name) ? ' ok' : ''}">${tvAvatar(d, p.name, 40)}<b>${tvEsc(p.name)}</b><span>${fait(p.name) ? '📍 posé' : '🧭 cherche…'}</span></div>`).join(''));
    const el = document.getElementById('tv-geo');
    if (!el || el._fait || !loc.coords) return;
    if (!(window.google && google.maps)) { if (typeof window.loadGoogleMapsApi === 'function' && !TV.geoCharge) { TV.geoCharge = 1; window.loadGoogleMapsApi(() => { TV.cle = ''; tvRendu(); }); } return; }
    el._fait = 1;
    const pos = new google.maps.LatLng(loc.coords[0], loc.coords[1]);
    if (!tous) {
        new google.maps.StreetViewService().getPanorama({ location: pos, radius: 2000, source: google.maps.StreetViewSource.OUTDOOR }, (res, st) => {
            if (!document.body.contains(el)) return;
            if (st === google.maps.StreetViewStatus.OK) { TV.geoLieu = TV.geoLieu || {}; TV.geoLieu[r] = (res.location && res.location.description) || ''; }
            if (st !== google.maps.StreetViewStatus.OK) { el.innerHTML = '<div class="tv-centre" style="padding-top:120px"><p>Images satellites indisponibles pour ce lieu.</p></div>'; return; }
            const pano = new google.maps.StreetViewPanorama(el, { position: res.location.latLng, pov: { heading: 0, pitch: 0 }, zoom: 0, disableDefaultUI: true, showRoadLabels: false, clickToGo: false });
            let h = 0; const t = setInterval(() => { h = (h + 0.12) % 360; pano.setPov({ heading: h, pitch: 0 }); }, 40);      // la vue tourne lentement
            TV.cleanups.push(() => clearInterval(t));
        });
    } else {
        const carte = new google.maps.Map(el, { center: pos, zoom: 3, disableDefaultUI: true, mapTypeId: 'hybrid' });
        const b = new google.maps.LatLngBounds(); b.extend(pos);
        new google.maps.Marker({ position: pos, map: carte, label: { text: '🎯', fontSize: '28px' }, title: 'Point d’impact' });
        J.forEach(p => { const x = gs[p.name] || {}; const gg = x.guess; if (!gg) return;
            const pp = Array.isArray(gg) ? new google.maps.LatLng(gg[0], gg[1]) : new google.maps.LatLng(gg.lat, gg.lng); b.extend(pp);
            new google.maps.Marker({ position: pp, map: carte, label: { text: String(p.name).charAt(0).toUpperCase(), color: '#fff', fontWeight: '900' }, title: p.name });
            new google.maps.Polyline({ path: [pp, pos], map: carte, strokeColor: '#fbbf24', strokeOpacity: .9, strokeWeight: 3, geodesic: true }); });
        carte.fitBounds(b, 60);
        tvGeoLieu(el, pos, r);
        if (typeof window.sfx === 'function') window.sfx('carte');
    }
};

// ---------- Archives cinématographiques : l'affiche se restaure sur la télé, au rythme du chrono ----------
TV_VUES.cine = function (d) {
    const g = d.cineGame; if (!g) { tvGeneral(d); return; }
    if (g.status === 'FINISHED') { tvScene('cine-fin', () => tvPodium(d, 'ARCHIVES CINÉMA')); return; }
    const R = Number(g.currentRound) || 0, film = tvArr(g.movies)[R] || {}, J = tvJoueurs(d), st = g.playerStatus || {}, duree = Number(g.timer) || 90;
    const fini = g.status === 'ROUND_OVER';
    if (TV.cineR !== R) { TV.cineR = R; TV.cineT0 = Date.now(); }
    const t0 = TV.cineT0;
    tvScene('cine:' + R + ':' + (fini ? 'F' : 'P'), () => `${tvEntete('🎬', 'ARCHIVES CINÉMA', `Bobine ${R + 1} / ${g.maxRounds || tvArr(g.movies).length}${fini ? ' · 🎞️ restauration complète' : ' · quel est ce film ?'}`, fini ? 0 : t0 + duree * 1000)}
        <div class="tv-deux"><div class="tv-jeu" style="zoom:1"><div class="tv-cine"><canvas id="tv-cine-c" width="400" height="600"></canvas>
        <div class="tv-cine-txt"><div class="tv-sur">SYNOPSIS RÉCUPÉRÉ</div><p id="tv-cine-hist"></p>${fini ? `<div class="tv-cine-titre">${tvEsc(film.title || '')}</div>` : ''}</div></div></div>
        <div class="tv-cote"><div class="tv-sur">ANALYSTES</div><div class="tv-recus" id="tv-recus"></div></div></div>`);
    tvHTML(document.getElementById('tv-recus'), J.map(p => { const x = st[p.name] || {};
        return `<div class="tv-recu${x.solved ? ' ok' : ''}">${tvAvatar(d, p.name, 40)}<b>${tvEsc(p.name)}</b><span>${x.solved ? '✅ trouvé' + (x.timeFound != null ? ' (' + x.timeFound + ' s)' : '') : x.timedOut ? '💀' : '❤️'.repeat(Math.max(0, x.lives == null ? 3 : x.lives))}</span></div>`; }).join(''));
    const c = document.getElementById('tv-cine-c'); if (!c) return;
    const hist = String(film.storyText || ''), elH = document.getElementById('tv-cine-hist');
    if (!c._img && film.poster) { const im = new Image(); im.onload = () => { c._pret = 1; }; im.src = film.poster; c._img = im; }
    if (c._boucle) return;
    c._boucle = 1;
    const ctx = c.getContext('2d');
    const dessiner = () => {
        if (!document.body.contains(c)) return;
        const prog = fini ? 1 : Math.max(0, Math.min(1, (Date.now() - t0) / (duree * 1000)));
        if (elH) elH.textContent = hist.slice(0, Math.ceil(hist.length * Math.min(1, prog * 1.6 + (fini ? 1 : 0.05))));
        if (c._pret) {
            const px = fini ? 1 : Math.max(1, Math.floor(60 * Math.pow(1 - prog, 0.6) + 2 * prog));
            const w = Math.max(1, Math.floor(c.width / px)), h = Math.max(1, Math.floor(c.height / px));
            ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, c.width, c.height);
            ctx.drawImage(c._img, 0, 0, w, h); ctx.drawImage(c, 0, 0, w, h, 0, 0, c.width, c.height);
        }
        if (!fini) TV.cineRaf = setTimeout(dessiner, 250); else if (!c._pret) setTimeout(dessiner, 300);
    };
    dessiner();
};

// ---------- Charge instable : vue neutre (ni manuel ni charge : le démineur ne doit rien lire sur la télé) ----------
function tvDsCharge(g) {
    if (!window.DS || !window.DS.charge) {
        if (!TV.dsChargement && typeof sysChargerScript === 'function') { TV.dsChargement = true; sysChargerScript('./modes/desamorcage-donnees.js').then(() => { TV.cle = ''; tvRendu(); }).catch(() => {}); }
        return null;
    }
    if (TV.dsCle !== g.startedAt) {
        TV.dsCle = g.startedAt; TV.dsMods = null;
        try { const c = window.DS.charge(g.seed, g.niveau); TV.dsMods = (c.mods || []).map((m, i) => { const def = (window.DS.MODULES || []).find(x => x.id === m.id) || {}; return { i: i, nom: def.nom || m.id, besoin: !!def.besoin, diff: def.diff || 1 }; }); } catch (e) { TV.dsMods = null; }
    }
    return TV.dsMods;
}
function tvDsReste(g) {      // le démineur publie le temps restant ; la télé fait défiler entre deux mises à jour
    const vit = Number(g.vit) || 1, r = Number(g.reste); if (!isFinite(r)) return 0;
    if (!TV.dsRef || TV.dsRef.r !== r || TV.dsRef.s !== g.startedAt) TV.dsRef = { r: r, t: Date.now(), s: g.startedAt };
    if (g.status !== 'PLAYING') return r;
    return Math.max(0, r - (Date.now() - TV.dsRef.t) / 1000 * vit);
}
function tvDsTic() {
    const d = TV.data, g = d && d.dsGame, el = document.getElementById('tv-ds-temps');
    if (!g || !el) return;
    const r = tvDsReste(g), s = Math.ceil(r), t = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    if (el.textContent !== t) el.textContent = t;
    el.classList.toggle('urgent', g.status === 'PLAYING' && s <= 30);
    if (g.status === 'PLAYING' && s > 0 && s <= 10) tvSonUnique('ds-tic:' + g.startedAt + ':' + s, () => tvTicTac(s));
    const a = document.getElementById('tv-ambiance'); if (a && g.status === 'PLAYING') a.classList.toggle('urgence', s > 0 && s <= 10);
}
TV_VUES.desamorcage = function (d) {
    const g = d.dsGame; if (!g) { tvGeneral(d); return; }
    const mods = tvDsCharge(g) || [], res = g.res || {}, err = Number(g.err) || 0;
    const aFaire = mods.filter(m => !m.besoin), faits = aFaire.filter(m => res[m.i]).length;
    const niv = { recrue: 'Recrue', officier: 'Officier', commandant: 'Commandant', legende: 'Légende' }[g.niveau] || g.niveau || '';
    const camp = g.camp && window.DS_CAMPAGNE ? window.DS_CAMPAGNE[g.camp.e] : null;
    const fini = g.status === 'FINISHED', fin = g.fin || {};
    tvScene('ds:' + g.startedAt + ':' + (fini ? 'F' : 'P') + ':' + mods.length, () => `${tvEntete('💣', 'CHARGE INSTABLE', (g.entr ? '🎓 Entraînement · ' : '') + 'Niveau ' + tvEsc(niv) + (camp ? ` · 🎖️ Campagne ${g.camp.e + 1}/${window.DS_CAMPAGNE.length} : ${tvEsc(camp.t)}` : ''))}
        <div class="tv-ds">
            <div class="tv-ds-g"><div class="tv-sur">TEMPS AVANT DÉTONATION</div><div class="tv-ds-temps" id="tv-ds-temps">--:--</div>
                <div class="tv-ds-err" id="tv-ds-err"></div>
                <div class="tv-ds-dem">${tvAvatar(d, g.dem, 64)}<div><div class="tv-sur">DÉMINEUR</div><b>${tvEsc(g.dem || '?')}</b></div></div>
                ${g.camp ? `<div class="tv-ds-camp">🎖️ Score de la campagne : <b>${g.camp.score || 0}</b></div>` : ''}
                <div class="tv-ds-note">🤫 La charge et le manuel restent secrets : démineur et experts, parlez-vous !</div></div>
            <div class="tv-ds-d"><div class="tv-sur">MODULES NEUTRALISÉS <span id="tv-ds-cpt"></span></div><div class="tv-ds-mods" id="tv-ds-mods"></div></div>
        </div>${fini ? `<div class="tv-ds-fin ${fin.ok ? 'ok' : 'boum'}">${fin.ok ? '<div class="i">✅</div><h1>CHARGE DÉSAMORCÉE</h1>' : '<div class="i">💥</div><h1>BOUM !</h1>'}
            <p>${fin.ok ? `Il restait ${Math.round(Number(g.reste) || fin.reste || 0)} s · ${err} erreur${err > 1 ? 's' : ''}` : fin.raison === 'erreurs' ? 'Trois erreurs : la charge a explosé.' : fin.raison === 'abandon' ? 'Le démineur a quitté la mission.' : 'Le temps est écoulé.'}</p></div>` : ''}`);
    tvHTML(document.getElementById('tv-ds-err'), [0, 1, 2].map(k => `<i class="${k < err ? 'on' : ''}">✖</i>`).join(''));
    tvHTML(document.getElementById('tv-ds-cpt'), mods.length ? `· ${faits} / ${aFaire.length}` : '');
    tvHTML(document.getElementById('tv-ds-mods'), mods.length ? mods.map(m => `<div class="tv-ds-mod ${m.besoin ? 'besoin' : res[m.i] ? 'fait' : ''}"><span>${m.besoin ? '♻️' : res[m.i] ? '✅' : '⬜'}</span>${tvEsc(m.nom)}<em>${'★'.repeat(m.diff)}</em></div>`).join('') : '<div class="tv-vide">Chargement des modules…</div>');
    tvDsTic();
};

// Nom du lieu d'impact : description Street View, puis ville et pays (si le service de géocodage est permis par la clé)
function tvGeoLieu(el, pos, r) {
    const bandeau = document.createElement('div'); bandeau.className = 'tv-geo-lieu'; bandeau.style.display = 'none'; el.parentElement.appendChild(bandeau);
    const montrer = (lieu, pays) => { const t = [lieu, pays].filter(Boolean).join(' · '); if (!t) return; bandeau.textContent = '📍 ' + t; bandeau.style.display = ''; };
    const desc = (TV.geoLieu || {})[r] || '';
    const pays = cb => {
        try {
            new google.maps.Geocoder().geocode({ location: pos }, (rs, st) => {
                if (st !== 'OK' || !rs || !rs.length) { cb('', ''); return; }
                const comp = t => { for (const x of rs) for (const c of x.address_components || []) if ((c.types || []).indexOf(t) >= 0) return c.long_name; return ''; };
                cb(comp('locality') || comp('administrative_area_level_1'), comp('country'));
            });
        } catch (e) { cb('', ''); }
    };
    pays((ville, p) => montrer(desc || ville, p));
    if (!desc) new google.maps.StreetViewService().getPanorama({ location: pos, radius: 2000 }, (res, st) => { if (st === google.maps.StreetViewStatus.OK && res.location && res.location.description && bandeau.style.display === 'none') montrer(res.location.description, ''); });
}

// ---------- Missive stellaire : la table de jeu publique (les mains restent sur les téléphones) ----------
const TV_MS_IMG = './missive-visuel/cartes/';
function tvMsImg(v) { return TV_MS_IMG + (typeof MS_CARDS !== 'undefined' && MS_CARDS[v] ? 'carte-' + v : 'dos') + '.jpg'; }
function tvMsMini(v, cls) {
    const C = typeof MS_CARDS !== 'undefined' ? MS_CARDS[v] : null;
    return `<span class="tv-ms-mini ${C ? '' : 'dos'} ${cls || ''}" style="background-image:url('${tvMsImg(v)}');${C ? '--c:' + C.c : ''}" title="${C ? tvEsc(C.n) : ''}">${C ? `<b>${v}</b>` : ''}</span>`;
}
function tvMsPhrase(s) {      // le dernier coup, en une phrase lisible de loin
    const r = s.r, L = r.last;
    if (r.phase === 'QM' && r.qm) return { carte: 6, html: `<b>${tvEsc(r.qm.by)}</b> fouille la soute 📦`, res: 'Il garde une carte et remet les autres sous la pioche…' };
    if (!L || !MS_CARDS[L.c]) return { carte: MS_DOS, html: 'La manche commence', res: `${tvEsc(s.order[r.turn] || '')} joue en premier.` };
    const C = MS_CARDS[L.c];
    let h = `<b>${tvEsc(L.by)}</b> joue ${C.i} <b style="color:var(--ms-c)">${tvEsc(C.n)}</b>`;
    if (L.target && L.target !== L.by) h += ` sur <b>${tvEsc(L.target)}</b>`;
    else if (L.target && L.c === 5) h += ' sur lui-même';
    if (L.c === 1 && L.guess >= 0 && MS_CARDS[L.guess]) h += ` : « Tu as ${({ 0: 'l’', 1: 'la ', 2: 'l’', 8: 'la ', 9: 'la ' })[L.guess] || 'le '}${tvEsc(MS_CARDS[L.guess].n)} ? »`;
    const ok = /Bien vu|éliminé|Souveraine !/.test(L.res || ''), rate = /raté/.test(L.res || '');
    return { carte: L.c, html: h, res: (ok ? '💥 ' : rate ? '❌ ' : '') + tvEsc(L.res || ''), cls: ok ? 'bon' : rate ? 'rate' : '' };
}
TV_VUES.missive = function (d) {
    const g = d.msGame; if (!g || !g.s || typeof msNorm !== 'function' || typeof MS_CARDS === 'undefined') { tvGeneral(d); return; }
    const s = msNorm(g.s), r = s.r;
    if (s.status === 'FINISHED') { tvScene('ms-fin:' + s.startedAt, () => tvPodium(d, 'MISSIVE STELLAIRE')); return; }
    const actor = msActor(s), fin = r.phase === 'END';
    tvScene('ms:' + s.startedAt + ':' + s.round + ':' + (fin ? 'F' : 'P'), () => `${tvEntete('✉️', 'MISSIVE STELLAIRE', `Manche ${s.round} · premier à ${s.goal} sceau${s.goal > 1 ? 'x' : ''}`)}
        <div class="tv-ms">
            <div class="tv-ms-g"><div class="tv-ms-joueurs" id="tv-ms-j"></div><div class="tv-ms-coup" id="tv-ms-coup"></div></div>
            <div class="tv-ms-d"><div class="tv-ms-pioche" id="tv-ms-pioche"></div><div class="tv-sur" style="margin:14px 0 6px">CARTES RESTANTES</div><div id="tv-ms-reste"></div></div>
        </div>`);
    // chrono du tour (dans l'en-tête)
    const ch = document.querySelector('#tv-scene .tv-entete'); if (ch && !fin) { let c = ch.querySelector('.tv-chrono'); if (!c) { c = document.createElement('div'); c.className = 'tv-chrono'; ch.appendChild(c); } c.dataset.tvFin = s.dl; }
    // joueurs : sceaux, état, cartes jouées (visibles de tous)
    tvHTML(document.getElementById('tv-ms-j'), s.order.map(n => {
        const out = r.out[n], on = n === actor && !fin, main = (r.hands[n] || []).length;
        return `<div class="tv-ms-p${on ? ' on' : ''}${out ? ' out' : ''}">
            <div class="tv-ms-p-h">${tvAvatar(d, n, 54)}<div style="min-width:0"><b>${tvEsc(n)}</b>${r.prot[n] ? ' <span title="Protégé">🛡️</span>' : ''}
                <div class="tv-ms-sceaux">${'◆'.repeat(s.tokens[n] || 0)}<i>${'◇'.repeat(Math.max(0, s.goal - (s.tokens[n] || 0)))}</i></div></div>
                <div class="tv-ms-main">${out ? '<em>éliminé</em>' : fin ? r.hands[n].map(v => tvMsMini(v, 'grand')).join('') : Array.from({ length: main }, () => tvMsMini(MS_DOS)).join('')}</div></div>
            <div class="tv-ms-jouees">${r.disc[n].length ? r.disc[n].map(v => tvMsMini(v)).join('') : '<span class="vide">aucune carte jouée</span>'}</div>
            ${on ? '<div class="tv-ms-tour">▶ À SON TOUR</div>' : ''}</div>`;
    }).join(''));
    // dernier coup, en grand
    const P = tvMsPhrase(s), Cc = MS_CARDS[P.carte];
    const cleCoup = (r.last ? r.last.k : -1) + ':' + r.phase + ':' + s.round;
    const zone = document.getElementById('tv-ms-coup');
    if (zone && zone.dataset.cle !== cleCoup) {
        zone.dataset.cle = cleCoup;
        zone.innerHTML = `<div class="tv-ms-grande ${Cc ? '' : 'dos'}" style="background-image:url('${tvMsImg(P.carte)}')"></div>
            <div class="tv-ms-txt" style="--ms-c:${Cc ? Cc.c : '#a78bfa'}"><div class="tv-sur">DERNIER COUP</div><div class="tv-ms-phrase">${P.html}</div>
            <div class="tv-ms-res ${P.cls || ''}">${P.res}</div>${Cc ? `<div class="tv-ms-effet">${Cc.i} ${tvEsc(Cc.n)} (${P.carte}) : ${tvEsc(Cc.t)}</div>` : ''}</div>`;
        zone.classList.remove('anim'); void zone.offsetWidth; zone.classList.add('anim');
    }
    // pioche, carte écartée, cartes hors jeu (à 2)
    tvHTML(document.getElementById('tv-ms-pioche'), `<div class="tv-ms-pile">${tvMsMini(MS_DOS, 'pile')}<span class="cpt">${r.deck.length}</span><div>Pioche</div></div>
        <div class="tv-ms-pile">${fin && r.aside >= 0 ? tvMsMini(r.aside, 'pile') : tvMsMini(MS_DOS, 'pile')}<div>Écartée</div></div>
        ${r.shown.length ? `<div class="tv-ms-pile"><div style="display:flex;gap:4px">${r.shown.map(v => tvMsMini(v)).join('')}</div><div>Hors jeu</div></div>` : ''}`);
    // cartes encore cachées (paquet moins tout ce qui est visible de tous)
    const vu = {}, mult = s.order.length > 4 ? 2 : 1;
    s.order.forEach(n => r.disc[n].forEach(c => { vu[c] = (vu[c] || 0) + 1; })); r.shown.forEach(c => { vu[c] = (vu[c] || 0) + 1; });
    tvHTML(document.getElementById('tv-ms-reste'), MS_RANGS.map(v => { const C = MS_CARDS[v], tot = C.q * mult, reste = Math.max(0, tot - (vu[v] || 0));
        return `<div class="tv-ms-r${reste ? '' : ' zero'}"><span class="n" style="background:${C.c}">${v}</span><span class="nm">${C.i} ${tvEsc(C.n)}</span><span class="pts">${'●'.repeat(reste)}<i>${'○'.repeat(tot - reste)}</i></span></div>`; }).join(''));
    // fin de manche
    let ov = document.getElementById('tv-ms-finale');
    if (fin && !ov) { ov = document.createElement('div'); ov.id = 'tv-ms-finale'; document.body.appendChild(ov); }
    if (!fin && ov) ov.remove();
    if (ov) tvHTML(ov, `<div class="tv-z"><div class="tv-sur">FIN DE LA MANCHE ${s.round}</div>
        <h1>${r.winners.length ? '✉️ ' + r.winners.map(tvEsc).join(' et ') + (r.winners.length > 1 ? ' remportent' : ' remporte') + ' la manche !' : 'Personne ne remporte la manche'}</h1>
        <p>${tvEsc(r.reason)}${r.espion ? ` · 🕵️ L’Espionne rapporte un sceau de plus à <b>${tvEsc(r.espion)}</b>` : ''}</p>
        <div class="tv-ms-mains">${s.order.map(n => `<div class="${r.winners.indexOf(n) >= 0 ? 'gagne' : ''}">${tvAvatar(d, n, 48)}<b>${tvEsc(n)}</b><div>${r.hands[n].length ? r.hands[n].map(v => tvMsMini(v, 'grand')).join('') : '<em>éliminé</em>'}</div><span class="tv-ms-sceaux">${'◆'.repeat(s.tokens[n] || 0)}<i>${'◇'.repeat(Math.max(0, s.goal - (s.tokens[n] || 0)))}</i></span></div>`).join('')}</div>
        <p class="aide">Manche suivante dans <span data-tv-fin="${s.dl}"></span></p></div>`);
    tvZoom();
};

// ---------- Anomalies : course dans le couloir, sortie par sortie ----------
TV_VUES.anomaly = function (d) {
    const g = d.anomalyGame; if (!g) { tvGeneral(d); return; }
    if (g.status === 'FINISHED') { tvScene('ano-fin:' + g.startedAt, () => tvPodium(d, 'ANOMALIES')); return; }
    const T = Number(g.targetStages) || 8, pr = g.progress || {}, J = tvJoueurs(d);
    const opt = document.querySelector(`#setting-anomaly-theme option[value="${g.theme}"]`), theme = opt ? opt.textContent : (g.theme || '');
    tvScene('ano:' + g.startedAt, () => `${tvEntete('👁️', 'ANOMALIES', `Rejoignez la sortie ${T} · ${tvEsc(theme)}`, (g.startedAt || Date.now()) + (Number(g.timer) || 300) * 1000)}
        <div class="tv-jeu" style="zoom:1"><div class="tv-sur" style="margin-bottom:14px">PROGRESSION DES AGENTS (un mauvais choix renvoie au début !)</div><div id="tv-ano"></div></div>`);
    tvHTML(document.getElementById('tv-ano'), J.sort((a, b) => ((pr[b.name] || {}).stage || 0) - ((pr[a.name] || {}).stage || 0)).map(p => {
        const x = pr[p.name] || {}, s = Math.min(T, x.stage || 0);
        return `<div class="tv-piste"><span class="tv-piste-nom">${tvEsc(p.name)}</span><div class="tv-piste-rail">
            ${Array.from({ length: T + 1 }, (_, k) => `<i class="${k < s ? 'passe' : ''}${k === T ? ' sortie' : ''}">${k === T ? '🚪' : k}</i>`).join('')}
            <span class="tv-piste-av" style="left:calc(${s / T * 100}% - ${Math.round(s / T * 52)}px)">${tvAvatar(d, p.name, 52)}</span></div>
            <span class="tv-piste-info">${x.done ? '✅ sorti' : `record ${x.max || 0}`}</span></div>`; }).join(''));
};

// ---------- Reliques terrestres : l'image, les trouvailles de chacun en direct ----------
TV_VUES.references = function (d) {
    const g = d.referencesGame; if (!g) { tvGeneral(d); return; }
    if (g.status === 'FINISHED') { tvScene('ref-fin:' + g.startedAt, () => tvPodium(d, 'RELIQUES TERRESTRES')); return; }
    const set = typeof refGetSet === 'function' ? refGetSet(g.setId) : null; if (!set) { tvGeneral(d); return; }
    const pr = g.progress || {}, J = tvJoueurs(d), trouve = {};
    J.forEach(p => tvArr((pr[p.name] || {}).ids).forEach(id => { (trouve[id] = trouve[id] || []).push(p.name); }));
    tvScene('ref:' + g.startedAt, () => `${tvEntete('🏺', 'RELIQUES TERRESTRES', `${tvEsc(set.title)} · ${set.refs.length} références cachées`, (g.startedAt || Date.now()) + (Number(g.timer) || 240) * 1000)}
        <div class="tv-deux"><div class="tv-jeu" style="zoom:1;padding:10px"><div class="tv-ref"><img src="${tvEsc(set.src)}" alt=""><div id="tv-ref-zones"></div></div></div>
        <div class="tv-cote"><div class="tv-sur">FOUILLE EN COURS</div><div class="tv-recus" id="tv-recus"></div></div></div>`);
    tvHTML(document.getElementById('tv-ref-zones'), Object.keys(trouve).map(id => { const r = set.refs.find(x => String(x.id) === String(id)); if (!r) return '';
        const [x0, y0, x1, y1] = r.rect; return `<div class="tv-ref-z" style="left:${x0 / set.w * 100}%;top:${y0 / set.h * 100}%;width:${(x1 - x0) / set.w * 100}%;height:${(y1 - y0) / set.h * 100}%"><span>${tvEsc(r.name)} · ${trouve[id].length}</span></div>`; }).join(''));
    tvHTML(document.getElementById('tv-recus'), J.map(p => ({ p: p, x: pr[p.name] || {} })).sort((a, b) => (b.x.found || 0) - (a.x.found || 0)).map(({ p, x }) =>
        `<div class="tv-recu${x.done ? ' ok' : ''}">${tvAvatar(d, p.name, 40)}<b>${tvEsc(p.name)}</b><span>🔎 ${x.found || 0}/${set.refs.length}</span><span>${'❤️'.repeat(Math.max(0, x.lives == null ? 3 : x.lives))}</span></div>`).join(''));
};

// =====================================================================
//  APP GOOGLE TV : la page s'ouvre avec ?tele (ou dans l'app « LMLP-TV ») et va droit à l'écran télé
// =====================================================================
const TV_APPLI = (function () { try { return new URLSearchParams(location.search).has('tele') || /LMLP-TV/.test(navigator.userAgent); } catch (e) { return false; } })();
function tvAccueil(auto) {
    tvStyle();
    document.body.classList.add('tv-pret');
    let r = document.getElementById('tele-root');
    if (!r) { r = document.createElement('div'); r.id = 'tele-root'; document.body.appendChild(r); }
    let dernier = ''; try { dernier = localStorage.getItem('lmlp-tele-dernier') || ''; } catch (e) {}
    r.className = '';
    r.innerHTML = `<div class="tv-etoiles"></div><div class="tv-accueil">
        <div class="tv-gros">📺</div><h1>Écran télé</h1><p>Entrez le code du salon affiché sur le téléphone de l’hôte.</p>
        <form id="tv-acc-form" onsubmit="event.preventDefault();tvAccueilGo()">
            <input id="tv-acc-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="CODE" value="${tvEsc(dernier)}">
            <button type="submit" class="tv-btn" id="tv-acc-btn">Afficher le salon ▶</button>
        </form><div id="tv-acc-msg"></div></div>`;
    tvZoom();
    const champ = document.getElementById('tv-acc-code');
    setTimeout(() => { try { (auto && dernier ? document.getElementById('tv-acc-btn') : champ).focus(); } catch (e) {} }, 300);
    if (auto && dernier) tvAccueilGo(true);
}
window.tvAccueilGo = function (silencieux) {
    const champ = document.getElementById('tv-acc-code'), msg = document.getElementById('tv-acc-msg');
    const code = (champ && champ.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) { if (msg) msg.textContent = 'Entrez le code du salon.'; return; }
    if (msg) msg.textContent = 'Connexion au salon ' + code + '…';
    const essai = (n) => {
        if (!window.get || !window.db) { if (n < 40) setTimeout(() => essai(n + 1), 250); else if (msg) msg.textContent = 'Connexion impossible. Vérifiez Internet.'; return; }
        window.get(window.ref(window.db, 'salons/' + code)).then(snap => {
            if (!snap.exists()) { if (msg) msg.textContent = silencieux ? 'Le dernier salon (' + code + ') est fermé : entrez le nouveau code.' : 'Salon ' + code + ' introuvable.'; if (champ) { champ.value = silencieux ? '' : champ.value; champ.focus(); } return; }
            tvDemarrer(code);
        }).catch(() => { if (msg) msg.textContent = 'Connexion impossible. Vérifiez Internet.'; });
    };
    essai(0);
};
if (TV_APPLI) {
    const lancer = () => tvAccueil(true);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lancer); else lancer();
}

// =====================================================================
//  SONS SUR LA TÉLÉ : la télé est le haut-parleur de la soirée (les téléphones se taisent quand elle est branchée)
// =====================================================================
function tvSonUnique(cle, jouer) {
    if (TV_FETES && jouer === 'victoire') jouer = tvCloches;      // 🔔 période des fêtes
    TV.sons = TV.sons || {};
    if (TV.sons[cle]) return; TV.sons[cle] = 1;
    if (Date.now() < (TV.sonDes || 0)) return;
    try { if (typeof jouer === 'function') jouer(); else if (typeof window.sfx === 'function') window.sfx(jouer); } catch (e) {}
}
function tvTicTac(s) {
    if (typeof sysCtx !== 'function' || typeof sysNote !== 'function' || (typeof sysSon !== 'undefined' && !sysSon.on)) return;
    const c = sysCtx(); if (!c) return;
    sysNote(c, s <= 3 ? 1480 : 1180, 0, 0.06, 'square', s <= 3 ? 0.12 : 0.07);
}
// compteur qui monte (ou baisse) : un son à chaque changement
function tvCompte(nom, v, sonPlus, sonMoins) {
    TV.cpt = TV.cpt || {};
    const avant = TV.cpt[nom]; TV.cpt[nom] = v;
    if (avant == null || Date.now() < (TV.sonDes || 0)) return;
    if (v > avant && (sonPlus === 'touche' || nom === 'ano-sortis')) tvFlash();      // ✨ quelqu'un a trouvé
    if (v > avant && sonPlus) window.sfx && window.sfx(sonPlus);
    else if (v < avant && sonMoins) window.sfx && window.sfx(sonMoins);
}
function tvSons(d) {
    const m = d.selectedMode, J = tvJoueurs(d), un = tvSonUnique;
    if (d.status !== 'IN_GAME') {
        if (TV_FETES) { TV.cpt = TV.cpt || {}; const av = TV.cpt['salon-joueurs']; TV.cpt['salon-joueurs'] = J.length; if (av != null && J.length > av && Date.now() >= (TV.sonDes || 0)) tvGrelot(); }
        else tvCompte('salon-joueurs', J.length, 'sonar');
        un('salon-mode:' + m, 'carte');
        return;
    }
    if (m === 'quiz') {
        const q = d.quizGame || {}, idx = q.currentIndex || 0, total = (d.settings && +d.settings.questionsCount) || 10, rep = q.currentRoundAnswers || {};
        if (idx >= total) { un('quiz-fin', 'victoire'); return; }
        un('quiz-q:' + idx, 'tour');
        tvCompte('quiz-rep:' + idx, Object.keys(rep).length, 'clic');
        if (J.length && J.every(p => rep[p.name])) { un('quiz-corr:' + idx, 'carte'); if (Object.values(rep).some(r => r && r.isCorrect)) un('quiz-or:' + idx, () => tvFlash()); }
        return;
    }
    const mg = d.mancheGame;
    if (mg && mg.mode === m) {
        if (mg.status === 'FINISHED') { un('m-fin:' + mg.startedAt, 'victoire'); return; }
        const k = mg.startedAt + ':' + mg.round;
        if (mg.phase === 'REVEAL') { un('m-rev:' + k, 'carte'); un('m-or:' + k, () => tvFlash()); } else { un('m-r:' + k, mg.round > 1 ? 'tour' : 'depart'); tvCompte('m-rep:' + k, Object.keys(((mg.answers || {})['r' + mg.round]) || {}).length, 'clic'); }
        return;
    }
    const g = d.impostorGame && m === 'impostor' ? d.impostorGame
        : m === 'petitsbac' ? d.bacGame : m === 'cine' ? d.cineGame : m === 'anomaly' ? d.anomalyGame : m === 'references' ? d.referencesGame : null;
    if (m === 'impostor' && g) {
        const k = g.startedAt + ':' + g.status;
        if (g.status === 'WRITING') un('imp-t:' + k + ':' + g.currentRound + ':' + (g.currentTurnIndex || 0), 'tour');
        else if (g.status === 'DISCUSSION') un('imp:' + k, 'sonar');
        else if (g.status === 'VOTE' || g.status === 'GUESS') un('imp:' + k, 'alarme');
        else if (g.status === 'SUMMARY') { un('imp:' + k, 'sas'); setTimeout(() => un('imp-v:' + k, 'victoire'), 1600); }
        tvCompte('imp-votes:' + k, Object.keys(g.votes || {}).length, 'clic');
    } else if (m === 'petitsbac' && g) {
        const R = g.currentRound;
        if (g.status === 'FINISHED') un('bac-fin:' + g.startedAt, 'victoire');
        else if (g.status === 'PLAYING') { un('bac-p:' + g.startedAt + ':' + R, 'depart'); tvCompte('bac-rep:' + R, Object.keys(((g.answers || {})[R]) || {}).length, 'clic'); if (g.stopCalled === R) un('bac-stop:' + R, 'alarme'); }
        else if (g.status === 'VOTING') un('bac-v:' + g.startedAt + ':' + R, 'sonar');
        else if (g.status === 'ROUND_SCORES') un('bac-s:' + g.startedAt + ':' + R, 'carte');
    } else if (m === 'cine' && g) {
        const R = g.currentRound || 0, st = g.playerStatus || {};
        if (g.status === 'FINISHED') un('cine-fin', 'victoire');
        else { un('cine-r:' + R, 'tour'); tvCompte('cine-ok:' + R, Object.values(st).filter(x => x && x.solved).length, 'touche'); tvCompte('cine-ko:' + R, Object.values(st).filter(x => x && x.timedOut).length, 'rate'); if (g.status === 'ROUND_OVER') un('cine-o:' + R, 'carte'); }
    } else if (m === 'anomaly' && g) {
        const pr = Object.values(g.progress || {});
        if (g.status === 'FINISHED') un('ano-fin:' + g.startedAt, 'victoire');
        tvCompte('ano-etapes', pr.reduce((a, x) => a + (x.stage || 0), 0), 'touche', 'rate');
        tvCompte('ano-sortis', pr.filter(x => x.done).length, 'victoire');
    } else if (m === 'references' && g) {
        const pr = Object.values(g.progress || {});
        if (g.status === 'FINISHED') un('ref-fin:' + g.startedAt, 'victoire');
        tvCompte('ref-trouve', pr.reduce((a, x) => a + (x.found || 0), 0), 'touche');
        tvCompte('ref-vies', pr.reduce((a, x) => a + (x.lives == null ? 3 : x.lives), 0), null, 'rate');
    } else if (m === 'missive' && d.msGame && d.msGame.s && typeof msNorm === 'function') {
        const ms = msNorm(d.msGame.s), k = ms.startedAt + ':' + ms.round;
        if (ms.status === 'FINISHED') un('ms-fin:' + ms.startedAt, 'victoire');
        else if (ms.r.phase === 'END') { un('ms-end:' + k, 'victoire'); un('ms-or:' + k, () => tvFlash()); }
        else {
            if (ms.r.last) un('ms-coup:' + k + ':' + ms.r.last.k, 'carte');
            tvCompte('ms-out:' + k, Object.values(ms.r.out).filter(Boolean).length, 'elimine');
        }
    } else if (m === 'desamorcage' && d.dsGame) {
        const ds = d.dsGame, k = ds.startedAt;
        if (ds.status === 'FINISHED') { un('ds-fin:' + k, ds.fin && ds.fin.ok ? 'victoire' : 'elimine'); if (ds.fin && ds.fin.ok) un('ds-or:' + k, () => tvFlash()); }
        else { un('ds-go:' + k, 'depart'); tvCompte('ds-err:' + k, Number(ds.err) || 0, 'alarme'); tvCompte('ds-res:' + k, Object.keys(ds.res || {}).length, 'touche'); }
    } else if (m === 'geoguessr') {
        const r = Number(d.currentRound) || 0, total = Number(d.settings && (d.settings.geoRounds || d.settings.rounds)) || tvArr(d.activeLocations).length || 5;
        const gs = (d.geoGame && d.geoGame.guesses) || {}, fait = n => gs[n] && gs[n].submitted && (gs[n].round == null || gs[n].round === r);
        if (r >= total) { un('geo-fin', 'victoire'); return; }
        un('geo-r:' + r, 'warp');
        tvCompte('geo-rep:' + r, J.filter(p => fait(p.name)).length, 'clic');
        if (J.length && J.every(p => fait(p.name))) un('geo-res:' + r, 'carte');
    }
}

// =====================================================================
//  CÔTÉ TÉLÉPHONES : quand une télé est branchée sur le salon
//   - les sons du jeu sortent de la télé (les téléphones gardent seulement leurs petits sons de bouton) ;
//   - pendant les révélations, le téléphone affiche « 📺 Regardez la télé » au lieu de répéter l'écran.
// =====================================================================
window.sonSurTele = false;
(function () {
    try {
        const P = HTMLMediaElement.prototype, jouer = P.play;
        P.play = function () { try { if (window.sonSurTele && !this.hasAttribute('data-perso')) this.muted = true; } catch (e) {} return jouer.apply(this, arguments); };
    } catch (e) {}
})();
const TV_REV = {
    manches: { si: d => d.mancheGame.status === 'PLAYING' && d.mancheGame.phase === 'REVEAL', cle: d => 'm:' + d.mancheGame.startedAt + ':' + d.mancheGame.round, texte: 'Les réponses sont révélées sur la télé.' },
    dictionnaire: { si: d => d.dicoGame && d.dicoGame.phase === 'REVELER', cle: d => 'd:' + d.dicoGame.startedAt + ':' + d.dicoGame.manche, texte: 'La vraie définition et les pièges sont révélés sur la télé.' },
    petitsbac: { si: d => d.bacGame && d.bacGame.status === 'ROUND_SCORES', cle: d => 'b:' + d.bacGame.startedAt + ':' + d.bacGame.currentRound, texte: 'Les mots et les points de la manche sont sur la télé.',
        action: (d, me) => { const g = d.bacGame; return { libelle: g.currentRound >= Number(g.maxRounds) ? 'Voir le classement final' : 'Manche suivante', fait: !!(g.readyForNext || {})[me], faire: () => window.nextBacRound && window.nextBacRound() }; } },
    cine: { si: d => d.cineGame && d.cineGame.status === 'ROUND_OVER', cle: d => 'c:' + d.cineGame.currentRound, texte: 'Le film est révélé sur la télé.',
        action: (d, me) => ({ libelle: 'Bobine suivante', fait: !!((d.cineGame.readyForNext || {})[me] || window.hasVotedCineNext), faire: () => window.nextCineRound && window.nextCineRound() }) },
    geoguessr: { si: d => { const r = Number(d.currentRound) || 0, gs = (d.geoGame && d.geoGame.guesses) || {}, J = tvJoueurs(d);
            return J.length && J.every(p => gs[p.name] && gs[p.name].submitted && (gs[p.name].round == null || gs[p.name].round === r)); },
        cle: d => 'g:' + (Number(d.currentRound) || 0), texte: 'Le point d’impact et les distances sont sur la télé.',
        action: (d, me) => ({ libelle: 'Manche suivante', fait: !!(((d.geoGame || {}).readyForNextRound) || {})[me], faire: () => window.nextRoundOrFinish && window.nextRoundOrFinish() }) },
    impostor: { si: d => d.impostorGame && d.impostorGame.status === 'SUMMARY', cle: d => 'i:' + d.impostorGame.startedAt, texte: 'Le verdict et les rôles de chacun sont révélés sur la télé.',
        action: (d, me) => ({ libelle: 'Retour au salon', fait: !!((d.impostorGame.readyToMenu || {})[me]), faire: () => window.setImpostorReadyForMenu && window.setImpostorReadyForMenu() }) }
};
function tvTeleBranchee(d) { return !window.estTele && !!(d && d.teles && Object.keys(d.teles).length); }
window.tvTelephone = function (d) {
    window.sonSurTele = tvTeleBranchee(d);
    try { tvBoutonRejouer(d); } catch (e) {}
    let el = document.getElementById('tv-tel');
    const m = d && d.selectedMode;
    let R = null;
    if (window.sonSurTele && d.status === 'IN_GAME') {
        if (d.mancheGame && d.mancheGame.mode === m && window.MANCHES_MODES && window.MANCHES_MODES[m]) R = TV_REV.manches;
        else if (TV_REV[m] && m !== 'manches') R = TV_REV[m];
    }
    if (window.sonSurTele && d.status !== 'IN_GAME' && d.tuto && d.tuto.mode) {
        const info = tvInfoMode(d.tuto.mode);
        R = { si: () => true, cle: () => 'tuto:' + d.tuto.mode + ':' + d.tuto.t, titre: '🎬 Tutoriel sur la télé', texte: 'Comment jouer à « ' + info.n + ' » : regardez la vidéo sur la télé.',
            action: () => window.isHost ? { libelle: 'Passer le tutoriel', fait: false, faire: () => window.tvPasserTuto(d.tuto.mode) } : null };
    }
    let actif = false; try { actif = !!(R && R.si(d)); } catch (e) {}
    const cle = actif ? R.cle(d) : '';
    if (!actif || TV.telMasque === cle) { if (el) el.remove(); return; }
    if (!el) {
        el = document.createElement('div'); el.id = 'tv-tel'; document.body.appendChild(el);
        if (!document.getElementById('tv-tel-style')) {
            const st = document.createElement('style'); st.id = 'tv-tel-style';
            st.textContent = `#tv-tel{position:fixed;inset:0;z-index:10035;display:flex;align-items:center;justify-content:center;padding:24px;background:radial-gradient(ellipse at 50% 30%,rgba(12,35,64,.97),rgba(2,4,10,.98));color:#e2e8f0;font-family:system-ui,sans-serif;text-align:center;animation:tvTelIn .35s ease both}
            #tv-tel .tvt-ico{font-size:84px;line-height:1;animation:tvTelPouls 2s ease-in-out infinite}
            #tv-tel h2{margin:14px 0 6px;font:900 30px system-ui,sans-serif;color:#a5f3fc}
            #tv-tel p{margin:0 auto 22px;max-width:320px;color:#94a3b8;font-size:16px;line-height:1.45}
            #tv-tel .tvt-go{display:block;width:100%;max-width:320px;margin:0 auto 12px;padding:15px;border:none;border-radius:14px;background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;font:800 17px system-ui,sans-serif}
            #tv-tel .tvt-att{max-width:320px;margin:0 auto 12px;padding:13px;border-radius:14px;background:#0f172a;border:1px solid #334155;color:#94a3b8;font-weight:700}
            #tv-tel .tvt-lien{background:none;border:none;color:#64748b;font-size:14px;text-decoration:underline;padding:8px}
            @keyframes tvTelIn{from{opacity:0}to{opacity:1}}@keyframes tvTelPouls{50%{transform:scale(1.08)}}`;
            document.head.appendChild(st);
        }
    }
    el.dataset.cle = cle;
    const me = window.myPlayerKey;
    let a = null; try { a = R.action && !window.estSpectateur ? R.action(d, me) : null; } catch (e) {}
    TV.telAction = a && a.faire;
    const html = `<div><div class="tvt-ico">📺</div><h2>${tvEsc(R.titre || 'Regardez la télé !')}</h2><p>${tvEsc(R.texte)}</p>
        ${a ? (a.fait ? '<div class="tvt-att">⏳ En attente des autres joueurs…</div>' : `<button class="tvt-go" onclick="tvActionTel()">${tvEsc(a.libelle)} ▶</button>`) : ''}
        <button class="tvt-lien" onclick="tvVoirTelephone()">Voir sur mon téléphone</button></div>`;
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
};
window.tvActionTel = function () { const f = TV.telAction; if (typeof f === 'function') f(); if (typeof window.sfx === 'function') window.sfx('clic'); };
window.tvVoirTelephone = function () { const el = document.getElementById('tv-tel'); if (el) { TV.telMasque = el.dataset.cle; el.remove(); } };

// =====================================================================
//  🎬 TUTORIEL « COMMENT JOUER » : la première fois qu'un jeu est choisi dans la soirée, la télé joue
//  la vidéo de présentation du mode (version PC) avec ses règles. L'hôte peut la passer de son téléphone,
//  ou n'importe qui avec Retour / OK sur la télécommande. Déjà vus : salons/<code>/tutos/<mode>.
// =====================================================================
function tvTutoVideo(m) { const P = (typeof protocolData !== 'undefined' && protocolData[m]) || null; return (P && P.video) || ''; }
function tvTutoEcrire(upd) { if (TV.code && window.update) window.update(window.ref(window.db, 'salons/' + TV.code), upd).catch(() => {}); }
window.tvPasserTuto = function (m) {
    const code = window.currentCodeSalon || TV.code; if (!code || !window.update) return;
    window.update(window.ref(window.db, 'salons/' + code), { tuto: null, ['tutos/' + m]: true }).catch(() => {});
};
// Téléphone de l'hôte : bouton « 📺 Rejouer sur la télé » posé sur la vidéo du jeu choisi (salon d'attente)
function tvBoutonRejouer(d) {
    const box = document.getElementById('active-protocol-video-container');
    let b = document.getElementById('tv-rejouer');
    const m = d && d.selectedMode;
    const ok = box && window.isHost && !window.estTele && d && d.status !== 'IN_GAME' && tvTeleBranchee(d) && tvTutoVideo(m);
    if (!ok) { if (b) b.style.display = 'none'; return; }
    if (!b) {
        b = document.createElement('button'); b.id = 'tv-rejouer'; b.type = 'button';
        b.style.cssText = 'position:absolute;left:8px;top:8px;z-index:25;padding:6px 12px;border-radius:999px;border:1px solid rgba(34,211,238,.8);background:rgba(8,47,73,.9);color:#a5f3fc;font:800 12px system-ui,sans-serif;letter-spacing:.02em;box-shadow:0 0 14px rgba(34,211,238,.35);cursor:pointer';
        b.onclick = e => { e.stopPropagation(); window.tvRejouerTuto(); };
        box.appendChild(b);
    }
    const encours = d.tuto && d.tuto.mode === m;
    b.textContent = encours ? '⏳ Vidéo en cours sur la télé…' : '📺 Rejouer la vidéo sur la télé';
    b.disabled = !!encours; b.style.opacity = encours ? '.6' : '1';
    b.style.display = '';
}
window.tvRejouerTuto = function () {
    const room = window.currentRoom, code = window.currentCodeSalon; if (!room || !code || !window.update) return;
    const m = room.selectedMode; if (!tvTutoVideo(m)) return;
    window.update(window.ref(window.db, 'salons/' + code), { tuto: { mode: m, t: Date.now() }, ['tutos/' + m]: null }).catch(() => {});
    if (typeof window.sfx === 'function') window.sfx('clic');
    if (typeof showToast === 'function') showToast('📺 La vidéo démarre sur la télé.');
};
function tvTutoSalon(d) {
    const m = d.selectedMode, vid = tvTutoVideo(m), vus = d.tutos || {}, el = document.getElementById('tv-tuto');
    if (d.tuto && d.tuto.mode === m && vid && !vus[m]) { if (!el || el.dataset.mode !== m) tvTutoOuvrir(m, vid); return; }
    if (el) tvTutoFermer();
    if (d.tuto && (d.tuto.mode !== m || vus[d.tuto.mode])) { tvTutoEcrire({ tuto: null }); return; }      // l'hôte a changé de jeu
    if (!m || !vid || vus[m]) { TV.tutoAttente = null; return; }
    // on attend que l'hôte garde ce jeu 4 secondes (il peut être en train de parcourir la liste)
    if (!TV.tutoAttente || TV.tutoAttente.m !== m) { TV.tutoAttente = { m: m, t: Date.now() }; return; }
    if (Date.now() - TV.tutoAttente.t > 4000 && !d.tuto && !TV.tutoEcrit) {
        TV.tutoEcrit = true; setTimeout(() => { TV.tutoEcrit = false; }, 3000);
        tvTutoEcrire({ tuto: { mode: m, t: Date.now() } });
    }
}
function tvTutoJeu(d) {      // la partie commence : le tutoriel s'arrête et compte comme vu
    const el = document.getElementById('tv-tuto');
    if (el) { const m = el.dataset.mode; tvTutoFermer(); tvTutoEcrire({ tuto: null, ['tutos/' + m]: true }); }
    else if (d.tuto) tvTutoEcrire({ tuto: null });
}
function tvTutoOuvrir(m, vid) {
    tvTutoFermer();
    const info = tvInfoMode(m), P = (typeof protocolData !== 'undefined' && protocolData[m]) || {};
    const el = document.createElement('div'); el.id = 'tv-tuto'; el.dataset.mode = m;
    el.innerHTML = `<div class="tvu-boite tv-z">
        <div class="tvu-video"><video id="tv-tuto-v" src="${tvEsc(vid)}" autoplay playsinline preload="auto"></video><div class="tvu-barre"><i id="tv-tuto-p"></i></div></div>
        <div class="tvu-texte"><div class="tvu-sur">🎬 COMMENT JOUER</div><div class="tvu-titre"><span>${info.i}</span>${tvEsc(info.n)}</div>
            ${P.rules ? `<ol>${tvArr(P.rules).map(r => `<li>${tvEsc(r)}</li>`).join('')}</ol>` : `<p>${tvEsc(info.d)}</p>`}
            <div class="tvu-tags">${P.players ? `<span>👥 ${tvEsc(P.players)}</span>` : ''}${P.duration ? `<span>⏱ ${tvEsc(P.duration)}</span>` : ''}</div>
            <div class="tvu-aide">Passer : bouton <b>Retour</b> ou <b>OK</b> de la télécommande, ou le téléphone de l’hôte</div></div></div>`;
    document.body.appendChild(el); tvZoom();
    const v = document.getElementById('tv-tuto-v'), barre = document.getElementById('tv-tuto-p');
    v.onended = () => tvTutoFin();
    v.onerror = () => tvTutoFin();
    v.ontimeupdate = () => { if (barre && v.duration) barre.style.width = (v.currentTime / v.duration * 100).toFixed(1) + '%'; };
    const p = v.play(); if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(() => {}); });      // navigateur qui refuse le son : on joue sans
    if (typeof window.sfx === 'function') window.sfx('warp');
}
function tvTutoFermer() { const el = document.getElementById('tv-tuto'); if (!el) return; const v = el.querySelector('video'); try { if (v) { v.pause(); v.removeAttribute('src'); v.load(); } } catch (e) {} el.remove(); }
function tvTutoFin() {
    const el = document.getElementById('tv-tuto'); if (!el) return;
    const m = el.dataset.mode; tvTutoFermer(); tvTutoEcrire({ tuto: null, ['tutos/' + m]: true });
}

// =====================================================================
//  TÉLÉCOMMANDE : ⏯ pause pour tout le monde · ▲▼ taille du texte · Retour : « Quitter l'écran télé ? »
// =====================================================================
TV.echelle = (function () { try { return Math.min(1.5, Math.max(0.7, parseFloat(localStorage.getItem('lmlp-tele-echelle')) || 1)); } catch (e) { return 1; } })();
const TV_VEILLE = 10 * 60 * 1000;
function tvMaintenant() { return typeof SYS_REAL_NOW === 'function' ? SYS_REAL_NOW() : Date.now(); }
// l'horloge du jeu suit les pauses du salon (les chronos de la télé se figent aussi)
function tvHorloge(d) {
    if (typeof sysClock === 'undefined') return;
    sysClock.total = Number(d.pauseTotal) || 0;
    sysClock.pauseAt = d.status === 'IN_GAME' && d.pause ? (Number(d.pause.t) || tvMaintenant()) : 0;
    sysClock.gele = false;
}
function tvToast(txt) {
    let t = document.getElementById('tv-toast');
    if (!t) { t = document.createElement('div'); t.id = 'tv-toast'; t.innerHTML = '<span class="tv-z"></span>'; document.body.appendChild(t); tvZoom(); }
    t.firstChild.textContent = txt; t.classList.remove('vu'); void t.offsetWidth; t.classList.add('vu');
    clearTimeout(TV.toastT); TV.toastT = setTimeout(() => t.classList.remove('vu'), 2200);
}
function tvPause() {
    const d = TV.data;
    if (!TV.code || !d || d.status !== 'IN_GAME') { tvToast('⏯ La pause fonctionne pendant une partie'); return; }
    const now = tvMaintenant();
    const upd = d.pause ? { pause: null, pauseTotal: (Number(d.pauseTotal) || 0) + Math.max(0, now - (Number(d.pause.t) || now)) }
        : { pause: { by: TV_NOM, t: now } };
    window.update(window.ref(window.db, 'salons/' + TV.code), upd).catch(() => tvToast('Pause impossible : connexion perdue'));
}
function tvEchelle(delta) {
    TV.echelle = Math.round(Math.min(1.5, Math.max(0.7, (TV.echelle || 1) + delta)) * 10) / 10;
    try { localStorage.setItem('lmlp-tele-echelle', TV.echelle); } catch (e) {}
    tvZoom(); tvToast('🔍 Taille du texte : ' + Math.round(TV.echelle * 100) + ' %');
}
window.tvTouche = function (t) { if (tvVeille(false)) return; if (t === 'pause') tvPause(); };
// Retour : renvoie true si la télé s'en occupe (sinon l'app peut se fermer)
window.tvRetour = function () {
    if (tvVeille(false)) return true;
    if (document.getElementById('tv-tuto')) { tvTutoFin(); return true; }
    const c = document.getElementById('tv-confirme'); if (c) { c.remove(); return true; }
    if (!TV.code) return false;
    const el = document.createElement('div'); el.id = 'tv-confirme';
    el.innerHTML = `<div class="tvc-boite tv-z"><div style="font-size:64px">📺</div><h2>Quitter l’écran télé ?</h2><p>La partie continue sur les téléphones.</p>
        <div class="tvc-btns"><button id="tvc-non" onclick="tvRetour()">Rester</button><button id="tvc-oui" onclick="document.getElementById('tv-confirme').remove();quitterEcranTele()">Quitter</button></div></div>`;
    document.body.appendChild(el); tvZoom();
    setTimeout(() => { const b = document.getElementById('tvc-non'); if (b) b.focus(); }, 50);
    return true;
};
document.addEventListener('keydown', e => {
    if (!window.estTele && !TV_APPLI) return;
    const k = e.key;
    if (TV.code && tvVeille(false)) { TV.activite = Date.now(); e.preventDefault(); return; }      // une touche réveille l'écran
    TV.activite = Date.now();
    if (document.getElementById('tv-tuto') && (k === 'Enter' || k === ' ')) { e.preventDefault(); tvTutoFin(); return; }
    if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause') { e.preventDefault(); tvPause(); return; }
    if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack') { if (tvRetour()) e.preventDefault(); return; }
    const conf = document.getElementById('tv-confirme');
    if (conf) {
        if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
            e.preventDefault(); const a = document.getElementById('tvc-non'), b = document.getElementById('tvc-oui'); (document.activeElement === a ? b : a).focus();
        }
        return;
    }
    const enDirect = document.body.classList.contains('tv-direct'), modeD = TV.data && TV.data.selectedMode;
    if (TV.code && (!enDirect || TV_ZOOM_DIRECT[modeD]) && (k === 'ArrowUp' || k === 'ArrowDown')) {
        e.preventDefault(); tvEchelle(k === 'ArrowUp' ? 0.1 : -0.1);
        if (enDirect) tvZoomDirect(modeD);
    }
}, true);

// =====================================================================
//  AMBIANCE : lueur rouge (5 dernières secondes), flash doré (quelqu'un trouve), pénombre (votes secrets), pause
// =====================================================================
function tvAmbiance(d) {
    let a = document.getElementById('tv-ambiance');
    if (!a) { a = document.createElement('div'); a.id = 'tv-ambiance'; document.body.appendChild(a); }
    const jeu = d.status === 'IN_GAME', m = d.selectedMode;
    const secret = jeu && ((m === 'impostor' && d.impostorGame && d.impostorGame.status === 'VOTE')
        || (m === 'dictionnaire' && d.dicoGame && d.dicoGame.phase === 'VOTER'));
    a.classList.toggle('sombre', !!secret);
    if (!(jeu && m === 'missive' && d.msGame && d.msGame.s && d.msGame.s.r && d.msGame.s.r.phase === 'END' && d.msGame.s.status !== 'FINISHED')) { const f = document.getElementById('tv-ms-finale'); if (f) f.remove(); }
    tvEquipes(d);
    tvNeige(!document.body.classList.contains('tv-direct'));
    tvVersionPeutVerifier(d);
    let p = document.getElementById('tv-pause');
    if (jeu && d.pause) {
        if (!p) { p = document.createElement('div'); p.id = 'tv-pause'; document.body.appendChild(p); }
        const h = `<div class="tv-z"><div class="tvp-i">⏸</div><h1>PAUSE</h1><p>Mise en pause par <b>${tvEsc(d.pause.by || '?')}</b></p><p class="tvp-aide">Appuyez sur ⏯ de la télécommande, ou sur le bouton pause d’un téléphone, pour reprendre.</p></div>`;
        if (p._h !== h) { p._h = h; p.innerHTML = h; tvZoom(); }
        if (TV.pauseVue !== d.pause.t) { TV.pauseVue = d.pause.t; if (typeof window.sfx === 'function') window.sfx('sas'); }
    } else if (p) p.remove();
}
function tvFlash() {
    const a = document.getElementById('tv-ambiance'); if (!a) return;
    a.classList.remove('flash'); void a.offsetWidth; a.classList.add('flash');
    clearTimeout(TV.flashT); TV.flashT = setTimeout(() => a.classList.remove('flash'), 1300);
}

// ---------- 📡 Bandeau de connexion perdue ----------
function tvBandeau(on) {
    let b = document.getElementById('tv-bandeau');
    if (!on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'tv-bandeau'; b.innerHTML = '<span class="tv-z">📡 Connexion perdue… reconnexion en cours<span class="tvb-pts"><i>.</i><i>.</i><i>.</i></span></span>'; document.body.appendChild(b); tvZoom(); }
}
window.addEventListener('offline', () => { if (TV.code) { TV.coupe = true; TV.coupeDepuis = TV.coupeDepuis || Date.now(); tvBandeau(true); } });

// ---------- 🌌 Écran de veille (salon inactif depuis 10 minutes) ----------
function tvVeille(on) {
    let v = document.getElementById('tv-ecovue');
    if (!on) { if (v) { v.remove(); return true; } return false; }
    if (v || !TV.code) return false;
    v = document.createElement('div'); v.id = 'tv-ecovue';
    v.innerHTML = `<div class="ev-etoiles"></div><div class="ev-etoiles ev-2"></div>
        <div class="ev-boite"><div class="tv-z"><div class="ev-logo">📺 POSTE DE COMMANDEMENT</div><div class="ev-sur">CODE DU SALON</div><div class="ev-code">${tvEsc(TV.code)}</div><div class="ev-aide">En attente de l’équipage…</div></div></div>`;
    document.body.appendChild(v); tvZoom();
    return false;
}

// =====================================================================
//  🔄 MISE À JOUR AUTOMATIQUE : la télé vérifie si une nouvelle version a été publiée sur GitHub
//  (seulement dans le salon d'attente, jamais pendant une partie) et se recharge toute seule.
// =====================================================================
const TV_MAJ_INTERVALLE = 3 * 60 * 1000;
function tvFichiersSite() {
    const L = new Set([location.pathname]);
    document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach(el => {
        const u = el.getAttribute('src') || el.getAttribute('href');
        if (u && !/^(https?:)?\/\//.test(u)) L.add(new URL(u, location.href).pathname);
    });
    if (typeof SYS_RESSOURCES !== 'undefined') Object.values(SYS_RESSOURCES).forEach(arr => arr.forEach(u => { if (!/^(https?:)?\/\//.test(u)) L.add(new URL(u, location.href).pathname); }));
    return [...L];
}
function tvEmpreinte(chemin) {
    return fetch(chemin, { method: 'HEAD', cache: 'no-store' }).then(r => r.ok ? (r.headers.get('etag') || r.headers.get('last-modified') || '') : '').catch(() => '');
}
function tvVersionPeutVerifier(d) {
    if (!TV.code || TV.majEnCours) return;
    if (d.status === 'IN_GAME' || document.body.classList.contains('tv-direct')) return;
    const now = Date.now();
    if (now - (TV.majVu || 0) < TV_MAJ_INTERVALLE) return;
    TV.majVu = now;
    const fichiers = tvFichiersSite();
    Promise.all(fichiers.map(f => tvEmpreinte(f).then(e => [f, e]))).then(res => {
        const neuf = {}; res.forEach(([f, e]) => { if (e) neuf[f] = e; });
        const avant = TV.majEmpreintes; TV.majEmpreintes = neuf;
        if (!avant) return;      // premier passage : on mémorise la version actuelle
        const changes = Object.keys(neuf).filter(f => avant[f] && avant[f] !== neuf[f]);
        if (!changes.length || !TV.data || TV.data.status === 'IN_GAME') return;
        TV.majEnCours = true;
        tvToast('🔄 Nouvelle version du jeu : mise à jour de la télé…');
        // on remplace les anciens fichiers gardés en mémoire par les nouveaux, puis on recharge
        Promise.all(changes.map(f => fetch(f, { cache: 'reload' }).catch(() => {}))).then(() => {
            setTimeout(() => {
                try { sessionStorage.setItem('tv-reprise', TV.code); localStorage.setItem('lmlp-tele-dernier', TV.code); } catch (e) {}
                location.reload();
            }, 1800);
        });
    });
}
// Après une mise à jour : la télé reprend toute seule le salon qu'elle affichait
(function () {
    let code = ''; try { code = sessionStorage.getItem('tv-reprise') || ''; sessionStorage.removeItem('tv-reprise'); } catch (e) {}
    if (!code || TV_APPLI) return;      // l'app Google TV se reconnecte déjà au dernier salon
    const essai = n => { if (window.get && window.db) tvDemarrer(code); else if (n < 60) setTimeout(() => essai(n + 1), 250); };
    const go = () => essai(0);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();

// =====================================================================
//  🎄 PÉRIODE DES FÊTES (1er décembre → 6 janvier) : neige, cloches, bonnets sur le podium
// =====================================================================
const TV_FETES = (function () { const d = new Date(), m = d.getMonth(), j = d.getDate(); return m === 11 || (m === 0 && j <= 6); })();
function tvNeige(on) {
    let n = document.getElementById('tv-neige');
    if (!TV_FETES || !on || !TV.code) { if (n) n.remove(); return; }
    if (n) return;
    n = document.createElement('div'); n.id = 'tv-neige';
    let h = '';
    const z = Math.min(1, (window.innerWidth || 1600) / 1600);      // même échelle que le reste de la télé
    for (let i = 0; i < 26; i++) {
        const t = (2 + Math.random() * 3.5) * z, dur = 9 + Math.random() * 12, del = -Math.random() * 20, x = Math.random() * 100, dx = (Math.random() * 10 - 5).toFixed(1);
        h += `<i style="left:${x.toFixed(1)}%;width:${t.toFixed(1)}px;height:${t.toFixed(1)}px;opacity:${(.18 + Math.random() * .32).toFixed(2)};animation-duration:${dur.toFixed(1)}s;animation-delay:${del.toFixed(1)}s;--dx:${dx}vw"></i>`;
    }
    n.innerHTML = h; document.body.appendChild(n);
}
// Grelots : petit tintement quand quelqu'un rejoint le salon
function tvGrelot() {
    if (typeof sysCtx !== 'function' || (typeof sysSon !== 'undefined' && !sysSon.on)) return;
    const c = sysCtx(); if (!c) return;
    [0, .07, .14].forEach((t, i) => { sysNote(c, 2093 + i * 180, t, .35, 'sine', .07); sysNote(c, 4186 + i * 360, t, .2, 'sine', .025); });
}
// Cloches de victoire : début de « Jingle Bells » (domaine public, 1857)
function tvCloches() {
    if (typeof sysCtx !== 'function' || (typeof sysSon !== 'undefined' && !sysSon.on)) return;
    const c = sysCtx(); if (!c) return;
    const E = 659, G = 784, C = 523, D = 587, notes = [[E, 0, .2], [E, .22, .2], [E, .44, .4], [E, .9, .2], [E, 1.12, .2], [E, 1.34, .4], [E, 1.8, .2], [G, 2.02, .2], [C, 2.24, .3], [D, 2.56, .14], [E, 2.74, .7]];
    notes.forEach(([f, t, d]) => { sysNote(c, f, t, d + .25, 'sine', .14); sysNote(c, f * 2, t, d, 'triangle', .04); sysNote(c, f * 3, t, .12, 'sine', .03); });
}

// =====================================================================
//  🔴🔵 ÉQUIPES EN COULEUR (Noms de code) : toute la télé prend la couleur de l'équipe qui joue
// =====================================================================
function tvEquipes(d) {
    const a = document.getElementById('tv-ambiance'); if (!a) return;
    let eq = '';
    let texte = '';
    if (d.status === 'IN_GAME' && d.selectedMode === 'codenames' && d.codenamesGame) {
        const g = d.codenamesGame;
        if (g.status === 'PLAYING') { eq = g.currentTurn === 'blue' ? 'bleu' : 'rouge'; texte = eq === 'bleu' ? '🔵 Au tour de la Flotte Azur' : '🔴 Au tour de la Flotte Écarlate'; }
        else if (g.status === 'RED_WIN' || g.status === 'BLUE_WIN') { eq = g.status === 'BLUE_WIN' ? 'bleu' : 'rouge'; texte = eq === 'bleu' ? '🏆 Victoire de la Flotte Azur !' : '🏆 Victoire de la Flotte Écarlate !'; }
    }
    a.classList.toggle('eq-rouge', eq === 'rouge'); a.classList.toggle('eq-bleu', eq === 'bleu');
    let b = document.getElementById('tv-equipe');
    if (!eq) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'tv-equipe'; b.innerHTML = '<span class="tv-z"></span>'; document.body.appendChild(b); tvZoom(); }
    b.className = eq;
    if (b.firstChild.textContent !== texte) { b.firstChild.textContent = texte; if (TV.eqVu && TV.eqVu !== texte && typeof window.sfx === 'function') window.sfx('tour'); TV.eqVu = texte; }
}

// ------------------------------- Lien d'invitation : ?salon=CODE -------------------------------
(function () {
    try {
        const code = new URLSearchParams(location.search).get('salon');
        if (!code) return;
        const go = () => { const c = document.getElementById('input-room'); if (c && !c.value) c.value = code.toUpperCase(); const u = document.getElementById('input-username'); if (u && !u.value) u.focus(); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
    } catch (e) {}
})();

// ------------------------------- Style -------------------------------
function tvStyle() {
    if (document.getElementById('tv-style')) return;
    const st = document.createElement('style'); st.id = 'tv-style';
    st.textContent = `
    #tele-root{position:fixed;inset:0;z-index:10050;overflow:auto;color:#e2e8f0;font-family:system-ui,sans-serif;background:radial-gradient(ellipse at 50% 0%,#0c2340 0%,#050a16 60%,#02040a 100%)}
    #tele-root .tv-etoiles{position:fixed;inset:0;pointer-events:none;opacity:.5;background-image:radial-gradient(1px 1px at 20% 30%,#fff,transparent),radial-gradient(1px 1px at 70% 60%,#cbd5e1,transparent),radial-gradient(1.5px 1.5px at 40% 80%,#a5f3fc,transparent),radial-gradient(1px 1px at 85% 20%,#fff,transparent),radial-gradient(1px 1px at 10% 70%,#e0f2fe,transparent);background-size:420px 420px}
    #tele-root .tv-barre{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;padding:12px 28px;background:rgba(2,6,23,.75);border-bottom:1px solid rgba(34,211,238,.3);backdrop-filter:blur(6px)}
    #tele-root .tv-logo{font:700 14px ui-monospace,monospace;letter-spacing:.2em;color:#67e8f9}
    #tele-root .tv-barre-d{display:flex;align-items:center;gap:10px}
    #tele-root .tv-code-mini{font:700 16px ui-monospace,monospace;color:#cbd5e1;margin-right:8px}
    #tele-root .tv-code-mini b{color:#fde68a;letter-spacing:.15em}
    #tele-root .tv-barre button{width:38px;height:38px;border-radius:10px;border:1px solid #334155;background:rgba(15,23,42,.8);color:#cbd5e1;font-size:16px;cursor:pointer}
    #tele-root #tv-scene{position:relative;padding:26px 40px 40px;max-width:1700px;margin:0 auto}
    #tele-root .tv-anim{opacity:0}
    #tele-root #tv-scene>*{animation:tvEntre .5s ease both}
    #tele-root .tv-sur{font:800 14px ui-monospace,monospace;letter-spacing:.26em;color:#67e8f9}
    #tele-root h1{font:900 56px/1.1 system-ui,sans-serif;margin:8px 0;color:#f8fafc}
    #tele-root h2{font:900 34px/1.15 system-ui,sans-serif;margin:4px 0;color:#f8fafc}
    #tele-root p{font-size:22px;color:#cbd5e1}
    #tele-root .tv-centre{text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px;padding-top:20px}
    #tele-root .tv-gros{font-size:96px;line-height:1}
    #tele-root .tv-btn{margin-top:16px;padding:14px 26px;border-radius:14px;border:none;background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;font-weight:900;font-size:18px;cursor:pointer}
    #tele-root .tv-salon{display:grid;grid-template-columns:minmax(320px,440px) 1fr;gap:40px;align-items:start}
    #tele-root .tv-rejoindre{text-align:center;padding:26px;border-radius:24px;background:rgba(2,6,23,.7);border:1px solid rgba(103,232,249,.45);box-shadow:0 0 40px rgba(34,211,238,.15)}
    #tele-root .tv-qr{margin:16px auto;width:min(340px,100%);aspect-ratio:1;background:#fff;border-radius:18px;padding:14px;display:flex;align-items:center;justify-content:center}
    #tele-root .tv-qr svg{width:100%;height:100%}
    #tele-root .tv-qr-txt{color:#0f172a;font:700 15px ui-monospace,monospace;word-break:break-all}
    #tele-root .tv-etape{font-size:17px;color:#cbd5e1;line-height:1.5}
    #tele-root .tv-code{font:900 72px ui-monospace,monospace;letter-spacing:.22em;color:#fde68a;text-shadow:0 0 24px rgba(253,230,138,.4)}
    #tele-root .tv-carte-mode{display:flex;gap:22px;align-items:flex-start;padding:24px 28px;border-radius:24px;background:rgba(15,23,42,.75);border:1px solid #1e3a5f;margin-bottom:24px}
    #tele-root .tv-mode-i{font-size:80px;line-height:1}
    #tele-root .tv-carte-mode ul{margin:10px 0 0;padding-left:22px;font-size:18px;color:#e2e8f0;line-height:1.45}
    #tele-root .tv-tags{display:flex;gap:10px;margin-top:12px}
    #tele-root .tv-tags span{padding:6px 12px;border-radius:99px;background:#0b1222;border:1px solid #334155;font:700 14px ui-monospace,monospace}
    #tele-root .tv-equipage{display:flex;flex-wrap:wrap;gap:14px;margin-top:12px}
    #tele-root .tv-membre{width:150px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 10px;border-radius:18px;background:rgba(15,23,42,.8);border:1px solid #1e293b;animation:tvEntre .5s ease both}
    #tele-root .tv-membre.pret{border-color:rgba(52,211,153,.6);box-shadow:0 0 18px rgba(52,211,153,.2)}
    #tele-root .tv-membre b{font-size:18px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #tele-root .tv-membre span{font-size:14px;color:#94a3b8}
    #tele-root .tv-vide{font-size:20px;color:#64748b;padding:20px 0}
    #tele-root .tv-entete{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:16px 24px;border-radius:20px;background:rgba(2,6,23,.75);border:1px solid rgba(34,211,238,.35);margin-bottom:22px}
    #tele-root .tv-finale{font-size:18px;color:#fde68a;margin-left:12px;vertical-align:middle}
    #tele-root .tv-chrono{font:900 46px ui-monospace,monospace;color:#fbbf24}
    #tele-root .tv-chrono.tv-urgent{color:#f87171;animation:tvPulse .7s infinite}
    #tele-root .tv-deux{display:grid;grid-template-columns:1fr minmax(300px,400px);gap:28px;align-items:start}
    #tele-root .tv-jeu{padding:22px;border-radius:22px;background:rgba(2,6,23,.6);border:1px solid #1e3a5f;font-size:120%;zoom:1.3}
    @media (min-width:1600px){#tele-root .tv-jeu{zoom:1.5}#tele-root .tv-cote{zoom:1.15}}
    #tele-root .tv-lecture{pointer-events:none}
    #tele-root .tv-lecture input,#tele-root .tv-lecture textarea,#tele-root .tv-lecture [id$="-submit"],#tele-root .tv-lecture [id$="-error"],#tele-root .tv-lecture .ench-step,#tele-root .tv-lecture #cdb-go,#tele-root .tv-lecture .cdb-nb{display:none!important}
    #tele-root .tv-cote{padding:20px;border-radius:22px;background:rgba(2,6,23,.6);border:1px solid #1e3a5f}
    #tele-root .tv-scores,#tele-root .tv-recus{display:flex;flex-direction:column;gap:8px;margin-top:12px;width:100%;max-width:640px}
    #tele-root .tv-ligne,#tele-root .tv-recu{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;background:#0b1222;border:1px solid #1e293b;font-size:20px}
    #tele-root .tv-ligne b,#tele-root .tv-recu b{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #tele-root .tv-recu.ok{border-color:rgba(52,211,153,.55)}
    #tele-root .tv-rang{font:900 18px ui-monospace,monospace;color:#64748b;width:26px}
    #tele-root .tv-pts{font:900 22px ui-monospace,monospace;color:#67e8f9}
    #tele-root .tv-gain{font:900 20px ui-monospace,monospace;color:#6ee7b7}
    #tele-root .tv-podium{display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:20px;align-items:end;width:min(760px,100%);margin:26px 0}
    #tele-root .tv-pod{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:40px;animation:tvEntre .8s ease both}
    #tele-root .tv-pod b{font-size:22px}
    #tele-root .tv-pod-b{width:100%;border-radius:14px 14px 0 0;display:flex;justify-content:center;padding-top:10px;font:900 26px ui-monospace,monospace;color:#0b0b14}
    #tele-root .tv-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px}
    #tele-root .tv-cadet{display:flex;flex-direction:column;align-items:center;gap:6px;padding:18px 10px;border-radius:18px;background:#0b1222;border:1px solid #1e293b;font-size:15px;color:#94a3b8}
    #tele-root .tv-cadet b{font-size:19px;color:#f1f5f9}
    #tele-root .tv-cadet.fini{border-color:rgba(52,211,153,.55)}
    #tele-root .tv-grade{font:900 14px ui-monospace,monospace;letter-spacing:.14em}
    #tele-root .tv-corr{display:flex;align-items:center;gap:14px;padding:12px 16px;border-radius:16px;background:#0b1222;border:1px solid #1e293b;margin-bottom:10px;animation:tvEntre .5s ease both}
    #tele-root .tv-corr.ok{border-color:rgba(52,211,153,.55)}
    #tele-root .tv-corr.ko{border-color:rgba(248,113,113,.45)}
    #tele-root .tv-corr>div:nth-child(2){flex:1}
    #tele-root .tv-corr-q{font-size:18px;color:#e2e8f0}
    #tele-root .tv-corr-r{font-size:20px;font-weight:800;margin-top:4px}
    #tele-root .tv-corr-r span{font-weight:500;color:#94a3b8;font-size:17px}
    #tele-root.tv-direct{inset:auto 0 0 0;height:auto;background:transparent;pointer-events:none;overflow:visible}
    #tele-root.tv-direct .tv-etoiles,#tele-root.tv-direct #tv-scene{display:none}
    #tele-root.tv-direct .tv-barre{pointer-events:auto;position:static;padding:5px 16px;background:rgba(2,6,23,.55);border-top:1px solid rgba(34,211,238,.25);border-bottom:none}
    body.tv-direct main,body.tv-direct [id^="screen-"]{pointer-events:none}
    body.tv-direct input:not([type]),body.tv-direct input[type="text"],body.tv-direct input[type="number"],body.tv-direct textarea{display:none!important}
    #tele-root .tv-tour{display:flex;align-items:center;gap:24px;margin-bottom:20px;padding:18px 24px;border-radius:22px;background:rgba(8,47,73,.45);border:1px solid rgba(103,232,249,.4)}
    #tele-root .tv-indices{display:flex;flex-direction:column;gap:8px}
    #tele-root .tv-ind-ligne{display:grid;grid-template-columns:260px repeat(auto-fit,minmax(120px,1fr));gap:10px;align-items:center;padding:10px 14px;border-radius:14px;background:#0b1222;border:1px solid #1e293b}
    #tele-root .tv-ind-tete{background:none;border:none;font:800 13px ui-monospace,monospace;letter-spacing:.2em;color:#67e8f9;padding:0 14px}
    #tele-root .tv-ind-ligne.actif{border-color:#fbbf24;box-shadow:0 0 18px rgba(251,191,36,.25)}
    #tele-root .tv-ind-nom{display:flex;align-items:center;gap:10px;font-size:20px}
    #tele-root .tv-ind-mot{font:800 24px system-ui,sans-serif;color:#f8fafc}
    #tele-root .tv-ind-mot.vide{color:#475569}
    #tele-root .tv-prets{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:18px}
    #tele-root .tv-prets span{display:inline-flex;align-items:center;gap:8px;padding:6px 14px 6px 6px;border-radius:99px;background:#0b1222;border:1px solid #1e293b;font-size:17px}
    #tele-root .tv-prets span.ok{border-color:rgba(52,211,153,.55)}
    #tele-root .tv-verdict{text-align:center;font:900 34px system-ui,sans-serif;color:#fde68a;margin:10px 0 22px}
    #tele-root .tv-mots{display:flex;justify-content:center;gap:60px;margin-bottom:24px;text-align:center}
    #tele-root .tv-mots b{font:900 48px system-ui,sans-serif;color:#a5f3fc}
    #tele-root .tv-roles{display:flex;flex-wrap:wrap;justify-content:center;gap:14px}
    #tele-root .tv-role{width:170px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px;border-radius:18px;background:#0b1222;border:1px solid #1e293b;font-size:16px}
    #tele-root .tv-role.impostor{border-color:#f87171;box-shadow:0 0 22px rgba(248,113,113,.3)}
    #tele-root .tv-esp-lieux{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;max-width:1500px;margin:0 auto 14px}
    #tele-root .tv-esp-lieux span{padding:10px 12px;border-radius:12px;border:1px solid rgba(148,163,184,.3);background:rgba(15,23,42,.8);font-size:1.05em;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #tele-root .tv-esp-lieux span.bon{border-color:#fbbf24;background:rgba(120,53,15,.5);color:#fde68a}
    #tele-root .tv-role.mrwhite{border-color:#e2e8f0}
    #tele-root .tv-role em{color:#fbbf24;font-style:normal;font-weight:900}
    #tele-root .tv-lettre{font:900 220px/1 ui-monospace,monospace;color:#fde68a;text-shadow:0 0 50px rgba(253,230,138,.5);margin:10px 0}
    #tele-root .tv-cats{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
    #tele-root .tv-cats span{padding:10px 18px;border-radius:14px;background:#0b1222;border:1px solid #334155;font-size:22px;font-weight:700}
    #tele-root .tv-stop{margin-top:20px;padding:12px 24px;border-radius:14px;background:rgba(220,38,38,.2);border:2px solid #f87171;color:#fecaca;font-size:24px;font-weight:900;animation:tvPulse 1s infinite}
    #tele-root table.tv-bac{width:100%;border-collapse:collapse;font-size:20px}
    #tele-root table.tv-bac th{padding:10px;font-size:16px;color:#cbd5e1;text-align:center}
    #tele-root table.tv-bac td{padding:10px;border-top:1px solid #1e293b;text-align:center;font-weight:700}
    #tele-root table.tv-bac td.tv-cat{text-align:left;color:#a5b4fc;font-size:17px}
    #tele-root table.tv-bac td.vide{color:#475569}
    #tele-root table.tv-bac td.ok{color:#6ee7b7}
    #tele-root table.tv-bac td.ok i{font-style:normal;font-size:14px;color:#34d399}
    #tele-root table.tv-bac td.ko{color:#f87171;text-decoration:line-through}
    #tele-root table.tv-bac tr.tv-tot td{color:#fbbf24;font-weight:900;border-top:2px solid #334155}
    #tele-root table.tv-bac tr.tv-tot2 td{color:#67e8f9}
    #tele-root .tv-geo{height:min(68vh,760px);border-radius:22px;overflow:hidden;border:1px solid #1e3a5f;background:#020617}
    #tele-root .tv-piste{display:grid;grid-template-columns:180px 1fr 140px;align-items:center;gap:16px;margin-bottom:18px}
    #tele-root .tv-piste-nom{font-size:22px;font-weight:800;text-align:right}
    #tele-root .tv-piste-rail{position:relative;display:flex;justify-content:space-between;align-items:center;height:60px;padding:0 6px;border-radius:99px;background:#0b1222;border:1px solid #1e293b}
    #tele-root .tv-piste-rail i{font-style:normal;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 13px ui-monospace,monospace;color:#64748b;background:#020617;border:1px solid #334155}
    #tele-root .tv-piste-rail i.passe{background:#0e7490;color:#e0f2fe;border-color:#22d3ee}
    #tele-root .tv-piste-rail i.sortie{width:40px;height:40px;font-size:20px;border-color:#34d399}
    #tele-root .tv-piste-av{position:absolute;top:4px;transition:left .6s cubic-bezier(.3,1.4,.6,1)}
    #tele-root .tv-piste-info{font:800 16px ui-monospace,monospace;color:#94a3b8}
    #tele-root .tv-ref{position:relative}
    #tele-root .tv-ref img{width:100%;display:block;border-radius:14px}
    #tele-root .tv-ref-z{position:absolute;border:3px solid #34d399;border-radius:8px;box-shadow:0 0 18px rgba(52,211,153,.6);animation:tvEntre .5s ease both}
    #tele-root .tv-ref-z span{position:absolute;left:0;top:-30px;white-space:nowrap;padding:3px 10px;border-radius:8px;background:#064e3b;color:#d1fae5;font-size:15px;font-weight:800}
    #tele-root .tv-cine{display:flex;gap:28px;align-items:flex-start}
    #tele-root .tv-cine canvas{width:min(30vw,400px);aspect-ratio:2/3;border-radius:14px;border:2px solid #334155;background:#000;flex:none}
    #tele-root .tv-cine-txt p{font-size:24px;line-height:1.5;color:#e2e8f0;min-height:6em}
    #tele-root .tv-cine-titre{margin-top:20px;font:900 46px system-ui,sans-serif;color:#fde68a;animation:tvEntre .6s ease both}
    #tele-root .tv-accueil{position:relative;max-width:900px;margin:0 auto;padding:110px 30px;text-align:center}
    #tele-root .tv-accueil h1{font:900 64px system-ui,sans-serif;margin:6px 0 10px;color:#a5f3fc}
    #tele-root .tv-accueil p{font-size:24px;color:#94a3b8;margin-bottom:34px}
    #tele-root .tv-accueil form{display:flex;flex-direction:column;align-items:center;gap:22px}
    #tele-root #tv-acc-code{width:460px;padding:18px;border-radius:20px;border:3px solid #334155;background:#020617;color:#fde68a;text-align:center;font:900 64px ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase;outline:none}
    #tele-root #tv-acc-code:focus,#tele-root .tv-accueil .tv-btn:focus{border-color:#22d3ee;box-shadow:0 0 0 6px rgba(34,211,238,.35)}
    #tele-root .tv-accueil .tv-btn{font-size:28px;padding:16px 40px;border:3px solid transparent;outline:none}
    #tele-root #tv-acc-msg{margin-top:24px;font-size:22px;color:#fbbf24;min-height:1.4em}
    #tele-root .tv-membre.veille{opacity:.45;filter:grayscale(.7)}
    #tv-ambiance{position:fixed;inset:0;pointer-events:none;z-index:10055;transition:background .9s ease}
    #tv-ambiance.sombre{background:radial-gradient(ellipse at center,rgba(0,0,0,0) 30%,rgba(0,0,0,.65) 100%),rgba(2,6,23,.3)}
    #tv-ambiance.urgence{animation:tvRouge 1s ease-in-out infinite}
    @keyframes tvRouge{0%,100%{box-shadow:inset 0 0 50px rgba(239,68,68,.25)}50%{box-shadow:inset 0 0 170px rgba(239,68,68,.7)}}
    #tv-ambiance.flash::after{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(253,224,71,.28),rgba(253,224,71,0) 70%);box-shadow:inset 0 0 160px rgba(250,204,21,.75);animation:tvOr 1.2s ease-out both}
    @keyframes tvOr{0%{opacity:0}15%{opacity:1}100%{opacity:0}}
    #tv-pause{position:fixed;inset:0;z-index:10058;display:flex;align-items:center;justify-content:center;text-align:center;background:rgba(2,6,23,.92);color:#e2e8f0;font-family:system-ui,sans-serif}
    #tv-pause .tvp-i{font-size:110px;line-height:1;color:#fbbf24;animation:tvPulse 1.6s infinite}
    #tv-pause h1{font:900 80px system-ui,sans-serif;letter-spacing:.2em;color:#fde68a;margin:10px 0}
    #tv-pause p{font-size:26px;color:#cbd5e1;margin:6px}
    #tv-pause .tvp-aide{font-size:20px;color:#64748b;margin-top:22px}
    #tv-toast{position:fixed;left:0;right:0;bottom:7vh;display:flex;justify-content:center;z-index:10070;opacity:0;transform:translateY(20px);transition:opacity .25s,transform .25s;pointer-events:none}
    #tv-toast>span{padding:14px 28px;border-radius:99px;background:rgba(2,6,23,.92);border:1px solid rgba(34,211,238,.5);color:#e0f2fe;font:700 24px system-ui,sans-serif}
    #tv-toast.vu{opacity:1;transform:none}
    #tv-confirme{position:fixed;inset:0;z-index:10068;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.7);font-family:system-ui,sans-serif;color:#e2e8f0;text-align:center}
    #tv-confirme .tvc-boite{padding:40px 60px;border-radius:28px;background:#0b1222;border:2px solid #22d3ee;box-shadow:0 0 60px rgba(34,211,238,.3)}
    #tv-confirme h2{font:900 40px system-ui,sans-serif;color:#a5f3fc;margin:10px 0}
    #tv-confirme p{font-size:22px;color:#94a3b8;margin-bottom:28px}
    #tv-confirme .tvc-btns{display:flex;gap:20px;justify-content:center}
    #tv-confirme button{min-width:190px;padding:16px 30px;border-radius:16px;border:3px solid #334155;background:#1e293b;color:#fff;font:800 24px system-ui,sans-serif;outline:none}
    #tv-confirme button:focus{border-color:#22d3ee;background:#0e7490;box-shadow:0 0 0 6px rgba(34,211,238,.3)}
    #tv-confirme #tvc-oui:focus{border-color:#f87171;background:#991b1b;box-shadow:0 0 0 6px rgba(248,113,113,.3)}
    #tv-bandeau{position:fixed;top:12px;left:0;right:0;display:flex;justify-content:center;z-index:10066;pointer-events:none}
    #tv-bandeau>span{padding:12px 26px;border-radius:99px;background:rgba(127,29,29,.92);border:2px solid #f87171;color:#fee2e2;font:800 22px system-ui,sans-serif;box-shadow:0 0 30px rgba(239,68,68,.4)}
    #tv-bandeau .tvb-pts i{font-style:normal;animation:tvPts 1.2s infinite}#tv-bandeau .tvb-pts i:nth-child(2){animation-delay:.2s}#tv-bandeau .tvb-pts i:nth-child(3){animation-delay:.4s}
    @keyframes tvPts{0%,100%{opacity:.2}50%{opacity:1}}
    #tv-ecovue{position:fixed;inset:0;z-index:10062;background:#000;overflow:hidden;font-family:system-ui,sans-serif}
    #tv-ecovue .ev-etoiles{position:absolute;inset:-60%;opacity:.55;background-image:radial-gradient(1.5px 1.5px at 20% 30%,#fff,transparent),radial-gradient(1px 1px at 70% 60%,#cbd5e1,transparent),radial-gradient(2px 2px at 40% 80%,#a5f3fc,transparent),radial-gradient(1px 1px at 85% 20%,#fff,transparent),radial-gradient(1.5px 1.5px at 10% 70%,#e0f2fe,transparent);background-size:340px 340px;animation:evDerive 160s linear infinite}
    #tv-ecovue .ev-2{background-size:520px 520px;opacity:.35;animation-duration:260s;animation-direction:reverse}
    @keyframes evDerive{to{transform:translate(340px,170px)}}
    #tv-ecovue .ev-boite{position:absolute;width:300px;text-align:center;color:#67e8f9;opacity:.7;animation:evX 29s linear infinite alternate,evY 19s linear infinite alternate}
    #tv-ecovue .ev-logo{font:800 15px ui-monospace,monospace;letter-spacing:.25em;color:#38bdf8}
    #tv-ecovue .ev-sur{margin-top:14px;font:800 13px ui-monospace,monospace;letter-spacing:.3em;color:#64748b}
    #tv-ecovue .ev-code{font:900 76px ui-monospace,monospace;letter-spacing:.2em;color:#fde68a;opacity:.85}
    #tv-ecovue .ev-aide{font-size:16px;color:#475569}
    @keyframes evX{from{left:2vw}to{left:calc(98vw - 300px)}}
    @keyframes evY{from{top:3vh}to{top:calc(97vh - 140px)}}
    #tv-neige{position:fixed;inset:0;pointer-events:none;z-index:10054;overflow:hidden}
    #tv-neige i{position:absolute;top:-12px;border-radius:50%;background:#fff;box-shadow:0 0 3px rgba(255,255,255,.5);animation:tvNeige linear infinite}
    @keyframes tvNeige{to{transform:translate(var(--dx,0),105vh)}}
    .tv-av-pod{position:relative;display:inline-block}
    .tv-bonnet{position:absolute;left:50%;top:-38%;width:78%;height:62%;transform:translateX(-38%) rotate(14deg);pointer-events:none;background:no-repeat center/contain url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 80'%3E%3Cpath d='M12 66 C20 30 45 8 72 10 C84 11 92 20 90 34 C80 26 70 30 66 40 L84 66 Z' fill='%23dc2626'/%3E%3Crect x='6' y='60' width='84' height='16' rx='8' fill='%23f8fafc'/%3E%3Ccircle cx='90' cy='36' r='9' fill='%23f8fafc'/%3E%3C/svg%3E")}
    #tv-ambiance.eq-rouge{box-shadow:inset 0 0 0 6px rgba(239,68,68,.85),inset 0 0 140px rgba(239,68,68,.35);transition:box-shadow .8s}
    #tv-ambiance.eq-bleu{box-shadow:inset 0 0 0 6px rgba(59,130,246,.9),inset 0 0 140px rgba(59,130,246,.35);transition:box-shadow .8s}
    #tv-equipe{position:fixed;top:14px;left:0;right:0;display:flex;justify-content:center;z-index:10057;pointer-events:none}
    #tv-equipe>span{padding:10px 30px;border-radius:99px;font:900 26px system-ui,sans-serif;color:#fff;letter-spacing:.03em;animation:tvEntre .5s ease both}
    #tv-equipe.rouge>span{background:rgba(185,28,28,.92);box-shadow:0 0 30px rgba(239,68,68,.6)}
    #tv-equipe.bleu>span{background:rgba(29,78,216,.92);box-shadow:0 0 30px rgba(59,130,246,.6)}
    #tv-tuto{position:fixed;inset:0;z-index:10060;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 30% 20%,#0c2340,#02040a 75%);color:#e2e8f0;font-family:system-ui,sans-serif;animation:tvEntre .5s ease both}
    #tv-tuto .tvu-boite{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:40px;align-items:center;width:1500px;padding:20px}
    #tv-tuto .tvu-video{position:relative;border-radius:22px;overflow:hidden;background:#000;border:2px solid rgba(34,211,238,.5);box-shadow:0 0 60px rgba(34,211,238,.25)}
    #tv-tuto video{display:block;width:100%;max-height:700px;object-fit:contain;background:#000}
    #tv-tuto .tvu-barre{height:6px;background:#0f172a}#tv-tuto .tvu-barre i{display:block;height:100%;width:0;background:linear-gradient(90deg,#22d3ee,#a78bfa);transition:width .3s linear}
    #tv-tuto .tvu-sur{font:800 15px ui-monospace,monospace;letter-spacing:.3em;color:#67e8f9}
    #tv-tuto .tvu-titre{display:flex;align-items:center;gap:14px;margin:8px 0 16px;font:900 40px system-ui,sans-serif;color:#fde68a}
    #tv-tuto .tvu-titre span{font-size:52px}
    #tv-tuto ol{margin:0;padding-left:24px;font-size:20px;line-height:1.5;color:#e2e8f0}
    #tv-tuto li{margin-bottom:10px}
    #tv-tuto .tvu-tags{display:flex;gap:10px;margin-top:14px}
    #tv-tuto .tvu-tags span{padding:6px 12px;border-radius:99px;background:#0b1222;border:1px solid #334155;font:700 15px ui-monospace,monospace}
    #tv-tuto .tvu-aide{margin-top:22px;font-size:16px;color:#64748b}
    #tele-root .tv-salon.c1 .tv-carte-mode p{display:none}
    #tele-root .tv-salon.c1 .tv-carte-mode li{font-size:14px;line-height:1.35;margin-bottom:3px}
    #tele-root .tv-salon.c2 .tv-equipage{zoom:.82}
    #tele-root .tv-salon.c3 .tv-carte-mode ul{display:none}
    #tele-root .tv-salon.c4 .tv-equipage{zoom:.66}
    #tele-root .tv-reglages{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}
    #tele-root .tv-reglages span{padding:5px 11px;border-radius:10px;background:rgba(8,47,73,.6);border:1px solid rgba(34,211,238,.35);font-size:14px;color:#cffafe}
    #tele-root .tv-reglages span.tv-sur{background:none;border:none;padding:0 4px 0 0;font-size:12px}
    #tele-root .tv-feu{margin-left:6px;padding:1px 8px;border-radius:99px;background:rgba(234,88,12,.25);border:1px solid #fb923c;color:#fdba74;font-weight:900;font-size:.85em}
    #tele-root .tv-geo-lieu{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);padding:10px 24px;border-radius:99px;background:rgba(2,6,23,.88);border:2px solid #fbbf24;color:#fde68a;font:800 22px system-ui,sans-serif;white-space:nowrap;max-width:90%;overflow:hidden;text-overflow:ellipsis;z-index:2}
    #tele-root .tv-geo{position:relative}
    #tele-root .tv-ds{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:28px}
    #tele-root .tv-ds-g{padding:24px;border-radius:24px;background:#0b1222;border:1px solid #1e293b;text-align:center}
    #tele-root .tv-ds-temps{font:900 150px/1.05 ui-monospace,monospace;color:#fde68a;text-shadow:0 0 40px rgba(253,230,138,.35);margin:8px 0}
    #tele-root .tv-ds-temps.urgent{color:#f87171;text-shadow:0 0 50px rgba(248,113,113,.6);animation:tvPulse 1s infinite}
    #tele-root .tv-ds-err{display:flex;justify-content:center;gap:18px;margin:6px 0 20px}
    #tele-root .tv-ds-err i{width:58px;height:58px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 26px system-ui;font-style:normal;color:#334155;background:#020617;border:3px solid #334155}
    #tele-root .tv-ds-err i.on{color:#fff;background:#dc2626;border-color:#fca5a5;box-shadow:0 0 26px rgba(239,68,68,.8)}
    #tele-root .tv-ds-dem{display:flex;align-items:center;justify-content:center;gap:14px;font-size:26px;text-align:left}
    #tele-root .tv-ds-camp{margin-top:14px;font-size:20px;color:#facc15}
    #tele-root .tv-ds-note{margin-top:16px;font-size:16px;color:#64748b}
    #tele-root .tv-ds-mods{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
    #tele-root .tv-ds-mod{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:#0b1222;border:1px solid #1e293b;font-size:19px;font-weight:700}
    #tele-root .tv-ds-mod em{margin-left:auto;font-style:normal;color:#64748b;font-size:14px}
    #tele-root .tv-ds-mod.fait{border-color:rgba(52,211,153,.6);background:rgba(6,78,59,.35);color:#a7f3d0}
    #tele-root .tv-ds-mod.besoin{opacity:.7;border-style:dashed}
    #tele-root .tv-ds-fin{position:fixed;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;animation:tvEntre .5s ease both}
    #tele-root .tv-ds-fin.ok{background:radial-gradient(ellipse at center,rgba(6,78,59,.92),rgba(2,6,23,.96))}
    #tele-root .tv-ds-fin.boum{background:radial-gradient(ellipse at center,rgba(220,38,38,.9),rgba(69,10,10,.97));animation:tvBoum .7s ease-out both}
    #tele-root .tv-ds-fin .i{font-size:150px;line-height:1}
    #tele-root .tv-ds-fin h1{font:900 96px system-ui,sans-serif;letter-spacing:.06em;margin:10px 0;color:#fff}
    #tele-root .tv-ds-fin p{font-size:30px;color:#e2e8f0}
    @keyframes tvBoum{0%{opacity:0;transform:scale(1.4)}20%{opacity:1;background:#fff}100%{transform:none}}
    #tele-root .tv-ms{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:22px}
    #tele-root .tv-ms-g{display:flex;flex-direction:column;gap:16px;min-width:0}
    #tele-root .tv-ms-joueurs{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}
    #tele-root .tv-ms-p{position:relative;padding:12px 14px;border-radius:18px;background:#0b1222;border:1px solid #1e293b;transition:all .4s}
    #tele-root .tv-ms-p.on{border-color:#fbbf24;box-shadow:0 0 26px rgba(251,191,36,.35);background:#1a1406}
    #tele-root .tv-ms-p.out{opacity:.4;filter:grayscale(.6)}
    #tele-root .tv-ms-p-h{display:flex;align-items:center;gap:10px;font-size:21px}
    #tele-root .tv-ms-p-h>div:nth-child(2){flex:1}
    .tv-ms-sceaux{font-size:20px;color:#fbbf24;letter-spacing:.12em}
    .tv-ms-sceaux i{font-style:normal;color:#475569}
    #tele-root .tv-ms-main{display:flex;gap:4px}
    #tele-root .tv-ms-main em{font-style:normal;color:#f87171;font-weight:800;font-size:15px}
    #tele-root .tv-ms-jouees{display:flex;flex-wrap:wrap;gap:4px;margin-top:10px;min-height:52px;align-items:center}
    #tele-root .tv-ms-jouees .vide{font-size:14px;color:#475569}
    #tele-root .tv-ms-tour{position:absolute;top:-11px;right:14px;padding:2px 10px;border-radius:99px;background:#fbbf24;color:#1c1917;font:900 12px ui-monospace,monospace;letter-spacing:.08em}
    .tv-ms-mini{position:relative;display:inline-flex;align-items:flex-start;justify-content:flex-start;width:36px;height:50px;border-radius:5px;background:#1e1b4b center 40%/cover;border:1px solid rgba(255,255,255,.35);flex-shrink:0}
    .tv-ms-mini b{margin:1px 0 0 3px;font:900 17px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 6px #000}
    .tv-ms-mini.grand{width:52px;height:72px}
    .tv-ms-mini.pile{width:74px;height:104px;border-radius:8px}
    #tele-root .tv-ms-coup{flex:1;display:flex;gap:26px;align-items:center;padding:20px 24px;border-radius:22px;background:linear-gradient(135deg,rgba(46,16,101,.45),rgba(2,6,23,.6));border:1px solid rgba(167,139,250,.35);min-height:260px}
    #tele-root .tv-ms-coup.anim .tv-ms-grande{animation:tvMsCarte .7s cubic-bezier(.2,.9,.3,1.2) both}
    #tele-root .tv-ms-coup.anim .tv-ms-txt{animation:tvEntre .6s ease .25s both}
    @keyframes tvMsCarte{0%{transform:translateY(-40px) rotateY(90deg) scale(.7);opacity:0}100%{transform:none;opacity:1}}
    #tele-root .tv-ms-grande{width:150px;aspect-ratio:1536/2752;flex-shrink:0;border-radius:12px;background:#1e1b4b center/cover;border:2px solid rgba(255,255,255,.6);box-shadow:0 10px 30px rgba(0,0,0,.6)}
    #tele-root .tv-ms-txt{min-width:0}
    #tele-root .tv-ms-phrase{font:800 34px/1.25 system-ui,sans-serif;color:#f8fafc;margin:6px 0 10px}
    #tele-root .tv-ms-res{font-size:26px;font-weight:700;color:#cbd5e1}
    #tele-root .tv-ms-res.bon{color:#fca5a5}
    #tele-root .tv-ms-res.rate{color:#94a3b8}
    #tele-root .tv-ms-effet{margin-top:14px;font-size:16px;color:#64748b;line-height:1.4}
    #tele-root .tv-ms-d{padding:14px 16px;border-radius:18px;background:#0b1222;border:1px solid #1e293b}
    #tele-root .tv-ms-pioche{display:flex;gap:14px;justify-content:center}
    #tele-root .tv-ms-pile{position:relative;text-align:center;font:700 13px ui-monospace,monospace;color:#94a3b8}
    #tele-root .tv-ms-pile>.cpt{position:absolute;top:84px;right:-8px;min-width:30px;padding:2px 7px;border-radius:99px;background:#fbbf24;color:#1c1917;font:900 16px system-ui}
    #tele-root .tv-ms-r{display:grid;grid-template-columns:30px minmax(0,1fr) auto;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid rgba(148,163,184,.12);font-size:16px}
    #tele-root .tv-ms-r.zero{opacity:.35}
    #tele-root .tv-ms-r .n{width:28px;height:28px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff}
    #tele-root .tv-ms-r .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #tele-root .tv-ms-r .pts{color:#fbbf24;letter-spacing:.06em;font-size:13px}
    #tele-root .tv-ms-r .pts i{font-style:normal;color:#334155}
    #tv-ms-finale{position:fixed;inset:0;z-index:10056;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:radial-gradient(ellipse at center,rgba(46,16,101,.95),rgba(2,6,23,.97));animation:tvEntre .5s ease both;padding:40px}
    #tv-ms-finale .tv-sur{font:800 15px ui-monospace,monospace;letter-spacing:.3em;color:#67e8f9}
    #tv-ms-finale .tv-z{display:flex;flex-direction:column;align-items:center}
    #tv-ms-finale h1{font:900 54px system-ui,sans-serif;color:#fde68a;margin:10px 0}
    #tv-ms-finale p{font-size:24px;color:#cbd5e1}
    #tv-ms-finale .aide{font-size:18px;color:#64748b;margin-top:20px}
    #tv-ms-finale .tv-ms-mains{display:flex;flex-wrap:wrap;justify-content:center;gap:14px;margin-top:24px}
    #tv-ms-finale .tv-ms-mains>div{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 18px;border-radius:18px;background:#0b1222;border:1px solid #1e293b;font-size:19px;min-width:140px}
    #tv-ms-finale .tv-ms-mains>div.gagne{border-color:#fbbf24;box-shadow:0 0 26px rgba(251,191,36,.4)}
    #tv-ms-finale .tv-ms-mains em{font-style:normal;color:#f87171}
    @keyframes tvEntre{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
    @keyframes tvPulse{50%{opacity:.45}}
    @media (max-width:700px){#tele-root .tv-salon,#tele-root .tv-deux{grid-template-columns:1fr}#tele-root .tv-jeu{zoom:1}}`;
    document.head.appendChild(st);
}
