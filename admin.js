/* Page admin : commandes, récap cuisine, chiffre d'affaires et visites.
   Les données viennent du Google Sheets (via INFOS.urlCommandes dans donnees.js). */
(function () {
  const $ = (s) => document.querySelector(s);
  const euros = (n) => (Number(n) || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const ech = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const demo = new URLSearchParams(location.search).has("demo");
  const CLE_MDP = "sarah-admin-mdp", CLE_EMAIL = "sarah-admin-email";
  const lire = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* ignoré */ } };

  // Tout appareil qui ouvre la page admin n'est plus jamais compté dans les visites
  ecrire("sarah-admin-ne-pas-compter", "1");
  let tirages = [];
  let mdp = lire(CLE_MDP) || "", email = lire(CLE_EMAIL) || "", commandes = [], visites = [], vendrediChoisi = null;

  /* ---------- Appels au service Google ---------- */
  async function appel(action, extra) {
    if (demo) return donneesDemo(action, extra);
    if (!INFOS.urlCommandes) throw new Error("config");
    const r = await fetch(INFOS.urlCommandes, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action, email, mdp }, extra || {})) });
    return r.json();
  }

  /* Dernières données gardées sur cet appareil : l'admin s'affiche tout de suite,
     puis se met à jour en arrière-plan avec Google */
  const CLE_CACHE = "sarah-admin-cache";
  function afficherDonnees(r, depuisCache) {
      commandes = r.commandes || []; visites = r.visites || []; tirages = r.tirages || [];
      if (!brouillonModifie) { reglages = r.reglages || {}; brouillon = JSON.parse(JSON.stringify(reglages)); }
      if (r.tableur) { $("#lien-tableur").href = r.tableur; $("#lien-tableur").hidden = false; }
      $("#connexion").hidden = true; $("#espace").hidden = false;
      try { sessionStorage.setItem("sarah-admin-session", "1"); } catch (e) { /* ignoré */ }
      $("#maj-info").textContent = depuisCache ? "⏳ Mise à jour en cours…" : "Mis à jour à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) +
        ` · ${commandes.length} commande${commandes.length > 1 ? "s" : ""} au total`;
      remplirVendredis(); afficher();
  }
  async function charger() {
    let cache = null;
    if (!demo) { try { cache = JSON.parse(localStorage.getItem(CLE_CACHE)); } catch (e) { cache = null; } }
    if (cache && cache.email === email && cache.r) afficherDonnees(cache.r, true);
    else $("#maj-info").textContent = "Chargement…";
    try {
      const r = await appel("lister");
      if (!r.ok) {
        if (r.erreur === "mdp") { try { localStorage.removeItem(CLE_CACHE); } catch (e) { /* ignoré */ } deconnecter("E-mail ou mot de passe incorrect."); return; }
        throw new Error(r.erreur);
      }
      afficherDonnees(r, false);
      if (!demo) { try { localStorage.setItem(CLE_CACHE, JSON.stringify({ email, r })); } catch (e) { /* trop gros ou navigation privée : ignoré */ } }
    } catch (e) {
      const msg = e.message === "config"
        ? "Le service des commandes n'est pas encore branché (urlCommandes vide dans donnees.js)."
        : "Impossible de joindre le service des commandes. Vérifie ta connexion puis réessaie.";
      if ($("#espace").hidden) { $("#connexion").hidden = false; $("#erreur-connexion").textContent = msg; }
      else $("#maj-info").textContent = msg;
    }
  }

  function deconnecter(message) {
    mdp = ""; ecrire(CLE_MDP, null); ecrire(CLE_CACHE, null);
    try { sessionStorage.removeItem("sarah-admin-session"); } catch (e) { /* ignoré */ }
    if (email) $("#email-admin").value = email;
    $("#espace").hidden = true; $("#connexion").hidden = false;
    $("#erreur-connexion").textContent = message || "";
  }

  $("#connexion").addEventListener("submit", (e) => {
    e.preventDefault();
    email = $("#email-admin").value.trim(); mdp = $("#mdp").value;
    ecrire(CLE_EMAIL, email); ecrire(CLE_MDP, mdp);
    $("#erreur-connexion").textContent = "";
    charger();
  });
  $("#deconnexion").addEventListener("click", () => deconnecter());
  $("#actualiser").addEventListener("click", charger);
  $("#imprimer").addEventListener("click", () => window.print());

  /* ---------- Onglets ---------- */
  document.querySelector(".onglets").addEventListener("click", (e) => {
    const b = e.target.closest("[data-onglet]"); if (!b) return;
    document.querySelectorAll("[data-onglet]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    document.querySelectorAll("[data-panneau]").forEach((p) => (p.hidden = p.dataset.panneau !== b.dataset.onglet));
  });

  /* ---------- Choix du vendredi ---------- */
  const aujourdHui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const joliDate = (iso) => {
    if (!iso) return "Date inconnue";
    const t = new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  function remplirVendredis() {
    const dates = [...new Set(commandes.map((c) => c.vendrediISO).filter(Boolean))].sort().reverse();
    if (!vendrediChoisi || (vendrediChoisi !== "toutes" && !dates.includes(vendrediChoisi))) {
      const aVenir = dates.filter((d) => d >= aujourdHui()).sort();
      vendrediChoisi = aVenir[0] || dates[0] || "toutes";
    }
    $("#choix-vendredi").innerHTML = dates.map((d) => `<option value="${d}" ${d === vendrediChoisi ? "selected" : ""}>${joliDate(d)}${d >= aujourdHui() ? "" : " (passé)"}</option>`).join("") +
      `<option value="toutes" ${vendrediChoisi === "toutes" ? "selected" : ""}>Toutes les commandes</option>`;
  }
  $("#choix-vendredi").addEventListener("change", (e) => { vendrediChoisi = e.target.value; afficher(); });

  const nomComplet = (c) => [c.prenom, c.nom].filter(Boolean).join(" ");
  const duVendredi = () => commandes.filter((c) => vendrediChoisi === "toutes" || c.vendrediISO === vendrediChoisi);
  const actives = (liste) => liste.filter((c) => c.statut !== "Annulée");

  function afficher() {
    afficherResume(); afficherCuisine(); afficherCommandes(); afficherCA(); afficherClients(); afficherTirage(); afficherCarteAdmin(); afficherVisites();
  }

  /* ---------- Résumé ---------- */
  function afficherResume() {
    const toutes = duVendredi(), l = actives(toutes);
    const ca = l.reduce((a, c) => a + c.total, 0), encaisse = l.filter((c) => c.paye === "Oui").reduce((a, c) => a + c.total, 0);
    const livraisons = l.filter((c) => c.mode === "Livraison");
    const nouvelles = l.filter((c) => c.statut === "Nouvelle").length;
    const titre = vendrediChoisi === "toutes" ? "Toutes les commandes" : joliDate(vendrediChoisi);
    $('[data-panneau="resume"]').innerHTML = `
      <h2>${ech(titre)}</h2>
      <div class="chiffres-admin">
        <div><strong>${l.length}</strong><span>commande${l.length > 1 ? "s" : ""}</span></div>
        <div><strong>${euros(ca)}</strong><span>chiffre d'affaires</span></div>
        <div><strong>${euros(encaisse)}</strong><span>déjà payé</span></div>
        <div><strong>${euros(ca - encaisse)}</strong><span>reste à encaisser</span></div>
        <div><strong>${l.length - livraisons.length}</strong><span>retrait${l.length - livraisons.length > 1 ? "s" : ""}</span></div>
        <div><strong>${livraisons.length}</strong><span>livraison${livraisons.length > 1 ? "s" : ""}</span></div>
        <div><strong>${l.length ? euros(ca / l.length) : "—"}</strong><span>panier moyen</span></div>
        <div><strong>${nouvelles}</strong><span>à confirmer</span></div>
      </div>
      ${toutes.length - l.length ? `<p class="petit-texte" style="margin-top:10px">${toutes.length - l.length} commande(s) annulée(s), non comptée(s).</p>` : ""}
      ${livraisons.length ? `<div class="bloc" style="margin-top:20px"><h3>Livraisons</h3><ul>${livraisons.map((c) =>
        `<li><span>${ech(nomComplet(c))} · ${ech(c.adresse)}, ${ech(c.ville)}</span><a href="tel:${ech(c.telephone)}">${ech(c.telephone)}</a></li>`).join("")}</ul></div>` : ""}
      ${!l.length ? `<p class="message" style="margin-top:16px">Aucune commande pour cette date pour l'instant.</p>` : ""}`;
  }

  /* ---------- Récap cuisine : on additionne tout, y compris le contenu des formules ---------- */
  const categories = CARTE.map((c) => c.court || c.categorie);
  const platParNom = {};
  CARTE.forEach((c) => c.plats.forEach((p) => (platParNom[p.nom.toLowerCase()] = { cat: c.court || c.categorie, nom: p.nom })));

  function recapCuisine(liste) {
    const r = new Map();
    const ajouter = (cat, nom, q) => {
      if (!r.has(cat)) r.set(cat, new Map());
      const m = r.get(cat); m.set(nom, (m.get(nom) || 0) + q);
    };
    const ACC = "Accompagnements des plats", INCLUS = "Inclus dans les formules", FORM = "Formules";
    liste.forEach((c) => (c.articles || []).forEach((a) => {
      if (a.t === "remise") return;
      const q = Number(a.q) || 1;
      if (a.t === "formule") {
        ajouter(FORM, a.nom, q);
        const formule = (typeof FORMULES !== "undefined" ? FORMULES : []).find((f) => f.nom === a.nom || f.nom === String(a.nom || "").replace("fin d'année", "début d'année"));
        // Nombre de lignes par rubrique (ex. 2 plats pour 2 personnes dans une formule 4 personnes)
        const nbLignes = {};
        (a.details || []).forEach((d) => { const k = d.indexOf(" : "); if (k >= 0) nbLignes[d.slice(0, k)] = (nbLignes[d.slice(0, k)] || 0) + 1; });
        (a.details || []).forEach((d) => {
          const k = d.indexOf(" : "); if (k < 0) return;
          const label = d.slice(0, k), reste = d.slice(k + 3);
          if (label === "Format plat") return;
          if (label === "Inclus") {
            reste.split(", ").forEach((x) => {
              const m = x.match(/^(\d+)\s+(.+)$/), n = m ? +m[1] : 1, nom = m ? m[2] : x;
              const p = platParNom[nom.toLowerCase()];
              if (p) ajouter(p.cat, p.nom, n * q); else ajouter(INCLUS, nom.charAt(0).toUpperCase() + nom.slice(1), n * q);
            });
            return;
          }
          const comp = formule && formule.composition.find((x) => x.label === label);
          const catCarte = comp && CARTE.find((x) => x.ancre === comp.parmi);
          if (catCarte) {
            const cat = catCarte.court || catCarte.categorie;
            // Poissons et plats sont préparés en barquettes de 2 personnes :
            // formule 6 personnes = 3 barquettes, formule 4 personnes = 2 barquettes
            const pers = Number((a.nom.match(/(\d+)\s*pers/i) || [])[1]) || 0;
            const parBarquette = Number(((catCarte.note || "").match(/(\d+)\s*pers/i) || [])[1]) || 0;
            const fois = pers && parBarquette ? Math.max(1, Math.round(pers / parBarquette / (nbLignes[label] || 1))) : 1;
            const taille = /^grande/i.test(label) ? " (grande)" : "";
            if (catCarte.avecAccompagnement) {
              const [plat, acc] = reste.split(" + ");
              ajouter(cat, plat + taille, q * fois); if (acc) ajouter(ACC, acc, q * fois);
            } else {
              reste.split(", ").forEach((x) => { const m = x.match(/^(.*) ×(\d+)$/); ajouter(cat, (m ? m[1] : x) + taille, (m ? +m[2] : 1) * q * fois); });
            }
          } else if (comp) {
            // Choix d'un parfum d'un produit précis (ex. le croquant)
            const p = CARTE.flatMap((x) => x.plats.map((pl) => ({ pl, cat: x.court || x.categorie }))).find((x) => x.pl.id === comp.parmi);
            if (p) ajouter(p.cat, `${p.pl.nom} (${reste.toLowerCase()})`, q); else ajouter(label, reste, q);
          } else ajouter(label, reste, q);
        });
        return;
      }
      ajouter(a.cat || "Autres", a.choix ? `${a.nom} (${String(a.choix).toLowerCase()})` : a.nom, q);
      if (a.accomp) ajouter(ACC, a.accomp, q);
    }));
    const ordre = [FORM, ...categories.flatMap((c) => (c === "Plats" ? [c, ACC] : [c])), INCLUS];
    return [...r.entries()].sort((a, b) => (ordre.indexOf(a[0]) + 1 || 99) - (ordre.indexOf(b[0]) + 1 || 99));
  }

  function afficherCuisine() {
    const l = actives(duVendredi());
    const recap = recapCuisine(l);
    const titre = vendrediChoisi === "toutes" ? "Toutes les commandes" : joliDate(vendrediChoisi);
    $('[data-panneau="cuisine"]').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <h2 style="margin:0">À préparer · ${ech(titre)}</h2>
        ${recap.length ? `<button type="button" class="bouton petit ne-pas-imprimer" id="pdf-preparation">📄 PDF sur une page</button>` : ""}
      </div>
      <p class="petit-texte" style="margin:6px 0 16px">${l.length} commande${l.length > 1 ? "s" : ""} (hors annulées). Le contenu des formules est déjà compté dans chaque catégorie.</p>
      ${recap.length ? `<div class="blocs">${recap.map(([cat, m]) => `
        <div class="bloc"><h3>${ech(cat)}</h3><ul>${[...m.entries()].sort((a, b) => b[1] - a[1]).map(([nom, n]) =>
          `<li><span>${ech(nom)}</span><b>${n}</b></li>`).join("")}</ul></div>`).join("")}</div>`
        : `<p class="message">Rien à préparer pour cette date.</p>`}`;
    const b = $("#pdf-preparation");
    if (b) b.addEventListener("click", () => {
      try { telechargerPdfPreparation(titre, l.length, recap); }
      catch (err) { alert("Le PDF n'a pas pu être créé. Réessaie."); }
    });
  }

  /* ---------- PDF « À préparer » sur une page A4, fabriqué directement dans le navigateur
     (marche sur ordinateur, téléphone et l'icône admin de l'écran d'accueil) ---------- */
  function telechargerPdfPreparation(titre, nbCommandes, recap) {
    const W = 595, H = 842, M = 34, GAP = 14, COLS = 3, colW = (W - 2 * M - GAP * (COLS - 1)) / COLS;
    // Texte en encodage Windows-1252 (accents français) pour les polices standard du PDF
    const cp = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "Œ": 0x8C, "œ": 0x9C, "Ÿ": 0x9F };
    const hex = (s) => "<" + [...String(s)].map((c) => { let k = cp[c] !== undefined ? cp[c] : c.charCodeAt(0); if (k > 255) k = 63; return k.toString(16).padStart(2, "0"); }).join("") + ">";
    const largeur = (s, taille) => String(s).length * taille * 0.5; // estimation suffisante pour couper les lignes
    const couper = (s, taille, max) => {
      const mots = String(s).split(" "), lignes = []; let l = "";
      mots.forEach((m) => { const essai = l ? l + " " + m : m; if (largeur(essai, taille) > max && l) { lignes.push(l); l = m; } else l = essai; });
      if (l) lignes.push(l); return lignes;
    };
    const blocs = recap.map(([cat, m]) => [cat, [...m.entries()].sort((a, c) => c[1] - a[1])]);
    let ops;
    // On essaie une taille de texte, et on réduit jusqu'à ce que tout tienne sur la page
    for (let z = 10; z >= 5; z -= 0.5) {
      ops = []; let col = 0, y = H - M - 46, ok = true;
      const x0 = () => M + col * (colW + GAP);
      const place = (h) => { if (y - h < M) { col++; y = H - M - 46; if (col >= COLS) ok = false; } };
      blocs.forEach(([cat, items]) => {
        if (!ok) return;
        const hauteur = z * 1.6 + items.reduce((a, [nom]) => a + couper(nom, z, colW - 26).length * z * 1.3, 0) + 8;
        place(Math.min(hauteur, z * 6));
        if (!ok) return;
        ops.push(`BT /F2 ${z + 1.5} Tf 0.29 0.17 0.11 rg ${x0().toFixed(1)} ${(y - z - 1).toFixed(1)} Td ${hex(cat)} Tj ET`);
        y -= z * 1.6 + 2;
        ops.push(`0.8 0.72 0.55 RG 0.6 w ${x0().toFixed(1)} ${y.toFixed(1)} m ${(x0() + colW).toFixed(1)} ${y.toFixed(1)} l S`);
        y -= 3;
        items.forEach(([nom, n]) => {
          const lignes = couper(nom, z, colW - 26);
          place(lignes.length * z * 1.3); if (!ok) return;
          lignes.forEach((ligne, i) => {
            ops.push(`BT /F1 ${z} Tf 0.1 0.1 0.1 rg ${x0().toFixed(1)} ${(y - z).toFixed(1)} Td ${hex(ligne)} Tj ET`);
            if (i === 0) ops.push(`BT /F2 ${z + 0.5} Tf 0 0 0 rg ${(x0() + colW - largeur(n, z + 0.5) - 2).toFixed(1)} ${(y - z).toFixed(1)} Td ${hex(n)} Tj ET`);
            y -= z * 1.3;
          });
        });
        y -= 8;
      });
      if (ok) break;
    }
    const entete = [`BT /F2 17 Tf 0.29 0.17 0.11 rg ${M} ${H - M - 16} Td ${hex("À préparer · " + titre)} Tj ET`,
      `BT /F1 9 Tf 0.4 0.33 0.27 rg ${M} ${H - M - 32} Td ${hex(`${nbCommandes} commande${nbCommandes > 1 ? "s" : ""} (hors annulées) · Sarah Traiteur · imprimé le ${new Date().toLocaleDateString("fr-FR")}`)} Tj ET`];
    enregistrerPdf(entete.concat(ops), `preparation-${String(titre)}`, "À préparer");
  }

  /* ---------- Outils PDF partagés (aucune bibliothèque externe) ---------- */
  const PDF_CP = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "Œ": 0x8C, "œ": 0x9C, "Ÿ": 0x9F };
  const pdfTexte = (s) => "<" + [...String(s == null ? "" : s).replace(/\u202f|\u00a0/g, " ")].map((c) => { let k = PDF_CP[c] !== undefined ? PDF_CP[c] : c.charCodeAt(0); if (k > 255) k = 63; return k.toString(16).padStart(2, "0"); }).join("") + ">";
  const pdfLargeur = (s, taille) => String(s).length * taille * 0.5;
  const pdfCouper = (s, taille, max) => {
    const mots = String(s).split(" "), lignes = []; let l = "";
    mots.forEach((m) => { const essai = l ? l + " " + m : m; if (pdfLargeur(essai, taille) > max && l) { lignes.push(l); l = m; } else l = essai; });
    if (l) lignes.push(l); return lignes;
  };
  function enregistrerPdf(ops, nomBase, titrePartage) {
    const W = 595, H = 842;
    const contenu = ops.join("\n");
    const objets = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
      `<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`,
    ];
    let pdf = "%PDF-1.4\n"; const pos = [];
    objets.forEach((o, i) => { pos.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n` + pos.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("") +
      `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const blob = new Blob([pdf], { type: "application/pdf" });
    const nom = String(nomBase).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".pdf";
    const fichier = typeof File !== "undefined" ? new File([blob], nom, { type: "application/pdf" }) : null;
    // Sur téléphone : menu « Partager » (Enregistrer, Imprimer, WhatsApp…). Sur ordinateur : téléchargement.
    if (fichier && navigator.canShare && navigator.canShare({ files: [fichier] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      navigator.share({ files: [fichier], title: titrePartage }).catch(() => {});
      return;
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---------- Bon de commande en PDF (une commande) ---------- */
  function pdfCommande(c) {
    const W = 595, H = 842, M = 48, ops = []; let y = H - M;
    const texte = (s, x, taille, gras, couleur) => ops.push(`BT /${gras ? "F2" : "F1"} ${taille} Tf ${couleur || "0.12 0.12 0.12"} rg ${x.toFixed(1)} ${y.toFixed(1)} Td ${pdfTexte(s)} Tj ET`);
    const droite = (s, taille, gras) => texte(s, W - M - pdfLargeur(s, taille) - 2, taille, gras);
    const trait = (couleur) => { ops.push(`${couleur || "0.8 0.72 0.55"} RG 0.7 w ${M} ${y.toFixed(1)} m ${W - M} ${y.toFixed(1)} l S`); };
    const eur = (n) => euros(n).replace(/\u202f|\u00a0/g, " ");
    // En-tête
    ops.push(`0.18 0.10 0.06 rg ${M - 14} ${H - M - 52} ${W - 2 * M + 28} 66 re f`);
    y = H - M - 14; texte("Sarah Traiteur", M, 22, true, "0.91 0.81 0.54");
    y -= 20; texte("by L'Italiano · Casher Lameadrine · Viande Rav Katz · " + INFOS.telephoneAffiche, M, 9, false, "0.95 0.9 0.78");
    y -= 44; texte("Bon de commande n° " + c.id, M, 16, true, "0.29 0.17 0.11");
    droite("Reçue le " + String(c.recu).slice(0, 10).split("-").reverse().join("/") + " à " + String(c.recu).slice(11, 16), 9);
    y -= 12; trait();
    // Client
    const infos = [
      ["Client", nomComplet(c)], ["Téléphone", c.telephone], ["E-mail", c.email],
      [c.mode === "Livraison" ? "Livraison" : "Retrait", c.mode === "Livraison" ? `${c.adresse}, ${c.ville}` : INFOS.adresseRetrait],
      ["Date", c.vendredi], ["Paiement", `${c.paiement} · ${c.paye === "Oui" ? "payée" : "non payée"}`], ["Statut", c.statut],
    ];
    y -= 22;
    infos.forEach(([k, v]) => { if (!v) return; texte(k, M, 10, true, "0.4 0.33 0.27"); pdfCouper(v, 10.5, W - 2 * M - 110).forEach((l, i) => { texte(l, M + 100, 10.5, i === 0); y -= 14; }); y -= 2; });
    // Articles
    y -= 10; texte("Détail de la commande", M, 13, true, "0.29 0.17 0.11"); y -= 8; trait(); y -= 18;
    (c.articles || []).forEach((a) => {
      const nom = a.t === "remise" ? a.nom : a.t === "formule" ? `${a.nom}` :
        (a.accomp ? `${a.nom} + ${a.accomp}` : a.choix ? `${a.nom} (${String(a.choix).toLowerCase()})` : a.nom)
        + (a.date ? ` — le ${new Date(a.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}` : "");
      const q = a.t === "remise" ? "" : `${a.q || 1} ×`;
      const prix = a.prix == null ? "" : eur(a.t === "remise" ? a.prix : a.prix * (a.q || 1));
      texte(q, M, 11, true);
      pdfCouper(nom, 11, W - 2 * M - 120).forEach((l, i) => { texte(l, M + 34, 11, false); if (i === 0 && prix) droite(prix, 11, false); y -= 15; });
      (a.details || []).forEach((d) => pdfCouper("– " + d, 9.5, W - 2 * M - 60).forEach((l) => { texte(l, M + 48, 9.5, false, "0.4 0.33 0.27"); y -= 12.5; }));
      ops.push(`0.92 0.88 0.8 RG 0.4 w ${M} ${(y + 9).toFixed(1)} m ${W - M} ${(y + 9).toFixed(1)} l S`);
      y -= 6;
    });
    y -= 10;
    if (c.complet !== "non") { texte("Total", M, 14, true); droite(eur(c.total), 14, true); y -= 22; }
    if (c.remarque) {
      y -= 6; texte("Remarque", M, 11, true, "0.29 0.17 0.11"); y -= 15;
      pdfCouper(c.remarque, 10.5, W - 2 * M).forEach((l) => { texte(l, M, 10.5, false); y -= 14; });
    }
    y = M; texte("Merci pour votre commande ! · sarahtraiteur.fr", M, 9, false, "0.5 0.45 0.4");
    enregistrerPdf(ops, `commande-${c.id}-${nomComplet(c)}`, "Commande " + c.id);
  }

  /* ---------- Commandes une par une ---------- */
  function ligneArticle(a) {
    if (a.t === "formule") return `<li>${ech(a.nom)} × 1 <span style="float:right">${euros(a.prix)}</span>${(a.details || []).map((d) => `<small>– ${ech(d)}</small>`).join("")}</li>`;
    if (a.t === "remise") return `<li>${ech(a.nom)} <span style="float:right">${euros(a.prix)}</span></li>`;
    const nom = (a.accomp ? `${a.nom} + ${a.accomp}` : a.choix ? `${a.nom} (${String(a.choix).toLowerCase()})` : a.nom)
      + (a.date ? ` — le ${new Date(a.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}` : "");
    return `<li>${ech(nom)} × ${a.q}${a.prix != null ? ` <span style="float:right">${euros(a.prix * a.q)}</span>` : ""}</li>`;
  }
  function afficherCommandes() {
    // Nouvelles commandes en haut (les plus récentes d'abord), commandes terminées tout en bas
    const fini = (c) => (c.statut === "Terminée" ? 1 : 0);
    const l = duVendredi().slice().sort((a, b) => fini(a) - fini(b) || String(b.recu).localeCompare(String(a.recu)));
    const tel = (t) => String(t || "").replace(/[^\d+]/g, "");
    const wa = (t) => { const n = tel(t); return n.startsWith("0") ? "33" + n.slice(1) : n.replace("+", ""); };
    $('[data-panneau="commandes"]').innerHTML = `
      <h2>Commandes (${l.length})</h2>
      ${l.length ? `<div class="cmds">${l.map((c) => `
        <article class="cmd ${c.statut === "Annulée" ? "annulee" : ""} ${c.statut === "Terminée" ? "terminee" : ""}" data-id="${ech(c.id)}">
          <div class="cmd-haut">
            <h3>${ech(nomComplet(c))}
              <span class="pastille ${c.statut === "Confirmée" ? "ok" : c.statut === "Annulée" ? "non" : c.statut === "Terminée" ? "fini" : ""}">${c.statut === "Terminée" ? "✔ Terminée" : ech(c.statut)}</span>
              <span class="pastille ${c.paye === "Oui" ? "ok" : "non"}">${c.paye === "Oui" ? "Payée" : "Non payée"}</span></h3>
            <span class="montant">${euros(c.total)}${c.complet === "non" ? " *" : ""}</span>
          </div>
          <p class="infos">
            N° ${ech(c.id)} · reçue le ${ech(c.recu)}<br>
            <a href="tel:${ech(tel(c.telephone))}">${ech(c.telephone)}</a>${c.email ? ` · <a href="mailto:${ech(c.email)}">${ech(c.email)}</a>` : ""} · <a href="https://wa.me/${ech(wa(c.telephone))}" target="_blank" rel="noopener">WhatsApp</a><br>
            ${c.mode === "Livraison" ? `Livraison : ${ech(c.adresse)}, ${ech(c.ville)}${c.ville === "Autre ville" ? " (hors zone)" : ""}` : "Retrait à " + ech(INFOS.adresseRetrait)}
            · ${ech(c.vendredi)} · Paiement : ${ech(c.paiement)}
          </p>
          <ul>${(c.articles || []).map(ligneArticle).join("")}</ul>
          ${c.remarque ? `<p class="remarque"><strong>Remarque :</strong> ${ech(c.remarque)}</p>` : ""}
          <div class="etats">
            ${c.statut === "Terminée"
              ? `<span class="verrou">🔒 Commande terminée : confirmée et payée, plus modifiable.</span>`
              : `<button type="button" data-champ="statut" data-valeur="${c.statut === "Confirmée" ? "Nouvelle" : "Confirmée"}" aria-pressed="${c.statut === "Confirmée"}">✓ Confirmée</button>
            <button type="button" class="paye" data-champ="paye" data-valeur="${c.paye === "Oui" ? "Non" : "Oui"}" aria-pressed="${c.paye === "Oui"}">€ Payée</button>
            <button type="button" class="termine" data-champ="statut" data-valeur="Terminée" aria-pressed="false" ${c.statut === "Confirmée" && c.paye === "Oui" ? "" : 'disabled title="Confirme et marque la commande payée d\'abord"'}>✔ Terminée</button>
            <button type="button" class="annule" data-champ="statut" data-valeur="${c.statut === "Annulée" ? "Nouvelle" : "Annulée"}" aria-pressed="${c.statut === "Annulée"}">Annulée</button>`}
            <button type="button" class="pdf" data-pdf="${ech(c.id)}">📄 PDF</button>
            <button type="button" class="supprimer" data-supprimer="${ech(c.id)}">🗑 Supprimer</button>
          </div>
        </article>`).join("")}</div>` : `<p class="message">Aucune commande pour cette date.</p>`}
      <p class="petit-texte" style="margin-top:12px">« Nouvelle » = enregistrée sur le site : vérifie que tu as bien reçu le message WhatsApp, puis clique sur « Confirmée ».</p>`;
  }
  $('[data-panneau="commandes"]').addEventListener("click", async (e) => {
    const bp = e.target.closest("[data-pdf]");
    if (bp) {
      const c = commandes.find((x) => x.id === bp.dataset.pdf);
      if (c) { try { pdfCommande(c); } catch (err) { alert("Le PDF n'a pas pu être créé. Réessaie."); } }
      return;
    }
    const sup = e.target.closest("[data-supprimer]");
    if (sup) {
      const id = sup.dataset.supprimer, c = commandes.find((x) => x.id === id); if (!c) return;
      if (!confirm(`Supprimer définitivement la commande de ${nomComplet(c)} (${euros(c.total)}) ?\n\nElle disparaîtra complètement : commandes, clients, chiffre d'affaires.`)) return;
      sup.disabled = true; sup.textContent = "Suppression…";
      try {
        const r = await appel("supprimer", { id });
        if (!r.ok) throw new Error(r.erreur);
        commandes = commandes.filter((x) => x.id !== id); afficher();
      } catch (err) { sup.disabled = false; sup.textContent = "🗑 Supprimer"; alert("La commande n'a pas pu être supprimée. Réessaie."); }
      return;
    }
    const b = e.target.closest("[data-champ]"); if (!b) return;
    const id = b.closest("[data-id]").dataset.id, { champ, valeur } = b.dataset;
    const c = commandes.find((x) => x.id === id); if (!c) return;
    if (c.statut === "Terminée") return; // commande terminée : verrouillée
    const avant = c[champ]; c[champ] = valeur; afficher();
    try {
      const r = await appel("maj", { id, champ, valeur }); if (!r.ok) throw new Error(r.erreur);
      if (champ === "statut" && valeur === "Confirmée" && r.mail !== undefined) toast(r.mail ? `✉️ E-mail de confirmation envoyé à ${c.prenom || "au client"}` : "Commande confirmée (pas d'e-mail valide pour ce client)", !r.mail);
    }
    catch (err) { c[champ] = avant; afficher(); alert("La modification n'a pas pu être enregistrée. Réessaie."); }
  });

  /* ---------- Chiffre d'affaires ---------- */
  function afficherCA() {
    const l = actives(commandes);
    const parVendredi = new Map(), parMois = new Map();
    l.forEach((c) => {
      const v = c.vendrediISO || "?", m = (c.vendrediISO || "?").slice(0, 7);
      [[parVendredi, v], [parMois, m]].forEach(([map, k]) => {
        const x = map.get(k) || { n: 0, ca: 0, paye: 0 };
        x.n++; x.ca += c.total; if (c.paye === "Oui") x.paye += c.total; map.set(k, x);
      });
    });
    const nomMois = (k) => k === "?" ? "?" : new Date(k + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    const tableau = (map, libelle, nom) => `
      <div class="tableau"><table><thead><tr><th>${libelle}</th><th>Commandes</th><th>Chiffre d'affaires</th><th>Payé</th></tr></thead><tbody>
      ${[...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, x]) =>
        `<tr><td>${ech(nom(k))}</td><td class="n">${x.n}</td><td class="n">${euros(x.ca)}</td><td class="n">${euros(x.paye)}</td></tr>`).join("") || `<tr><td colspan="4">Aucune commande</td></tr>`}
      </tbody></table></div>`;
    const total = l.reduce((a, c) => a + c.total, 0);
    $('[data-panneau="ca"]').innerHTML = `
      <h2>Chiffre d'affaires</h2>
      <div class="chiffres-admin" style="margin-bottom:20px">
        <div><strong>${euros(total)}</strong><span>depuis le début</span></div>
        <div><strong>${l.length}</strong><span>commandes</span></div>
        <div><strong>${l.length ? euros(total / l.length) : "—"}</strong><span>panier moyen</span></div>
      </div>
      <h3 style="font-family:var(--serif);font-weight:500;font-size:1.4rem;color:var(--brun);margin:6px 0 10px">Par mois</h3>
      ${tableau(parMois, "Mois", nomMois)}
      <h3 style="font-family:var(--serif);font-weight:500;font-size:1.4rem;color:var(--brun);margin:22px 0 10px">Par vendredi</h3>
      ${tableau(parVendredi, "Vendredi", joliDate)}
      <p class="petit-texte" style="margin-top:10px">Les commandes annulées ne sont pas comptées.</p>`;
  }

  /* ---------- Fichier clients (toutes les commandes, regroupées par client) ---------- */
  let recherche = "";
  function listeClients() {
    const clients = new Map();
    commandes.slice().sort((a, b) => String(a.recu).localeCompare(String(b.recu))).forEach((c) => {
      const cle = (String(c.telephone || "").replace(/\D/g, "").replace(/^33/, "0")) || String(c.email || "").toLowerCase() || nomComplet(c).toLowerCase();
      const x = clients.get(cle) || { commandes: 0, total: 0, premiere: c.recu };
      // Les coordonnées les plus récentes remplacent les anciennes
      ["prenom", "nom", "email", "telephone"].forEach((k) => { if (c[k]) x[k] = c[k]; });
      if (c.mode === "Livraison" && c.adresse) { x.adresse = c.adresse; x.ville = c.ville; }
      if (c.statut !== "Annulée") { x.commandes++; x.total += c.total; }
      x.derniere = c.recu;
      clients.set(cle, x);
    });
    return [...clients.values()].sort((a, b) => String(b.derniere).localeCompare(String(a.derniere)));
  }
  function afficherClients() {
    const tous = listeClients();
    const q = recherche.trim().toLowerCase();
    const l = q ? tous.filter((c) => [c.prenom, c.nom, c.email, c.telephone, c.adresse, c.ville].join(" ").toLowerCase().includes(q)) : tous;
    const panneau = $('[data-panneau="clients"]');
    panneau.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <h2 style="margin:0">Clients (${tous.length})</h2>
        <div class="outils">
          <input type="search" id="recherche-client" placeholder="Rechercher un client…" value="${ech(recherche)}" style="font:inherit;padding:10px 12px;border:1px solid #dccdb4;border-radius:10px;background:var(--blanc);min-width:220px">
          <button type="button" class="bouton petit" id="telecharger-clients">Télécharger le fichier clients</button>
        </div>
      </div>
      ${l.length ? `<div class="tableau"><table><thead><tr><th>Client</th><th>E-mail</th><th>Téléphone</th><th>Adresse complète</th><th>Commandes</th><th>Total dépensé</th><th>Dernière commande</th></tr></thead><tbody>
        ${l.map((c) => `<tr>
          <td><strong>${ech([c.prenom, c.nom].filter(Boolean).join(" "))}</strong></td>
          <td>${c.email ? `<a href="mailto:${ech(c.email)}">${ech(c.email)}</a>` : "—"}</td>
          <td><a href="tel:${ech(String(c.telephone || "").replace(/[^\d+]/g, ""))}">${ech(c.telephone)}</a></td>
          <td>${c.adresse ? `${ech(c.adresse)}, ${ech(c.ville)}` : `<span class="petit-texte">Retrait</span>`}</td>
          <td class="n">${c.commandes}</td><td class="n">${euros(c.total)}</td><td>${ech(String(c.derniere).slice(0, 10).split("-").reverse().join("/"))}</td>
        </tr>`).join("")}</tbody></table></div>`
        : `<p class="message">${tous.length ? "Aucun client ne correspond à la recherche." : "Pas encore de client : ils apparaîtront ici dès la première commande."}</p>`}
      <p class="petit-texte" style="margin-top:10px">Le fichier téléchargé s'ouvre avec Excel ou Numbers.</p>`;
    const champ = $("#recherche-client");
    champ.addEventListener("input", () => { recherche = champ.value; afficherClients(); const c = $("#recherche-client"); c.focus(); c.setSelectionRange(c.value.length, c.value.length); });
    $("#telecharger-clients").addEventListener("click", () => telechargerClients(tous));
  }
  function telechargerClients(clients) {
    const cell = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lignes = [["Prénom", "Nom", "E-mail", "Téléphone", "Adresse", "Ville", "Nombre de commandes", "Total dépensé (€)", "Première commande", "Dernière commande"]]
      .concat(clients.map((c) => [c.prenom, c.nom, c.email, c.telephone, c.adresse, c.ville, c.commandes, c.total.toFixed(2).replace(".", ","),
        String(c.premiere).slice(0, 10), String(c.derniere).slice(0, 10)]));
    const csv = "\ufeff" + lignes.map((l) => l.map(cell).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `clients-sarah-traiteur-${aujourdHui()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- Petit message en bas de l'écran ---------- */
  function toast(texte, erreur) {
    const t = document.createElement("div"); t.className = "toast" + (erreur ? " erreur" : ""); t.textContent = texte; t.setAttribute("role", "status");
    document.body.appendChild(t); setTimeout(() => t.remove(), 4000);
  }

  /* ---------- Carte & prix : modifier les plats, les prix, les photos, fermer les commandes ---------- */
  let reglages = {}, brouillon = {}, brouillonModifie = false;
  const ORIGINE = typeof CARTE_ORIGINE !== "undefined" ? CARTE_ORIGINE : CARTE;
  const modif = (id) => ((brouillon.plats = brouillon.plats || {})[id] = brouillon.plats[id] || {});
  const marquer = () => { brouillonModifie = true; const b = $("#sauver-carte"); if (b) b.disabled = false; const i = $("#info-sauver"); if (i) i.textContent = "Modifications non enregistrées"; };
  function valeur(p, k) { const m = (brouillon.plats || {})[p.id] || {}; return m[k] !== undefined ? m[k] : p[k]; }
  function lignePlat(p, nouveau) {
    const photo = valeur(p, "photo") || `images/plats/${p.nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.jpg`;
    const m = (brouillon.plats || {})[p.id] || {}, masque = !!m.masque, change = Object.keys(m).length > 0;
    return `<div class="ed-plat ${masque ? "masque" : ""} ${change ? "ed-modifie" : ""}" data-plat="${ech(p.id)}" ${nouveau ? 'data-nouveau="1"' : ""}>
      <label class="ed-photo" style="background-image:url('${ech(encodeURI(photo))}')" title="Changer la photo">📷<input type="file" accept="image/*" data-photo="${ech(p.id)}"></label>
      <input type="text" data-champ="nom" value="${ech(valeur(p, "nom"))}" aria-label="Nom du plat">
      <input type="text" class="unite-champ" data-champ="unite" value="${ech(valeur(p, "unite") || "")}" placeholder="Taille (ex. 2 pers.)" aria-label="Taille">
      <input type="number" data-champ="prix" min="0" step="0.5" value="${valeur(p, "prix") == null ? "" : valeur(p, "prix")}" aria-label="Prix en euros">
      <div class="ed-actions">
        <label><input type="checkbox" data-masque ${masque ? "" : "checked"}> Visible</label>
        ${nouveau ? `<button type="button" class="bouton petit secondaire" data-retirer-nouveau>Supprimer</button>` : change ? `<button type="button" class="bouton petit secondaire" data-annuler-plat>Remettre</button>` : ""}
      </div>
      <input type="text" class="desc" data-champ="description" value="${ech(valeur(p, "description") || "")}" placeholder="Petite description (facultatif)" aria-label="Description">
    </div>`;
  }
  function afficherCarteAdmin() {
    const zone = $('[data-panneau="carte"]'); if (!zone) return;
    const ferme = brouillon.fermeture || {}, nouveaux = brouillon.nouveaux || [];
    zone.innerHTML = `
      <h2>Carte & prix</h2>
      <div class="bloc">
        <h3>Commandes</h3>
        <div class="ouvert-ferme">
          <span class="etat-cmd ${ferme.fermee ? "ferme" : "ouvert"}">${ferme.fermee ? "🔒 Commandes fermées" : "✅ Commandes ouvertes"}</span>
          <button type="button" class="bouton petit ${ferme.fermee ? "" : "secondaire"}" id="basculer-fermeture">${ferme.fermee ? "Rouvrir les commandes" : "Fermer les commandes"}</button>
        </div>
        <label class="petit-texte" for="message-fermeture" style="display:block;margin-top:12px">Message affiché aux clients quand c'est fermé (facultatif)</label>
        <input id="message-fermeture" class="ed-txt" type="text" value="${ech(ferme.message || "")}" placeholder="Ex. Fermé pour les vacances, réouverture le 5 janvier">
      </div>
      <p class="petit-texte" style="margin-top:14px">Change ce que tu veux, puis clique sur <strong>Enregistrer</strong>. 📷 = changer la photo · décocher « Visible » = cacher le plat (rupture). Les clients voient les changements en quelques minutes.</p>
      ${ORIGINE.map((cat) => `
        <div class="bloc ed-cat"><h3>${ech(cat.categorie)}</h3>
          ${cat.plats.map((p) => lignePlat(p, false)).join("")}
          ${nouveaux.filter((n) => n.cat === cat.ancre).map((n) => lignePlat(n, true)).join("")}
          <button type="button" class="bouton petit secondaire" data-ajouter-plat="${ech(cat.ancre)}" style="margin-top:10px">+ Ajouter un plat</button>
        </div>`).join("")}
      <div class="barre-sauver">
        <button type="button" class="bouton" id="sauver-carte" ${brouillonModifie ? "" : "disabled"}>Enregistrer</button>
        <button type="button" class="bouton secondaire" id="annuler-carte">Annuler les changements</button>
        <span class="petit-texte" id="info-sauver">${brouillonModifie ? "Modifications non enregistrées" : ""}</span>
      </div>`;
  }
  function trouverNouveau(id) { return (brouillon.nouveaux || []).find((n) => n.id === id); }
  const zoneCarte = $('[data-panneau="carte"]');
  zoneCarte.addEventListener("input", (e) => {
    const champ = e.target.dataset.champ, ligne = e.target.closest("[data-plat]");
    if (e.target.id === "message-fermeture") { (brouillon.fermeture = brouillon.fermeture || {}).message = e.target.value; marquer(); return; }
    if (!champ || !ligne) return;
    let v = e.target.value; if (champ === "prix") v = v === "" ? null : Math.max(0, Number(v));
    const nv = trouverNouveau(ligne.dataset.plat);
    if (nv) nv[champ] = v; else modif(ligne.dataset.plat)[champ] = v;
    ligne.classList.add("ed-modifie"); marquer();
  });
  zoneCarte.addEventListener("change", async (e) => {
    const ligne = e.target.closest("[data-plat]");
    if (e.target.matches("[data-masque]") && ligne) {
      const nv = trouverNouveau(ligne.dataset.plat), cible = nv || modif(ligne.dataset.plat);
      if (e.target.checked) delete cible.masque; else cible.masque = true;
      ligne.classList.toggle("masque", !e.target.checked); marquer(); return;
    }
    if (e.target.matches("[data-photo]") && e.target.files[0]) {
      const id = e.target.dataset.photo, cadre = e.target.closest(".ed-photo");
      cadre.firstChild.textContent = "⏳";
      try {
        const data = await reduirePhoto(e.target.files[0]);
        const r = await appel("photo", { nom: id, data });
        if (!r.ok) throw new Error(r.erreur);
        const nv = trouverNouveau(id); if (nv) nv.photo = r.url; else modif(id).photo = r.url;
        cadre.style.backgroundImage = `url('${r.url}')`; cadre.firstChild.textContent = "📷";
        ligne.classList.add("ed-modifie"); marquer(); toast("Photo envoyée : clique sur « Enregistrer » pour la mettre sur le site");
      } catch (err) { cadre.firstChild.textContent = "📷"; toast("La photo n'a pas pu être envoyée. Réessaie.", true); }
    }
  });
  zoneCarte.addEventListener("click", async (e) => {
    if (e.target.id === "basculer-fermeture") {
      const f = (brouillon.fermeture = brouillon.fermeture || {}); f.fermee = !f.fermee; marquer(); afficherCarteAdmin(); return;
    }
    const aj = e.target.closest("[data-ajouter-plat]");
    if (aj) { (brouillon.nouveaux = brouillon.nouveaux || []).push({ id: "n" + Date.now().toString(36), cat: aj.dataset.ajouterPlat, nom: "Nouveau plat", prix: null, unite: "", description: "" }); marquer(); afficherCarteAdmin(); return; }
    const ligne = e.target.closest("[data-plat]");
    if (e.target.matches("[data-retirer-nouveau]") && ligne) { brouillon.nouveaux = (brouillon.nouveaux || []).filter((n) => n.id !== ligne.dataset.plat); marquer(); afficherCarteAdmin(); return; }
    if (e.target.matches("[data-annuler-plat]") && ligne) { delete (brouillon.plats || {})[ligne.dataset.plat]; marquer(); afficherCarteAdmin(); return; }
    if (e.target.id === "annuler-carte") { brouillon = JSON.parse(JSON.stringify(reglages)); brouillonModifie = false; afficherCarteAdmin(); return; }
    if (e.target.id === "sauver-carte") {
      const b = e.target; b.disabled = true; b.textContent = "Enregistrement…";
      // On nettoie : un plat sans changement n'est pas gardé
      Object.keys(brouillon.plats || {}).forEach((id) => { if (!Object.keys(brouillon.plats[id]).length) delete brouillon.plats[id]; });
      (brouillon.nouveaux || []).forEach((n) => { if (n.prix == null || isNaN(n.prix)) n.prix = null; });
      try {
        const r = await appel("reglages", { reglages: brouillon });
        if (!r.ok) throw new Error(r.erreur);
        reglages = JSON.parse(JSON.stringify(brouillon)); brouillonModifie = false;
        try { localStorage.setItem("sarah-reglages", JSON.stringify({ t: Date.now(), r: reglages })); } catch (err) { /* ignoré */ }
        afficherCarteAdmin(); toast("✅ Enregistré : le site est à jour");
      } catch (err) { b.disabled = false; b.textContent = "Enregistrer"; toast("L'enregistrement n'a pas marché. Réessaie.", true); }
    }
  });
  // Photo réduite (900 px maximum) avant l'envoi, pour aller vite
  function reduirePhoto(fichier) {
    return new Promise((ok, ko) => {
      const img = new Image(), url = URL.createObjectURL(fichier);
      img.onload = () => {
        const max = 900, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL("image/jpeg", 0.82).split(",")[1]);
      };
      img.onerror = ko; img.src = url;
    });
  }
  window.addEventListener("beforeunload", (e) => { if (brouillonModifie) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- Tirage au sort du mois ---------- */
  const TIRAGE = INFOS.tirage || { montantParPoint: 50, lot: "un dessert au choix" };
  const cleClient = (c) => (String(c.telephone || "").replace(/\D/g, "").replace(/^33/, "0")) || String(c.email || "").toLowerCase() || nomComplet(c).toLowerCase();
  const moisDe = (c) => String(c.recu).slice(0, 7);
  const nomMoisLong = (k) => { const t = new Date(k + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
  let moisTirage = null, lotTirage = TIRAGE.lot, tirageEnCours = false;
  function participantsDu(mois) {
    const parClient = new Map();
    commandes.filter((c) => moisDe(c) === mois && (c.statut === "Confirmée" || c.statut === "Terminée")).forEach((c) => {
      const k = cleClient(c), x = parClient.get(k) || { nom: nomComplet(c), telephone: c.telephone, email: c.email, commandes: 0, total: 0, points: 0 };
      x.commandes++; x.total += c.total; x.points += Math.floor(c.total / TIRAGE.montantParPoint); parClient.set(k, x);
    });
    return [...parClient.values()].sort((a, b) => b.points - a.points);
  }
  function tirer(liste) {
    const total = liste.reduce((a, p) => a + p.points, 0);
    const alea = new Uint32Array(1); crypto.getRandomValues(alea);
    let n = alea[0] % total;
    for (const p of liste) { if (n < p.points) return p; n -= p.points; }
    return liste[liste.length - 1];
  }
  function afficherTirage() {
    const d = new Date(), courant = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const prec = new Date(d.getFullYear(), d.getMonth() - 1, 15), precedent = `${prec.getFullYear()}-${String(prec.getMonth() + 1).padStart(2, "0")}`;
    const moisListe = [...new Set([courant, precedent, ...commandes.map(moisDe).filter((m) => /^\d{4}-\d{2}$/.test(m))])].sort().reverse();
    if (!moisTirage) moisTirage = tirages.some((t) => t.mois === precedent) ? courant : precedent;
    const participants = participantsDu(moisTirage).filter((p) => p.points > 0);
    const sansPoint = participantsDu(moisTirage).filter((p) => p.points === 0).length;
    const enAttente = commandes.filter((c) => moisDe(c) === moisTirage && c.statut === "Nouvelle").length;
    const totalPoints = participants.reduce((a, p) => a + p.points, 0);
    const deja = tirages.find((t) => t.mois === moisTirage);
    const wa = (t) => { const n = String(t || "").replace(/[^\d+]/g, ""); return n.startsWith("0") ? "33" + n.slice(1) : n.replace("+", ""); };
    const messageGagnant = (g, lot) => `Bonjour ${String(g).split(" ")[0]} ! 🎉 Bonne nouvelle : vous avez gagné le tirage au sort Sarah Traiteur du mois de ${nomMoisLong(moisTirage).toLowerCase()} ! Vous remportez ${lot}, offert lors de votre prochaine commande. Merci pour votre fidélité !`;
    $('[data-panneau="tirage"]').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <h2 style="margin:0">Tirage au sort</h2>
        <div class="outils"><select id="mois-tirage">${moisListe.map((m) => `<option value="${m}" ${m === moisTirage ? "selected" : ""}>${nomMoisLong(m)}${m === courant ? " (en cours)" : ""}</option>`).join("")}</select></div>
      </div>
      <p class="petit-texte">1 point par tranche de ${TIRAGE.montantParPoint} € par commande · seules les commandes <strong>confirmées</strong> du mois comptent · plus un client a de points, plus il a de chances.</p>
      ${enAttente ? `<p class="remarque" style="margin-top:10px;background:#fbf0e6;border-radius:8px;padding:8px 12px">⚠️ ${enAttente} commande(s) de ce mois sont encore « Nouvelle » : confirme-les dans l'onglet Commandes pour qu'elles comptent.</p>` : ""}
      <div class="chiffres-admin" style="margin-top:14px">
        <div><strong>${participants.length}</strong><span>participant${participants.length > 1 ? "s" : ""}</span></div>
        <div><strong>${totalPoints}</strong><span>points au total</span></div>
        <div><strong>${sansPoint}</strong><span>client(s) sous ${TIRAGE.montantParPoint} €</span></div>
      </div>
      ${deja ? `
        <div class="gagnant">
          <div>Gagnant du mois de ${ech(nomMoisLong(moisTirage).toLowerCase())}</div>
          <div class="nom-gagnant">🎉 ${ech(deja.gagnant)}</div>
          <div>${ech(deja.lot)} · ${ech(deja.points)} point(s) sur ${ech(deja.totalPoints)} · tiré le ${ech(String(deja.date).slice(0, 10).split("-").reverse().join("/"))}</div>
          <div class="actions-gagnant">
            <a class="bouton" target="_blank" rel="noopener" href="https://wa.me/${ech(wa(deja.telephone))}?text=${encodeURIComponent(messageGagnant(deja.gagnant, deja.lot))}">Prévenir sur WhatsApp</a>
            <a class="bouton contour" href="tel:${ech(String(deja.telephone).replace(/[^\d+]/g, ""))}">Appeler ${ech(deja.telephone)}</a>
          </div>
        </div>` : `
        <div class="bloc" style="margin-top:18px">
          <h3>Lancer le tirage de ${ech(nomMoisLong(moisTirage).toLowerCase())}</h3>
          <label for="lot-tirage" class="petit-texte">Lot à gagner</label>
          <input id="lot-tirage" value="${ech(lotTirage)}" style="width:100%;font:inherit;padding:10px 12px;border:1px solid #dccdb4;border-radius:10px;background:var(--blanc);margin:6px 0 12px">
          ${moisTirage === courant ? `<p class="petit-texte" style="margin-bottom:10px">⚠️ Ce mois n'est pas terminé : attends le début du mois prochain pour tirer au sort.</p>` : ""}
          <button type="button" class="bouton" id="lancer-tirage" ${participants.length && !tirageEnCours ? "" : "disabled"}>🎲 Lancer le tirage au sort</button>
          <p class="petit-texte" style="margin-top:8px">Le résultat est enregistré tout de suite et ne peut pas être refait (c'est plus juste pour les clients).</p>
          <div id="zone-gagnant"></div>
        </div>`}
      <div class="bloc" style="margin-top:18px"><h3>Participants de ${ech(nomMoisLong(moisTirage).toLowerCase())}</h3>
        ${participants.length ? `<div class="tableau"><table><thead><tr><th>Client</th><th>Commandes</th><th>Total</th><th>Points</th><th>Chances</th></tr></thead><tbody>
          ${participants.map((p) => `<tr><td><strong>${ech(p.nom)}</strong><br><span class="petit-texte">${ech(p.telephone)}</span></td><td class="n">${p.commandes}</td><td class="n">${euros(p.total)}</td><td class="n">${p.points}</td><td class="n">${Math.round((p.points / totalPoints) * 100)} %</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="message">Pas encore de participant ce mois-ci.</p>`}
      </div>
      ${tirages.length ? `<div class="bloc" style="margin-top:18px"><h3>Anciens gagnants</h3><ul>${tirages.slice().sort((a, b) => b.mois.localeCompare(a.mois)).map((t) =>
        `<li><span>${ech(nomMoisLong(t.mois))} · <strong>${ech(t.gagnant)}</strong> · ${ech(t.lot)}</span><b>${ech(t.points)} pt</b></li>`).join("")}</ul></div>` : ""}`;
    $("#mois-tirage").addEventListener("change", (e) => { moisTirage = e.target.value; afficherTirage(); });
    const champLot = $("#lot-tirage"); if (champLot) champLot.addEventListener("input", () => (lotTirage = champLot.value));
    const bouton = $("#lancer-tirage");
    if (bouton) bouton.addEventListener("click", async () => {
      if (moisTirage === courant && !confirm("Le mois n'est pas terminé. Lancer quand même le tirage ?")) return;
      tirageEnCours = true; bouton.disabled = true;
      const gagnant = tirer(participants), lot = (lotTirage || TIRAGE.lot).trim();
      const zone = $("#zone-gagnant");
      // Petite animation : les noms défilent avant d'afficher le gagnant
      let i = 0; const debut = Date.now();
      await new Promise((fin) => { const tour = () => {
        zone.innerHTML = `<div class="gagnant roule"><div>Tirage en cours…</div><div class="nom-gagnant">${ech(participants[i++ % participants.length].nom)}</div></div>`;
        if (Date.now() - debut < 2600) setTimeout(tour, 60 + (Date.now() - debut) / 20); else fin(); }; tour(); });
      const tirage = { mois: moisTirage, gagnant: gagnant.nom, telephone: gagnant.telephone, email: gagnant.email, lot, points: gagnant.points, totalPoints, participants: participants.length };
      try {
        const r = await appel("tirage", { tirage });
        if (!r.ok) throw new Error(r.erreur);
        tirages.push(Object.assign({ date: aujourdHui() }, tirage));
      } catch (e) {
        tirageEnCours = false;
        zone.innerHTML = `<p class="erreur-admin" style="margin-top:12px">${e.message === "deja" ? "Ce mois a déjà été tiré au sort." : "Le tirage n'a pas pu être enregistré. Vérifie ta connexion et réessaie."}</p>`;
        bouton.disabled = false; return;
      }
      tirageEnCours = false; afficherTirage();
    });
  }

  /* ---------- Statistiques de passage ---------- */
  let periode = "jour", toutesVilles = false; // par défaut : la vue « Aujourd'hui »
  const LIB_PAGES = { accueil: "Accueil", carte: "La carte", commander: "Page commande", mentions: "Mentions légales" };
  const LIB_SOURCES = { direct: "Accès direct / lien", instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", google: "Google", tiktok: "TikTok", snapchat: "Snapchat" };
  function barres(entrees, total) {
    if (!entrees.length) return `<p class="message">Pas encore de données.</p>`;
    const max = Math.max(1, ...entrees.map((x) => x[1]));
    return `<ul class="barres">${entrees.map(([nom, n]) => `
      <li><span class="b-nom">${ech(nom)}</span><span class="b-barre"><i style="width:${(n / max) * 100}%"></i></span>
      <b>${n}</b>${total ? `<small>${Math.round((n / total) * 100)} %</small>` : ""}</li>`).join("")}</ul>`;
  }
  let jourChoisi = null; // "AAAA-MM-JJ" quand on regarde un seul jour
  function afficherVisites() {
    const jours = new Map(visites.map((v) => [v.date, v]));
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const decaler = (jourIso, n) => { const d = new Date(jourIso + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
    const derniers = (n) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - i)); return iso(d); });
    const auj = iso(new Date()), hier = decaler(auj, -1);
    const modeJour = periode === "jour";
    if (modeJour && !jourChoisi) jourChoisi = auj;
    const dates = modeJour ? [jourChoisi] : derniers(periode), donnees = dates.map((d) => jours.get(d)).filter(Boolean);
    const union = (listes) => new Set(listes.flat()).size;
    const visiteurs = union(donnees.map((j) => j.ids || []));
    const pagesVues = donnees.reduce((a, j) => a + (j.pages || 0), 0);
    const parPage = {}, sources = {}, appareils = {}, villes = {}, heures = new Array(24).fill(0), semaine = new Array(7).fill(0);
    donnees.forEach((j) => {
      Object.entries(j.parPage || {}).forEach(([p, ids]) => (parPage[p] = (parPage[p] || []).concat(ids)));
      Object.entries(j.appareils || {}).forEach(([a, ids]) => (appareils[a] = (appareils[a] || []).concat(ids)));
      Object.entries(j.villes || {}).forEach(([v, ids]) => { if (!/\([A-Z]{2}\)$/.test(v)) villes[v] = (villes[v] || []).concat(ids); });
      Object.entries(j.sources || {}).forEach(([s, n]) => (sources[s] = (sources[s] || 0) + n));
      (j.heures || []).forEach((n, h) => (heures[h] += n));
      semaine[(new Date(j.date + "T12:00:00").getDay() + 6) % 7] += (j.ids || []).length;
    });
    const vuPage = (p) => union([parPage[p] || []]);
    const debut = dates[0], fin = dates[dates.length - 1];
    const nbCommandes = actives(commandes).filter((c) => { const d = String(c.recu).slice(0, 10); return d >= debut && d <= fin; }).length;
    const totalSources = Object.values(sources).reduce((a, b) => a + b, 0);
    const maxJour = Math.max(1, ...dates.map((d) => ((jours.get(d) || {}).ids || []).length));
    const nomsJours = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
    const joliJour = (d) => { const t = new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); return t.charAt(0).toUpperCase() + t.slice(1); };
    const libelle = modeJour ? (jourChoisi === auj ? "aujourd'hui" : jourChoisi === hier ? "hier" : "ce jour") : `${periode} j`;
    const bouton = (cle, texte, actif) => `<button type="button" class="bouton petit ${actif ? "" : "secondaire"}" data-periode="${cle}">${texte}</button>`;
    $('[data-panneau="visites"]').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <h2 style="margin:0">Statistiques de passage</h2>
        <div class="outils">
          ${bouton("auj", "Aujourd'hui", modeJour && jourChoisi === auj)}${bouton("hier", "Hier", modeJour && jourChoisi === hier)}
          <input type="date" id="choix-jour" max="${auj}" value="${modeJour ? jourChoisi : ""}" title="Choisir un jour" style="font:inherit;padding:8px 10px;border:1px solid #dccdb4;border-radius:10px;background:var(--blanc)">
          ${[7, 30, 90].map((n) => bouton(n, `${n} jours`, n === periode)).join("")}
          <button type="button" class="bouton petit" id="aller-villes">📍 Villes</button>
        </div>
      </div>
      ${modeJour ? `<div class="outils" style="justify-content:center;margin:4px 0 14px">
          <button type="button" class="bouton petit secondaire" id="jour-avant" aria-label="Jour précédent">◀</button>
          <strong style="font-family:var(--serif);font-size:1.5rem;color:var(--brun);min-width:240px;text-align:center">${ech(joliJour(jourChoisi))}</strong>
          <button type="button" class="bouton petit secondaire" id="jour-apres" aria-label="Jour suivant" ${jourChoisi >= auj ? "disabled" : ""}>▶</button>
        </div>` : ""}
      <div class="chiffres-admin">
        <div><strong>${visiteurs}</strong><span>visiteurs (${libelle})</span></div>
        <div><strong>${pagesVues}</strong><span>pages vues (${libelle})</span></div>
        <div><strong>${visiteurs ? (pagesVues / visiteurs).toFixed(1).replace(".", ",") : "—"}</strong><span>pages par visiteur</span></div>
        <div><strong>${vuPage("carte")}</strong><span>ont regardé la carte</span></div>
        <div><strong>${nbCommandes}</strong><span>commandes (${libelle})</span></div>
        <div><strong>${visiteurs ? ((nbCommandes / visiteurs) * 100).toFixed(1).replace(".", ",") + " %" : "—"}</strong><span>visiteurs qui commandent</span></div>
      </div>

      ${modeJour ? `
      <div class="bloc" style="margin-top:20px">
        <h3>Heures de passage · ${ech(joliJour(jourChoisi).toLowerCase())}</h3>
        <div class="graphe">${heures.map((n, h) => `<div style="height:${(n / Math.max(1, ...heures)) * 100}%" title="${h} h – ${h + 1} h : ${n} page${n > 1 ? "s" : ""} vue${n > 1 ? "s" : ""}"></div>`).join("")}</div>
        <div class="graphe-legende"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
      </div>` : `
      <div class="bloc" style="margin-top:20px">
        <h3>Visiteurs par jour <span class="petit-texte">(clique sur une barre pour voir ce jour en détail)</span></h3>
        <div class="graphe">${dates.map((d) => { const v = ((jours.get(d) || {}).ids || []).length;
          return `<div data-jour="${d}" style="height:${(v / maxJour) * 100}%;cursor:pointer" title="${new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} : ${v} visiteur${v > 1 ? "s" : ""}"></div>`; }).join("")}</div>
        <div class="graphe-legende"><span>${new Date(dates[0] + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span><span>aujourd'hui</span></div>
      </div>`}
      ${!visiteurs ? `<p class="message" style="margin-top:14px">Aucune visite enregistrée pour ${modeJour ? "ce jour" : "cette période"}.</p>` : ""}

      <div class="blocs" style="margin-top:18px">
        <div class="bloc"><h3>Parcours des visiteurs</h3>${barres([
          ["Sont venus sur le site", visiteurs], ["Ont regardé la carte", vuPage("carte")],
          ["Sont allés sur « Commander »", vuPage("commander")], ["Ont envoyé une commande", nbCommandes]], visiteurs)}
          <p class="petit-texte" style="margin-top:8px">Montre à quelle étape les clients s'arrêtent.</p></div>
        <div class="bloc"><h3>D'où ils viennent</h3>${barres(Object.entries(sources).sort((a, b) => b[1] - a[1]).map(([s, n]) => [LIB_SOURCES[s] || s, n]), totalSources)}
          <p class="petit-texte" style="margin-top:8px">Astuce : sur Instagram, mets le lien <b>sarahtraiteur.fr/?src=instagram</b> pour qu'il soit bien reconnu.</p></div>
        <div class="bloc" id="bloc-villes"><h3>Villes des visiteurs</h3>
          ${(() => { const l = Object.entries(villes).map(([v, ids]) => [v, union([ids])]).sort((a, b) => b[1] - a[1]);
            const avecVille = l.reduce((a, x) => a + x[1], 0);
            return barres(toutesVilles ? l : l.slice(0, 8), avecVille) +
              (l.length > 8 ? `<button type="button" class="bouton petit secondaire" id="toutes-villes" style="margin-top:12px">${toutesVilles ? "Voir moins" : `Voir toutes les villes (${l.length})`}</button>` : ""); })()}
          <p class="petit-texte" style="margin-top:8px">Ville approximative, devinée grâce au réseau internet du visiteur. Sur la 4G/5G, elle peut indiquer une grande ville proche (ex. Paris) au lieu de la vraie ville.</p></div>
        <div class="bloc"><h3>Téléphone ou ordinateur</h3>${barres(Object.entries(appareils).map(([a, ids]) => [a.charAt(0).toUpperCase() + a.slice(1), union([ids])]).sort((a, b) => b[1] - a[1]), visiteurs)}</div>
        <div class="bloc"><h3>Pages les plus vues</h3>${barres(Object.keys(parPage).map((p) => [LIB_PAGES[p] || p, vuPage(p)]).sort((a, b) => b[1] - a[1]))}
          <p class="petit-texte" style="margin-top:8px">Nombre de visiteurs différents par page.</p></div>
        ${modeJour ? "" : `<div class="bloc"><h3>Jours de passage</h3>${barres(nomsJours.map((n, i) => [n, semaine[i]]))}</div>
        <div class="bloc"><h3>Heures de passage</h3>
          <div class="graphe" style="height:120px">${heures.map((n, h) => `<div style="height:${(n / Math.max(1, ...heures)) * 100}%" title="${h} h – ${h + 1} h : ${n} page${n > 1 ? "s" : ""} vue${n > 1 ? "s" : ""}"></div>`).join("")}</div>
          <div class="graphe-legende"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div></div>`}
      </div>
      <p class="petit-texte" style="margin-top:14px">Un « visiteur » = un téléphone ou un ordinateur différent. Seules les visites depuis la France sont comptées (les robots et les visites à l'étranger sont ignorés). Tes propres visites ne sont jamais comptées.</p>`;
    const montrerJour = (d) => { periode = "jour"; jourChoisi = d; afficherVisites(); };
    $("#aller-villes").addEventListener("click", () => $("#bloc-villes").scrollIntoView({ behavior: "smooth", block: "center" }));
    const bv = $("#toutes-villes"); if (bv) bv.addEventListener("click", () => { toutesVilles = !toutesVilles; afficherVisites(); $("#bloc-villes").scrollIntoView({ block: "nearest" }); });
    document.querySelectorAll("[data-periode]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.periode;
      if (k === "auj") montrerJour(auj); else if (k === "hier") montrerJour(hier); else { periode = +k; afficherVisites(); }
    }));
    $("#choix-jour").addEventListener("change", (e) => { if (e.target.value) montrerJour(e.target.value); });
    document.querySelectorAll("[data-jour]").forEach((b) => b.addEventListener("click", () => montrerJour(b.dataset.jour)));
    const av = $("#jour-avant"), ap = $("#jour-apres");
    if (av) av.addEventListener("click", () => montrerJour(decaler(jourChoisi, -1)));
    if (ap) ap.addEventListener("click", () => montrerJour(decaler(jourChoisi, 1)));
  }

  /* ---------- Données d'exemple (admin.html?demo) pour voir la page sans le Google Sheets ---------- */
  function donneesDemo(action, extra) {
    if (action === "photo") return { ok: true, url: "data:image/jpeg;base64," + extra.data };
    if (action === "maj") return { ok: true, mail: true };
    if (action !== "lister") return { ok: true };
    const v = new Date(); v.setDate(v.getDate() + ((5 - v.getDay() + 7) % 7 || 7));
    const vISO = `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
    const vTxt = v.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    const p = { t: "plat" };
    const c = (id, nomComplet, tel, mode, ville, adresse, paiement, articles, statut, paye, remarque) => ({
      prenom: nomComplet.split(" ")[1], nom: nomComplet.split(" ")[0], email: nomComplet.split(" ")[1].toLowerCase() + "." + nomComplet.split(" ")[0].toLowerCase() + "@gmail.com",
      id, recu: vISO.replace(/\d\d$/, (j) => String(+j - 3).padStart(2, "0")) + " 18:2" + id.slice(-1), vendredi: vTxt, vendrediISO: vISO,
      telephone: tel, mode, ville, adresse, paiement, remarque: remarque || "", complet: "oui", statut, paye, articles,
      total: articles.reduce((a, x) => a + x.prix * x.q, 0) });
    const commandesDemo = [
      c("CDEMO1", "Cohen Rachel", "06 11 22 33 44", "Retrait", "", "", "Virement", [
        { ...p, cat: "Plats", nom: "Poulet aux olives", accomp: "Riz jaune", q: 2, prix: 28 },
        { ...p, cat: "Salades", nom: "Carottes au cumin", q: 2, prix: 6 },
        { ...p, cat: "Salades", nom: "Méchouia", q: 1, prix: 6 },
        { ...p, cat: "Suppléments", nom: "Hallot", q: 3, prix: 3 }], "Confirmée", "Oui"),
      c("CDEMO2", "Benhamou David", "07 55 44 33 22", "Livraison", "Sarcelles", "12 rue des Lilas, 95200", "À la réception", [
        { t: "formule", nom: "Formule 6 personnes", q: 1, prix: 199, details: ["Poisson : Saumon haïmi", "Plat : Bœuf bourguignon + Couscous",
          "Salades : Navets harissa ×2, Betteraves, Méchouia ×2, Coleslaw, Salade cuite", "Croquant : Chocolat", "Inclus : 5 hallot, 1 bouteille de jus de raisin"] },
        { ...p, cat: "Desserts", nom: "Cookie géant", choix: "Noisette", q: 1, prix: 15 }], "Nouvelle", "Non", "Sonner à l'interphone 3B"),
      c("CDEMO3", "Attal Sarah", "06 98 76 54 32", "Retrait", "", "", "Virement", [
        { ...p, cat: "Poissons", nom: "Saumon à la marocaine", q: 1, prix: 18 },
        { ...p, cat: "Plats", nom: "Pkaïla", accomp: "Couscous", q: 1, prix: 28 },
        { ...p, cat: "Shana Pâtisserie", nom: "Entremets praliné chocolat", q: 1, prix: 50 }], "Nouvelle", "Non"),
    ];
    // Commandes confirmées du mois dernier, pour essayer le tirage au sort
    const pm = new Date(); pm.setDate(1); pm.setMonth(pm.getMonth() - 1);
    const pmISO = (j) => `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
    [["Cohen Rachel", "06 11 22 33 44", 132], ["Benhamou David", "07 55 44 33 22", 214], ["Attal Sarah", "06 98 76 54 32", 96], ["Cohen Rachel", "06 11 22 33 44", 64], ["Levy Nathan", "06 45 45 45 45", 38]]
      .forEach(([n, tel, total], k) => commandesDemo.push({ id: "CPM" + k, recu: pmISO(4 + k * 5) + " 19:00", vendredi: "", vendrediISO: pmISO(6 + k * 5),
        prenom: n.split(" ")[1], nom: n.split(" ")[0], email: "", telephone: tel, mode: "Retrait", ville: "", adresse: "", paiement: "Virement",
        remarque: "", complet: "oui", statut: "Confirmée", paye: "Oui", articles: [], total }));
    const srcs = ["direct", "instagram", "instagram", "instagram", "whatsapp", "google", "facebook"];
    const visitesDemo = Array.from({ length: 90 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (89 - i));
      const n = 5 + Math.round(10 * Math.abs(Math.sin(i / 3))) + (d.getDay() === 3 ? 12 : d.getDay() === 2 ? 6 : 0);
      const ids = Array.from({ length: n }, (_, k) => "v" + ((i * 7 + k) % 260));
      const sources = {}; ids.forEach((x, k) => { const s = srcs[(k + i) % srcs.length]; sources[s] = (sources[s] || 0) + 1; });
      const heures = new Array(24).fill(0); ids.forEach((x, k) => { heures[[9, 12, 13, 18, 20, 21, 21, 22, 19, 11][(k + i) % 10]] += 3; });
      return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
        pages: n * 3, ids, sources, heures,
        parPage: { accueil: ids, carte: ids.slice(0, Math.round(n * .7)), commander: ids.slice(0, Math.round(n * .25)), mentions: ids.slice(0, 1) },
        appareils: { "téléphone": ids.slice(0, Math.round(n * .8)), ordinateur: ids.slice(Math.round(n * .8)) },
        villes: ids.reduce((o, x, k) => { const v = ["Épinay-sur-Seine", "Paris", "Sarcelles", "Enghien-les-Bains", "Deuil-la-Barre", "Saint-Gratien", "Montmorency", "Gennevilliers", "Saint-Denis", "Argenteuil", "Créteil", "Tel Aviv (IL)"][(k * 5 + i) % 12]; (o[v] = o[v] || []).push(x); return o; }, {}) };
    });
    return { ok: true, commandes: commandesDemo, visites: visitesDemo };
  }

  // Onglet « Tirage au sort » caché tant que le tirage est désactivé dans donnees.js
  if (!(INFOS.tirage && INFOS.tirage.actif)) { const o = document.querySelector('[data-onglet="tirage"]'); if (o) o.hidden = true; }

  /* ---------- Démarrage ---------- */
  if (email) $("#email-admin").value = email;
  if (demo || (mdp && email)) charger(); else $("#connexion").hidden = false;
})();
