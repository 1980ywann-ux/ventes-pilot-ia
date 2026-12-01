// Indicateurs : types, choix de la période et chargement. Les calculs sont
// faits en base (fonction indicateurs_ventes), en code déterministe.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Totaux = {
  ventes_brutes_ttc: number;
  remboursements_ttc: number;
  ca_net_ttc: number;
  ca_net_ht: number;
  nb_remboursements: number;
  quantite: number;
  nb_lignes: number;
  nb_transactions: number;
  panier_moyen_ttc: number | null;
  premiere_vente: string | null;
  derniere_vente: string | null;
};

export type Indicateurs = {
  totaux: Totaux;
  par_jour: { date: string; ca_net_ttc: number; nb_transactions: number }[];
  par_mois: { mois: string; ca_net_ttc: number; ventes_brutes_ttc: number; remboursements_ttc: number; quantite: number; nb_transactions: number }[];
  par_jour_semaine: { jour: number; ca_net_ttc: number }[];
  par_activite: { activite: string; ca_net_ttc: number; quantite: number; nb_lignes: number }[];
  par_paiement: { moyen: string; ca_net_ttc: number }[];
  par_source: { source_id: string; nom: string; ca_net_ttc: number; nb_lignes: number }[];
};

export type Qualite = {
  nb_lignes: number;
  comptees: number;
  averties: number;
  rejetees: number;
  doublons_potentiels: number;
  doublons_ecartes: number;
  autres_sources: number;
  imports: number;
};

export type Bornes = { premiere_vente: string | null; derniere_vente: string | null; activites: string[] };

export const PERIODES = {
  mois: "Dernier mois",
  trimestre: "3 derniers mois",
  annee: "12 derniers mois",
  tout: "Toute la période",
  personnalisee: "Dates choisies",
} as const;
export type CodePeriode = keyof typeof PERIODES;

export type Filtres = {
  periode: CodePeriode;
  debut: string;
  fin: string;
  source: string | null;
  activite: string | null;
};

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function decaler(iso: string, { jours = 0, mois = 0 }: { jours?: number; mois?: number }): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (mois) d.setUTCMonth(d.getUTCMonth() + mois, 1);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

const debutDuMois = (iso: string) => `${iso.slice(0, 7)}-01`;
const finDuMois = (iso: string) => decaler(decaler(debutDuMois(iso), { mois: 1 }), { jours: -1 });

export function nbJours(debut: string, fin: string): number {
  return Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86400000) + 1;
}

/**
 * Filtres demandés dans l'URL. Les périodes prédéfinies partent de la
 * dernière vente connue (pas d'aujourd'hui) : les fichiers arrivent souvent
 * avec un temps de retard. Renvoie null si les dates choisies sont invalides.
 */
export function lireFiltres(params: Record<string, string | undefined>, bornes: Bornes): Filtres | null {
  const derniere = bornes.derniere_vente ?? new Date().toISOString().slice(0, 10);
  const premiere = bornes.premiere_vente ?? derniere;
  const source = params.source && FORMAT_UUID.test(params.source) ? params.source : null;
  const activite = params.activite ? params.activite.slice(0, 200) : null;
  let periode = (params.periode ?? "") as CodePeriode;
  if (!(periode in PERIODES)) periode = params.du || params.au ? "personnalisee" : "mois";
  if (periode !== "personnalisee" && (params.du || params.au)) {
    // Dates modifiées à la main alors qu'une période prédéfinie est choisie : les dates l'emportent.
    const predefinie = lireFiltres({ periode }, bornes);
    if (predefinie && ((params.du && params.du !== predefinie.debut) || (params.au && params.au !== predefinie.fin))) {
      return lireFiltres({ ...params, periode: "personnalisee" }, bornes);
    }
  }

  let debut: string;
  let fin: string;
  switch (periode) {
    case "mois": debut = debutDuMois(derniere); fin = finDuMois(derniere); break;
    case "trimestre": debut = decaler(debutDuMois(derniere), { mois: -2 }); fin = finDuMois(derniere); break;
    case "annee": debut = decaler(debutDuMois(derniere), { mois: -11 }); fin = finDuMois(derniere); break;
    case "tout": debut = debutDuMois(premiere); fin = finDuMois(derniere); break;
    default: {
      debut = params.du || debutDuMois(premiere);
      fin = params.au || finDuMois(derniere);
      if (!DATE_ISO.test(debut) || !DATE_ISO.test(fin) || Number.isNaN(Date.parse(debut)) || Number.isNaN(Date.parse(fin)) || debut > fin) {
        return null;
      }
    }
  }
  return { periode, debut, fin, source, activite };
}

