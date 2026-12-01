// Interprétation des valeurs lues dans les fichiers : nombres (virgule ou
// point décimal), dates (jj/mm, mm/jj ou ISO) et heures. Les formats sont
// détectés sur un échantillon, puis confirmés par l'utilisateur (étape 3).

export type SeparateurDecimal = "," | ".";
export const SEPARATEURS_DECIMAUX: SeparateurDecimal[] = [",", "."];

export type FormatDate = "jj/mm/aaaa" | "mm/jj/aaaa" | "aaaa-mm-jj";
export const FORMATS_DATE: FormatDate[] = ["jj/mm/aaaa", "mm/jj/aaaa", "aaaa-mm-jj"];

/** undefined : cellule vide ; null : valeur illisible. */
export type Lu<T> = T | null | undefined;

// ---------------------------------------------------------------------------
// Nombres
// ---------------------------------------------------------------------------

/**
 * Lit un montant ou une quantité : « 1 234,56 », « 1.234,56 », « 1,234.56 »,
 * « 30,00 € », « -15,00 », « (15,00) », « 15,00- », « 20 % ».
 */
export function lireNombre(brut: string, decimal: SeparateurDecimal): Lu<number> {
  let s = brut.trim();
  if (!s) return undefined;
  let negatif = false;
  s = s.replace(/[−‒–—]/g, "-");
  if (/^\(.*\)$/.test(s)) {
    negatif = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/(€|eur(os?)?|\$|%)/gi, "").replace(/[\s  ']/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("-")) {
    negatif = !negatif;
    s = s.slice(1);
  } else if (s.endsWith("-")) {
    negatif = !negatif;
    s = s.slice(0, -1);
  }
  if (!s) return null;

  const milliers = decimal === "," ? "." : ",";
  const groupes = new RegExp(`^\\d{1,3}(\\${milliers}\\d{3})+(\\${decimal}\\d+)?$`);
  if (groupes.test(s)) {
    s = s.split(milliers).join("");
  } else if (!s.includes(decimal) && s.split(milliers).length === 2 && !/\d{3}$/.test(s.split(milliers)[1])) {
    // « 12.5 » alors que la virgule est attendue (cellule numérique d'un
    // classeur, par exemple) : sans ambiguïté, c'est un séparateur décimal.
    s = s.replace(milliers, decimal);
  }
  if (decimal === ",") s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negatif ? -n : n;
}

/** Séparateur décimal le plus probable d'après des valeurs d'exemple. */
export function detecterSeparateurDecimal(valeurs: string[]): { separateur: SeparateurDecimal; certain: boolean } {
  let virgule = 0;
  let point = 0;
  for (const v of valeurs) {
    const s = v.replace(/[\s  €]/g, "");
    if (/\d,\d{1,2}$/.test(s) || /^\d{1,3}(\.\d{3})+,\d+$/.test(s)) virgule++;
    else if (/\d\.\d{1,2}$/.test(s) || /^\d{1,3}(,\d{3})+\.\d+$/.test(s)) point++;
  }
  if (virgule === 0 && point === 0) return { separateur: ",", certain: false };
  return { separateur: point > virgule ? "." : ",", certain: true };
}

// ---------------------------------------------------------------------------
// Dates et heures
// ---------------------------------------------------------------------------

export type DateLue = { date: string; heure?: string };

const MOIS: Record<string, number> = {
  janv: 1, jan: 1, janvier: 1, fevr: 2, fev: 2, fevrier: 2, feb: 2, mars: 3, mar: 3, avr: 4, avril: 4, apr: 4,
  mai: 5, may: 5, juin: 6, jun: 6, juil: 7, juillet: 7, jul: 7, aout: 8, aug: 8, sept: 9, sep: 9, septembre: 9,
  oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12,
};

const deux = (n: number) => String(n).padStart(2, "0");

function dateValide(a: number, m: number, j: number): string | null {
  if (a < 1900 || a > 2100 || m < 1 || m > 12 || j < 1) return null;
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null;
  return `${a}-${deux(m)}-${deux(j)}`;
}

function annee(texte: string): number {
  const a = Number(texte);
  return texte.length <= 2 ? 2000 + a : a;
}

/** Heure « 14:30 », « 14h30 », « 14:30:15 » ou fraction de jour Excel (0,6041…). */
export function lireHeure(brut: string): Lu<string> {
  const s = brut.trim().toLowerCase();
  if (!s) return undefined;
  const m = s.match(/^(\d{1,2})\s*[:h]\s*(\d{2})?(?::(\d{2}))?$/);
  if (m) {
    const h = Number(m[1]);
    const mn = Number(m[2] ?? 0);
    const sec = Number(m[3] ?? 0);
    if (h > 23 || mn > 59 || sec > 59) return null;
    return `${deux(h)}:${deux(mn)}:${deux(sec)}`;
  }
  if (/^0?[.,]\d+$/.test(s)) {
    const secondes = Math.round(Number(s.replace(",", ".")) * 86400);
    return `${deux(Math.floor(secondes / 3600) % 24)}:${deux(Math.floor(secondes / 60) % 60)}:${deux(secondes % 60)}`;
  }
  return null;
}

/** Numéro de série Excel (jours depuis le 30/12/1899) → date. */
function dateSerieExcel(n: number): DateLue | null {
  const jours = Math.floor(n);
  const d = new Date(Date.UTC(1899, 11, 30) + jours * 86400000);
  const date = dateValide(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  if (!date) return null;
  const fraction = n - jours;
  return fraction > 0 ? { date, heure: lireHeure(String(fraction)) ?? undefined } : { date };
}

/**
 * Lit une date selon le format confirmé : « 05/01/2026 », « 5-1-26 »,
 * « 2026-01-05T14:30 », « 05/01/2026 14:30 », « 5 janv. 2026 », 46027.
 */
export function lireDate(brut: string, format: FormatDate): Lu<DateLue> {
  const s = brut.trim();
  if (!s) return undefined;

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n > 20000 && n < 80000 ? dateSerieExcel(n) : null;
  }

  // Sépare la date d'une éventuelle heure.
  const morceaux = s.match(/^(.+?)(?:[ T]+(\d{1,2}\s*[:h]\s*\d{2}(?::\d{2})?)(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (!morceaux) return null;
  const partieDate = morceaux[1].trim();
  let heure: string | undefined;
  if (morceaux[2]) {
    const h = lireHeure(morceaux[2]);
    if (!h) return null;
    heure = h;
  }

  let date: string | null = null;
  const num = partieDate.match(/^(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})$/);
  if (num) {
    const [, p1, p2, p3] = num;
    if (p1.length === 4) date = dateValide(Number(p1), Number(p2), Number(p3));
    else if (p3.length === 4 || p3.length === 2) {
      if (format === "mm/jj/aaaa") date = dateValide(annee(p3), Number(p1), Number(p2));
      else date = dateValide(annee(p3), Number(p2), Number(p1));
    }
  } else {
    // Mois en toutes lettres : « 5 janv. 2026 », « 05-janv-26 ».
    const txt = partieDate
      .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .match(/^(\d{1,2})[\s.\-/]*([a-z]+)\.?[\s.\-/]*(\d{2}|\d{4})$/);
    if (txt && MOIS[txt[2]]) date = dateValide(annee(txt[3]), MOIS[txt[2]], Number(txt[1]));
  }
  if (!date) return null;
  return heure ? { date, heure } : { date };
}

/**
 * Format de date le plus probable : ISO si l'année vient en premier ; jour
 * en premier si une valeur dépasse 12 en première position ; mois en premier
 * si c'est en deuxième position. Sans indice, jj/mm (usage français) mais
 * « ambigu » : l'utilisateur doit confirmer.
 */
export function detecterFormatDate(valeurs: string[]): { format: FormatDate; ambigu: boolean } {
  let iso = 0;
  let jourDabord = 0;
  let moisDabord = 0;
  for (const v of valeurs) {
    const m = v.trim().match(/^(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})/);
    if (!m) continue;
    if (m[1].length === 4) iso++;
    else if (Number(m[1]) > 12) jourDabord++;
    else if (Number(m[2]) > 12) moisDabord++;
  }
  if (iso > jourDabord + moisDabord) return { format: "aaaa-mm-jj", ambigu: false };
  if (moisDabord > jourDabord) return { format: "mm/jj/aaaa", ambigu: false };
  return { format: "jj/mm/aaaa", ambigu: jourDabord === 0 };
}
