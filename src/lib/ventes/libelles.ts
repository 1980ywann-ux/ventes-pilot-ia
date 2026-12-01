import type { FormatDate, SeparateurDecimal } from "./interpretation";
import type { CodeAnomalie } from "./normalisation";

export const LIBELLE_ANOMALIE: Record<CodeAnomalie, string> = {
  date_manquante: "Date absente",
  date_invalide: "Date illisible",
  montant_manquant: "Montant absent",
  montant_invalide: "Montant illisible",
  ligne_de_total: "Ligne de total ou de sous-total",
  heure_invalide: "Heure illisible",
  quantite_invalide: "Quantité illisible ou nulle (1 retenu)",
  prix_invalide: "Prix unitaire illisible",
  tva_invalide: "Taux de TVA illisible ou hors 0–30 % (taux de la source retenu)",
  calcul_incoherent: "Quantité × prix unitaire ≠ montant",
  signe_incoherent: "Quantité négative mais montant positif",
  montant_nul: "Montant à zéro",
  date_future: "Date dans le futur",
  date_ancienne: "Date antérieure à 2000",
};

export const LIBELLE_FORMAT_DATE: Record<FormatDate, string> = {
  "jj/mm/aaaa": "Jour/mois/année (05/01/2026 = 5 janvier)",
  "mm/jj/aaaa": "Mois/jour/année (01/05/2026 = 5 janvier)",
  "aaaa-mm-jj": "Année-mois-jour (2026-01-05)",
};

export const LIBELLE_DECIMAL: Record<SeparateurDecimal, string> = {
  ",": "Virgule (1 234,56)",
  ".": "Point (1,234.56)",
};

const EUROS = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const EUROS_ARRONDIS = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const NOMBRE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export const texteEuros = (n: number | null | undefined) => (n === null || n === undefined ? "—" : EUROS.format(Number(n)));
export const texteEurosArrondis = (n: number | null | undefined) => (n === null || n === undefined ? "—" : EUROS_ARRONDIS.format(Number(n)));
export const texteNombre = (n: number | null | undefined) => (n === null || n === undefined ? "—" : NOMBRE.format(Number(n)));

const DATE_COURTE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "UTC" });
const DATE_LONGUE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });
/** aaaa-mm-jj → jj/mm/aaaa */
export const texteDate = (iso: string | null | undefined) => (iso ? DATE_COURTE.format(new Date(`${iso}T00:00:00Z`)) : "—");
export const texteDateLongue = (iso: string | null | undefined) => (iso ? DATE_LONGUE.format(new Date(`${iso}T00:00:00Z`)) : "—");
