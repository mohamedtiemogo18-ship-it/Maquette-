import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const eur = (n) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

function joursRetard(facture, aujourdhui = new Date()) {
  const emission = new Date(facture.dateEmission);
  const echeance = new Date(emission);
  echeance.setDate(echeance.getDate() + 30);
  return Math.floor((aujourdhui - echeance) / 86_400_000);
}

export function niveauRelance(retard) {
  if (retard <= 0) return null;
  if (retard <= 15) return "rappel_courtois";
  if (retard <= 30) return "relance_ferme";
  return "mise_en_demeure";
}

const OBJETS = {
  rappel_courtois: (n) => `Petit rappel : facture ${n} en attente de règlement`,
  relance_ferme: (n) => `Facture ${n} échue — merci de régulariser rapidement`,
  mise_en_demeure: (n) => `MISE EN DEMEURE — facture ${n} impayée`,
};

function corps(facture, retard, niveau, artisan) {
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
    `Objet : ${OBJETS[niveau](facture.numero)}`,
    "",
    `Bonjour,`,
    "",
    intro,
    "",
    `— Facture : ${facture.numero}`,
    `— Client : ${facture.client}`,
    `— Montant : ${eur(facture.montant)}`,
    `— Émise le : ${facture.dateEmission} (échue depuis ${retard} jour${retard > 1 ? "s" : ""})`,
    "",
    final,
    "",
    "Cordialement,",
    `${artisan.nom}${artisan.email ? `\n${artisan.email}` : ""}`,
  ].join("\n");
}

export function genererRelances(facturesPath, outDir = "out", artisan = { nom: "Plomberie Durand", email: "contact@plombieriedurand.fr" }) {
  const { factures } = JSON.parse(readFileSync(facturesPath, "utf8"));
  const aujourdhui = new Date();

  const enRetard = factures
    .map((f) => ({ ...f, retard: joursRetard(f, aujourdhui), niveau: niveauRelance(joursRetard(f, aujourdhui)) }))
    .filter((f) => f.niveau)
    .sort((a, b) => b.retard - a.retard);

  const totalDu = enRetard.reduce((s, f) => s + f.montant, 0);

  const sections = enRetard.map((f) => {
    const entete = {
      rappel_courtois: "### Rappel courtois (J+1 à J+15)",
      relance_ferme: "### Relance ferme (J+16 à J+30)",
      mise_en_demeure: "### Mise en demeure (au-delà de J+30)",
    }[f.niveau];
    return `${entete}

> À : ${f.email}
> Facture **${f.numero}** — ${f.client} — ${eur(f.montant)} — échue depuis **${f.retard} jours**

\`\`\`text
${corps(f, f.retard, f.niveau, artisan)}
\`\`\``;
  });

  const rapport = [
    `# Relances impayés — ${aujourdhui.toISOString().slice(0, 10)}`,
    "",
    `**${enRetard.length} facture(s) en retard** pour un total de **${eur(totalDu)}**.`,
    "",
    ...sections,
  ].join("\n\n");

  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `relances-${aujourdhui.toISOString().slice(0, 10)}.md`);
  writeFileSync(outPath, rapport);

  return { outPath, enRetard, totalDu, rapport };
}

if (process.argv[1] && process.argv[1].endsWith("relance.js")) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Usage: node src/relance.js <factures.json>");
    process.exit(1);
  }
  const { outPath, enRetard, totalDu } = genererRelances(inputPath);
  for (const f of enRetard) {
    console.log(`[${f.niveau.padEnd(16)}] ${f.numero} — ${f.client} — ${eur(f.montant)} — ${f.retard} j de retard`);
  }
  console.log(`\nTotal en attente : ${eur(totalDu)}`);
  console.log(`Brouillons d'emails écrits dans : ${outPath}`);
}
