import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Chargement } from "@/components/chargement";
import { Alerte, Bouton, Carte } from "@/components/ui";
import { message } from "@/lib/messages";
import { contexteOrganisation } from "@/lib/organisation";
import { LIBELLE_ANOMALIE, texteDate, texteEuros, texteNombre } from "@/lib/ventes/libelles";
import type { CodeAnomalie } from "@/lib/ventes/normalisation";
import { deciderDoublons } from "./actions";

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unique = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const PAR_PAGE = 100;

const FILTRES = {
  tous: "Toutes",
  rejete: "Rejetées",
  averti: "À vérifier",
  doublon: "Doublons potentiels",
  autre_source: "Présentes dans une autre source",
} as const;
type Filtre = keyof typeof FILTRES;

type Ligne = {
  id: number;
  numero_ligne: number;
  date_vente: string | null;
  heure: string | null;
  reference: string | null;
  activite: string | null;
  quantite: number;
  montant_ttc: number | null;
  statut: "valide" | "averti" | "rejete";
  anomalies: CodeAnomalie[];
  doublon_de: number | null;
  doublon_type: "potentiel" | "autre_source" | null;
  doublon_ecarte: boolean;
};

async function Contenu({ params, searchParams }: PageProps<"/e/[orgId]/imports/[importId]/lignes">) {
  const { orgId, importId } = await params;
  const recherche = await searchParams;
  const { supabase, org, role } = await contexteOrganisation(orgId);
  if (!FORMAT_UUID.test(importId)) notFound();
  const { data: imp } = await supabase.from("imports").select("id, nom_fichier, statut")
    .eq("id", importId).eq("organisation_id", org.id).maybeSingle();
  if (!imp) notFound();
  const admin = role === "admin";

  const f = unique(recherche.filtre);
  const filtre: Filtre = f && f in FILTRES ? (f as Filtre) : "tous";
  const page = Math.max(1, Number(unique(recherche.page)) || 1);
  const base = `/e/${org.id}/imports/${imp.id}/lignes`;

  let requete = supabase.from("lignes_ventes")
    .select("id, numero_ligne, date_vente, heure, reference, activite, quantite, montant_ttc, statut, anomalies, doublon_de, doublon_type, doublon_ecarte", { count: "exact" })
    .eq("import_id", imp.id).eq("organisation_id", org.id);
  if (filtre === "rejete" || filtre === "averti") requete = requete.eq("statut", filtre);
  if (filtre === "doublon") requete = requete.eq("doublon_type", "potentiel");
  if (filtre === "autre_source") requete = requete.eq("doublon_type", "autre_source");
  const { data, count } = await requete.order("numero_ligne").range((page - 1) * PAR_PAGE, page * PAR_PAGE - 1);
  const lignes = (data ?? []) as Ligne[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));

  const { count: potentiels } = await supabase.from("lignes_ventes").select("id", { count: "exact", head: true })
    .eq("import_id", imp.id).eq("organisation_id", org.id).eq("doublon_type", "potentiel").eq("doublon_ecarte", false);
  const retour = `${base}?filtre=${filtre}&page=${page}`;

  return (
    <>
      <div>
        <Link href={`/e/${org.id}/imports/${imp.id}`} className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">← {imp.nom_fichier}</Link>
        <h1 className="text-2xl font-bold">Lignes du fichier</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Les numéros de ligne sont ceux du fichier (l&apos;en-tête est la ligne 1). Aucune ligne n&apos;est jamais supprimée.
        </p>
      </div>
      <Alerte texte={message(unique(recherche.erreur))} />
      <Alerte texte={message(unique(recherche.info))} ton="info" />

      <nav className="flex flex-wrap gap-2" aria-label="Filtrer les lignes">
        {(Object.keys(FILTRES) as Filtre[]).map((k) => (
          <Link key={k} href={`${base}?filtre=${k}`} aria-current={k === filtre ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${k === filtre ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"}`}>
            {FILTRES[k]}
          </Link>
        ))}
      </nav>

      {filtre === "doublon" && (
        <Carte>
          <p className="text-sm">
            Un doublon potentiel est une ligne identique (date, heure, n° de transaction, activité, quantité, montant) à une ligne
            déjà présente dans cette source. Deux ventes identiques peuvent être réelles : elles restent comptées tant que vous ne les
            écartez pas. {potentiels ? `${potentiels} en attente de décision.` : "Aucun en attente de décision."}
          </p>
          {admin && (potentiels ?? 0) > 0 && (
            <form action={deciderDoublons} className="mt-3">
              <input type="hidden" name="organisation_id" value={org.id} />
              <input type="hidden" name="import_id" value={imp.id} />
              <input type="hidden" name="ecarter" value="oui" />
              <input type="hidden" name="retour" value={retour} />
              <Bouton type="submit">Écarter les {potentiels} doublons potentiels de ce fichier</Bouton>
            </form>
          )}
        </Carte>
      )}
      {filtre === "autre_source" && (
        <Alerte ton="info" texte="Ces ventes ont le même n° de transaction, la même date et le même montant qu'une vente d'une source plus fiable : elles n'y sont comptées qu'une fois, dans la source la plus fiable." />
      )}

      <Carte titre={`${total.toLocaleString("fr-FR")} ligne${total > 1 ? "s" : ""}`}>
        {lignes.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Aucune ligne.</p>
        ) : (
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="min-w-full border-collapse text-sm">
              <thead>
                <tr>
                  {["Ligne", "Date", "N°", "Activité", "Qté", "Montant TTC", "Contrôle", ""].map((t, i) => (
                    <th key={i} scope="col" className="whitespace-nowrap border-b border-zinc-300 px-3 py-2 text-left font-semibold dark:border-zinc-700">{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => {
                  const compte = l.statut !== "rejete" && (l.doublon_type === null || (l.doublon_type === "potentiel" && !l.doublon_ecarte));
                  return (
                    <tr key={l.id} className={`odd:bg-zinc-50 dark:odd:bg-zinc-950 ${compte ? "" : "text-zinc-500 line-through decoration-zinc-400"}`}>
                      <td className="px-3 py-1.5">{l.numero_ligne}</td>
                      <td className="whitespace-nowrap px-3 py-1.5">{texteDate(l.date_vente)}{l.heure ? ` ${l.heure.slice(0, 5)}` : ""}</td>
                      <td className="px-3 py-1.5">{l.reference ?? ""}</td>
                      <td className="max-w-56 truncate px-3 py-1.5" title={l.activite ?? ""}>{l.activite ?? ""}</td>
                      <td className="px-3 py-1.5 text-right">{texteNombre(l.quantite)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">{texteEuros(l.montant_ttc)}</td>
                      <td className="px-3 py-1.5 no-underline">
                        {l.statut === "rejete" ? "Rejetée : " : ""}
                        {l.anomalies.map((a) => LIBELLE_ANOMALIE[a] ?? a).join(" ; ")}
                        {l.doublon_type === "potentiel" && `${l.anomalies.length ? " ; " : ""}Doublon potentiel${l.doublon_ecarte ? " (écarté)" : " (compté)"}`}
                        {l.doublon_type === "autre_source" && `${l.anomalies.length ? " ; " : ""}Déjà comptée dans une source plus fiable`}
                        {l.statut === "valide" && !l.doublon_type && "OK"}
                      </td>
                      <td className="px-3 py-1.5">
                        {admin && l.doublon_type === "potentiel" && (
                          <form action={deciderDoublons}>
                            <input type="hidden" name="organisation_id" value={org.id} />
                            <input type="hidden" name="import_id" value={imp.id} />
                            <input type="hidden" name="ligne" value={l.id} />
                            <input type="hidden" name="ecarter" value={l.doublon_ecarte ? "non" : "oui"} />
                            <input type="hidden" name="retour" value={retour} />
                            <button type="submit" className="whitespace-nowrap text-sm underline">{l.doublon_ecarte ? "Recompter" : "Écarter"}</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="mt-4 flex items-center gap-4 text-sm">
            {page > 1 && <Link className="underline" href={`${base}?filtre=${filtre}&page=${page - 1}`}>← Précédentes</Link>}
            <span>Page {page} sur {pages}</span>
            {page < pages && <Link className="underline" href={`${base}?filtre=${filtre}&page=${page + 1}`}>Suivantes →</Link>}
          </div>
        )}
      </Carte>
    </>
  );
}

export default function PageLignes(props: PageProps<"/e/[orgId]/imports/[importId]/lignes">) {
  return (
    <Suspense fallback={<Chargement />}>
      <Contenu {...props} />
    </Suspense>
  );
}
