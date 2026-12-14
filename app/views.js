const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

const eur = (n) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

const STATUTS_DEVIS = {
  brouillon: "Brouillon",
  envoye: "Envoyé",
  accepte: "Accepté",
  refuse: "Refusé",
};

function layout({ titre, user, actif = "", contenu }) {
  const nav = user
    ? `<nav>
        <a href="/" class="${actif === "dashboard" ? "actif" : ""}">Tableau de bord</a>
        <a href="/devis" class="${actif === "devis" ? "actif" : ""}">Devis</a>
        <a href="/factures" class="${actif === "factures" ? "actif" : ""}">Factures</a>
        <a href="/relances" class="${actif === "relances" ? "actif" : ""}">Relances</a>
        <span class="user">${esc(user.artisan.nom)}</span>
        <form method="post" action="/logout" class="inline"><button class="lien">Déconnexion</button></form>
      </nav>`
    : "";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)} — DevisBot</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
${nav}
<main>${contenu}</main>
</body>
</html>`;
}

export function pageLogin({ erreur = "", email = "" }) {
  return layout({
    titre: "Connexion",
    contenu: `
<div class="carte etroite">
  <h1>DevisBot</h1>
  <p class="sous">Devis et factures pour artisans — connectez-vous.</p>
  ${erreur ? `<p class="erreur">${esc(erreur)}</p>` : ""}
  <form method="post" action="/login">
    <label>Email<input type="email" name="email" value="${esc(email)}" required></label>
    <label>Mot de passe<input type="password" name="motDePasse" required></label>
    <button>Se connecter</button>
  </form>
  <p class="sous">Pas de compte ? <a href="/signup">Créer un compte</a></p>
  <p class="sous demo">Compte démo : <code>demo@devisbot.fr</code> / <code>demo1234</code></p>
</div>`,
  });
}

export function pageSignup({ erreur = "", valeurs = {} }) {
  const a = valeurs.artisan ?? {};
  return layout({
    titre: "Créer un compte",
    contenu: `
<div class="carte etroite">
  <h1>Créer votre compte</h1>
  ${erreur ? `<p class="erreur">${esc(erreur)}</p>` : ""}
  <form method="post" action="/signup">
    <label>Email professionnel<input type="email" name="email" value="${esc(valeurs.email)}" required></label>
    <label>Mot de passe (8 caractères min.)<input type="password" name="motDePasse" minlength="8" required></label>
    <fieldset>
      <legend>Votre entreprise</legend>
      <label>Nom<input name="nom" value="${esc(a.nom)}" required></label>
      <label>SIRET<input name="siret" value="${esc(a.siret)}"></label>
      <label>Adresse<input name="adresse" value="${esc(a.adresse)}"></label>
      <label>Statut TVA (ex. « franche (non assujetti) » ou « 20 % »)<input name="tva" value="${esc(a.tva)}"></label>
    </fieldset>
    <button>Créer le compte</button>
  </form>
  <p class="sous">Déjà inscrit ? <a href="/login">Se connecter</a></p>
</div>`,
  });
}

function tuile(valeur, libelle, classe = "") {
  return `<div class="tuile ${classe}"><div class="valeur">${valeur}</div><div class="libelle">${libelle}</div></div>`;
}

export function pageDashboard({ user, stats, facturesEnRetard }) {
  const lignes = facturesEnRetard
    .map(
      (f) => `<tr>
        <td><a href="/factures/${f.id}">${esc(f.numero)}</a></td>
        <td>${esc(f.clientNom)}</td>
        <td class="num">${eur(f.montant)}</td>
        <td><span class="badge rouge">${f.retard} j de retard</span></td>
      </tr>`
    )
    .join("");
  return layout({
    titre: "Tableau de bord",
    user,
    actif: "dashboard",
    contenu: `
<h1>Bonjour ${esc(user.artisan.nom)}</h1>
<div class="grille">
  ${tuile(eur(stats.caAccepte), "Devis acceptés (CA signé)")}
  ${tuile(eur(stats.enAttente), "Factures en attente de paiement")}
  ${tuile(eur(stats.enRetard), "Factures en retard", "alerte")}
  ${tuile(String(stats.devisEnvoyes), "Devis en attente de réponse")}
</div>
<section class="carte">
  <h2>Factures en retard</h2>
  ${
    facturesEnRetard.length
      ? `<table><thead><tr><th>Facture</th><th>Client</th><th class="num">Montant</th><th>Retard</th></tr></thead><tbody>${lignes}</tbody></table>`
      : `<p class="sous">Aucune facture en retard. 🎉</p>`
  }
  <p><a href="/relances">Voir les brouillons d'emails de relance →</a></p>
