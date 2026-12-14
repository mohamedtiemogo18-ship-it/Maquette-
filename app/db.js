import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { randomUUID, scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "data");
const DB_FILE = join(DATA_DIR, "db.json");

function vide() {
  return { users: [], sessions: {}, devis: [], factures: [] };
}

function hacher(motDePasse, sel) {
  return scryptSync(motDePasse, sel, 64).toString("hex");
}

export function verifierMotDePasse(user, motDePasse) {
  const calcule = Buffer.from(hacher(motDePasse, user.salt), "hex");
  const stocke = Buffer.from(user.passHash, "hex");
  return calcule.length === stocke.length && timingSafeEqual(calcule, stocke);
}

export function creerUser({ email, motDePasse, artisan }) {
  const sel = randomBytes(16).toString("hex");
  return {
    id: randomUUID(),
    email: email.toLowerCase(),
    salt: sel,
    passHash: hacher(motDePasse, sel),
    artisan,
  };
}

let _db = null;

function charger() {
  if (_db) return _db;
  if (existsSync(DB_FILE)) {
    _db = JSON.parse(readFileSync(DB_FILE, "utf8"));
  } else {
    _db = vide();
    semer();
    sauver();
  }
  return _db;
}

function sauver() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(DB_FILE, JSON.stringify(_db, null, 2));
}

function semer() {
  const demo = creerUser({
    email: "demo@devisbot.fr",
    motDePasse: "demo1234",
    artisan: {
      nom: "Plomberie Durand",
      siret: "812 345 678 00019",
      adresse: "12 rue des Lilas, 69003 Lyon",
      email: "contact@plombieriedurand.fr",
      tva: "franche (non assujetti)",
    },
  });
  _db.users.push(demo);
  const uid = demo.id;

  _db.devis.push(
    {
      id: randomUUID(), userId: uid, numero: "DEV-2026-001",
      clientNom: "Mme Sophie Martin", clientAdresse: "5 av. Jean Jaurès, 69007 Lyon",
      date: "2026-11-20", validiteJours: 30, tvaTaux: 0,
      mention: "Acompte de 30% à la commande, solde à la réception.",
      statut: "accepte",
      lignes: [
        { description: "Remplacement chauffe-eau thermodynamique 200L", quantite: 1, prixUnitaire: 1850 },
        { description: "Main d'œuvre installation (forfait journée)", quantite: 1, prixUnitaire: 480 },
      ],
    },
    {
      id: randomUUID(), userId: uid, numero: "DEV-2026-002",
      clientNom: "SCI Les Tilleuls", clientAdresse: "8 rue du Commerce, 69002 Lyon",
      date: "2026-12-05", validiteJours: 30, tvaTaux: 0,
      mention: "Acompte de 30% à la commande, solde à la réception.",
      statut: "envoye",
      lignes: [
        { description: "Rénovation salle de bain — plomberie complète", quantite: 1, prixUnitaire: 4200 },
      ],
    },
    {
      id: randomUUID(), userId: uid, numero: "DEV-2026-003",
      clientNom: "Boulangerie Adam", clientAdresse: "3 place Bellecour, 69002 Lyon",
      date: "2026-12-12", validiteJours: 30, tvaTaux: 0,
      mention: "",
      statut: "brouillon",
      lignes: [
        { description: "Installation robinetterie professionnelle", quantite: 2, prixUnitaire: 340 },
        { description: "Main d'œuvre (demi-journée)", quantite: 1, prixUnitaire: 240 },
      ],
    }
  );

  _db.factures.push(
    {
      id: randomUUID(), userId: uid, numero: "FAC-2026-001", devisId: null,
      clientNom: "Garage Petit & Fils", clientEmail: "facturation@garage-petit.fr",
      montant: 4180, dateEmission: "2026-10-10", payeeLe: null,
    },
    {
      id: randomUUID(), userId: uid, numero: "FAC-2026-002", devisId: null,
      clientNom: "SCI Les Tilleuls", clientEmail: "gestion@lestilleuls.fr",
      montant: 2340, dateEmission: "2026-12-05", payeeLe: null,
    },
    {
      id: randomUUID(), userId: uid, numero: "FAC-2026-003", devisId: null,
      clientNom: "M. Karim Benali", clientEmail: "k.benali@example.fr",
      montant: 870.5, dateEmission: "2026-11-14", payeeLe: "2026-12-08",
    }
  );
}

export const db = {
  get data() {
    return charger();
  },

  userParEmail(email) {
    return charger().users.find((u) => u.email === email.toLowerCase());
  },

  userParId(id) {
    return charger().users.find((u) => u.id === id);
  },

  creerSession(userId) {
    const token = randomBytes(32).toString("hex");
    charger().sessions[token] = { userId, expire: Date.now() + 30 * 86_400_000 };
    sauver();
    return token;
  },

  userParSession(token) {
    const s = charger().sessions[token];
    if (!s || s.expire < Date.now()) return null;
    return this.userParId(s.userId);
  },

  fermerSession(token) {
    delete charger().sessions[token];
    sauver();
  },

  insererUser({ email, motDePasse, artisan }) {
    if (this.userParEmail(email)) return null;
    const user = creerUser({ email, motDePasse, artisan });
    charger().users.push(user);
    sauver();
    return user;
  },

  devisDuUser(userId) {
    return charger()
      .devis.filter((d) => d.userId === userId)
      .sort((a, b) => b.numero.localeCompare(a.numero));
  },

  devisParId(id) {
    return charger().devis.find((d) => d.id === id);
  },

  prochainNumeroDevis(userId) {
    const annee = new Date().getFullYear();
    const existants = charger().devis.filter((d) => d.userId === userId && d.numero.includes(String(annee)));
    return `DEV-${annee}-${String(existants.length + 1).padStart(3, "0")}`;
  },

  ajouterDevis(d) {
    charger().devis.push(d);
    sauver();
  },

  majDevis(id, champs) {
    Object.assign(this.devisParId(id), champs);
    sauver();
  },

  facturesDuUser(userId) {
    return charger()
      .factures.filter((f) => f.userId === userId)
      .sort((a, b) => b.dateEmission.localeCompare(a.dateEmission));
  },

  factureParId(id) {
    return charger().factures.find((f) => f.id === id);
  },

  prochainNumeroFacture(userId) {
    const annee = new Date().getFullYear();
    const existants = charger().factures.filter((f) => f.userId === userId && f.numero.includes(String(annee)));
    return `FAC-${annee}-${String(existants.length + 1).padStart(3, "0")}`;
  },

  ajouterFacture(f) {
    charger().factures.push(f);
    sauver();
  },

  majFacture(id, champs) {
    Object.assign(this.factureParId(id), champs);
    sauver();
  },
};
