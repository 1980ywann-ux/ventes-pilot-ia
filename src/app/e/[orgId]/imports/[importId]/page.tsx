import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Chargement } from "@/components/chargement";
import { Alerte, Bouton, Carte, Liste } from "@/components/ui";
import { construireApercu, type Apercu } from "@/lib/import/apercu";
import { ErreurImport } from "@/lib/import/erreurs";
import {
  LIBELLE_ENCODAGE, LIBELLE_SEPARATEUR, LIBELLE_STATUT, texteAvertissement, texteDateHeure, texteTaille,
} from "@/lib/import/libelles";
import { telechargerFichier } from "@/lib/import/serveur";
import { ENCODAGES, SEPARATEURS, type Encodage, type Separateur } from "@/lib/import/texte";
import { message } from "@/lib/messages";
import { contexteOrganisation } from "@/lib/organisation";
import { LIBELLE_ANOMALIE, texteDate, texteEuros } from "@/lib/ventes/libelles";
import type { Resume } from "@/lib/ventes/normalisation";
import { supprimerImport, validerParametres } from "./actions";

type Import = {
  id: string;
  nom_fichier: string;
  taille_octets: number;
  empreinte_sha256: string;
  format: "csv" | "xlsx";
  chemin_stockage: string;
  encodage: Encodage | null;
  separateur: Separateur | null;
  feuille: string | null;
  statut: keyof typeof LIBELLE_STATUT;
  importe_le: string;
  source_id: string;
  periode_debut: string | null;
  periode_fin: string | null;
  resume: Resume | null;
  sources: { nom: string; base_montant: string } | null;
};

