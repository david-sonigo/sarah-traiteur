/* Thème « Saveurs d’Orient » — animations (bandeau, en-tête, apparitions, lanternes) */
(function () {
  // Bandeau d'info en haut de page
  const b = document.createElement("div");
  b.className = "bandeau-info";
  b.innerHTML = '✦ Commandez avant le <strong>mercredi 20h</strong> pour vendredi · Livraison gratuite autour d\'Épinay · <a href="carte.html">Voir la carte</a>';
  document.body.insertBefore(b, document.body.firstChild);

  // En-tête plus opaque quand on descend
  const maj = () => { const e = document.querySelector(".entete"); if (e) e.classList.toggle("defile", window.scrollY > 30); };
  window.addEventListener("scroll", maj, { passive: true }); maj();

  // Petite molette « faites défiler » sur l'accueil
  const h = document.querySelector(".heros");
  if (h) { const f = document.createElement("a"); f.className = "fleche-bas"; f.href = "#comment"; f.setAttribute("aria-label", "Découvrir"); h.appendChild(f); }

  // Apparition douce des blocs au défilement
  if (!("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entrees) => {
    entrees.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("vu"); io.unobserve(en.target); } });
  }, { threshold: 0.12 });
  const observer = () => {
    document.querySelectorAll(".etape, .chiffre, .deux-col > *, .centre > h2, .plat, .formule, .categorie h2").forEach((el, i) => {
      if (el.classList.contains("revele")) return;
      el.classList.add("revele"); el.style.transitionDelay = (i % 4) * 0.08 + "s"; io.observe(el);
    });
  };
  observer();
  // La carte est construite après le chargement des réglages : on réobserve
  let attente = 0;
  new MutationObserver(() => { if (!attente) attente = requestAnimationFrame(() => { attente = 0; observer(); }); }).observe(document.body, { childList: true, subtree: true });
})();
(function(){document.querySelectorAll('.etape .num').forEach(n=>{n.innerHTML='<span>'+n.textContent+'</span>'});
const h=document.querySelector('.heros');if(!h)return;
const L=(len)=>`<svg width="56" height="${len+110}" viewBox="0 0 56 ${len+110}"><line x1="28" y1="0" x2="28" y2="${len}" stroke="#d6ad55" stroke-width="1.5"/><path d="M20 ${len} h16 l4 10 h-24z" fill="#b98a35"/><path class="lueur" d="M14 ${len+10} h28 q8 30 0 60 h-28 q-8 -30 0 -60z" fill="#ffcf73" opacity=".92"/><path d="M14 ${len+10} h28 q8 30 0 60 h-28 q-8 -30 0 -60z M28 ${len+10} v60 M10 ${len+40} h36" fill="none" stroke="#8a6424" stroke-width="2"/><path d="M16 ${len+70} h24 l-6 10 h-12z" fill="#b98a35"/><circle cx="28" cy="${len+86}" r="3" fill="#b98a35"/></svg>`;
const w=document.createElement('div');w.className='lanternes';
[[6,40],[14,110],[88,70]].forEach(([x,l])=>{const s=document.createElement('div');s.className='lanterne';s.style.left=x+'%';s.innerHTML=L(l);w.appendChild(s)});h.appendChild(w)})();
