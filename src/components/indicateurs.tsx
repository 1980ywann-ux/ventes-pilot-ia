// Blocs d'affichage des indicateurs, partagés par le tableau de bord et le rapport.
import { Barres, Colonnes } from "@/components/graphiques";
import { Carte } from "@/components/ui";
import {
  JOURS_SEMAINE, nbJours, texteMoisCourt, texteMoisLong, variation, type Indicateurs, type Qualite,
} from "@/lib/ventes/indicateurs";
import { texteDate, texteEuros, texteEurosArrondis, texteNombre } from "@/lib/ventes/libelles";

const th = "whitespace-nowrap border-b border-zinc-300 px-3 py-2 text-left font-semibold dark:border-zinc-700";
const td = "whitespace-nowrap border-b border-zinc-200 px-3 py-1.5 dark:border-zinc-800";

function Variation({ actuel, avant }: { actuel: number | null; avant: number | null | undefined }) {
  const v = variation(actuel, avant);
  if (v === null) return <span className="text-zinc-500">pas de comparaison</span>;
  const signe = v > 0 ? "+" : v < 0 ? "−" : "";
  return <span>{signe}{Math.abs(v).toLocaleString("fr-FR")} % vs période précédente</span>;
}

function Tuile({ titre, valeur, sous, children }: { titre: string; valeur: string; sous?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{titre}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{valeur}</p>
      {sous && <p className="text-sm text-zinc-600 dark:text-zinc-400">{sous}</p>}
      {children && <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{children}</p>}
    </div>
  );
}

export function Tuiles({ courant, precedent }: { courant: Indicateurs; precedent: Indicateurs | null }) {
  const t = courant.totaux;
  const p = precedent && precedent.totaux.nb_lignes > 0 ? precedent.totaux : null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Tuile titre="Chiffre d'affaires net TTC" valeur={texteEuros(t.ca_net_ttc)} sous={`${texteEuros(t.ca_net_ht)} HT`}>
        <Variation actuel={t.ca_net_ttc} avant={p?.ca_net_ttc} />
      </Tuile>
      <Tuile titre="Ventes brutes TTC" valeur={texteEuros(t.ventes_brutes_ttc)}>
        <Variation actuel={t.ventes_brutes_ttc} avant={p?.ventes_brutes_ttc} />
      </Tuile>
      <Tuile titre="Remboursements TTC" valeur={texteEuros(t.remboursements_ttc)}
        sous={`${t.nb_remboursements} remboursement${t.nb_remboursements > 1 ? "s" : ""}`}>
        <Variation actuel={t.remboursements_ttc} avant={p?.remboursements_ttc} />
      </Tuile>
      <Tuile titre="Transactions" valeur={texteNombre(t.nb_transactions)}>
        <Variation actuel={t.nb_transactions} avant={p?.nb_transactions} />
      </Tuile>
      <Tuile titre="Panier moyen TTC" valeur={texteEuros(t.panier_moyen_ttc)}>
        <Variation actuel={t.panier_moyen_ttc} avant={p?.panier_moyen_ttc} />
      </Tuile>
      <Tuile titre="Volume vendu" valeur={texteNombre(t.quantite)} sous="unités, places ou participants">
        <Variation actuel={t.quantite} avant={p?.quantite} />
      </Tuile>
    </div>
  );
}

export function Evolution({ courant, debut, fin }: { courant: Indicateurs; debut: string; fin: string }) {
  const parJour = nbJours(debut, fin) <= 62;
  return (
    <Carte titre={parJour ? "Chiffre d'affaires net par jour (TTC)" : "Évolution mensuelle du chiffre d'affaires net (TTC)"}>
      <div className="sans-impression">
        {parJour ? (
          <Colonnes titre="Chiffre d'affaires net par jour"
            points={courant.par_jour.map((j) => ({
              libelle: texteDate(j.date).slice(0, 5), valeur: j.ca_net_ttc,
              detail: `${texteEuros(j.ca_net_ttc)}, ${j.nb_transactions} transaction${j.nb_transactions > 1 ? "s" : ""}`,
            }))} />
        ) : (
          <Colonnes titre="Chiffre d'affaires net par mois"
            points={courant.par_mois.map((m) => ({
              libelle: texteMoisCourt(m.mois), valeur: m.ca_net_ttc,
              detail: `${texteEuros(m.ca_net_ttc)}, ${m.nb_transactions} transactions`,
            }))} />
        )}
      </div>
      <TableauMois courant={courant} />
    </Carte>
  );
}