type Chevauchement = { id: string; nom_fichier: string; periode_debut: string; periode_fin: string };

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unique = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Contenu({ params, searchParams }: PageProps<"/e/[orgId]/imports/[importId]">) {
  const { orgId, importId } = await params;
  const recherche = await searchParams;
  const { supabase, org, role } = await contexteOrganisation(orgId);
  if (!FORMAT_UUID.test(importId)) notFound();

  const { data } = await supabase
    .from("imports")
    .select("id, nom_fichier, taille_octets, empreinte_sha256, format, chemin_stockage, encodage, separateur, feuille, statut, importe_le, source_id, periode_debut, periode_fin, resume, sources(nom, base_montant)")
    .eq("id", importId).eq("organisation_id", org.id).maybeSingle();
  if (!data) notFound();
  const imp = data as unknown as Import;
  const admin = role === "admin";

  // Paramètres demandés dans l'URL (essai), sinon ceux enregistrés.
  const enc = unique(recherche.encodage);
  const sep = unique(recherche.separateur);
  const options = {
    encodage: ENCODAGES.includes(enc as Encodage) ? (enc as Encodage) : imp.encodage ?? undefined,
    separateur: SEPARATEURS.includes(sep as Separateur) ? (sep as Separateur) : imp.separateur ?? undefined,
    feuille: unique(recherche.feuille) ?? imp.feuille ?? undefined,
  };

  // Rapport d'intégration : doublons retirés par la fusion, imports de la même source qui se chevauchent (H18).
  let potentiels = 0;
  let autreSource = 0;
  let chevauchements: Chevauchement[] = [];
  if (imp.statut === "integre" && imp.periode_debut && imp.periode_fin) {
    const compter = (type: string) => supabase.from("lignes_ventes").select("id", { count: "exact", head: true })
      .eq("import_id", imp.id).eq("organisation_id", org.id).eq("doublon_type", type);
    const [{ count: p }, { count: a }, { data: autres }] = await Promise.all([
      compter("potentiel"),
      compter("autre_source"),
      supabase.from("imports").select("id, nom_fichier, periode_debut, periode_fin")
        .eq("organisation_id", org.id).eq("source_id", imp.source_id).eq("statut", "integre").neq("id", imp.id)
        .lte("periode_debut", imp.periode_fin).gte("periode_fin", imp.periode_debut),
    ]);
    potentiels = p ?? 0;
    autreSource = a ?? 0;
    chevauchements = (autres ?? []) as Chevauchement[];
  }
  const pageColonnes = `/e/${org.id}/imports/${imp.id}/colonnes`;
  const lien = "rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900";

  const octets = await telechargerFichier(supabase, imp.chemin_stockage);
  let apercu: Apercu | null = null;
  let erreurLecture: string | null = octets ? null : "erreur";
  if (octets) {
    try {
      apercu = await construireApercu(imp.nom_fichier, octets, options);
    } catch (e) {
      if (!(e instanceof ErreurImport)) throw e;
      erreurLecture = e.code;
    }
  }

  return (
    <>
      <div>
        <Link href={`/e/${org.id}/imports`} className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">← Imports</Link>
        <h1 className="break-all text-2xl font-bold">{imp.nom_fichier}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {imp.sources?.nom} (montants {imp.sources?.base_montant}) · {texteTaille(imp.taille_octets)} · déposé le{" "}
          {texteDateHeure(imp.importe_le)} · {LIBELLE_STATUT[imp.statut]}
        </p>
        <p className="font-mono text-xs text-zinc-500" title="Empreinte SHA-256 du fichier d'origine">
          Empreinte {imp.empreinte_sha256.slice(0, 16)}…
        </p>
      </div>
      <Alerte texte={message(unique(recherche.erreur))} />
      <Alerte texte={message(unique(recherche.info))} ton="info" />
      <Alerte texte={erreurLecture ? message(erreurLecture) : null} />

      {(imp.statut === "parametres_valides" || imp.statut === "colonnes_associees") && (
        <Carte titre="Étape suivante">
          <p className="mb-3 text-sm">Indiquez quelle colonne contient la date, le montant, l&apos;activité… Les lignes seront ensuite contrôlées et intégrées.</p>
          <Link href={pageColonnes} className={lien}>Associer les colonnes</Link>
        </Carte>
      )}

      {imp.statut === "integre" && imp.resume && (
        <Carte titre="Contrôle qualité">
          <p className="text-sm">
            {imp.resume.lignes.toLocaleString("fr-FR")} lignes : <strong>{imp.resume.valides.toLocaleString("fr-FR")} valides</strong>,{" "}
            {imp.resume.averties.toLocaleString("fr-FR")} à vérifier (comptées), {imp.resume.rejetees.toLocaleString("fr-FR")} rejetées (non comptées)
.
          </p>
          {potentiels > 0 && (
            <p className="mt-2 text-sm">
              <strong>{potentiels.toLocaleString("fr-FR")} doublon{potentiels > 1 ? "s" : ""} potentiel{potentiels > 1 ? "s" : ""}</strong> : ligne
              {potentiels > 1 ? "s" : ""} identique{potentiels > 1 ? "s" : ""} à une ligne déjà présente pour cette source.{" "}
              <Link href={`/e/${org.id}/imports/${imp.id}/lignes?filtre=doublon`} className="underline">Voir et décider</Link>
            </p>
          )}
          {autreSource > 0 && (
            <p className="mt-2 text-sm">
              {autreSource.toLocaleString("fr-FR")} vente{autreSource > 1 ? "s" : ""} déjà présente{autreSource > 1 ? "s" : ""} dans une source plus fiable :
              comptée{autreSource > 1 ? "s" : ""} une seule fois.{" "}
              <Link href={`/e/${org.id}/imports/${imp.id}/lignes?filtre=autre_source`} className="underline">Voir</Link>
            </p>
          )}
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Ventes du {texteDate(imp.periode_debut)} au {texteDate(imp.periode_fin)} · {texteEuros(imp.resume.montantTtc)} TTC avant fusion
            {imp.resume.remboursements > 0 && ` · ${imp.resume.remboursements} remboursement${imp.resume.remboursements > 1 ? "s" : ""}`}
          </p>
          {Object.keys(imp.resume.anomalies).length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              {Object.entries(imp.resume.anomalies).map(([code, n]) => (
                <li key={code}>{LIBELLE_ANOMALIE[code as keyof typeof LIBELLE_ANOMALIE] ?? code} : {n}</li>
              ))}
            </ul>
          )}
          {chevauchements.length > 0 && (
            <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
              Période qui chevauche {chevauchements.length > 1 ? "d'autres imports" : "un autre import"} de la même source :{" "}
              {chevauchements.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ", "}
                  <Link href={`/e/${org.id}/imports/${c.id}`} className="underline">{c.nom_fichier}</Link> ({texteDate(c.periode_debut)} – {texteDate(c.periode_fin)})
                </span>
              ))}
              . Les lignes identiques ne sont comptées qu&apos;une fois.
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={`/e/${org.id}/imports/${imp.id}/lignes`} className={lien}>Voir les lignes</Link>
            {admin && <Link href={pageColonnes} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">Modifier l&apos;association des colonnes</Link>}
          </div>
        </Carte>
      )}

      {apercu && (
        <>
          <Carte titre="Paramètres de lecture">
            <form method="get" className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              {apercu.format === "csv" ? (
                <>
                  <Liste libelle="Encodage" name="encodage" defaultValue={apercu.encodage}>
                    {ENCODAGES.map((e) => <option key={e} value={e}>{LIBELLE_ENCODAGE[e]}</option>)}
                  </Liste>
                  <Liste libelle="Séparateur" name="separateur" defaultValue={apercu.separateur}>
                    {SEPARATEURS.map((s) => <option key={s} value={s}>{LIBELLE_SEPARATEUR[s]}</option>)}
                  </Liste>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <Liste libelle="Feuille" name="feuille" defaultValue={apercu.feuille}>
                    {apercu.feuilles?.map((f) => <option key={f} value={f}>{f}</option>)}
                  </Liste>
                </div>
              )}
              <Bouton type="submit" variante="secondaire">Actualiser l&apos;aperçu</Bouton>
            </form>
            <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
              {apercu.nombreLignes.toLocaleString("fr-FR")} ligne{apercu.nombreLignes > 1 ? "s" : ""} de données,{" "}
              {apercu.entetes.length} colonne{apercu.entetes.length > 1 ? "s" : ""}.
            </p>
          </Carte>

          {apercu.avertissements.length > 0 && (
            <Carte titre="À vérifier">
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {apercu.avertissements.map((a, i) => <li key={i}>{texteAvertissement(a)}</li>)}
              </ul>
            </Carte>
          )}

          <Carte titre={`Aperçu des ${Math.min(apercu.lignes.length, 20)} premières lignes`}>
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="min-w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {apercu.entetes.map((e, i) => (
                      <th key={i} scope="col" className="whitespace-nowrap border-b border-zinc-300 px-3 py-2 text-left font-semibold dark:border-zinc-700">{e}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {apercu.lignes.map((ligne, i) => (
                    <tr key={i} className="odd:bg-zinc-50 dark:odd:bg-zinc-950">
                      {ligne.map((c, k) => (
                        <td key={k} className="max-w-64 truncate whitespace-nowrap border-b border-zinc-200 px-3 py-1.5 dark:border-zinc-800" title={c}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Carte>

          {admin && (
            <Carte>
              <form action={validerParametres} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="organisation_id" value={org.id} />
                <input type="hidden" name="import_id" value={imp.id} />
                <input type="hidden" name="encodage" value={apercu.encodage ?? ""} />
                <input type="hidden" name="separateur" value={apercu.separateur ?? ""} />
                <input type="hidden" name="feuille" value={apercu.feuille ?? ""} />
                <Bouton type="submit">L&apos;aperçu est correct : valider ces paramètres</Bouton>
                <span className="text-sm text-zinc-600 dark:text-zinc-400">
                  {imp.statut === "integre" ? "Revalider les paramètres annule l'intégration des lignes." : "Étape suivante : associer les colonnes."}
                </span>
              </form>
            </Carte>
          )}
        </>
      )}

      {admin && (
        <details className="text-sm">
          <summary className="cursor-pointer text-red-700 dark:text-red-300">Supprimer cet import…</summary>
          <form action={supprimerImport} className="mt-3 flex flex-col items-start gap-3">
            <input type="hidden" name="organisation_id" value={org.id} />
            <input type="hidden" name="import_id" value={imp.id} />
            <p>Le fichier d&apos;origine, ses paramètres et ses lignes seront définitivement supprimés : ses ventes ne compteront plus. L&apos;opération est inscrite au journal.</p>
            <Bouton type="submit" variante="danger">Confirmer la suppression</Bouton>
          </form>
        </details>
      )}
    </>
  );
}

export default function PageImport(props: PageProps<"/e/[orgId]/imports/[importId]">) {
  return (
    <Suspense fallback={<Chargement />}>
      <Contenu {...props} />
    </Suspense>
  );
}
