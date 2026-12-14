import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";

const eur = (n) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

function computeTotals(lignes, tvaTaux) {
  const totalHT = lignes.reduce((s, l) => s + l.quantite * l.prixUnitaire, 0);
  const tva = totalHT * (tvaTaux / 100);
  return { totalHT, tva, totalTTC: totalHT + tva };
}

function ligneRow(l) {
  const total = l.quantite * l.prixUnitaire;
  return `<tr>
    <td class="desc">${esc(l.description)}</td>
    <td class="num">${l.quantite}</td>
    <td class="num">${eur(l.prixUnitaire)}</td>
    <td class="num">${eur(total)}</td>
  </tr>`;
}

export function renderDevis(d) {
  const { totalHT, tva, totalTTC } = computeTotals(d.lignes, d.tvaTaux ?? 0);
  const validite = new Date(d.date);
  validite.setDate(validite.getDate() + (d.validiteJours ?? 30));

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Devis ${esc(d.numero)}</title>
<style>
  @page { size: A4; margin: 2cm; }
  body { font-family: Georgia, "Times New Roman", serif; color: #1a1a1a; max-width: 700px; margin: 2em auto; line-height: 1.5; }
  header { display: flex; justify-content: space-between; border-bottom: 3px solid #0f5132; padding-bottom: 1em; }
  .artisan { font-weight: bold; font-size: 1.15em; }
  h1 { color: #0f5132; font-size: 1.6em; margin: 1em 0 0.2em; }
  .ref { color: #666; }
  table { width: 100%; border-collapse: collapse; margin-top: 1.5em; }
  th, td { padding: 0.6em 0.4em; text-align: left; }
  th { border-bottom: 2px solid #0f5132; font-variant: small-caps; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tbody tr:nth-child(even) { background: #f4f7f5; }
  tfoot td { font-weight: bold; }
  tfoot tr.total td { border-top: 2px solid #0f5132; font-size: 1.1em; }
  .mentions { margin-top: 2em; font-size: 0.85em; color: #444; }
</style>
</head>
<body>
<header>
  <div class="artisan">${esc(d.artisan.nom)}<br>
    <small>SIRET ${esc(d.artisan.siret)}<br>${esc(d.artisan.adresse)}<br>${esc(d.artisan.email)}</small>
  </div>
  <div>
    <div>Devis n° <strong>${esc(d.numero)}</strong></div>
    <div>Date : ${d.date}</div>
    <div>Valable jusqu'au : ${validite.toISOString().slice(0, 10)}</div>
  </div>
</header>

<h1>Devis</h1>
<div class="ref">
  À l'attention de<br>
  <strong>${esc(d.client.nom)}</strong><br>
  ${esc(d.client.adresse)}
</div>

<table>
  <thead>
    <tr><th>Désignation</th><th class="num">Qté</th><th class="num">P.U. HT</th><th class="num">Total HT</th></tr>
  </thead>
  <tbody>
${d.lignes.map(ligneRow).join("\n")}
  </tbody>
  <tfoot>
    <tr><td colspan="3" class="num">Total HT</td><td class="num">${eur(totalHT)}</td></tr>
    <tr><td colspan="3" class="num">TVA (${d.tvaTaux ?? 0} % — ${esc(d.artisan.tva)})</td><td class="num">${eur(tva)}</td></tr>
    <tr class="total"><td colspan="3" class="num">Total TTC</td><td class="num">${eur(totalTTC)}</td></tr>
  </tfoot>
</table>

<p class="mentions">
  ${esc(d.mention ?? "")}<br>
  TVA ${esc(d.artisan.tva)}.
</p>
</body>
</html>`;
}

export function genererDevis(inputPath, outDir = "out") {
  const devis = JSON.parse(readFileSync(inputPath, "utf8"));
  const html = renderDevis(devis);
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `devis-${basename(inputPath, ".json")}.html`);
  writeFileSync(outPath, html);
  return { outPath, devis, html };
}

if (process.argv[1] && process.argv[1].endsWith("devis.js")) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Usage: node src/devis.js <fichier-devis.json>");
    process.exit(1);
  }
  const { outPath, devis } = genererDevis(inputPath);
  const { totalTTC } = computeTotals(devis.lignes, devis.tvaTaux ?? 0);
  console.log(`Devis ${devis.numero} généré : ${outPath} — Total TTC : ${eur(totalTTC)}`);
}
