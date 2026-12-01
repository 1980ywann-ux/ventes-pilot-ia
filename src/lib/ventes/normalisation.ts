// Normalisation et contrôle qualité des lignes (étapes 4 et 5) : chaque
// ligne du fichier devient une ligne de vente aux champs normalisés, avec
// la liste de ses anomalies. Une ligne « rejetée » n'entre dans aucun
// indicateur ; une ligne « à vérifier » y entre, avec son avertissement.
import { simplifier } from "./champs";
import { lireDate, lireHeure, lireNombre } from "./interpretation";
import type { Reglages } from "./mapping";

export type CodeAnomalie =
  // Bloquantes : la ligne est écartée des indicateurs.
  | "date_manquante"
  | "date_invalide"
  | "montant_manquant"
  | "montant_invalide"
  | "ligne_de_total"
  // Avertissements : la ligne compte, mais mérite un coup d'œil.
  | "heure_invalide"
  | "quantite_invalide"
  | "prix_invalide"
  | "tva_invalide"
  | "calcul_incoherent"
  | "signe_incoherent"
  | "montant_nul"
  | "date_future"
  | "date_ancienne";

export const ANOMALIES_BLOQUANTES: CodeAnomalie[] = [
  "date_manquante", "date_invalide", "montant_manquant", "montant_invalide", "ligne_de_total",
];

export type StatutLigne = "valide" | "averti" | "rejete";

export type LigneNormalisee = {
  numero_ligne: number;
  date_vente: string | null;
  heure: string | null;
  reference: string | null;
  activite: string | null;
  categorie: string | null;
  quantite: number;
  prix_unitaire: number | null;
  montant: number | null;
  montant_ttc: number | null;
  montant_ht: number | null;
  taux_tva: number;
  moyen_paiement: string | null;
  est_remboursement: boolean;
  statut: StatutLigne;
  anomalies: CodeAnomalie[];
};

export type Source = { base_montant: "HT" | "TTC"; taux_tva: number };

export type Resume = {
  lignes: number;
  valides: number;
  averties: number;
  rejetees: number;
  anomalies: Partial<Record<CodeAnomalie, number>>;
  debut: string | null;
  fin: string | null;
  montantTtc: number;
  remboursements: number;
};

const arrondi = (n: number) => Math.round(n * 100) / 100;
const TOLERANCE = 0.02;

function texte(valeur: string | undefined): string | null {
  const t = (valeur ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, 200) : null;
}

/** Date du jour à Paris, au format aaaa-mm-jj. */
export function aujourdhui(): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

