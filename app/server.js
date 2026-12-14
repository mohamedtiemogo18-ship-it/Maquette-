import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "node:url";

import { db, verifierMotDePasse } from "./db.js";
import * as v from "./views.js";
import { renderDevis, computeTotals } from "./render-devis.js";

const RACINE = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

const NIVEAUX = {
  rappel_courtois: "rappel courtois",
  relance_ferme: "relance ferme",
  mise_en_demeure: "mise en demeure",
};

function lireCookie(req, nom) {
  const brut = req.headers.cookie ?? "";
  for (const partie of brut.split(";")) {
    const [k, ...reste] = partie.trim().split("=");
    if (k === nom) return reste.join("=");
  }
  return null;
}

function lireCorps(req) {
  return new Promise((resolve, reject) => {
    let donnees = "";
    req.on("data", (m) => {
      donnees += m;
      if (donnees.length > 1e6) reject(new Error("corps trop volumineux"));
    });
    req.on("end", () => resolve(Object.fromEntries(new URLSearchParams(donnees))));
    req.on("error", reject);
  });
}

function repondre(res, statut, corps, entetes = {}) {
  res.writeHead(statut, { "Content-Type": "text/html; charset=utf-8", ...entetes });
  res.end(corps);
}

function rediriger(res, vers, entetes = {}) {
  res.writeHead(303, { Location: vers, ...entetes });
  res.end();
}

function envoyerFichier(res, chemin, type) {
  try {
    const contenu = readFileSync(join(RACINE, chemin));
    res.writeHead(200, { "Content-Type": type });
    res.end(contenu);
  } catch {
    repondre(res, 404, "Introuvable");
  }
}

