// Association des colonnes d'un fichier aux champs normalisés (étape 3) :
// suggestion automatique d'après les en-têtes et les valeurs, reprise du
// modèle mémorisé pour la source, contrôle de complétude.
import { CHAMPS, CLES_CHAMPS, simplifier, type CleChamp } from "./champs";
import {
  detecterFormatDate, detecterSeparateurDecimal, lireDate, lireNombre,
  type FormatDate, type SeparateurDecimal,
} from "./interpretation";

/** Champ → numéro de colonne (0 = première colonne). */
export type Correspondances = Partial<Record<CleChamp, number>>;

/** Modèle mémorisé par source : les colonnes sont désignées par leur en-tête. */
export type Modele = {
  correspondances: Partial<Record<CleChamp, string>>;
  format_date: FormatDate;
  separateur_decimal: SeparateurDecimal;
};

export type Reglages = {
  correspondances: Correspondances;
  formatDate: FormatDate;
  separateurDecimal: SeparateurDecimal;
};

export type Proposition = Reglages & {
  origine: "modele" | "suggestion";
  /** Le format de date n'a pas pu être déduit des valeurs : à confirmer. */
  dateAmbigue: boolean;
  /** Colonnes du modèle absentes de ce fichier. */
  colonnesManquantes: string[];
};

const ECHANTILLON = 200;

function scoreEntete(entete: string, synonymes: string[]): number {
  const e = simplifier(entete);
  if (!e) return 0;
  let meilleur = 0;
  for (const s of synonymes) {
    if (e === s) return 30;
    if (` ${e} `.includes(` ${s} `)) meilleur = Math.max(meilleur, 10 + s.length);
  }
  return meilleur;
}

function proportion(valeurs: string[], test: (v: string) => boolean): number {
  const remplies = valeurs.filter((v) => v.trim() !== "");
  if (remplies.length === 0) return 0;
  return remplies.filter(test).length / remplies.length;
}

/** Valeurs d'exemple d'une colonne. */
export function valeursColonne(lignes: string[][], colonne: number | undefined): string[] {
  if (colonne === undefined) return [];
  return lignes.slice(0, ECHANTILLON).map((l) => l[colonne] ?? "");
}

/**
 * Suggère une correspondance pour chaque champ. Chaque colonne sert au plus
 * une fois ; les meilleures correspondances sont attribuées en premier.
 * `base` départage « Montant HT » et « Montant TTC » selon la source.
 */
export function suggererCorrespondances(entetes: string[], lignes: string[][], base: "HT" | "TTC" = "TTC"): Correspondances {
  const candidats: { cle: CleChamp; colonne: number; score: number }[] = [];
  entetes.forEach((entete, colonne) => {
    const valeurs = valeursColonne(lignes, colonne);
    for (const champ of CHAMPS) {
      let score = scoreEntete(entete, champ.synonymes);
      if (score === 0) continue;
      // Les valeurs confirment ou infirment l'en-tête.
      if (champ.cle === "date") score += proportion(valeurs, (v) => !!lireDate(v, "jj/mm/aaaa")) >= 0.8 ? 5 : -15;
      if (["montant", "quantite", "prix_unitaire", "taux_tva"].includes(champ.cle)) {
        score += proportion(valeurs, (v) => lireNombre(v, ",") != null || lireNombre(v, ".") != null) >= 0.8 ? 5 : -15;
      }
      if (champ.cle === "montant" || champ.cle === "prix_unitaire") {
        const e = simplifier(entete);
        if (e.includes(base.toLowerCase())) score += 3;
        else if (e.includes(base === "TTC" ? "ht" : "ttc")) score -= 3;
      }
      if (score > 0) candidats.push({ cle: champ.cle, colonne, score });
    }
  });

  candidats.sort((a, b) => b.score - a.score || a.colonne - b.colonne);
  const resultat: Correspondances = {};
  const prises = new Set<number>();
  for (const c of candidats) {
    if (resultat[c.cle] !== undefined || prises.has(c.colonne)) continue;
    resultat[c.cle] = c.colonne;
    prises.add(c.colonne);
  }
  return resultat;
}

/** Formats détectés d'après les colonnes date et montant choisies. */
export function detecterFormats(lignes: string[][], c: Correspondances) {
  const dates = detecterFormatDate(valeursColonne(lignes, c.date));
  const nombres = detecterSeparateurDecimal([
    ...valeursColonne(lignes, c.montant),
    ...valeursColonne(lignes, c.prix_unitaire),
  ]);
  return { formatDate: dates.format, dateAmbigue: dates.ambigu, separateurDecimal: nombres.separateur };
}

