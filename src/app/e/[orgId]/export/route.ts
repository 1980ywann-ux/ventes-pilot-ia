import type { NextRequest } from "next/server";
import { clientSupabase, utilisateurConnecte } from "@/lib/supabase/serveur";
import { chargerBornes, chargerIndicateurs, lireFiltres } from "@/lib/ventes/indicateurs";

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cellule CSV (séparateur point-virgule, virgule décimale : ouverture directe dans Excel en français). */
function cellule(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const t = typeof v === "number" ? String(Math.round(v * 100) / 100).replace(".", ",") : v;
  // Une cellule qui commence par = + - @ serait interprétée comme une formule par le tableur.
  const sur = /^[=+\-@\t\r]/.test(t) && typeof v !== "number" ? `'${t}` : t;
  return /[";\r\n]/.test(sur) ? `"${sur.replaceAll('"', '""')}"` : sur;
}
const ligne = (...v: (string | number | null | undefined)[]) => v.map(cellule).join(";");

// Export CSV du rapport synthétique : mêmes filtres et mêmes calculs que le tableau de bord.
export async function GET(requete: NextRequest, { params }: RouteContext<"/e/[orgId]/export">) {
  const { orgId } = await params;
  if (!FORMAT_UUID.test(orgId) || !(await utilisateurConnecte())) return new Response("Introuvable", { status: 404 });
  const supabase = await clientSupabase();
  // Non-membre : l'entreprise est invisible (RLS), on répond comme pour un identifiant inexistant.
  const { data: org } = await supabase.from("organisations").select("id, nom").eq("id", orgId).maybeSingle();
  if (!org) return new Response("Introuvable", { status: 404 });

  const bornes = await chargerBornes(supabase, org.id);
  const p = requete.nextUrl.searchParams;
  const brut = Object.fromEntries(["periode", "du", "au", "source", "activite"].map((k) => [k, p.get(k) || undefined]));
  const filtres = lireFiltres(brut, bornes) ?? lireFiltres({}, bornes)!;
  const { courant, qualite } = await chargerIndicateurs(supabase, org.id, filtres);
  const t = courant.totaux;

  const lignes = [
    ligne("Rapport de ventes", org.nom),
    ligne("Période", filtres.debut, filtres.fin),
    ligne("Source", filtres.source ? (courant.par_source[0]?.nom ?? "") : "Toutes"),
    ligne("Activité", filtres.activite ?? "Toutes"),
    "",
    ligne("Indicateur", "Valeur"),
    ligne("Ventes brutes TTC", t.ventes_brutes_ttc),
    ligne("Remboursements TTC", t.remboursements_ttc),
    ligne("Nombre de remboursements", t.nb_remboursements),
    ligne("CA net TTC", t.ca_net_ttc),
    ligne("CA net HT", t.ca_net_ht),
    ligne("Transactions", t.nb_transactions),
    ligne("Panier moyen TTC", t.panier_moyen_ttc),
    ligne("Volume vendu", t.quantite),
    ...(qualite ? [
      ligne("Lignes comptées", qualite.comptees),
      ligne("Lignes rejetées", qualite.rejetees),
      ligne("Doublons potentiels non tranchés (comptés)", qualite.doublons_potentiels),
      ligne("Ventes présentes dans plusieurs sources (comptées une fois)", qualite.autres_sources),
    ] : []),
    "",
    ligne("Mois", "Ventes brutes TTC", "Remboursements TTC", "CA net TTC", "Transactions", "Volume"),
    ...courant.par_mois.map((m) => ligne(m.mois, m.ventes_brutes_ttc, m.remboursements_ttc, m.ca_net_ttc, m.nb_transactions, m.quantite)),
    "",
    ligne("Activité", "CA net TTC", "Volume", "Lignes"),
    ...courant.par_activite.map((a) => ligne(a.activite, a.ca_net_ttc, a.quantite, a.nb_lignes)),
    "",
    ligne("Source", "CA net TTC", "Lignes"),
    ...courant.par_source.map((s) => ligne(s.nom, s.ca_net_ttc, s.nb_lignes)),
  ];

  return new Response(`﻿${lignes.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rapport-ventes-${filtres.debut}-${filtres.fin}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