/** Période de même durée juste avant (mois précédent pour un mois civil entier). */
export function periodePrecedente(debut: string, fin: string): { debut: string; fin: string } {
  if (debut === debutDuMois(debut) && fin === finDuMois(fin)) {
    const mois = (Number(fin.slice(0, 4)) - Number(debut.slice(0, 4))) * 12 + Number(fin.slice(5, 7)) - Number(debut.slice(5, 7)) + 1;
    const d = decaler(debut, { mois: -mois });
    return { debut: d, fin: decaler(debut, { jours: -1 }) };
  }
  const n = nbJours(debut, fin);
  return { debut: decaler(debut, { jours: -n }), fin: decaler(debut, { jours: -1 }) };
}

export function parametresFiltres(f: Filtres): URLSearchParams {
  const p = new URLSearchParams({ periode: f.periode });
  if (f.periode === "personnalisee") {
    p.set("du", f.debut);
    p.set("au", f.fin);
  }
  if (f.source) p.set("source", f.source);
  if (f.activite) p.set("activite", f.activite);
  return p;
}

const enNombre = <T extends Record<string, unknown>>(o: T): T =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v])) as T;

function normaliser(brut: Indicateurs): Indicateurs {
  return {
    totaux: enNombre(brut.totaux),
    par_jour: brut.par_jour.map(enNombre),
    par_mois: brut.par_mois.map(enNombre),
    par_jour_semaine: brut.par_jour_semaine.map(enNombre),
    par_activite: brut.par_activite.map(enNombre),
    par_paiement: brut.par_paiement.map(enNombre),
    par_source: brut.par_source.map(enNombre),
  };
}

export async function chargerBornes(supabase: SupabaseClient, org: string): Promise<Bornes> {
  const { data } = await supabase.rpc("filtres_ventes", { org });
  return (data as Bornes | null) ?? { premiere_vente: null, derniere_vente: null, activites: [] };
}

export async function chargerIndicateurs(supabase: SupabaseClient, org: string, f: Filtres) {
  const avant = periodePrecedente(f.debut, f.fin);
  const appel = (debut: string, fin: string) => supabase.rpc("indicateurs_ventes", {
    org, debut, fin, source: f.source, activite: f.activite,
  });
  const [courant, precedent, qualite] = await Promise.all([
    appel(f.debut, f.fin),
    appel(avant.debut, avant.fin),
    supabase.rpc("qualite_ventes", { org, debut: f.debut, fin: f.fin }),
  ]);
  if (courant.error || !courant.data) throw new Error("indicateurs indisponibles");
  return {
    courant: normaliser(courant.data as Indicateurs),
    precedent: precedent.data ? normaliser(precedent.data as Indicateurs) : null,
    periodePrecedente: avant,
    qualite: (qualite.data as Qualite | null) ?? null,
  };
}

/** Variation en % (null si la période de comparaison est vide). */
export function variation(actuel: number | null, avant: number | null | undefined): number | null {
  if (actuel === null || avant === null || avant === undefined || avant === 0) return null;
  return Math.round(((actuel - avant) / Math.abs(avant)) * 1000) / 10;
}

export const JOURS_SEMAINE = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const MOIS_COURT = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });
const MOIS_LONG = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
export const texteMoisCourt = (aaaamm: string) => MOIS_COURT.format(new Date(`${aaaamm}-01T00:00:00Z`));
export const texteMoisLong = (aaaamm: string) => MOIS_LONG.format(new Date(`${aaaamm}-01T00:00:00Z`));