function connecter(res, token) {
  res.setHeader("Set-Cookie", `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);
}

function deconnecter(res) {
  res.setHeader("Set-Cookie", "session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
}

function retardFacture(f, aujourdhui) {
  return Math.max(0, Math.floor((aujourdhui - new Date(f.dateEmission)) / 86_400_000) - 30);
}

function niveauRelance(retard) {
  if (retard <= 0) return null;
  if (retard <= 15) return "rappel_courtois";
  if (retard <= 30) return "relance_ferme";
  return "mise_en_demeure";
}

function emailRelance(user, f, retard, niveau) {
  const intro = {
    rappel_courtois: "Sauf erreur de notre part, nous n'avons pas encore enregistré le règlement de la facture ci-dessous.",
    relance_ferme: "Malgré notre précédent rappel, la facture ci-dessous demeure impayée à ce jour.",
    mise_en_demeure:
      "En l'absence de règlement malgré nos relances, nous vous mettons en demeure de régler la somme due dans un délai de 8 jours. À défaut, le dossier sera transmis à notre huissier, conformément à l'article 1344-1 du Code civil, et des pénalités de retard seront appliquées.",
  }[niveau];
  const final = {
    rappel_courtois: "Si le paiement a déjà été effectué, ignorez ce message. Sinon, merci de procéder au règlement.",
    relance_ferme: "Merci de nous faire parvenir le règlement sous 7 jours pour éviter toute majoration.",
    mise_en_demeure: "",
  }[niveau];
  return [
    `Bonjour,`,
    "",
    intro,
    "",
    `— Facture : ${f.numero}`,
    `— Montant : ${new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(f.montant)}`,
    `— Émise le : ${f.dateEmission} (échue depuis ${retard} jour${retard > 1 ? "s" : ""})`,
    "",
    final,
    "",
    "Cordialement,",
    `${user.artisan.nom}`,
    user.artisan.email,
  ].join("\n");
}

function parseLignes(corps) {
  const lignes = [];
  for (let i = 0; i < 6; i++) {
    const description = (corps[`desc${i}`] ?? "").trim();
    const quantite = parseFloat(corps[`qte${i}`]);
    const prixUnitaire = parseFloat(corps[`pu${i}`]);
    if (description && quantite > 0 && prixUnitaire >= 0) {
      lignes.push({ description, quantite, prixUnitaire });
    }
  }
  return lignes;
}

async function traiter(req, res) {
  const { pathname } = parse(req.url, true);
  const methode = req.method;

  if (pathname === "/style.css") return envoyerFichier(res, "public/style.css", "text/css; charset=utf-8");

  const token = lireCookie(req, "session");
  const user = token ? db.userParSession(token) : null;

  if (pathname === "/logout" && methode === "POST") {
    if (token) db.fermerSession(token);
    deconnecter(res);
    return rediriger(res, "/login");
  }

  if (!user) {
    if (pathname === "/login" && methode === "GET") return repondre(res, 200, v.pageLogin({}));
    if (pathname === "/login" && methode === "POST") {
      const corps = await lireCorps(req);
      const u = db.userParEmail(corps.email ?? "");
      if (!u || !verifierMotDePasse(u, corps.motDePasse ?? "")) {
        return repondre(res, 401, v.pageLogin({ erreur: "Email ou mot de passe incorrect.", email: corps.email }));
      }
      const t = db.creerSession(u.id);
      return rediriger(res, "/", { "Set-Cookie": `session=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` });
    }
    if (pathname === "/signup" && methode === "GET") return repondre(res, 200, v.pageSignup({}));
    if (pathname === "/signup" && methode === "POST") {
      const corps = await lireCorps(req);
      if ((corps.motDePasse ?? "").length < 8) {
        return repondre(res, 400, v.pageSignup({ erreur: "Le mot de passe doit faire au moins 8 caractères.", valeurs: corps }));
      }
      const nouveau = db.insererUser({
        email: corps.email,
        motDePasse: corps.motDePasse,
        artisan: {
          nom: corps.nom,
          siret: corps.siret ?? "",
          adresse: corps.adresse ?? "",
          email: corps.email,
          tva: corps.tva ?? "",
        },
      });
      if (!nouveau) return repondre(res, 409, v.pageSignup({ erreur: "Cet email est déjà utilisé.", valeurs: corps }));
      const t = db.creerSession(nouveau.id);
      return rediriger(res, "/", { "Set-Cookie": `session=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` });
    }
    return repondre(res, 200, v.pageLogin({}));
  }

  const aujourdhui = new Date();

  if (pathname === "/" && methode === "GET") {
    const devis = db.devisDuUser(user.id);
    const factures = db.facturesDuUser(user.id);
    const stats = {
      caAccepte: devis.filter((d) => d.statut === "accepte").reduce((s, d) => s + computeTotals(d.lignes, d.tvaTaux).totalTTC, 0),
      enAttente: factures.filter((f) => !f.payeeLe && retardFacture(f, aujourdhui) <= 0).reduce((s, f) => s + f.montant, 0),
      enRetard: factures.filter((f) => !f.payeeLe && retardFacture(f, aujourdhui) > 0).reduce((s, f) => s + f.montant, 0),
      devisEnvoyes: devis.filter((d) => d.statut === "envoye").length,
    };
    const enRetard = factures
      .filter((f) => !f.payeeLe && retardFacture(f, aujourdhui) > 0)
      .map((f) => ({ ...f, retard: retardFacture(f, aujourdhui) }));
    return repondre(res, 200, v.pageDashboard({ user, stats, facturesEnRetard: enRetard }));
  }

  if (pathname === "/devis" && methode === "GET") {
    return repondre(res, 200, v.pageDevis({ user, liste: db.devisDuUser(user.id) }));
  }

  if (pathname === "/devis/nouveau" && methode === "GET") {
    return repondre(res, 200, v.pageNouveauDevis({ user }));
  }

  if (pathname === "/devis" && methode === "POST") {
    const corps = await lireCorps(req);
    const lignes = parseLignes(corps);
    if (!lignes.length) return repondre(res, 400, v.pageNouveauDevis({ user, erreur: "Ajoutez au moins une prestation (description, quantité et prix)." }));
    const d = {
      id: randomUUID(),
      userId: user.id,
      numero: db.prochainNumeroDevis(user.id),
      clientNom: corps.clientNom,
      clientAdresse: corps.clientAdresse ?? "",
      date: corps.date,
      validiteJours: parseInt(corps.validiteJours) || 30,
      tvaTaux: parseFloat(corps.tvaTaux) || 0,
      mention: corps.mention ?? "",
      statut: "brouillon",
      lignes,
    };
    db.ajouterDevis(d);
    return rediriger(res, `/devis/${d.id}`);
  }

  const mDevis = pathname.match(/^\/devis\/([0-9a-f-]+)(\/statut|\/imprime)?$/);
  if (mDevis) {
    const devis = db.devisParId(mDevis[1]);
    if (!devis || devis.userId !== user.id) return repondre(res, 404, "Devis introuvable");
    if (mDevis[2] === "/imprime") {
      return repondre(res, 200, renderDevis({
        numero: devis.numero,
        date: devis.date,
        validiteJours: devis.validiteJours,
        tvaTaux: devis.tvaTaux,
        mention: devis.mention,
        client: { nom: devis.clientNom, adresse: devis.clientAdresse },
        artisan: user.artisan,
        lignes: devis.lignes,
      }));
    }
    if (mDevis[2] === "/statut" && methode === "POST") {
      const corps = await lireCorps(req);
      if (["brouillon", "envoye", "accepte", "refuse"].includes(corps.statut)) {
        db.majDevis(devis.id, { statut: corps.statut });
      }
      return rediriger(res, `/devis/${devis.id}`);
    }
    return repondre(res, 200, v.pageDevisDetail({ user, devis, htmlApercu: renderDevis({
      numero: devis.numero,
      date: devis.date,
      validiteJours: devis.validiteJours,
      tvaTaux: devis.tvaTaux,
      mention: devis.mention,
      client: { nom: devis.clientNom, adresse: devis.clientAdresse },
      artisan: user.artisan,
      lignes: devis.lignes,
    }) }));
  }

  if (pathname === "/factures" && methode === "GET") {
    return repondre(res, 200, v.pageFactures({ user, liste: db.facturesDuUser(user.id), aujourdHui }));
  }

  if (pathname === "/factures/nouvelle" && methode === "GET") {
    return repondre(res, 200, v.pageNouvelleFacture({ user, devisListe: db.devisDuUser(user.id) }));
  }

  if (pathname === "/factures" && methode === "POST") {
    const corps = await lireCorps(req);
    let clientNom = corps.clientNom;
    let clientEmail = corps.clientEmail;
    let montant = parseFloat(corps.montant);
    let devisId = null;
    if (corps.devisId) {
      const devis = db.devisParId(corps.devisId);
      if (!devis || devis.userId !== user.id) return repondre(res, 404, "Devis introuvable");
      clientNom = devis.clientNom;
      clientEmail = clientEmail || "";
      montant = computeTotals(devis.lignes, devis.tvaTaux).totalTTC;
      devisId = devis.id;
    }
    if (!clientNom || !(montant > 0)) {
      return repondre(res, 400, v.pageNouvelleFacture({ user, devisListe: db.devisDuUser(user.id), erreur: "Renseignez un client et un montant positif (ou choisissez un devis accepté)." }));
    }
    const f = {
      id: randomUUID(),
      userId: user.id,
      numero: db.prochainNumeroFacture(user.id),
      devisId,
      clientNom,
      clientEmail,
      montant: Math.round(montant * 100) / 100,
      dateEmission: aujourdhui.toISOString().slice(0, 10),
      payeeLe: null,
    };
    db.ajouterFacture(f);
    return rediriger(res, `/factures/${f.id}`);
  }

  const mFac = pathname.match(/^\/factures\/([0-9a-f-]+)(\/payer|\/imprime)?$/);
  if (mFac) {
    const facture = db.factureParId(mFac[1]);
    if (!facture || facture.userId !== user.id) return repondre(res, 404, "Facture introuvable");
    if (mFac[2] === "/payer" && methode === "POST") {
      db.majFacture(facture.id, { payeeLe: aujourdhui.toISOString().slice(0, 10) });
      return rediriger(res, "/factures");
    }
    if (mFac[2] === "/imprime") {
      return repondre(res, 200, renderDevis({
        numero: facture.numero,
        date: facture.dateEmission,
        validiteJours: 0,
        tvaTaux: 0,
        mention: "Facture — merci de votre confiance.",
        client: { nom: facture.clientNom, adresse: "" },
        artisan: user.artisan,
        lignes: [{ description: `Prestation — facture ${facture.numero}`, quantite: 1, prixUnitaire: facture.montant }],
      }));
    }
    const retard = facture.payeeLe ? 0 : retardFacture(facture, aujourdhui);
    const niveau = niveauRelance(retard);
    const devis = facture.devisId ? db.devisParId(facture.devisId) : null;
    return repondre(res, 200, v.pageFactureDetail({
      user,
      facture,
      devis,
      retard,
      niveau: niveau ? NIVEAUX[niveau] : "",
      email: niveau ? emailRelance(user, facture, retard, niveau) : "",
    }));
  }

  if (pathname === "/relances" && methode === "GET") {
    const enRetard = db.facturesDuUser(user.id)
      .filter((f) => !f.payeeLe)
      .map((f) => ({ ...f, retard: retardFacture(f, aujourdhui) }))
      .filter((f) => f.retard > 0)
      .sort((a, b) => b.retard - a.retard)
      .map((f) => {
        const niveau = niveauRelance(f.retard);
        return { ...f, niveau, niveauLabel: NIVEAUX[niveau], email: emailRelance(user, f, f.retard, niveau) };
      });
    return repondre(res, 200, v.pageRelances({ user, enRetard, totalDu: enRetard.reduce((s, f) => s + f.montant, 0) }));
  }

  repondre(res, 404, "<h1>Page introuvable</h1><p><a href='/'>Retour au tableau de bord</a></p>");
}

const serveur = createServer((req, res) => {
  traiter(req, res).catch((e) => {
    console.error(e);
    repondre(res, 500, "<h1>Erreur interne</h1>");
  });
});

serveur.listen(PORT, () => {
  console.log(`DevisBot démarré : http://localhost:${PORT} (compte démo : demo@devisbot.fr / demo1234)`);
});
