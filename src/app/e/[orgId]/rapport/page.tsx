import Link from "next/link";
import { Suspense } from "react";
import { Chargement } from "@/components/chargement";
import { BoutonImprimer } from "@/components/imprimer";
import { Activites, QualiteDonnees, TableauMois, Tuiles } from "@/components/indicateurs";
import { Carte } from "@/components/ui";
import { contexteOrganisation } from "@/lib/organisation";
import { chargerBornes, chargerIndicateurs, lireFiltres, parametresFiltres } from "@/lib/ventes/indicateurs";
import { texteDate, texteDateLongue, texteEuros } from "@/lib/ventes/libelles";
import { aujourdhui } from "@/lib/ventes/normalisation";

const unique = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

// Rapport synthétique (point 7 du MVP) : une page imprimable, que le
// navigateur enregistre en PDF. Mêmes filtres et mêmes calculs que le tableau de bord.
async function Contenu({ params, searchParams }: PageProps<"/e/[orgId]/rapport">) {
  const { orgId } = await params;
  const recherche = await searchParams;
  const { supabase, org } = await contexteOrganisation(orgId);
  const bornes = await chargerBornes(supabase, org.id);
  const brut = Object.fromEntries(["periode", "du", "au", "source", "activite"].map((k) => [k, unique(recherche[k]) || undefined]));
  const filtres = lireFiltres(brut, bornes) ?? lireFiltres({}, bornes)!;
  const { data: sources } = await supabase.from("sources").select("id, nom, base_montant").eq("organisation_id", org.id);
  const sourceNom = (sources ?? []).find((s) => s.id === filtres.source)?.nom;

  if (!bornes.derniere_vente) {
    return <Carte><p className="text-sm">Aucune vente intégrée : pas de rapport à produire.</p></Carte>;
  }
  const d = await chargerIndicateurs(supabase, org.id, filtres);
  const t = d.courant.totaux;

  return (
    <>
      <div className="sans-impression flex flex-wrap items-center justify-between gap-3">
        <Link href={`/e/${org.id}?${parametresFiltres(filtres)}`} className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">← Tableau de bord</Link>
        <div className="flex gap-2">
          <a href={`/e/${org.id}/export?${parametresFiltres(filtres)}`} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Exporter (CSV)
          </a>
          <BoutonImprimer />
        </div>
      </div>

      <header>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Rapport de ventes · {org.nom}</p>
        <h1 className="text-2xl font-bold">Du {texteDateLongue(filtres.debut)} au {texteDateLongue(filtres.fin)}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {sourceNom ? `Source : ${sourceNom}` : "Toutes les sources"} · {filtres.activite ? `Activité : ${filtres.activite}` : "Toutes les activités"} ·
          établi le {texteDate(aujourdhui())}
        </p>
      </header>

      <Carte titre="Synthèse">
        {t.nb_lignes === 0 ? <p className="text-sm">Aucune vente sur cette période.</p> : (
          <p className="text-sm leading-relaxed">
            Sur la période, les ventes brutes s&apos;élèvent à <strong>{texteEuros(t.ventes_brutes_ttc)} TTC</strong>, les remboursements à{" "}
            <strong>{texteEuros(t.remboursements_ttc)}</strong> ({t.nb_remboursements}), soit un chiffre d&apos;affaires net de{" "}
            <strong>{texteEuros(t.ca_net_ttc)} TTC</strong> ({texteEuros(t.ca_net_ht)} HT), pour {t.nb_transactions.toLocaleString("fr-FR")}{" "}
            transactions et un panier moyen de {texteEuros(t.panier_moyen_ttc)}.
          </p>
        )}
      </Carte>

      {t.nb_lignes > 0 && (
        <>
          <Tuiles courant={d.courant} precedent={d.precedent} />
          <p className="-mt-3 text-xs text-zinc-600 dark:text-zinc-400">
            Comparaison avec la période du {texteDate(d.periodePrecedente.debut)} au {texteDate(d.periodePrecedente.fin)}.
          </p>
          <Carte titre="Évolution mensuelle"><TableauMois courant={d.courant} /></Carte>
          <Activites courant={d.courant} graphique={false} />
          <Carte titre="Par source">
            <ul className="text-sm">
              {d.courant.par_source.map((s) => <li key={s.source_id}>{s.nom} : {texteEuros(s.ca_net_ttc)}</li>)}
            </ul>
          </Carte>
        </>
      )}

      <QualiteDonnees qualite={d.qualite} />

      <Carte titre="Méthode">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>CA net = ventes brutes − remboursements. Montants TTC ; le HT est calculé avec le taux de TVA de la ligne, sinon celui de la source.</li>
          <li>Une transaction = un n° de ticket, de facture ou de réservation, un jour donné, dans une source ; une ligne sans n° compte pour une transaction.</li>
          <li>Une vente présente dans plusieurs sources (même n°, même date, même montant) n&apos;est comptée qu&apos;une fois, dans la source la plus fiable.</li>
          <li>Les lignes rejetées (date ou montant absent ou illisible, lignes de total) ne sont pas comptées. Les doublons potentiels restent comptés tant qu&apos;un administrateur ne les a pas écartés.</li>
          <li>Tous les chiffres sont calculés par l&apos;application à partir des fichiers importés ; aucun n&apos;est estimé.</li>
        </ul>
      </Carte>
    </>
  );
}

export default function Rapport(props: PageProps<"/e/[orgId]/rapport">) {
  return (
    <Suspense fallback={<Chargement />}>
      <Contenu {...props} />
    </Suspense>
  );
}
