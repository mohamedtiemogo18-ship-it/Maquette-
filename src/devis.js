import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { computeTotals, eur, renderDevis } from "./devis-render.js";

export { eur, computeTotals, renderDevis };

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