</section>`,
  });
}

function badgeDevis(statut) {
  const classes = { brouillon: "gris", envoye: "bleu", accepte: "vert", refuse: "rouge" };
  return `<span class="badge ${classes[statut]}">${STATUTS_DEVIS[statut]}</span>`;
}

export function pageDevis({ user, liste }) {
  const lignes = liste
    .map((d) => {
      const total = d.lignes.reduce((s, l) => s + l.quantite * l.prixUnitaire, 0);
      return `<tr>
        <td><a href="/devis/${d.id}">${esc(d.numero)}</a></td>
        <td>${esc(d.clientNom)}</td>
        <td>${d.date}</td>
        <td class="num">${eur(total)}</td>
        <td>${badgeDevis(d.statut)}</td>
        <td>
          <form method="post" action="/devis/${d.id}/statut" class="inline">
            <input type="hidden" name="statut" value="envoye"><button class="mini">Marquer envoyé</button>
          </form>
          <form method="post" action="/devis/${d.id}/statut" class="inline">
            <input type="hidden" name="statut" value="accepte"><button class="mini">Accepté</button>
          </form>
          <form method="post" action="/devis/${d.id}/statut" class="inline">
            <input type="hidden" name="statut" value="refuse"><button class="mini">Refusé</button>
          </form>
        </td>
      </tr>`;
    })
    .join("");
  return layout({
    titre: "Devis",
    user,
    actif: "devis",
    contenu: `
<div class="entete-page"><h1>Devis</h1><a class="bouton" href="/devis/nouveau">+ Nouveau devis</a></div>
<section class="carte">
  ${
    liste.length
      ? `<table><thead><tr><th>N°</th><th>Client</th><th>Date</th><th class="num">Total HT</th><th>Statut</th><th>Actions</th></tr></thead><tbody>${lignes}</tbody></table>`
      : `<p class="sous">Aucun devis pour le moment. <a href="/devis/nouveau">Créez le premier →</a></p>`
  }
</section>`,
  });
}

function ligneInputs(i, v = {}) {
  return `<div class="ligne-item">
    <input name="desc${i}" placeholder="Description de la prestation" value="${esc(v.description ?? "")}">
    <input name="qte${i}" type="number" min="0" step="any" placeholder="Qté" value="${esc(v.quantite ?? "")}">
    <input name="pu${i}" type="number" min="0" step="any" placeholder="P.U. HT (€)" value="${esc(v.prixUnitaire ?? "")}">
  </div>`;
}

export function pageNouveauDevis({ user, erreur = "" }) {
  return layout({
    titre: "Nouveau devis",
    user,
    actif: "devis",
    contenu: `
<h1>Nouveau devis</h1>
${erreur ? `<p class="erreur">${esc(erreur)}</p>` : ""}
<form method="post" action="/devis" class="carte">
  <label>Client (nom / société)<input name="clientNom" required></label>
  <label>Adresse du client<input name="clientAdresse"></label>
  <div class="deux">
    <label>Date<input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" required></label>
    <label>Validité (jours)<input type="number" name="validiteJours" value="30" min="1"></label>
  </div>
  <div class="deux">
    <label>TVA (%)<input type="number" name="tvaTaux" value="0" min="0" max="100" step="any"></label>
    <label>Mention (acompte, délai…)<input name="mention"></label>
  </div>
  <h2>Prestations</h2>
  ${[0, 1, 2, 3, 4, 5].map(ligneInputs).join("")}
  <button>Créer le devis</button>
</form>`,
  });
}

export function pageDevisDetail({ user, devis, htmlApercu }) {
  const actions = {
    brouillon: `<form method="post" action="/devis/${devis.id}/statut" class="inline">
        <input type="hidden" name="statut" value="envoye"><button>Marquer comme envoyé</button></form>`,
    envoye: `<form method="post" action="/devis/${devis.id}/statut" class="inline">
        <input type="hidden" name="statut" value="accepte"><button>Devis accepté → créer la facture</button></form>`,
  };
  const factureLiée = user ? "" : "";
  return layout({
    titre: `Devis ${devis.numero}`,
    user,
    actif: "devis",
    contenu: `
<div class="entete-page">
  <h1>Devis ${esc(devis.numero)} ${badgeDevis(devis.statut)}</h1>
  <a class="bouton secondaire" href="/devis/${devis.id}/imprime" target="_blank">Version imprimable (PDF)</a>
</div>
<section class="carte">
  <p><strong>Client :</strong> ${esc(devis.clientNom)} — ${esc(devis.clientAdresse)}</p>
  <p><strong>Date :</strong> ${devis.date} · <strong>Validité :</strong> ${devis.validiteJours} jours</p>
  ${actions[devis.statut] ?? ""}
  ${devis.statut === "accepte" ? factureLiée : ""}
</section>
<section class="carte">
  <h2>Aperçu client</h2>
  <iframe srcdoc="${esc(htmlApercu)}" title="Aperçu du devis"></iframe>
