# DevisBot — prototype

Outil pour artisans : **génération de devis imprimables** + **relance automatique des impayés**.
Zéro dépendance, Node 18+. Voir la demande du marché : les artisans perdent 4-6 h/semaine en admin.

## Utilisation

```bash
npm run devis    # data/exemple-devis.json -> out/devis-*.html (imprimable en PDF via le navigateur)
npm run relance  # data/factures.json       -> out/relances-*.md (brouillons d'emails par niveau de relance)
npm run demo     # les deux
```

## Générateur de devis (`src/devis.js`)

- Entrée : un JSON (artisan, client, lignes, TVA).
- Sortie : un devis HTML au format A4, prêt à imprimer en PDF (Ctrl+P) ou à envoyer en pièce jointe.
- Calcule HT/TVA/TTC, date de validité, mentions légales (SIRET, TVA franche…).

## Relance d'impayés (`src/relance.js`)

- Lit une liste de factures (numéro, client, email, montant, date d'émission).
- Calcule les retards et les trie en 3 niveaux, avec l'email adapté à chaque niveau :
  - `rappel_courtois` — J+1 à J+15
  - `relance_ferme` — J+16 à J+30
  - `mise_en_demeure` — au-delà de J+30 (mention légale art. 1344-1 du Code civil)
- Produit un rapport Markdown avec les brouillons d'emails prêts à copier-coller.

## Étapes suivantes possibles

1. Envoi réel des emails (SMTP / API Gmail) avec suivi des statuts.
2. Signature du devis en ligne (token de confirmation + page de signature).
3. Dashboard simple : factures, relances planifiées, chiffre en attente.
4. Intégration WhatsApp : « /devis chauffe-eau 1850 » depuis le téléphone de l'artisan.
