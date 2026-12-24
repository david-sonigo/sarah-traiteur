/* Fonctionnement du site — normalement, pas besoin de modifier ce fichier.
   Les textes, plats et prix se changent dans donnees.js */

function demarrerSite() {
  /* Bouton « Promotion début d'année » de l'accueil : caché s'il n'y a plus de formule promo */
  (function () {
    const b = document.getElementById("bouton-promo");
    if (b && !(typeof FORMULES !== "undefined" && FORMULES.some((f) => f.promo))) b.remove();
  })();

  const euros = (n) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const echapper = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tousLesPlats = CARTE.flatMap((c) => c.plats.map((p) => ({
    ...p,
    choix: p.choix || (c.avecAccompagnement ? { nom: "l'accompagnement", liste: ACCOMPAGNEMENTS_AU_CHOIX, ajout: true } : null),
  })));
  const trouverPlat = (id) => tousLesPlats.find((p) => p.id === id);
  const page = document.body.dataset.page;
  /* Beignets de Hanoukka : catégorie en précommande (date au choix) avec remise avant une date */
  const isoJour = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const CAT_PRECO = CARTE.find((c) => c.precommande) || null;
  const estPreco = (id) => !!CAT_PRECO && CAT_PRECO.plats.some((p) => p.id === id);
  const remiseActive = () => !!(CAT_PRECO && CAT_PRECO.remise && isoJour(new Date()) <= CAT_PRECO.remise.jusquau);
  const finRemise = () => CAT_PRECO ? new Date(CAT_PRECO.remise.jusquau + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "";
  const categorieDe = {};
  CARTE.forEach((c) => c.plats.forEach((p) => (categorieDe[p.id] = c.court || c.categorie)));

  /* ---------- Envoi au service des commandes (Google Sheets), pour la page admin ---------- */
  function envoyerAuService(donnees) {
    if (!INFOS.urlCommandes) return;
    try {
      fetch(INFOS.urlCommandes, { method: "POST", mode: "no-cors", keepalive: true,
        headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(donnees) }).catch(() => {});
    } catch (e) { /* jamais bloquant pour le client */ }
  }
  // Compteur de visites (pas sur les pages internes, ni sur les appareils marqués « ne pas me compter » dans l'admin)
  (function compterVisite() {
    if (!["accueil", "carte", "commander", "mentions"].includes(page)) return;
    // Robots (Google, aperçus de liens WhatsApp/Instagram/Facebook…) : jamais comptés
    if (navigator.webdriver || /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|telegram|discord|skype/i.test(navigator.userAgent)) return;
    // Visiteur hors de France repéré plus tôt dans la même visite : pas compté
    try { if (sessionStorage.getItem("sarah-hors-france")) return; } catch (e) { /* ignoré */ }
    let visiteur = "";
    try {
      if (localStorage.getItem("sarah-admin-ne-pas-compter")) return;
      visiteur = localStorage.getItem("sarah-visiteur");
      if (!visiteur) { visiteur = Math.random().toString(36).slice(2, 12); localStorage.setItem("sarah-visiteur", visiteur); }
    } catch (e) { visiteur = "anonyme"; }
    // D'où vient le visiteur (seulement pour la première page de sa visite) et sur quel appareil
    let entree = false;
    try { entree = !sessionStorage.getItem("sarah-session"); sessionStorage.setItem("sarah-session", "1"); } catch (e) { entree = true; }
    const params = new URLSearchParams(location.search), ref = document.referrer.toLowerCase();
    let source = (params.get("utm_source") || params.get("src") || "").toLowerCase();
    if (!source) {
      if (!ref || ref.includes(location.hostname)) source = "direct";
      else if (/instagram/.test(ref)) source = "instagram";
      else if (/facebook|fb\./.test(ref)) source = "facebook";
      else if (/whatsapp|wa\.me/.test(ref)) source = "whatsapp";
      else if (/google\./.test(ref)) source = "google";
      else if (/tiktok/.test(ref)) source = "tiktok";
      else if (/snapchat/.test(ref)) source = "snapchat";
      else { try { source = new URL(document.referrer).hostname.replace(/^www\./, ""); } catch (e) { source = "autre"; } }
    }
    if (/instagram/i.test(navigator.userAgent) && source === "direct") source = "instagram";
    if (/FBAN|FBAV/i.test(navigator.userAgent) && source === "direct") source = "facebook";
    const appareil = /iPad|Tablet/i.test(navigator.userAgent) ? "tablette" : (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? "téléphone" : "ordinateur");
    const donnees = { action: "visite", page, visiteur, source, appareil, entree };
    if (!entree || !INFOS.urlCommandes) { envoyerAuService(donnees); return; }
    // Première page de la visite : ville approximative (déduite du réseau internet, l'adresse IP n'est pas gardée)
    let envoye = false;
    const fin = (ville) => { if (envoye) return; envoye = true; if (ville) donnees.ville = ville; envoyerAuService(donnees); };
    const minuteur = setTimeout(() => fin(""), 2500);
    fetch("https://get.geojs.io/v1/ip/geo.json").then((r) => r.json()).then((g) => {
      clearTimeout(minuteur);
      if (g && g.country_code && g.country_code !== "FR") {
        // Hors de France (robots, VPN, serveurs à l'étranger…) : on ne compte pas cette visite
        envoye = true;
        try { sessionStorage.setItem("sarah-hors-france", "1"); } catch (e) { /* ignoré */ }
        return;
      }
      fin(g && g.city ? g.city : "");
    }).catch(() => { clearTimeout(minuteur); fin(""); });
  })();

  /* ---------- Panier (gardé dans le navigateur du client) ----------
     - panier     : produits simples        { id: quantité }
     - selections : produits avec un choix  { id: ["Riz jaune", "Couscous", ""] }  (une case par plat, "" = pas encore choisi) */
  const CLE = "sarah-traiteur-panier-v3";
  const LES_FORMULES = typeof FORMULES !== "undefined" ? FORMULES : [];
  const trouverFormule = (id) => LES_FORMULES.find((f) => f.id === id);
  let panier = {}, selections = {}, formules = [];
  try {
    const d = JSON.parse(localStorage.getItem(CLE)) || {};
    panier = d.panier || {}; selections = d.selections || {}; formules = Array.isArray(d.formules) ? d.formules : [];
  } catch (e) { panier = {}; selections = {}; formules = []; }
  formules = formules.filter((x) => x && trouverFormule(x.id) && Array.isArray(x.details));
  Object.keys(panier).forEach((id) => { const p = trouverPlat(id); if (!p || p.choix || !(panier[id] > 0)) delete panier[id]; });
  Object.keys(selections).forEach((id) => {
    const p = trouverPlat(id);
    if (!p || !p.choix || !Array.isArray(selections[id])) { delete selections[id]; return; }
    selections[id] = selections[id].map((v) => (p.choix.liste.includes(v) ? v : ""));
    if (!selections[id].length) delete selections[id];
  });

  function sauver() {
    try { localStorage.setItem(CLE, JSON.stringify({ panier, selections, formules })); } catch (e) { /* navigation privée : on ignore */ }
    majBadge();
  }
  /* Tirage au sort du mois */
  const T = INFOS.tirage && INFOS.tirage.actif ? INFOS.tirage : null;
  const pointsDe = (montant) => (T ? Math.floor((Number(montant) || 0) / T.montantParPoint) : 0);
  const banniereTirage = () => T ? `<div class="tirage-banniere">🎁 <span><strong>Tirage au sort chaque fin de mois !</strong>
      ${T.montantParPoint} € commandés = 1 chance de gagner ${echapper(T.lot)}. <a href="reglement-tirage.html">Voir le règlement</a></span></div>` : "";

  /* Le site se souvient du client (sur son appareil) : coordonnées + dernière commande */
  const CLE_CLIENT = "sarah-traiteur-client", CLE_DERNIERE = "sarah-traiteur-derniere";
  const lireJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const ecrireJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* navigation privée */ } };
  function recommanderHtml() {
    const d = lireJSON(CLE_DERNIERE), client = lireJSON(CLE_CLIENT);
    if (!d || !d.contenu) return "";
    const quand = d.date ? new Date(d.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "";
    return `<div class="recommander">
      <p>${client && client.prenom ? `Bon retour ${echapper(client.prenom)} !` : "Bon retour !"}
        <small>Votre dernière commande${quand ? ` du ${quand}` : ""} : ${d.n} article${d.n > 1 ? "s" : ""}${d.total ? " · " + euros(d.total) : ""}</small></p>
      <button type="button" class="bouton" id="bouton-recommander">Recommander la même chose</button>
    </div>`;
  }
  function brancherRecommander() {
    const b = document.getElementById("bouton-recommander");
    if (!b) return;
    b.addEventListener("click", () => {
      const d = lireJSON(CLE_DERNIERE);
      ecrireJSON(CLE, d.contenu);
      location.reload();
    });
  }
  const nbArticles = () =>
    Object.values(panier).reduce((a, b) => a + b, 0) + Object.values(selections).reduce((a, l) => a + l.length, 0) + formules.length;

  /* Lignes du panier, prêtes à afficher : les plats identiques avec le même choix sont regroupés */
  function lignesPanier() {
    const lignes = [];
    for (const [id, q] of Object.entries(panier)) { const p = trouverPlat(id); lignes.push({ nom: p.nom, q, prix: p.prix, ref: { t: "simple", id } }); }
    for (const [id, liste] of Object.entries(selections)) {
      const p = trouverPlat(id), compte = new Map();
      liste.filter(Boolean).forEach((v) => compte.set(v, (compte.get(v) || 0) + 1));
      for (const [v, q] of compte) {
        const nom = p.choix.ajout ? `${p.nom} + ${v}` : `${p.nom} (${v.toLowerCase()})`;
        lignes.push({ nom, q, prix: p.prix, ref: { t: "sel", id, v } });
      }
    }
    formules.forEach((x, i) => { const f = trouverFormule(x.id); lignes.push({ nom: f.nom, q: 1, prix: f.prix, details: x.details, ref: { t: "formule", i } }); });
    return lignes;
  }
  /* Plats dont le client n'a pas encore choisi tous les accompagnements / parfums */
  const incomplets = () => Object.entries(selections)
    .map(([id, l]) => ({ plat: trouverPlat(id), manque: l.filter((v) => !v).length }))
    .filter((x) => x.manque > 0);
  const phraseManque = (x) => `${x.plat.nom} : ${x.manque} ${x.plat.choix.ajout ? "accompagnement" : "choix"}${x.manque > 1 ? "s" : ""} à choisir`;

  function totalPanier() {
    let total = 0, complet = true;
    for (const [id, q] of Object.entries(panier)) { const p = trouverPlat(id); if (p.prix == null) complet = false; else total += p.prix * q; }
    for (const [id, l] of Object.entries(selections)) { const p = trouverPlat(id); if (p.prix == null) complet = false; else total += p.prix * l.length; }
    formules.forEach((x) => { total += trouverFormule(x.id).prix; });
    // Remise de précommande sur les beignets
    let remise = 0;
    if (remiseActive()) {
      const sousTotal = Object.entries(selections).filter(([id]) => estPreco(id)).reduce((a, [id, l]) => a + trouverPlat(id).prix * l.length, 0)
        + Object.entries(panier).filter(([id]) => estPreco(id)).reduce((a, [id, q]) => a + trouverPlat(id).prix * q, 0);
      remise = Math.round(sousTotal * CAT_PRECO.remise.pourcent) / 100;
      total -= remise;
    }
    return { total, complet, remise };
  }
  function changer(id, delta) {
    panier[id] = Math.max(0, (panier[id] || 0) + delta);
    if (panier[id] === 0) delete panier[id];
    sauver();
  }

  /* ---------- En-tête et pied de page communs ---------- */
  // Bouton « Admin » dans le menu : seulement si on vient de la page admin, dans le même onglet.
  // Un nouvel onglet ou une nouvelle visite du site = vue client normale, sans le bouton.
  let estAdmin = false;
  try { estAdmin = sessionStorage.getItem("sarah-admin-session") === "1"; } catch (e) { /* ignoré */ }
  function lien(href, texte, cle, extra = "") {
    return `<a href="${href}" ${page === cle ? 'aria-current="page"' : ""} ${extra}>${texte}</a>`;
  }
  document.getElementById("entete").innerHTML = `
    <header class="entete"><span class="bsd" lang="he" dir="rtl">בס׳ד</span><div class="conteneur">
      <div class="gauche-entete"><a class="marque" href="index.html"><img src="images/logo.png" alt=""><span>${echapper(INFOS.nom)}</span></a><div class="chabbat" id="chabbat" hidden></div></div>
      <nav class="nav" aria-label="Navigation principale">
        ${lien("index.html", "Accueil", "accueil", 'class="cacher-mobile"')}
        ${lien("carte.html", "La carte", "carte")}
        <a href="commander.html" class="panier-lien" ${page === "commander" ? 'aria-current="page"' : ""}>Commander<span class="badge" id="badge" hidden>0</span></a>
        ${estAdmin && page !== "admin" ? `<a href="admin.html" class="lien-admin">Admin</a>` : ""}
      </nav>
    </div></header>`;

  /* ---------- Horaires de Chabbat et paracha de la semaine (à côté du logo) ----------
     Source : Hebcal (gratuit), pour Épinay-sur-Seine. Entrée = X minutes avant le coucher du soleil,
     sortie = apparition des étoiles. Si Hebcal ne répond pas, les horaires sont calculés sur place. */
  (function chabbat() {
    const C = INFOS.chabbat, zone = document.getElementById("chabbat");
    if (!C || !C.actif || !zone || ["admin", "preparation"].includes(page)) return;
    const hm = (d) => `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
    // Vendredi de la semaine (le samedi, on garde ce Chabbat jusqu'au soir)
    const vendredi = new Date(); vendredi.setHours(12, 0, 0, 0);
    vendredi.setDate(vendredi.getDate() + (vendredi.getDay() === 6 ? -1 : (5 - vendredi.getDay() + 7) % 7));
    const samedi = new Date(vendredi); samedi.setDate(samedi.getDate() + 1);
    const cle = "sarah-chabbat-" + isoJour(vendredi);
    function afficher(d) {
      zone.innerHTML = (d.paracha ? `<span class="paracha">Paracha ${echapper(d.paracha)}</span>` : `<span class="paracha">Chabbat Chalom</span>`) +
        `<span>🕯️ <span class="long">Entrée ven. </span><b>${hm(new Date(d.entree))}</b> · ✨ <span class="long">Sortie sam. </span><b>${hm(new Date(d.sortie))}</b></span>`;
      zone.title = "Horaires de Chabbat à Épinay-sur-Seine";
      zone.hidden = false;
    }
    // Calcul local du coucher du soleil (angle sous l'horizon), en secours
    function coucher(jour, angle) {
      const debut = new Date(jour.getFullYear(), 0, 0), n = Math.floor((jour - debut) / 864e5);
      const g = 2 * Math.PI / 365 * (n - 1 + 0.25);
      const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
      const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
      const lat = C.latitude * Math.PI / 180, z = (90 + angle) * Math.PI / 180;
      const ha = Math.acos(Math.cos(z) / (Math.cos(lat) * Math.cos(dec)) - Math.tan(lat) * Math.tan(dec)) * 180 / Math.PI;
      const minutesUTC = 720 - 4 * (C.longitude - ha) - eq;
      return new Date(Date.UTC(jour.getFullYear(), jour.getMonth(), jour.getDate(), 0, Math.round(minutesUTC)));
    }
    const secours = () => ({ entree: coucher(vendredi, 0.833).getTime() - C.minutesAvant * 60000, sortie: coucher(samedi, 8.5).getTime(), paracha: "" });
    try { const m = JSON.parse(localStorage.getItem(cle)); if (m && m.paracha) { afficher(m); return; } } catch (e) { /* ignoré */ }
    afficher(secours());
    const url = `https://www.hebcal.com/shabbat?cfg=json&geo=pos&latitude=${C.latitude}&longitude=${C.longitude}&tzid=Europe/Paris&b=${C.minutesAvant}&M=on&lg=s` +
      `&gy=${vendredi.getFullYear()}&gm=${vendredi.getMonth() + 1}&gd=${vendredi.getDate()}`;
    fetch(url).then((r) => r.json()).then((j) => {
      const items = j.items || [], bougies = items.find((x) => x.category === "candles"), havdala = items.find((x) => x.category === "havdalah");
      const p = items.find((x) => x.category === "parashat");
      const d = secours();
      if (bougies && bougies.date) d.entree = new Date(bougies.date).getTime();
      if (havdala && havdala.date) d.sortie = new Date(havdala.date).getTime();
      if (p && p.title) d.paracha = p.title.replace(/^(Parashat|Parshat|Parasha|Parachat|Paracha)\s+/i, "");
      afficher(d);
      try { localStorage.setItem(cle, JSON.stringify(d)); } catch (e) { /* ignoré */ }
    }).catch(() => { /* on garde le calcul local */ });
  })();

  const reseaux = [
    `<li><a href="https://wa.me/${INFOS.whatsapp}" target="_blank" rel="noopener">WhatsApp : ${echapper(INFOS.telephoneAffiche)}</a></li>`,
    `<li><a href="tel:+${INFOS.whatsapp}">Appeler ${echapper(INFOS.contactCommandes)}</a></li>`,
    INFOS.email ? `<li><a href="mailto:${echapper(INFOS.email)}">${echapper(INFOS.email)}</a></li>` : "",
    INFOS.instagram ? `<li><a href="https://instagram.com/${echapper(INFOS.instagram)}" target="_blank" rel="noopener">Instagram @${echapper(INFOS.instagram)}</a></li>` : "",
  ].join("");

  document.getElementById("pied").innerHTML = `
    <footer class="pied"><div class="conteneur">
      <div class="grille-pied">
        <div>
          <img class="logo-pied" src="images/logo.png" alt="${echapper(INFOS.nom)}">
          <p>${echapper(INFOS.casher)}.</p>
        </div>
        <div>
          <h4>Contact & commandes</h4>
          <ul>${reseaux}</ul>
        </div>
        <div>
          <h4>Retrait & livraison</h4>
          <ul>
            <li>Retrait à ${echapper(INFOS.adresseRetrait)}${INFOS.livraison ? " ou livraison" : ""}</li>
            ${INFOS.livraison && (INFOS.villesLivraisonGratuite || []).length ? `<li>Livraison gratuite : ${INFOS.villesLivraisonGratuite.map(echapper).join(", ")}</li><li>Autres villes : conditions par téléphone</li>` : ""}
            <li>Commande avant le ${echapper(INFOS.limiteCommande)}</li>
            <li>Paiement par virement ou à la réception</li>
          </ul>
        </div>
      </div>
      <div class="bas">
        <span>© ${new Date().getFullYear()} ${echapper(INFOS.nom)} ${echapper(INFOS.sousTitre)}</span>
        <span>${T ? `<a href="reglement-tirage.html">Règlement du tirage au sort</a> · ` : ""}<a href="mentions-legales.html">Mentions légales</a></span>
      </div>
    </div></footer>`;

  /* Semaine(s) de fermeture prévues dans donnees.js : bandeau d'information */
  const FERMETURES = typeof SEMAINES_FERMEES !== "undefined" ? SEMAINES_FERMEES : [];
  const isoJourLocal = (v) => `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  const estJourFerme = (iso) => FERMETURES.some((f) => iso >= f.du && iso <= f.au);
  const dateLongue = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  {
    const aujourdhui = isoJourLocal(new Date());
    const f = FERMETURES.find((x) => aujourdhui <= x.au);
    if (f && !INFOS.fermeture && !["admin", "preparation"].includes(page)) {
      // Premier vendredi ouvert après la fermeture
      const v = new Date(f.au + "T12:00:00");
      do { v.setDate(v.getDate() + 1); } while (v.getDay() !== 5 || estJourFerme(isoJourLocal(v)));
      const enCours = aujourdhui >= f.du;
      document.getElementById("entete").insertAdjacentHTML("afterend", `
        <div class="fermeture-semaine" role="status">
          <strong>${enCours ? "Nous sommes fermés cette semaine" : "Nous serons fermés la semaine prochaine"}</strong>
          <span>du ${dateLongue(f.du)} au ${dateLongue(f.au)}.</span>
          <span>Vous pouvez déjà commander pour le <b>${dateLongue(isoJourLocal(v))}</b>.</span>
        </div>`);
    }
  }

  /* Commandes fermées (réglage de l'admin) : bandeau + boutons d'ajout cachés */
  if (INFOS.fermeture && !["admin", "preparation"].includes(page)) {
    document.body.classList.add("commandes-fermees");
    document.getElementById("entete").insertAdjacentHTML("afterend", `<div class="fermeture" role="status">🔒 <strong>Les commandes sont fermées pour le moment.</strong>${INFOS.fermeture.message ? `<br>${echapper(INFOS.fermeture.message)}` : ""}</div>`);
  }

  function majBadge() {
    const b = document.getElementById("badge");
    const n = nbArticles();
    b.textContent = n; b.hidden = n === 0;
    const barre = document.getElementById("barre-panier");
    if (barre) {
      barre.classList.toggle("visible", n > 0);
      const { total, complet } = totalPanier();
      document.getElementById("barre-texte").textContent =
        `${n} article${n > 1 ? "s" : ""}` + (complet && n ? ` · ${euros(total)}` : "");
    }
  }

  /* ---------- Accueil : diaporama ---------- */
  if (page === "accueil") {
    const zone = document.getElementById("diapos");
    const points = document.getElementById("points");
    const sources = DIAPORAMA.length ? DIAPORAMA : [null, null, null];
    zone.innerHTML = sources.map((src, i) =>
      `<div class="diapo ${src ? "photo" : "d" + ((i % 3) + 1)} ${i === 0 ? "active" : ""}" ${src ? `style="background-image:url('${encodeURI(src)}')"` : ""}></div>`
    ).join("");
    points.innerHTML = sources.map((_, i) => `<button type="button" aria-label="Photo ${i + 1}" class="${i === 0 ? "active" : ""}"></button>`).join("");
    points.hidden = sources.length < 2;
    const diapos = zone.children, boutons = points.children;
    let actuelle = 0, minuteur;
    const montrer = (i) => {
      diapos[actuelle].classList.remove("active"); boutons[actuelle].classList.remove("active");
      actuelle = (i + diapos.length) % diapos.length;
      diapos[actuelle].classList.add("active"); boutons[actuelle].classList.add("active");
    };
    const demarrer = () => { clearInterval(minuteur); minuteur = setInterval(() => montrer(actuelle + 1), 5000); };
    [...boutons].forEach((b, i) => b.addEventListener("click", () => { montrer(i); demarrer(); }));
    demarrer();
    document.querySelectorAll("[data-limite]").forEach((el) => (el.textContent = INFOS.limiteCommande));
    document.querySelectorAll("[data-casher]").forEach((el) => (el.textContent = INFOS.casher));

    /* Bouton « Commander » qui suit le client quand il descend dans la page */
    const flottant = document.createElement("a");
    flottant.href = "carte.html"; flottant.className = "bouton commander-flottant"; flottant.textContent = "Commander";
    document.body.appendChild(flottant);
    const actionsHeros = document.querySelector(".heros .actions");
    if (actionsHeros && "IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => flottant.classList.toggle("visible", !e.isIntersecting)).observe(actionsHeros);
    } else flottant.classList.add("visible");
  }

  /* ---------- La carte ---------- */
  if (page === "carte") {
    document.getElementById("limite").textContent = INFOS.limiteCommande;
    if (!nbArticles()) { document.getElementById("recommander").innerHTML = recommanderHtml(); brancherRecommander(); }
    document.getElementById("recommander").insertAdjacentHTML("afterend", banniereTirage());
    const zone = document.getElementById("carte");
    const prixHtml = (p) => `<div class="prix">${p.prix == null ? "Prix à venir" : euros(p.prix)}${p.unite ? `<small>${echapper(p.unite)}</small>` : ""}</div>`;
    const compteur = (cle, nom) => `
      <div class="compteur">
        <button type="button" data-moins="${echapper(cle)}" aria-label="Retirer ${echapper(nom)}">−</button>
        <output data-q="${echapper(cle)}">${panier[cle] || 0}</output>
        <button type="button" data-plus="${echapper(cle)}" aria-label="Ajouter ${echapper(nom)}">+</button>
      </div>`;
    /* Une liste déroulante par plat commandé : le nombre d'accompagnements suit toujours le nombre de plats */
    const selectionsHtml = (p) => (selections[p.id] || []).map((v, i) => `
      <label class="sel-ligne">
        <span>${p.choix.ajout ? "Plat" : "N°"} ${i + 1}</span>
        <select data-sel="${p.id}" data-i="${i}" class="${v ? "" : "a-choisir"}">
          <option value="">Choisir ${echapper(p.choix.nom)}…</option>
          ${p.choix.liste.map((a) => `<option ${a === v ? "selected" : ""}>${echapper(a)}</option>`).join("")}
        </select>
      </label>`).join("");
    const compteurChoix = (p) => `
      <div class="compteur">
        <button type="button" data-moins-sel="${p.id}" aria-label="Retirer un ${echapper(p.nom)}">−</button>
        <output id="qs-${p.id}">${(selections[p.id] || []).length}</output>
        <button type="button" data-plus-sel="${p.id}" aria-label="Ajouter un ${echapper(p.nom)}">+</button>
      </div>`;
    function majCarteChoix(p, focusDernier) {
      document.getElementById("qs-" + p.id).textContent = (selections[p.id] || []).length;
      const zoneSel = document.getElementById("sel-" + p.id);
      zoneSel.innerHTML = selectionsHtml(p);
      document.getElementById("err-" + p.id).textContent = "";
      if (focusDernier) { const s = zoneSel.querySelectorAll("select"); if (s.length) s[s.length - 1].focus({ preventScroll: true }); }
    }

    const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const photoDe = (p) => p.photo || `images/plats/${slug(p.nom)}.jpg`;

    document.getElementById("menu-categories").innerHTML =
      (LES_FORMULES.some((f) => f.promo) ? `<a href="#promo" data-ancre="promo" class="lien-promo">Promo début d'année</a>` : "") +
      (LES_FORMULES.some((f) => !f.promo) ? `<a href="#formules" data-ancre="formules" class="lien-formules">Formules</a>` : "") +
      CARTE.map((cat) => `<a href="#${cat.ancre}" data-ancre="${cat.ancre}">${echapper(cat.court || cat.categorie)}</a>`).join("");
    document.getElementById("menu-categories").addEventListener("click", (e) => {
      const a = e.target.closest("[data-ancre]");
      if (!a) return;
      e.preventDefault();
      document.getElementById(a.dataset.ancre).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });

    function rendreCarte() {
      zone.innerHTML = CARTE.map((cat) => `
      <div class="categorie" id="${cat.ancre}">
        <h2>${echapper(cat.categorie)}</h2>
        ${cat.note ? `<p class="note">${echapper(cat.note)}</p>` : ""}
        ${cat.remise && remiseActive() ? `<div class="promo">🕎 <strong>-${cat.remise.pourcent} %</strong> sur les beignets pour toute précommande passée jusqu'au ${finRemise()} inclus !</div>` : ""}
        ${cat.affichage === "liste"
          ? (cat.plats.length ? `<div class="liste">${cat.plats.map((p) => `
              <div class="ligne-plat">
                <div class="ligne-nom">${echapper(p.nom)}${p.unite ? ` <small>${echapper(p.unite)}</small>` : ""}</div>
                <div class="ligne-prix">${p.prix == null ? "—" : euros(p.prix)}</div>
                ${compteur(p.id, p.nom)}
              </div>`).join("")}</div>` : "")
          : `<div class="grille">${cat.plats.map((p) => `
            <article class="plat">
              <div class="plat-photo" style="--img:url('${encodeURI(photoDe(p))}')">
                <span class="monogramme" aria-hidden="true">S</span>
                <img src="${encodeURI(photoDe(p))}" alt="${echapper(p.nom)}" loading="lazy">
              </div>
              <div class="plat-corps">
                <h3>${echapper(p.nom)}</h3>
                ${p.description ? `<p class="desc">${echapper(p.description)}</p>` : ""}
                ${trouverPlat(p.id).choix ? `
                  <div class="plat-bas">${prixHtml(p)}${compteurChoix(trouverPlat(p.id))}</div>
                  <div class="selections" id="sel-${p.id}">${selectionsHtml(trouverPlat(p.id))}</div>
                  <p class="erreur" id="err-${p.id}" role="alert"></p>
                ` : `<div class="plat-bas">${prixHtml(p)}${compteur(p.id, p.nom)}</div>`}
              </div>
            </article>`).join("")}</div>`}
      </div>`).join("");
      // Photo absente : on garde le visuel par défaut
      zone.querySelectorAll(".plat-photo img").forEach((img) => {
        if (img.complete && !img.naturalWidth) img.remove();
        else img.addEventListener("error", () => img.remove());
      });
    }
    rendreCarte();

    /* ---------- Nos formules ---------- */
    const etatF = {};          // choix en cours, par formule (non enregistré tant que pas ajouté)
    const nouvelEtat = () => ({ sel: {}, acc: {}, cpt: {}, fmt: {} });
    function optionsDe(parmi) {
      const cat = CARTE.find((c) => c.ancre === parmi);
      if (cat) return { liste: cat.plats.map((p) => ({ val: p.id, nom: p.nom })), accomp: !!cat.avecAccompagnement };
      const p = trouverPlat(parmi);
      return { liste: (p && p.choix ? p.choix.liste : []).map((v) => ({ val: v, nom: v })), accomp: false };
    }
    function composerHtml(f) {
      const st = etatF[f.id];
      return f.composition.map((c, k) => {
        if (c.inclus) return `<div class="f-bloc f-inclus"><span class="f-label">Inclus</span><span>${echapper(c.inclus)}</span></div>`;
        const o = optionsDe(c.parmi);
        if (c.formats) {
          const fi = st.fmt[k];
          const choixPlat = (j) => {
            const cle = k + "_" + j, v = st.sel[cle] || "";
            return `<div class="f-choix-plat">
              <select id="f-${f.id}-${k}-${j}" data-f="${f.id}" data-k="${k}" data-j="${j}" class="${v ? "" : "a-choisir"}" aria-label="${echapper(c.label)} ${j + 1}">
                <option value="">${c.formats[fi].nombre > 1 ? `Choisir le plat ${j + 1}…` : "Choisir le plat…"}</option>
                ${o.liste.map((x) => `<option value="${echapper(x.val)}" ${x.val === v ? "selected" : ""}>${echapper(x.nom)}</option>`).join("")}
              </select>
              ${o.accomp && v ? `<select id="f-${f.id}-${k}-${j}-acc" data-f="${f.id}" data-k="${k}" data-j="${j}" data-acc="1" class="${st.acc[cle] ? "" : "a-choisir"}" aria-label="Accompagnement">
                <option value="">Choisir l'accompagnement…</option>
                ${ACCOMPAGNEMENTS_AU_CHOIX.map((a) => `<option ${a === st.acc[cle] ? "selected" : ""}>${echapper(a)}</option>`).join("")}
              </select>` : ""}
            </div>`;
          };
          return `<div class="f-bloc">
            <span class="f-label">${echapper(c.label)}</span>
            <div class="f-formats">${c.formats.map((fm, i) => `
              <label class="f-format ${fi === i ? "choisi" : ""}"><input type="radio" name="fmt-${f.id}-${k}" id="f-${f.id}-${k}-fmt${i}" data-f="${f.id}" data-k="${k}" data-fmt="${i}" ${fi === i ? "checked" : ""}> ${echapper(fm.nom)}</label>`).join("")}</div>
            ${fi == null ? "" : Array.from({ length: c.formats[fi].nombre }, (_, j) => choixPlat(j)).join("")}
          </div>`;
        }
        if (c.nombre === 1) {
          const v = st.sel[k] || "";
          return `<div class="f-bloc">
            <label class="f-label" for="f-${f.id}-${k}">${echapper(c.label)}</label>
            <select id="f-${f.id}-${k}" data-f="${f.id}" data-k="${k}" class="${v ? "" : "a-choisir"}">
              <option value="">Choisir…</option>
              ${o.liste.map((x) => `<option value="${echapper(x.val)}" ${x.val === v ? "selected" : ""}>${echapper(x.nom)}</option>`).join("")}
            </select>
            ${o.accomp && v ? `<select id="f-${f.id}-${k}-acc" data-f="${f.id}" data-k="${k}" data-acc="1" class="${st.acc[k] ? "" : "a-choisir"}" aria-label="Accompagnement">
              <option value="">Choisir l'accompagnement…</option>
              ${ACCOMPAGNEMENTS_AU_CHOIX.map((a) => `<option ${a === st.acc[k] ? "selected" : ""}>${echapper(a)}</option>`).join("")}
            </select>` : ""}
          </div>`;
        }
        const cpt = st.cpt[k] || {}, total = Object.values(cpt).reduce((a, b) => a + b, 0);
        return `<div class="f-bloc">
          <span class="f-label">${echapper(c.label)} <em class="${total === c.nombre ? "ok" : ""}">${total} / ${c.nombre}</em></span>
          <div class="f-salades">${o.liste.map((x) => `
            <div class="f-salade ${cpt[x.val] ? "prise" : ""}">
              <span>${echapper(x.nom)}</span>
              <div class="compteur mini">
                <button type="button" data-fm="${f.id}" data-k="${k}" data-v="${echapper(x.val)}" aria-label="Retirer ${echapper(x.nom)}">−</button>
                <output>${cpt[x.val] || 0}</output>
                <button type="button" data-fp="${f.id}" data-k="${k}" data-v="${echapper(x.val)}" aria-label="Ajouter ${echapper(x.nom)}" ${total >= c.nombre ? "disabled" : ""}>+</button>
              </div>
            </div>`).join("")}</div>
        </div>`;
      }).join("");
    }
    const dansPanierHtml = (f) => formules.map((x, i) => x.id !== f.id ? "" : `
      <div class="f-ajoutee">
        <div><strong>${echapper(f.nom)}</strong><span>${x.details.map(echapper).join(" · ")}</span></div>
        <button type="button" class="lien-retirer" data-f-retirer="${i}">Retirer</button>
      </div>`).join("");
    const carteFormuleHtml = (f) => `
          <article class="formule${f.promo ? " formule-promo" : ""}" id="carte-${f.id}">
            ${f.photo ? `<div class="formule-photo"><img src="${encodeURI(f.photo)}" alt="${echapper(f.nom)}" loading="lazy"><span class="formule-ruban">Offre début d'année</span></div>` : ""}
            <div class="formule-tete"><h3>${echapper(f.nom)}</h3><span class="formule-prix">${euros(f.prix)}</span></div>
            ${f.accroche ? `<p class="formule-accroche">${echapper(f.accroche)}</p>` : ""}
            <ul class="formule-contenu">${f.composition.map((c) => `<li>${echapper(c.texte)}</li>`).join("")}</ul>
            <button type="button" class="bouton" data-f-ouvrir="${f.id}">${etatF[f.id] ? "Fermer" : "Composer cette formule"}</button>
            ${etatF[f.id] ? `<div class="composer">${composerHtml(f)}
              <button type="button" class="bouton" data-f-ajouter="${f.id}">Ajouter la formule au panier</button>
              <p class="erreur" id="ferr-${f.id}" role="alert"></p></div>` : ""}
            <div class="f-panier">${dansPanierHtml(f)}</div>
          </article>`;
    function rendreFormules() {
      if (!LES_FORMULES.length) return;
      const normales = LES_FORMULES.filter((f) => !f.promo), promos = LES_FORMULES.filter((f) => f.promo);
      if (promos.length) {
        let sp = document.getElementById("promo");
        if (!sp) { sp = document.createElement("div"); sp.className = "categorie section-promo"; sp.id = "promo"; zone.insertBefore(sp, zone.firstChild); }
        sp.innerHTML = `
          <div class="promo-entete">
            <span class="promo-badge">Promotion spéciale</span>
            <h2>Nos formules de début d'année</h2>
            <p class="note">Le goût du partage, l'authenticité en plus. Composez votre formule en quelques choix.</p>
          </div>
          <div class="formules">${promos.map(carteFormuleHtml).join("")}</div>`;
      }
      if (!normales.length) return;
      let sec = document.getElementById("formules");
      if (!sec) { sec = document.createElement("div"); sec.className = "categorie"; sec.id = "formules"; zone.appendChild(sec); }
      sec.innerHTML = `
        <h2>Nos formules</h2>
        <p class="note">Un repas complet à prix fixe : composez-le en quelques choix.</p>
        <div class="formules">${normales.map(carteFormuleHtml).join("")}</div>`;
    }
    rendreFormules();
    if (location.hash === "#promo" && document.getElementById("promo")) {
      setTimeout(() => document.getElementById("promo").scrollIntoView({ block: "start" }), 80);
    }
    function rendreUneFormule(id, focusSel) {
      rendreFormules();
      if (focusSel) { const el = zone.querySelector(focusSel); if (el) el.focus({ preventScroll: true }); }
    }

    /* ---------- Desserts proposés avant de valider une formule ---------- */
    function proposerDesserts(f, valider) {
      const ids = (typeof SUGGESTIONS_FORMULE !== "undefined" ? SUGGESTIONS_FORMULE : []).filter((id) => trouverPlat(id) && trouverPlat(id).prix != null);
      if (!ids.length) { valider(); return; }
      const choix = {};                       // clé "id" ou "id|parfum" → quantité
      const lignes = ids.flatMap((id) => {
        const p = trouverPlat(id);
        return p.choix ? p.choix.liste.map((v) => ({ cle: id + "|" + v, p, nom: `${p.nom} ${v.toLowerCase()}` })) : [{ cle: id, p, nom: p.nom }];
      });
      const fond = document.createElement("div");
      fond.className = "modale-fond";
      fond.innerHTML = `
        <div class="modale" role="dialog" aria-modal="true" aria-labelledby="modale-titre">
          <button type="button" class="modale-fermer" data-m-fermer aria-label="Fermer">×</button>
          <span class="promo-badge">Pour finir en douceur</span>
          <h2 id="modale-titre">Un dessert avec votre formule ?</h2>
          <p class="note">Ajoutez une douceur à votre commande (en supplément).</p>
          <div class="modale-grille">${ids.map((id) => {
            const p = trouverPlat(id);
            const compteurs = lignes.filter((l) => l.p.id === id).map((l) => `
              <div class="modale-ligne">${p.choix ? `<span>${echapper(l.nom.slice(p.nom.length + 1))}</span>` : ""}
                <div class="compteur mini">
                  <button type="button" data-m-moins="${echapper(l.cle)}" aria-label="Retirer ${echapper(l.nom)}">−</button>
                  <output data-m-q="${echapper(l.cle)}">0</output>
                  <button type="button" data-m-plus="${echapper(l.cle)}" aria-label="Ajouter ${echapper(l.nom)}">+</button>
                </div></div>`).join("");
            return `<article class="modale-dessert">
              <div class="modale-photo"><img src="${encodeURI(photoDe(p))}" alt="" onerror="this.remove()"></div>
              <div class="modale-info"><h3>${echapper(p.nom)}</h3>
                <p>${p.unite ? `${echapper(p.unite)} · ` : ""}<strong>+ ${euros(p.prix)}</strong></p>
                ${compteurs}</div>
            </article>`;
          }).join("")}</div>
          <div class="modale-total" data-m-total></div>
          <div class="modale-actions">
            <button type="button" class="bouton" data-m-valider>Ajouter la formule</button>
            <button type="button" class="lien-retirer" data-m-sans>Non merci, juste la formule</button>
          </div>
        </div>`;
      document.body.appendChild(fond);
      document.body.style.overflow = "hidden";
      const maj = () => {
        const n = Object.values(choix).reduce((a, b) => a + b, 0);
        const extra = Object.entries(choix).reduce((a, [cle, q]) => a + trouverPlat(cle.split("|")[0]).prix * q, 0);
        fond.querySelectorAll("[data-m-q]").forEach((o) => (o.textContent = choix[o.dataset.mQ] || 0));
        fond.querySelector("[data-m-total]").innerHTML = `${echapper(f.nom)} : ${euros(f.prix)}${n ? ` + desserts : ${euros(extra)} = <strong>${euros(f.prix + extra)}</strong>` : ""}`;
        fond.querySelector("[data-m-valider]").textContent = n ? `Ajouter la formule + ${n} dessert${n > 1 ? "s" : ""}` : "Ajouter la formule sans dessert";
      };
      const fermer = () => { fond.remove(); document.body.style.overflow = ""; };
      fond.addEventListener("click", (e) => {
        const plus = e.target.closest("[data-m-plus]"), moins = e.target.closest("[data-m-moins]");
        if (plus) { choix[plus.dataset.mPlus] = (choix[plus.dataset.mPlus] || 0) + 1; maj(); return; }
        if (moins) { const c = moins.dataset.mMoins; if (choix[c]) { choix[c]--; if (!choix[c]) delete choix[c]; } maj(); return; }
        if (e.target === fond || e.target.closest("[data-m-fermer]")) { fermer(); return; }
        if (e.target.closest("[data-m-sans]")) { fermer(); valider(); return; }
        if (e.target.closest("[data-m-valider]")) {
          Object.entries(choix).forEach(([cle, q]) => {
            const [id, parfum] = cle.split("|"), p = trouverPlat(id);
            if (parfum != null) {
              selections[id] = (selections[id] || []).concat(Array(q).fill(parfum));
              if (document.getElementById("qs-" + id)) majCarteChoix(p);
            } else {
              changer(id, q);
              const o = zone.querySelector(`[data-q="${CSS.escape(id)}"]`); if (o) o.textContent = panier[id] || 0;
            }
          });
          fermer(); valider();
        }
      });
      fond.addEventListener("keydown", (e) => { if (e.key === "Escape") fermer(); });
      maj();
      fond.querySelector("[data-m-plus]").focus({ preventScroll: true });
    }

    zone.addEventListener("click", (e) => {
      const ouvrir = e.target.closest("[data-f-ouvrir]");
      if (ouvrir) { const id = ouvrir.dataset.fOuvrir; etatF[id] = etatF[id] ? undefined : nouvelEtat(); if (!etatF[id]) delete etatF[id]; rendreUneFormule(id); return; }
      const fp = e.target.closest("[data-fp]"), fm = e.target.closest("[data-fm]");
      if (fp || fm) {
        const b = fp || fm, id = b.dataset[fp ? "fp" : "fm"], k = +b.dataset.k, v = b.dataset.v, f = trouverFormule(id);
        const cpt = (etatF[id].cpt[k] = etatF[id].cpt[k] || {});
        const total = Object.values(cpt).reduce((a, n) => a + n, 0);
        if (fp && total < f.composition[k].nombre) cpt[v] = (cpt[v] || 0) + 1;
        if (fm && cpt[v]) { cpt[v] -= 1; if (!cpt[v]) delete cpt[v]; }
        rendreUneFormule(id, `[data-${fp ? "fp" : "fm"}="${id}"][data-k="${k}"][data-v="${CSS.escape(v)}"]`);
        return;
      }
      const ajouter = e.target.closest("[data-f-ajouter]");
      if (ajouter) {
        const f = trouverFormule(ajouter.dataset.fAjouter), st = etatF[f.id], manque = [], details = [], inclus = [];
        f.composition.forEach((c, k) => {
          if (c.inclus) { inclus.push(c.inclus); return; }
          const o = optionsDe(c.parmi), nomDe = (v) => (o.liste.find((x) => x.val === v) || {}).nom;
          if (c.formats) {
            const fi = st.fmt[k];
            if (fi == null) { manque.push("le format du plat (1 plat pour 4 ou 2 plats pour 2)"); return; }
            const lignes = [];
            for (let j = 0; j < c.formats[fi].nombre; j++) {
              const cle = k + "_" + j;
              if (!st.sel[cle]) { manque.push(c.formats[fi].nombre > 1 ? `le plat ${j + 1}` : "le plat"); return; }
              if (o.accomp && !st.acc[cle]) { manque.push(c.formats[fi].nombre > 1 ? `l'accompagnement du plat ${j + 1}` : "l'accompagnement du plat"); return; }
              lignes.push(`${c.label} : ${nomDe(st.sel[cle])}${o.accomp ? ` + ${st.acc[cle]}` : ""}`);
            }
            details.push(`Format plat : ${c.formats[fi].nom}`, ...lignes);
            return;
          }
          if (c.nombre === 1) {
            if (!st.sel[k]) { manque.push(c.label.toLowerCase()); return; }
            if (o.accomp && !st.acc[k]) { manque.push("l'accompagnement du plat"); return; }
            details.push(`${c.label} : ${nomDe(st.sel[k])}${o.accomp ? ` + ${st.acc[k]}` : ""}`);
          } else {
            const cpt = st.cpt[k] || {}, total = Object.values(cpt).reduce((a, n) => a + n, 0);
            if (total !== c.nombre) { manque.push(`${c.nombre - total} ${c.label.toLowerCase()}`); return; }
            details.push(`${c.label} : ` + Object.entries(cpt).map(([v, n]) => nomDe(v) + (n > 1 ? ` ×${n}` : "")).join(", "));
          }
        });
        if (manque.length) { document.getElementById("ferr-" + f.id).textContent = "Il reste à choisir : " + manque.join(", ") + "."; return; }
        if (inclus.length) details.push("Inclus : " + inclus.join(", "));
        const valider = () => {
          formules.push({ id: f.id, details });
          delete etatF[f.id];
          sauver(); rendreUneFormule(f.id);
          document.getElementById("carte-" + f.id).scrollIntoView({ behavior: "smooth", block: "nearest" });
        };
        proposerDesserts(f, valider);
        return;
      }
      const retirer = e.target.closest("[data-f-retirer]");
      if (retirer) { formules.splice(+retirer.dataset.fRetirer, 1); sauver(); rendreFormules(); }
    });
    zone.addEventListener("change", (e) => {
      const s = e.target.closest("[data-f]");
      if (!s) return;
      const st = etatF[s.dataset.f], k = +s.dataset.k;
      if (s.dataset.fmt != null) {
        st.fmt[k] = +s.dataset.fmt;
        Object.keys(st.sel).forEach((x) => { if (x.startsWith(k + "_")) { delete st.sel[x]; delete st.acc[x]; } });
        rendreUneFormule(s.dataset.f, "#" + CSS.escape(s.id));
        return;
      }
      const cle = s.dataset.j != null ? k + "_" + s.dataset.j : k;
      if (s.dataset.acc) st.acc[cle] = s.value;
      else { st.sel[cle] = s.value; if (!s.value) delete st.acc[cle]; }
      rendreUneFormule(s.dataset.f, "#" + CSS.escape(s.id));
    });

    zone.addEventListener("click", (e) => {
      const plusSel = e.target.closest("[data-plus-sel]"), moinsSel = e.target.closest("[data-moins-sel]");
      if (plusSel || moinsSel) {
        const p = trouverPlat((plusSel || moinsSel).dataset[plusSel ? "plusSel" : "moinsSel"]);
        const l = selections[p.id] || [];
        if (plusSel) l.push("");
        else if (l.length) { const i = l.lastIndexOf(""); l.splice(i >= 0 ? i : l.length - 1, 1); }
        if (l.length) selections[p.id] = l; else delete selections[p.id];
        sauver(); majCarteChoix(p, !!plusSel);
        return;
      }
      const plus = e.target.closest("[data-plus]"), moins = e.target.closest("[data-moins]");
      const id = plus ? plus.dataset.plus : moins ? moins.dataset.moins : null;
      if (!id) return;
      changer(id, plus ? 1 : -1);
      zone.querySelector(`[data-q="${CSS.escape(id)}"]`).textContent = panier[id] || 0;
    });
    zone.addEventListener("change", (e) => {
      const s = e.target.closest("[data-sel]");
      if (!s) return;
      selections[s.dataset.sel][+s.dataset.i] = s.value;
      s.classList.toggle("a-choisir", !s.value);
      document.getElementById("err-" + s.dataset.sel).textContent = "";
      sauver();
    });

    /* Bouton « Valider ma commande » : on bloque tant qu'un plat n'a pas son accompagnement */
    document.querySelector("#barre-panier a").addEventListener("click", (e) => {
      const manques = incomplets();
      if (!manques.length) return;
      e.preventDefault();
      manques.forEach((x) => (document.getElementById("err-" + x.plat.id).textContent =
        `Choisissez ${x.plat.choix.nom} pour chaque ${x.plat.choix.ajout ? "plat" : "article"}.`));
      const premier = document.getElementById("sel-" + manques[0].plat.id).closest(".plat");
      premier.scrollIntoView({ behavior: "smooth", block: "center" });
      const sel = premier.querySelector("select.a-choisir"); if (sel) sel.focus({ preventScroll: true });
    });
  }

  /* ---------- Commander ---------- */
  if (page === "commander") {
    document.getElementById("limite").textContent = INFOS.limiteCommande;
    document.getElementById("adresse").textContent = INFOS.adresseRetrait;
    document.querySelectorAll("[data-ville]").forEach((el) => (el.textContent = INFOS.adresseRetrait));
    const blocAdresse = document.getElementById("bloc-adresse"), champAdresse = document.getElementById("adresse-livraison");
    const champVille = document.getElementById("ville"), infoLivraison = document.getElementById("info-livraison");
    const villes = INFOS.villesLivraisonGratuite || [];
    champVille.innerHTML = `<option value="">Choisir la ville…</option>` +
      villes.map((v) => `<option>${echapper(v)}</option>`).join("") + `<option value="Autre ville">Autre ville</option>`;
    const majVille = () => {
      if (!champVille.value) infoLivraison.textContent = `Livraison gratuite à ${villes.join(", ")}.`;
      else if (champVille.value === "Autre ville") infoLivraison.innerHTML = `Pour les autres villes, les conditions de livraison se voient par téléphone avec ${echapper(INFOS.contactCommandes)} : <strong>${echapper(INFOS.telephoneAffiche)}</strong>.`;
      else infoLivraison.innerHTML = `<strong>Livraison gratuite</strong> à ${echapper(champVille.value)}.`;
    };
    champVille.addEventListener("change", majVille); majVille();
    if (!INFOS.livraison) document.getElementById("choix-livraison").hidden = true;
    const champTel = document.getElementById("telephone");
    champTel.addEventListener("invalid", () => champTel.setCustomValidity(
      champTel.value.trim() ? "Numéro incorrect : entrez 10 chiffres, par exemple 06 12 34 56 78." : "Merci d'entrer votre numéro de téléphone."));
    champTel.addEventListener("input", () => champTel.setCustomValidity(""));
    const majMode = () => {
      const livraison = document.getElementById("mode-livraison").checked;
      blocAdresse.hidden = !livraison; champAdresse.required = livraison; champVille.required = livraison;
    };
    document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", majMode));
    // Coordonnées déjà remplies si le client a déjà commandé depuis cet appareil
    const client = lireJSON(CLE_CLIENT);
    if (client) {
      ["prenom", "nom", "email", "telephone"].forEach((k) => { if (client[k]) document.getElementById(k).value = client[k]; });
      if (client.mode === "Livraison" && INFOS.livraison) document.getElementById("mode-livraison").checked = true;
      if (client.ville) champVille.value = client.ville;
      if (client.adresse) champAdresse.value = client.adresse;
      if (client.paiement) { const r = document.querySelector(`input[name="paiement"][value="${CSS.escape(client.paiement)}"]`); if (r) r.checked = true; }
      majVille();
    }
    majMode();

    // Vendredis possibles : il faut commander avant le mercredi 20h de la même semaine
    const select = document.getElementById("date");
    const maintenant = new Date();
    const vendredis = [];
    const d = new Date(maintenant); d.setHours(12, 0, 0, 0);
    while (vendredis.length < 4) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 5) continue;
      const limite = new Date(d); limite.setDate(d.getDate() - 2); limite.setHours(20, 0, 0, 0);
      if (maintenant < limite && !estJourFerme(isoJourLocal(d))) vendredis.push(new Date(d));
    }
    const isoDe = (v) => `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
    select.innerHTML = vendredis.map((v) => {
      const texte = v.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
      return `<option value="${texte}" data-iso="${isoDe(v)}">${texte.charAt(0).toUpperCase() + texte.slice(1)}</option>`;
    }).join("");
    // Beignets en précommande : champ de date libre ; le vendredi n'est demandé que s'il y a d'autres plats
    const blocVendredi = document.getElementById("bloc-vendredi"), blocBeignets = document.getElementById("bloc-date-beignets");
    const champBeignets = document.getElementById("date-beignets");
    const demain = new Date(); demain.setDate(demain.getDate() + 1);
    champBeignets.min = isoJour(demain);
    if (CAT_PRECO && CAT_PRECO.precommande.au) champBeignets.max = CAT_PRECO.precommande.au;
    const aBeignets = () => Object.keys(selections).some(estPreco) || Object.keys(panier).some(estPreco);
    const aAutres = () => Object.keys(selections).some((id) => !estPreco(id)) || Object.keys(panier).some((id) => !estPreco(id)) || formules.length > 0;
    const texteDate = (iso) => { const t = new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); return t; };
    function majDates() {
      const b = aBeignets(), autres = aAutres() || !b;
      blocBeignets.hidden = !b; champBeignets.required = b;
      blocVendredi.hidden = !autres; select.required = autres;
    }
    majDates();

    // Numéro de commande : le même tant que le client reste sur la page (un double envoi ne crée pas de doublon)
    const numero = "C" + Date.now().toString(36).toUpperCase().slice(-5) + Math.random().toString(36).slice(2, 4).toUpperCase();

    function afficherPanier() {
      const zone = document.getElementById("recap");
      const lignes = lignesPanier(), manques = incomplets();
      if (!lignes.length && !manques.length) {
        zone.innerHTML = `<p class="vide">Votre panier est vide.</p>${recommanderHtml()}<p style="margin-top:16px"><a class="bouton" href="carte.html">Voir la carte</a></p>`;
        brancherRecommander();
        return;
      }
      const { total, complet, remise } = totalPanier();
      const attrs = (r) => `data-t="${r.t}" ${r.id ? `data-id="${echapper(r.id)}"` : ""} ${r.v ? `data-v="${echapper(r.v)}"` : ""} ${r.i != null ? `data-i="${r.i}"` : ""}`;
      zone.innerHTML = lignes.map((l) => `
        <div class="ligne-panier ligne-modif">
          <div class="lp-nom">${echapper(l.nom)}${l.details ? `<span class="details">${l.details.map(echapper).join("<br>")}</span>` : ""}</div>
          <div class="lp-actions">
            ${l.ref.t === "formule" ? `<span class="lp-q">× 1</span>` : `
            <div class="compteur mini">
              ${l.q > 1 ? `<button type="button" data-r="moins" ${attrs(l.ref)} aria-label="Retirer un ${echapper(l.nom)}">−</button>` : `<span class="moins-vide" aria-hidden="true"></span>`}
              <output>${l.q}</output>
              <button type="button" data-r="plus" ${attrs(l.ref)} aria-label="Ajouter un ${echapper(l.nom)}">+</button>
            </div>`}
            <span class="lp-prix">${l.prix == null ? "—" : euros(l.prix * l.q)}</span>
            <button type="button" class="lp-suppr" data-r="suppr" ${attrs(l.ref)} aria-label="Supprimer ${echapper(l.nom)}" title="Supprimer">×</button>
          </div>
        </div>`).join("") +
        (manques.length ? `<div class="alerte">${manques.map((x) => echapper(phraseManque(x))).join("<br>")}<br><a href="carte.html">Choisir sur la carte</a></div>` : "") +
        (remise ? `<div class="ligne-panier"><div class="lp-nom">Remise précommande beignets (-${CAT_PRECO.remise.pourcent} %)</div><div class="lp-actions"><span class="lp-prix">−${euros(remise)}</span></div></div>` : "") +
        (complet ? `<div class="total"><span>Total</span><span>${euros(total)}</span></div>` +
          (T ? `<p class="tirage-points">🎁 ${pointsDe(total) > 0 ? `Cette commande vous rapporte <strong>${pointsDe(total)} point${pointsDe(total) > 1 ? "s" : ""}</strong> pour le tirage au sort du mois`
            : `Plus que <strong>${euros(T.montantParPoint - total)}</strong> pour gagner 1 point au tirage au sort du mois`} (<a href="reglement-tirage.html">règlement</a>).</p>` : "")
                 : `<p class="petit">Le total vous sera confirmé par ${echapper(INFOS.contactCommandes)}.</p>`) +
        `<p class="petit"><a href="carte.html">Modifier ma commande</a></p>`;
    }
    afficherPanier();

    /* Modifier la commande directement dans le récapitulatif */
    document.getElementById("recap").addEventListener("click", (e) => {
      const b = e.target.closest("[data-r]");
      if (!b) return;
      const { r, t, id, v, i } = b.dataset;
      // Le − ne supprime jamais : à 1, il faut passer par la croix
      if (r === "moins") {
        const q = t === "simple" ? (panier[id] || 0) : (selections[id] || []).filter((x) => x === v).length;
        if (q <= 1) return;
      }
      if (t === "simple") {
        if (r === "suppr") delete panier[id]; else { changer(id, r === "plus" ? 1 : -1); }
      } else if (t === "sel") {
        const l = selections[id] || [];
        if (r === "plus") l.push(v);
        else if (r === "moins") { const k = l.lastIndexOf(v); if (k >= 0) l.splice(k, 1); }
        else selections[id] = l.filter((x) => x !== v);
        if (!(selections[id] || l).length) delete selections[id]; else if (r !== "suppr") selections[id] = l;
      } else if (t === "formule" && r === "suppr") {
        formules.splice(+i, 1);
      }
      sauver(); afficherPanier(); majDates();
    });

    document.getElementById("formulaire").addEventListener("submit", (e) => {
      e.preventDefault();
      const erreur = document.getElementById("erreur");
      const f = new FormData(e.target);
      if (INFOS.fermeture) { erreur.textContent = "Les commandes sont fermées pour le moment."; return; }
      if (!nbArticles()) { erreur.textContent = "Ajoutez au moins un plat depuis la carte."; return; }
      const avecBeignets = aBeignets(), avecAutres = aAutres() || !avecBeignets;
      if (avecAutres && !vendredis.length) { erreur.textContent = "Aucune date disponible pour le moment."; return; }
      const dateB = f.get("dateBeignets") || "";
      if (avecBeignets && (!dateB || dateB < champBeignets.min || (champBeignets.max && dateB > champBeignets.max))) {
        erreur.textContent = "Choisissez un jour valide pour vos beignets."; champBeignets.focus(); return;
      }
      if (incomplets().length) { erreur.textContent = "Il manque des accompagnements : choisissez-les sur la carte avant d'envoyer."; return; }
      erreur.textContent = "";
      const { total, complet, remise } = totalPanier();
      const lignes = lignesPanier().map((l) => `• ${l.nom} × ${l.q}${l.prix != null ? ` (${euros(l.prix * l.q)})` : ""}` +
        (l.details ? "\n" + l.details.map((d) => `   – ${d}`).join("\n") : ""));
      const message = [
        `Bonjour, je souhaite passer commande chez ${INFOS.nom} (n° ${numero}) :`,
        "",
        ...lignes,
        remise ? `Remise précommande beignets (-${CAT_PRECO.remise.pourcent} %) : −${euros(remise)}` : "",
        complet ? `Total : ${euros(total)}` : "",
        "",
        avecAutres ? (f.get("mode") === "Livraison" ? `Livraison : ${f.get("date")}` : `Retrait à ${INFOS.adresseRetrait} : ${f.get("date")}`) : "",
        avecBeignets ? `Beignets (précommande) : ${f.get("mode") === "Livraison" ? "livraison" : "retrait"} le ${texteDate(dateB)}` : "",
        f.get("mode") === "Livraison" ? `Adresse : ${f.get("adresse")}, ${f.get("ville")}` + (f.get("ville") === "Autre ville" ? " (hors zone : conditions à voir par téléphone)" : " (livraison gratuite)") : "",
        `Paiement : ${f.get("paiement")}`,
        `Nom : ${f.get("prenom")} ${f.get("nom")}`,
        `Téléphone : ${f.get("telephone")}`,
        `E-mail : ${f.get("email")}`,
        f.get("remarque") ? `Remarque : ${f.get("remarque")}` : "",
      ].filter((l, i, arr) => l !== "" || arr[i - 1] !== "").join("\n");
      const articles = lignesPanier().map((l) => {
        if (l.ref.t === "formule") return { t: "formule", nom: l.nom, q: 1, prix: l.prix, details: l.details };
        const p = trouverPlat(l.ref.id), a = { t: "plat", cat: categorieDe[l.ref.id], nom: p.nom, q: l.q, prix: p.prix };
        if (l.ref.v) { if (p.choix.ajout) a.accomp = l.ref.v; else a.choix = l.ref.v; }
        if (estPreco(l.ref.id)) a.date = dateB;
        return a;
      });
      if (remise) articles.push({ t: "remise", nom: `Remise précommande beignets (-${CAT_PRECO.remise.pourcent} %)`, q: 1, prix: -remise });
      const optionDate = select.selectedOptions[0];
      envoyerAuService({ action: "commande", commande: {
        id: numero, vendredi: avecAutres ? f.get("date") : texteDate(dateB), vendrediISO: avecAutres ? (optionDate ? optionDate.dataset.iso : "") : dateB,
        prenom: f.get("prenom"), nom: f.get("nom"), email: f.get("email"), telephone: f.get("telephone"), mode: f.get("mode"),
        ville: f.get("mode") === "Livraison" ? f.get("ville") : "", adresse: f.get("mode") === "Livraison" ? f.get("adresse") : "",
        paiement: f.get("paiement"), remarque: f.get("remarque") || "", total, complet, articles,
      } });
      ecrireJSON(CLE_CLIENT, { prenom: f.get("prenom"), nom: f.get("nom"), email: f.get("email"), telephone: f.get("telephone"),
        mode: f.get("mode"), ville: f.get("ville") || "", adresse: f.get("adresse") || "", paiement: f.get("paiement") });
      ecrireJSON(CLE_DERNIERE, { date: new Date().toISOString(), n: nbArticles(), total: complet ? total : 0, contenu: { panier, selections, formules } });
      window.open(`https://wa.me/${INFOS.whatsapp}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
      document.getElementById("merci").hidden = false;
    });
  }

  majBadge();
}
chargerReglages(demarrerSite);