</section>`,
  });
}

export function pageFactures({ user, liste, aujourdHui }) {
  const lignes = liste
    .map((f) => {
      const retard = f.payeeLe ? 0 : Math.max(0, Math.floor((aujourdHui - new Date(f.dateEmission)) / 86_400_000) - 30);
      const badge = f.payeeLe
        ? `<span class="badge vert">Payée le ${f.payeeLe}</span>`
        : retard > 0
          ? `<span class="badge rouge">${retard} j de retard</span>`
          : `<span class="badge bleu">En attente</span>`;
      const action = f.payeeLe
        ? ""
        : `<form method="post" action="/factures/${f.id}/payer" class="inline"><button class="mini">Marquer payée</button></form>`;
      return `<tr>
        <td><a href="/factures/${f.id}">${esc(f.numero)}</a></td>
        <td>${esc(f.clientNom)}</td>
        <td>${f.dateEmission}</td>
        <td class="num">${eur(f.montant)}</td>
        <td>${badge}</td>
        <td>${action}</td>
      </tr>`;
    })
    .join("");
  return layout({
    titre: "Factures",
    user,
    actif: "factures",
    contenu: `
<div class="entete-page"><h1>Factures</h1><a class="bouton" href="/factures/nouvelle">+ Nouvelle facture</a></div>
<section class="carte">
  ${
    liste.length
      ? `<table><thead><tr><th>N°</th><th>Client</th><th>Émission</th><th class="num">Montant TTC</th><th>Statut</th><th></th></tr></thead><tbody>${lignes}</tbody></table>`
      : `<p class="sous">Aucune facture. Acceptez un devis ou créez-en une.</p>`
  }
</section>`,
  });
}

export function pageNouvelleFacture({ user, devisListe, erreur = "" }) {
  const options = devisListe
    .filter((d) => d.statut === "accepte")
    .map((d) => {
      const total = d.lignes.reduce((s, l) => s + l.quantite * l.prixUnitaire * (1 + (d.tvaTaux / 100)), 0);
      return `<option value="${d.id}">${esc(d.numero)} — ${esc(d.clientNom)} (${eur(total)} TTC)</option>`;
    })
    .join("");
  return layout({
    titre: "Nouvelle facture",
    user,
    actif: "factures",
    contenu: `
<h1>Nouvelle facture</h1>
${erreur ? `<p class="erreur">${esc(erreur)}</p>` : ""}
<form method="post" action="/factures" class="carte">
  <label>Depuis un devis accepté
    <select name="devisId"><option value="">— Aucun (facture libre) —</option>${options}</select>
  </label>
  <div class="deux">
    <label>Client (si facture libre)<input name="clientNom"></label>
    <label>Email client<input type="email" name="clientEmail"></label>
  </div>
  <label>Montant TTC (€, facture libre)<input type="number" name="montant" min="0" step="any"></label>
  <button>Créer la facture</button>
</form>`,
  });
}

export function pageFactureDetail({ user, facture, devis, retard, niveau, email }) {
  const badge = facture.payeeLe
    ? `<span class="badge vert">Payée le ${facture.payeeLe}</span>`
    : retard > 0
      ? `<span class="badge rouge">${retard} j de retard — ${niveau}</span>`
      : `<span class="badge bleu">En attente</span>`;
  return layout({
    titre: `Facture ${facture.numero}`,
    user,
    actif: "factures",
    contenu: `
<div class="entete-page">
  <h1>Facture ${esc(facture.numero)} ${badge}</h1>
  <a class="bouton secondaire" href="/factures/${facture.id}/imprime" target="_blank">Version imprimable (PDF)</a>
</div>
<section class="carte">
  <p><strong>Client :</strong> ${esc(facture.clientNom)} · ${esc(facture.clientEmail ?? "")}</p>
  <p><strong>Montant :</strong> ${eur(facture.montant)} · <strong>Émise le :</strong> ${facture.dateEmission}</p>
  ${
    facture.payeeLe
      ? ""
      : `<form method="post" action="/factures/${facture.id}/payer"><button>Marquer comme payée</button></form>`
  }
</section>
${
  facture.payeeLe || retard <= 0
    ? ""
    : `<section class="carte">
  <h2>Email de relance suggéré</h2>
  <pre>${esc(email)}</pre>
</section>`
}`,
  });
}

export function pageRelances({ user, enRetard, totalDu }) {
  const sections = enRetard
    .map(
      (f) => `<section class="carte">
  <h2>${esc(f.numero)} — ${esc(f.clientNom)} <span class="badge rouge">${f.retard} j · ${f.niveauLabel}</span></h2>
  <p class="sous">À : ${esc(f.clientEmail ?? "email manquant")} — ${eur(f.montant)}</p>
  <pre>${esc(f.email)}</pre>
</section>`
    )
    .join("");
  return layout({
    titre: "Relances",
    user,
    actif: "relances",
    contenu: `
<h1>Relances d'impayés</h1>
<p class="sous">${enRetard.length} facture(s) en retard — total : <strong>${eur(totalDu)}</strong></p>
${sections || `<p class="sous">Rien à relancer. 🎉</p>`}`,
  });
}