function plusJours(iso: string, jours: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

export function normaliserLigne(
  cellules: string[], numero: number, r: Reglages, source: Source, jour = aujourdhui(),
): LigneNormalisee {
  const c = r.correspondances;
  const val = (i: number | undefined) => (i === undefined ? "" : cellules[i] ?? "");
  const anomalies: CodeAnomalie[] = [];

  if (cellules.some((v) => /^(sous total|total|totaux)( |$)/.test(simplifier(v)))) anomalies.push("ligne_de_total");

  // Date (et heure, dans la même cellule ou à part).
  const d = lireDate(val(c.date), r.formatDate);
  let date: string | null = null;
  let heure: string | null = null;
  if (d === undefined) anomalies.push("date_manquante");
  else if (d === null) anomalies.push("date_invalide");
  else {
    date = d.date;
    heure = d.heure ?? null;
    if (date > plusJours(jour, 1)) anomalies.push("date_future");
    if (date < "2000-01-01") anomalies.push("date_ancienne");
  }
  if (c.heure !== undefined) {
    const h = lireHeure(val(c.heure));
    if (h === null) anomalies.push("heure_invalide");
    else if (h) heure = h;
  }

  // Montant de la ligne, dans la base de la source.
  const m = lireNombre(val(c.montant), r.separateurDecimal);
  if (m === undefined) anomalies.push("montant_manquant");
  else if (m === null) anomalies.push("montant_invalide");
  const montant = typeof m === "number" ? arrondi(m) : null;
  if (montant === 0) anomalies.push("montant_nul");

  let quantite = 1;
  if (c.quantite !== undefined) {
    const q = lireNombre(val(c.quantite), r.separateurDecimal);
    if (q === null || q === 0) anomalies.push("quantite_invalide");
    else if (typeof q === "number") quantite = q;
  }

  let prix: number | null = null;
  if (c.prix_unitaire !== undefined) {
    const p = lireNombre(val(c.prix_unitaire), r.separateurDecimal);
    if (p === null) anomalies.push("prix_invalide");
    else if (typeof p === "number") prix = p;
  }

  let tva = source.taux_tva;
  if (c.taux_tva !== undefined) {
    const t = lireNombre(val(c.taux_tva), r.separateurDecimal);
    if (t === null) anomalies.push("tva_invalide");
    else if (typeof t === "number") {
      const enPourcent = t > 0 && t < 1 ? t * 100 : t;
      if (enPourcent < 0 || enPourcent > 30) anomalies.push("tva_invalide");
      else tva = arrondi(enPourcent);
    }
  }

  if (montant !== null && prix !== null && quantite) {
    // Remboursement saisi avec une quantité positive et un montant négatif : toléré.
    if (Math.abs(Math.abs(quantite * prix) - Math.abs(montant)) > TOLERANCE + Math.abs(montant) * 0.005) {
      anomalies.push("calcul_incoherent");
    }
  }
  if (montant !== null && montant !== 0 && quantite < 0 && montant > 0) anomalies.push("signe_incoherent");

  let ttc: number | null = null;
  let ht: number | null = null;
  if (montant !== null) {
    ttc = source.base_montant === "TTC" ? montant : arrondi(montant * (1 + tva / 100));
    ht = source.base_montant === "HT" ? montant : arrondi(montant / (1 + tva / 100));
  }

  const bloquante = anomalies.some((a) => ANOMALIES_BLOQUANTES.includes(a));
  return {
    numero_ligne: numero,
    date_vente: date,
    heure,
    reference: texte(val(c.reference)),
    activite: texte(val(c.activite)),
    categorie: texte(val(c.categorie)),
    quantite,
    prix_unitaire: prix,
    montant,
    montant_ttc: ttc,
    montant_ht: ht,
    taux_tva: tva,
    moyen_paiement: texte(val(c.moyen_paiement)),
    est_remboursement: (montant ?? 0) < 0,
    statut: bloquante ? "rejete" : anomalies.length ? "averti" : "valide",
    anomalies,
  };
}

/**
 * Normalise toutes les lignes d'un fichier. Le numéro de ligne est celui du
 * tableur (l'en-tête est la ligne 1). Les doublons sont repérés ensuite, en
 * base, sur l'ensemble des imports (fonction fusionner_ventes).
 */
export function normaliserLignes(lignes: string[][], r: Reglages, source: Source, jour = aujourdhui()): LigneNormalisee[] {
  return lignes.map((cellules, i) => normaliserLigne(cellules, i + 2, r, source, jour));
}

export function resumer(lignes: LigneNormalisee[]): Resume {
  const r: Resume = {
    lignes: lignes.length, valides: 0, averties: 0, rejetees: 0, anomalies: {},
    debut: null, fin: null, montantTtc: 0, remboursements: 0,
  };
  for (const l of lignes) {
    if (l.statut === "valide") r.valides++;
    else if (l.statut === "averti") r.averties++;
    else r.rejetees++;
    for (const a of l.anomalies) r.anomalies[a] = (r.anomalies[a] ?? 0) + 1;
    if (l.statut === "rejete" || !l.date_vente) continue;
    if (!r.debut || l.date_vente < r.debut) r.debut = l.date_vente;
    if (!r.fin || l.date_vente > r.fin) r.fin = l.date_vente;
    r.montantTtc += l.montant_ttc ?? 0;
    if (l.est_remboursement) r.remboursements++;
  }
  r.montantTtc = arrondi(r.montantTtc);
  return r;
}