/** Retrouve dans un fichier les colonnes d'un modèle, par leur en-tête. */
export function appliquerModele(modele: Modele, entetes: string[]): { correspondances: Correspondances; manquantes: string[] } {
  const correspondances: Correspondances = {};
  const manquantes: string[] = [];
  for (const cle of CLES_CHAMPS) {
    const entete = modele.correspondances[cle];
    if (!entete) continue;
    let i = entetes.indexOf(entete);
    if (i < 0) i = entetes.findIndex((e) => simplifier(e) === simplifier(entete));
    if (i >= 0) correspondances[cle] = i;
    else manquantes.push(entete);
  }
  return { correspondances, manquantes };
}

/** Modèle à mémoriser pour la source, d'après les réglages validés. */
export function versModele(r: Reglages, entetes: string[]): Modele {
  const correspondances: Modele["correspondances"] = {};
  for (const cle of CLES_CHAMPS) {
    const i = r.correspondances[cle];
    if (i !== undefined && entetes[i] !== undefined) correspondances[cle] = entetes[i];
  }
  return { correspondances, format_date: r.formatDate, separateur_decimal: r.separateurDecimal };
}

/**
 * Proposition initiale : le modèle de la source s'il retrouve au moins les
 * champs obligatoires dans ce fichier, sinon une suggestion automatique.
 */
export function proposer(entetes: string[], lignes: string[][], base: "HT" | "TTC", modele: Modele | null): Proposition {
  if (modele) {
    const { correspondances, manquantes } = appliquerModele(modele, entetes);
    if (erreursCorrespondances(correspondances, entetes.length).length === 0) {
      return {
        origine: "modele", correspondances, colonnesManquantes: manquantes,
        formatDate: modele.format_date, separateurDecimal: modele.separateur_decimal, dateAmbigue: false,
      };
    }
  }
  const correspondances = suggererCorrespondances(entetes, lignes, base);
  return { origine: "suggestion", correspondances, colonnesManquantes: [], ...detecterFormats(lignes, correspondances) };
}

export type ErreurCorrespondance =
  | { code: "champ_requis"; cle: CleChamp }
  | { code: "colonne_reutilisee"; colonne: number }
  | { code: "colonne_inconnue"; cle: CleChamp };

export function erreursCorrespondances(c: Correspondances, nbColonnes: number): ErreurCorrespondance[] {
  const erreurs: ErreurCorrespondance[] = [];
  for (const champ of CHAMPS) {
    const i = c[champ.cle];
    if (i === undefined) {
      if (champ.requis) erreurs.push({ code: "champ_requis", cle: champ.cle });
    } else if (!Number.isInteger(i) || i < 0 || i >= nbColonnes) {
      erreurs.push({ code: "colonne_inconnue", cle: champ.cle });
    }
  }
  const vues = new Map<number, number>();
  for (const i of Object.values(c)) if (i !== undefined) vues.set(i, (vues.get(i) ?? 0) + 1);
  for (const [colonne, n] of vues) if (n > 1) erreurs.push({ code: "colonne_reutilisee", colonne });
  return erreurs;
}

/** Lit des correspondances depuis un formulaire ou une URL (champ `c_<cle>`). */
export function correspondancesDepuis(lire: (nom: string) => string | null | undefined): Correspondances | null {
  const c: Correspondances = {};
  let present = false;
  for (const cle of CLES_CHAMPS) {
    const v = lire(`c_${cle}`);
    if (v === null || v === undefined) continue;
    present = true;
    if (v === "") continue;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 0) c[cle] = n;
  }
  return present ? c : null;
}

/** Contrôle d'un modèle venant de la base (jsonb) avant usage. */
export function modeleValide(brut: unknown): Modele | null {
  if (!brut || typeof brut !== "object") return null;
  const m = brut as Record<string, unknown>;
  const corr = m.correspondances;
  if (!corr || typeof corr !== "object") return null;
  const correspondances: Modele["correspondances"] = {};
  for (const cle of CLES_CHAMPS) {
    const v = (corr as Record<string, unknown>)[cle];
    if (typeof v === "string" && v) correspondances[cle] = v;
  }
  const format_date = m.format_date as FormatDate;
  const separateur_decimal = m.separateur_decimal as SeparateurDecimal;
  if (!["jj/mm/aaaa", "mm/jj/aaaa", "aaaa-mm-jj"].includes(format_date)) return null;
  if (![",", "."].includes(separateur_decimal)) return null;
  return { correspondances, format_date, separateur_decimal };
}