export function TableauMois({ courant }: { courant: Indicateurs }) {
  return (
    <div className="-mx-4 mt-4 overflow-x-auto sm:mx-0">
      <table className="min-w-full border-collapse text-sm">
        <caption className="sr-only">Indicateurs par mois</caption>
        <thead>
          <tr>
            <th scope="col" className={th}>Mois</th>
            <th scope="col" className={`${th} text-right`}>Ventes brutes</th>
            <th scope="col" className={`${th} text-right`}>Remboursements</th>
            <th scope="col" className={`${th} text-right`}>CA net TTC</th>
            <th scope="col" className={`${th} text-right`}>Transactions</th>
            <th scope="col" className={`${th} text-right`}>Volume</th>
          </tr>
        </thead>
        <tbody>
          {courant.par_mois.map((m) => (
            <tr key={m.mois}>
              <th scope="row" className={`${td} text-left font-normal capitalize`}>{texteMoisLong(m.mois)}</th>
              <td className={`${td} text-right tabular-nums`}>{texteEuros(m.ventes_brutes_ttc)}</td>
              <td className={`${td} text-right tabular-nums`}>{texteEuros(m.remboursements_ttc)}</td>
              <td className={`${td} text-right font-medium tabular-nums`}>{texteEuros(m.ca_net_ttc)}</td>
              <td className={`${td} text-right tabular-nums`}>{texteNombre(m.nb_transactions)}</td>
              <td className={`${td} text-right tabular-nums`}>{texteNombre(m.quantite)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Activites({ courant, graphique = true }: { courant: Indicateurs; graphique?: boolean }) {
  return (
    <Carte titre="Classement des activités (CA net TTC)">
      {courant.par_activite.length === 0 ? <p className="text-sm">Aucune activité sur la période.</p> : graphique ? (
        <Barres format={texteEurosArrondis}
          points={courant.par_activite.map((a) => ({
            libelle: a.activite, valeur: a.ca_net_ttc,
            detail: `${texteEuros(a.ca_net_ttc)} · volume ${texteNombre(a.quantite)} · ${a.nb_lignes} lignes`,
          }))} />
      ) : (
        <table className="min-w-full border-collapse text-sm">
          <thead><tr><th className={th}>#</th><th className={th}>Activité</th><th className={`${th} text-right`}>CA net TTC</th><th className={`${th} text-right`}>Volume</th></tr></thead>
          <tbody>
            {courant.par_activite.map((a, i) => (
              <tr key={a.activite}>
                <td className={td}>{i + 1}</td><td className={`${td} whitespace-normal`}>{a.activite}</td>
                <td className={`${td} text-right tabular-nums`}>{texteEuros(a.ca_net_ttc)}</td>
                <td className={`${td} text-right tabular-nums`}>{texteNombre(a.quantite)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Carte>
  );
}

export function Repartitions({ courant }: { courant: Indicateurs }) {
  const total = courant.totaux.ca_net_ttc || 1;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Carte titre="Par source">
        <table className="min-w-full border-collapse text-sm">
          <thead><tr><th className={th}>Source</th><th className={`${th} text-right`}>CA net TTC</th><th className={`${th} text-right`}>Part</th></tr></thead>
          <tbody>
            {courant.par_source.map((s) => (
              <tr key={s.source_id}>
                <td className={td}>{s.nom}</td>
                <td className={`${td} text-right tabular-nums`}>{texteEuros(s.ca_net_ttc)}</td>
                <td className={`${td} text-right tabular-nums`}>{Math.round((s.ca_net_ttc / total) * 100)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Carte>
      <Carte titre="Par jour de la semaine (CA net TTC)">
        <Barres format={texteEurosArrondis}
          points={courant.par_jour_semaine.map((j) => ({ libelle: JOURS_SEMAINE[j.jour], valeur: j.ca_net_ttc }))} />
      </Carte>
      {courant.par_paiement.length > 0 && (
        <Carte titre="Par moyen de paiement (CA net TTC)">
          <Barres format={texteEurosArrondis} points={courant.par_paiement.map((m) => ({ libelle: m.moyen, valeur: m.ca_net_ttc }))} />
        </Carte>
      )}
    </div>
  );
}

export function QualiteDonnees({ qualite, lienImports }: { qualite: Qualite | null; lienImports?: string }) {
  if (!qualite || qualite.nb_lignes === 0) return null;
  const alerte = qualite.doublons_potentiels > 0 || qualite.rejetees > 0;
  return (
    <div className={`rounded-md border px-3 py-2 text-sm ${alerte
      ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
      : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"}`}>
      <p>
        <strong>Qualité des données :</strong> {qualite.comptees.toLocaleString("fr-FR")} lignes comptées
        {qualite.averties > 0 && ` (dont ${qualite.averties.toLocaleString("fr-FR")} à vérifier)`},{" "}
        {qualite.rejetees.toLocaleString("fr-FR")} rejetées (non comptées),{" "}
        {qualite.autres_sources.toLocaleString("fr-FR")} vente{qualite.autres_sources > 1 ? "s" : ""} présente{qualite.autres_sources > 1 ? "s" : ""} dans plusieurs sources (comptée{qualite.autres_sources > 1 ? "s" : ""} une fois)
        {qualite.doublons_ecartes > 0 && `, ${qualite.doublons_ecartes} doublon${qualite.doublons_ecartes > 1 ? "s" : ""} écarté${qualite.doublons_ecartes > 1 ? "s" : ""}`}.
      </p>
      {qualite.doublons_potentiels > 0 && (
        <p className="mt-1">
          <strong>{qualite.doublons_potentiels} doublon{qualite.doublons_potentiels > 1 ? "s" : ""} potentiel{qualite.doublons_potentiels > 1 ? "s" : ""}</strong>{" "}
          {qualite.doublons_potentiels > 1 ? "sont comptés" : "est compté"} en attendant une décision : les chiffres peuvent être surévalués.
          {lienImports && <> <a href={lienImports} className="underline">Voir les imports</a></>}
        </p>
      )}
    </div>
  );
}
