import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { construireApercu, type Apercu } from "@/lib/import/apercu";
import { ErreurImport } from "@/lib/import/erreurs";
import { telechargerFichier } from "@/lib/import/serveur";
import type { Encodage, Separateur } from "@/lib/import/texte";
import { modeleValide, type Correspondances, type Modele, type Reglages } from "./mapping";
import { CLES_CHAMPS } from "./champs";
import { normaliserLignes, resumer, type LigneNormalisee, type Resume } from "./normalisation";
import { FORMATS_DATE, SEPARATEURS_DECIMAUX, type FormatDate, type SeparateurDecimal } from "./interpretation";

export type ImportComplet = {
  id: string;
  organisation_id: string;
  source_id: string;
  nom_fichier: string;
  chemin_stockage: string;
  encodage: Encodage | null;
  separateur: Separateur | null;
  feuille: string | null;
  statut: "televerse" | "parametres_valides" | "colonnes_associees" | "integre";
  correspondances: Correspondances | null;
  format_date: FormatDate | null;
  separateur_decimal: SeparateurDecimal | null;
  periode_debut: string | null;
  periode_fin: string | null;
  resume: Resume | null;
  sources: { nom: string; base_montant: "HT" | "TTC"; taux_tva: number } | null;
};

export const COLONNES_IMPORT =
  "id, organisation_id, source_id, nom_fichier, chemin_stockage, encodage, separateur, feuille, statut, correspondances, format_date, separateur_decimal, periode_debut, periode_fin, resume, sources(nom, base_montant, taux_tva)";

export async function chargerImport(supabase: SupabaseClient, orgId: string, importId: string) {
  const { data } = await supabase.from("imports").select(COLONNES_IMPORT)
    .eq("id", importId).eq("organisation_id", orgId).maybeSingle();
  if (!data) return null;
  const imp = data as unknown as ImportComplet;
  if (imp.sources) imp.sources.taux_tva = Number(imp.sources.taux_tva);
  return imp;
}

export async function chargerModele(supabase: SupabaseClient, sourceId: string): Promise<Modele | null> {
  const { data } = await supabase.from("modeles_colonnes")
    .select("correspondances, format_date, separateur_decimal").eq("source_id", sourceId).maybeSingle();
  return modeleValide(data);
}

/** Lit toutes les lignes du fichier avec les paramètres de lecture validés. */
export async function lireToutesLesLignes(supabase: SupabaseClient, imp: ImportComplet): Promise<Apercu | { erreur: string }> {
  const octets = await telechargerFichier(supabase, imp.chemin_stockage);
  if (!octets) return { erreur: "erreur" };
  try {
    return await construireApercu(imp.nom_fichier, octets, {
      encodage: imp.encodage ?? undefined, separateur: imp.separateur ?? undefined, feuille: imp.feuille ?? undefined,
    }, true);
  } catch (e) {
    if (e instanceof ErreurImport) return { erreur: e.code };
    throw e;
  }
}

/** Réglages enregistrés sur l'import, s'ils sont complets. */
export function reglagesEnregistres(imp: ImportComplet): Reglages | null {
  if (!imp.correspondances || !imp.format_date || !imp.separateur_decimal) return null;
  const correspondances: Correspondances = {};
  for (const cle of CLES_CHAMPS) {
    const v = (imp.correspondances as Record<string, unknown>)[cle];
    if (typeof v === "number") correspondances[cle] = v;
  }
  return { correspondances, formatDate: imp.format_date, separateurDecimal: imp.separateur_decimal };
}

/** Réglages lus dans une URL ou un formulaire (format_date, decimal). */
export function formatsDepuis(lire: (nom: string) => string | null | undefined) {
  const f = lire("format_date");
  const d = lire("decimal");
  return {
    formatDate: FORMATS_DATE.includes(f as FormatDate) ? (f as FormatDate) : undefined,
    separateurDecimal: SEPARATEURS_DECIMAUX.includes(d as SeparateurDecimal) ? (d as SeparateurDecimal) : undefined,
  };
}

const LOT = 1000;

function versLigneBase(l: LigneNormalisee, imp: ImportComplet) {
  return {
    organisation_id: imp.organisation_id,
    import_id: imp.id,
    source_id: imp.source_id,
    numero_ligne: l.numero_ligne,
    date_vente: l.date_vente,
    heure: l.heure,
    reference: l.reference,
    activite: l.activite,
    categorie: l.categorie,
    quantite: l.quantite,
    prix_unitaire: l.prix_unitaire,
    montant: l.montant,
    montant_ttc: l.montant_ttc,
    montant_ht: l.montant_ht,
    taux_tva: l.taux_tva,
    moyen_paiement: l.moyen_paiement,
    est_remboursement: l.est_remboursement,
    statut: l.statut,
    anomalies: l.anomalies,
  };
}

/**
 * Intègre un import : normalise et contrôle toutes les lignes, les
 * enregistre, puis recalcule la fusion des sources. Tant que l'intégration
 * n'est pas terminée, l'import n'est pas « intégré » et ses lignes ne
 * comptent dans aucun indicateur. En cas d'échec, les lignes sont retirées.
 */
export async function integrerImport(
  supabase: SupabaseClient, imp: ImportComplet, lignes: string[][], reglages: Reglages,
): Promise<{ ok: true; resume: Resume } | { ok: false; code: string }> {
  if (!imp.sources) return { ok: false, code: "erreur" };
  const normalisees = normaliserLignes(lignes, reglages, imp.sources);
  const resume = resumer(normalisees);
  if (resume.valides + resume.averties === 0) return { ok: false, code: "aucune_ligne_valide" };

  const retirer = () => supabase.from("lignes_ventes").delete().eq("import_id", imp.id).eq("organisation_id", imp.organisation_id);
  const { error: e1 } = await retirer();
  if (e1) return { ok: false, code: "refuse" };

  for (let i = 0; i < normalisees.length; i += LOT) {
    const lot = normalisees.slice(i, i + LOT).map((l) => versLigneBase(l, imp));
    const { error } = await supabase.from("lignes_ventes").insert(lot);
    if (error) {
      await retirer();
      return { ok: false, code: "integration_echouee" };
    }
  }

  const { error: e2 } = await supabase.from("imports").update({
    statut: "integre",
    resume,
    periode_debut: resume.debut,
    periode_fin: resume.fin,
    integre_le: new Date().toISOString(),
  }).eq("id", imp.id).eq("organisation_id", imp.organisation_id);
  if (e2) {
    await retirer();
    return { ok: false, code: "integration_echouee" };
  }
  await supabase.rpc("fusionner_ventes", { org: imp.organisation_id });
  return { ok: true, resume };
}

/** Annule l'intégration (paramètres de lecture modifiés) et refait la fusion. */
export async function annulerIntegration(supabase: SupabaseClient, orgId: string, importId: string) {
  await supabase.from("lignes_ventes").delete().eq("import_id", importId).eq("organisation_id", orgId);
  await supabase.from("imports").update({ resume: null, periode_debut: null, periode_fin: null, integre_le: null })
    .eq("id", importId).eq("organisation_id", orgId);
  await supabase.rpc("fusionner_ventes", { org: orgId });
}
