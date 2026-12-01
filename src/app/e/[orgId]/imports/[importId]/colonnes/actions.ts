"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { correspondancesDepuis, erreursCorrespondances, versModele, type Reglages } from "@/lib/ventes/mapping";
import { chargerImport, formatsDepuis, integrerImport, lireToutesLesLignes } from "@/lib/ventes/serveur";
import { CLES_CHAMPS } from "@/lib/ventes/champs";
import { clientSupabase } from "@/lib/supabase/serveur";

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Formulaire d'association des colonnes. Deux boutons :
 * - « apercu » : recharge la page avec les choix dans l'URL (rien n'est enregistré) ;
 * - « valider » : enregistre l'association, la mémorise pour la source,
 *   puis normalise, contrôle et intègre toutes les lignes (étapes 3 à 6).
 * Les droits sont vérifiés par la base (RLS) : un lecteur ne peut rien enregistrer.
 */
export async function associerColonnes(formulaire: FormData) {
  const orgId = String(formulaire.get("organisation_id") ?? "");
  const importId = String(formulaire.get("import_id") ?? "");
  if (!FORMAT_UUID.test(orgId) || !FORMAT_UUID.test(importId)) redirect("/entreprises");
  const pageImport = `/e/${orgId}/imports/${importId}`;
  const page = `${pageImport}/colonnes`;

  const lire = (nom: string) => {
    const v = formulaire.get(nom);
    return typeof v === "string" ? v : null;
  };
  const correspondances = correspondancesDepuis(lire) ?? {};
  const formats = formatsDepuis(lire);
  const params = new URLSearchParams();
  for (const cle of CLES_CHAMPS) params.set(`c_${cle}`, correspondances[cle] === undefined ? "" : String(correspondances[cle]));
  if (formats.formatDate) params.set("format_date", formats.formatDate);
  if (formats.separateurDecimal) params.set("decimal", formats.separateurDecimal);

  if (formulaire.get("intention") !== "valider") redirect(`${page}?${params}`);

  if (!formats.formatDate || !formats.separateurDecimal) redirect(`${page}?${params}&erreur=erreur`);
  const reglages: Reglages = { correspondances, formatDate: formats.formatDate, separateurDecimal: formats.separateurDecimal };

  const supabase = await clientSupabase();
  const imp = await chargerImport(supabase, orgId, importId);
  if (!imp) redirect(`/e/${orgId}/imports`);
  if (imp.statut === "televerse") redirect(`${pageImport}?erreur=parametres_requis`);

  const tableau = await lireToutesLesLignes(supabase, imp);
  if ("erreur" in tableau) redirect(`${page}?${params}&erreur=${tableau.erreur}`);
  const [premiere] = erreursCorrespondances(correspondances, tableau.entetes.length);
  if (premiere) redirect(`${page}?${params}&erreur=${premiere.code}`);

  const { error } = await supabase.from("imports").update({
    correspondances, format_date: reglages.formatDate, separateur_decimal: reglages.separateurDecimal,
    statut: "colonnes_associees",
  }).eq("id", importId).eq("organisation_id", orgId);
  if (error) redirect(`${page}?${params}&erreur=refuse`);

  if (formulaire.get("memoriser") === "oui") {
    const modele = versModele(reglages, tableau.entetes);
    const valeurs = {
      correspondances: modele.correspondances,
      format_date: modele.format_date,
      separateur_decimal: modele.separateur_decimal,
      mis_a_jour_le: new Date().toISOString(),
    };
    // Mise à jour du modèle existant, sinon création.
    const { data: maj } = await supabase.from("modeles_colonnes").update(valeurs)
      .eq("source_id", imp.source_id).eq("organisation_id", orgId).select("source_id");
    if (!maj?.length) {
      await supabase.from("modeles_colonnes").insert({ organisation_id: orgId, source_id: imp.source_id, ...valeurs });
    }
  }

  const resultat = await integrerImport(supabase, imp, tableau.lignes, reglages);
  revalidatePath(`/e/${orgId}`, "layout");
  if (!resultat.ok) redirect(`${page}?${params}&erreur=${resultat.code}`);
  redirect(`${pageImport}?info=integre`);
}
