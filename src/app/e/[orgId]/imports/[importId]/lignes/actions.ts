"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clientSupabase } from "@/lib/supabase/serveur";

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Décision d'un administrateur sur les doublons potentiels (d'une ligne ou
 * de tout l'import). Rien n'est supprimé : la ligne est seulement écartée
 * des indicateurs, et la décision est réversible. Droits vérifiés en base.
 */
export async function deciderDoublons(formulaire: FormData) {
  const orgId = String(formulaire.get("organisation_id") ?? "");
  const importId = String(formulaire.get("import_id") ?? "");
  if (!FORMAT_UUID.test(orgId) || !FORMAT_UUID.test(importId)) redirect("/entreprises");
  const ligne = formulaire.get("ligne");
  const ecarter = formulaire.get("ecarter") === "oui";
  const retour = String(formulaire.get("retour") ?? "");
  const page = retour.startsWith(`/e/${orgId}/imports/${importId}`) ? retour : `/e/${orgId}/imports/${importId}/lignes?filtre=doublon`;

  const supabase = await clientSupabase();
  const { error } = await supabase.rpc("decider_doublons", {
    org: orgId, import: importId, ecarter, ligne: typeof ligne === "string" && /^\d+$/.test(ligne) ? Number(ligne) : null,
  });
  const separateur = page.includes("?") ? "&" : "?";
  if (error) redirect(`${page}${separateur}erreur=refuse`);
  revalidatePath(`/e/${orgId}`, "layout");
  redirect(`${page}${separateur}info=${ecarter ? "doublons_ecartes" : "doublons_gardes"}`);
}
