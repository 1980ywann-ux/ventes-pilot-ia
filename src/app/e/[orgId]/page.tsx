import Link from "next/link";
import { Suspense } from "react";
import { Chargement } from "@/components/chargement";
import { Activites, Evolution, QualiteDonnees, Repartitions, Tuiles } from "@/components/indicateurs";
import { Alerte, Bouton, Carte, Champ, Liste } from "@/components/ui";
import { genererCommentaire, iaConfiguree, MODELE_IA, type Commentaire, type Contexte } from "@/lib/ia/commentaire";
import { message } from "@/lib/messages";
import { contexteOrganisation } from "@/lib/organisation";
import {
  chargerBornes, chargerIndicateurs, lireFiltres, parametresFiltres, PERIODES, type CodePeriode,
} from "@/lib/ventes/indicateurs";
import { texteDate } from "@/lib/ventes/libelles";

const unique = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function CommentaireIa({ contexte }: { contexte: Contexte }) {
  let c: Commentaire | null = null;
  try {
    c = await genererCommentaire(contexte);
  } catch {
    c = null;
  }
  if (!c) return <p className="text-sm">Le commentaire n&apos;a pas pu être généré. Les indicateurs ci-dessus restent valables.</p>;
  return (
    <>
      <div className="space-y-2 text-sm leading-relaxed">
        {c.texte.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
      </div>
      {c.chiffresNonRetrouves.length > 0 && (
        <p className="mt-3 text-sm text-amber-800 dark:text-amber-200">
          Attention : {c.chiffresNonRetrouves.join(", ")} ne figure{c.chiffresNonRetrouves.length > 1 ? "nt" : ""} pas dans
          les indicateurs calculés. Ne vous y fiez pas.
        </p>
      )}
    </>
  );
}

async function Contenu({ params, searchParams }: PageProps<"/e/[orgId]">) {
  const { orgId } = await params;
  const recherche = await searchParams;
  const { supabase, org, role } = await contexteOrganisation(orgId);
  const [bornes, { data: sources }, { data: orgIa }, { count: nbImports }] = await Promise.all([
    chargerBornes(supabase, org.id),
    supabase.from("sources").select("id, nom").eq("organisation_id", org.id).order("priorite").order("nom"),
    supabase.from("organisations").select("ia_activee").eq("id", org.id).maybeSingle(),
    supabase.from("imports").select("id", { count: "exact", head: true }).eq("organisation_id", org.id),
  ]);

  if (!bornes.derniere_vente) {
    return (
      <>
        <h1 className="text-2xl font-bold">Tableau de bord</h1>
        <Carte>
          <p className="text-sm">
            {nbImports ? `${nbImports} fichier${nbImports > 1 ? "s" : ""} déposé${nbImports > 1 ? "s" : ""}, aucune vente intégrée pour l'instant. ` : "Aucun fichier importé. "}
            Les indicateurs s&apos;affichent dès qu&apos;un fichier est importé, ses colonnes associées et ses lignes intégrées.{" "}
            <Link href={`/e/${org.id}/imports`} className="underline">Voir les imports</Link>
          </p>
          {(sources ?? []).length === 0 && role === "admin" && (
            <p className="mt-2 text-sm">
              Commencez par <Link href={`/e/${org.id}/sources`} className="underline">déclarer vos sources de ventes</Link> (caisse, réservations en ligne…).
            </p>
          )}
        </Carte>
      </>
    );
  }

  const brut = Object.fromEntries(["periode", "du", "au", "source", "activite"].map((k) => [k, unique(recherche[k]) || undefined]));
  const filtres = lireFiltres(brut, bornes) ?? lireFiltres({}, bornes)!;
  const periodeInvalide = !lireFiltres(brut, bornes);
  const donnees = await chargerIndicateurs(supabase, org.id, filtres);
  const requete = parametresFiltres(filtres).toString();
  const sourceNom = (sources ?? []).find((s) => s.id === filtres.source)?.nom ?? null;
  const demandeIa = unique(recherche.commentaire) === "1";
  const iaPossible = Boolean(orgIa?.ia_activee) && iaConfiguree();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tableau de bord</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Du {texteDate(filtres.debut)} au {texteDate(filtres.fin)}
            {sourceNom && ` · source ${sourceNom}`}{filtres.activite && ` · ${filtres.activite}`}
            {" "}· ventes connues du {texteDate(bornes.premiere_vente)} au {texteDate(bornes.derniere_vente)}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/e/${org.id}/rapport?${requete}`} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Rapport
          </Link>
          <a href={`/e/${org.id}/export?${requete}`} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Exporter (CSV)
          </a>
        </div>
      </div>
      <Alerte texte={periodeInvalide ? message("periode_invalide") : null} />

      <Carte>
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
          <Liste libelle="Période" name="periode" defaultValue={filtres.periode}>
            {(Object.keys(PERIODES) as CodePeriode[]).map((p) => <option key={p} value={p}>{PERIODES[p]}</option>)}
          </Liste>
          <div className="grid grid-cols-2 gap-2">
            <Champ libelle="Du" name="du" type="date" defaultValue={filtres.debut} />
            <Champ libelle="Au" name="au" type="date" defaultValue={filtres.fin} />
          </div>
          <Liste libelle="Source" name="source" defaultValue={filtres.source ?? ""}>
            <option value="">Toutes</option>
            {(sources ?? []).map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
          </Liste>
          <Liste libelle="Activité" name="activite" defaultValue={filtres.activite ?? ""}>
            <option value="">Toutes</option>
            {bornes.activites.map((a) => <option key={a} value={a}>{a}</option>)}
          </Liste>
          <Bouton type="submit">Appliquer</Bouton>
        </form>
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
          Modifier les dates « Du / Au » choisit une période personnalisée. Les périodes prédéfinies partent de la dernière vente connue.
        </p>
      </Carte>

      <QualiteDonnees qualite={donnees.qualite} lienImports={`/e/${org.id}/imports`} />

      {donnees.courant.totaux.nb_lignes === 0 ? (
        <Carte><p className="text-sm">Aucune vente sur cette période avec ces filtres.</p></Carte>
      ) : (
        <>
          <Tuiles courant={donnees.courant} precedent={donnees.precedent} />
          <p className="-mt-3 text-xs text-zinc-600 dark:text-zinc-400">
            CA net = ventes brutes − remboursements. Comparaison avec la période du {texteDate(donnees.periodePrecedente.debut)} au{" "}
            {texteDate(donnees.periodePrecedente.fin)}. Une transaction = un n° de ticket, de facture ou de réservation un jour donné.
          </p>
          <Evolution courant={donnees.courant} debut={filtres.debut} fin={filtres.fin} />
          <Activites courant={donnees.courant} />
          <Repartitions courant={donnees.courant} />

          <Carte titre="Commentaire généré par IA">
            {!iaPossible ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {orgIa?.ia_activee
                  ? "Option activée, mais le serveur n'a pas de clé d'accès à l'IA configurée."
                  : <>Option désactivée.{role === "admin" && <> Elle s&apos;active dans <Link href={`/e/${org.id}/equipe`} className="underline">Équipe</Link>.</>}</>}
              </p>
            ) : demandeIa ? (
              <>
                <Suspense fallback={<p className="text-sm" role="status">Rédaction du commentaire…</p>}>
                  <CommentaireIa contexte={{
                    entreprise: org.nom, periode: { debut: filtres.debut, fin: filtres.fin },
                    filtres: { source: sourceNom, activite: filtres.activite },
                    courant: donnees.courant, precedent: donnees.precedent,
                    periodePrecedente: donnees.periodePrecedente, qualite: donnees.qualite,
                  }} />
                </Suspense>
                <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">
                  Limites : texte rédigé par une IA ({MODELE_IA}) à partir des seuls indicateurs affichés ci-dessus, sans accès aux
                  lignes de vente ni au contexte extérieur (météo, vacances, concurrence). Elle ne calcule aucun chiffre ; elle peut
                  mal interpréter une tendance. Vérifiez avant de décider.
                </p>
              </>
            ) : (
              <form method="get">
                {[...parametresFiltres(filtres).entries()].map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
                <input type="hidden" name="commentaire" value="1" />
                <p className="mb-3 text-sm">Un court commentaire de ces indicateurs, rédigé par une IA. Seuls les indicateurs calculés lui sont transmis.</p>
                <Bouton type="submit" variante="secondaire">Générer le commentaire</Bouton>
              </form>
            )}
          </Carte>
        </>
      )}
    </>
  );
}

// La page dépend de la session : son contenu arrive derrière un état de
// chargement (exigence de Next.js avec cacheComponents). Rien n'est mis en
// cache côté serveur, pour qu'aucune donnée ne passe d'une entreprise à l'autre.
export default function TableauDeBord(props: PageProps<"/e/[orgId]">) {
  return (
    <Suspense fallback={<Chargement />}>
      <Contenu {...props} />
    </Suspense>
  );
}
