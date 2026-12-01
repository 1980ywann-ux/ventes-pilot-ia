import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Chargement } from "@/components/chargement";
import { Alerte, Bouton, Carte, Liste } from "@/components/ui";
import { message } from "@/lib/messages";
import { contexteOrganisation } from "@/lib/organisation";
import { CHAMPS } from "@/lib/ventes/champs";
import { FORMATS_DATE, SEPARATEURS_DECIMAUX } from "@/lib/ventes/interpretation";
import { LIBELLE_ANOMALIE, LIBELLE_DECIMAL, LIBELLE_FORMAT_DATE, texteDate, texteEuros, texteNombre } from "@/lib/ventes/libelles";
import { correspondancesDepuis, detecterFormats, erreursCorrespondances, proposer, type Reglages } from "@/lib/ventes/mapping";
import { normaliserLignes, resumer } from "@/lib/ventes/normalisation";
import { chargerImport, chargerModele, formatsDepuis, lireToutesLesLignes, reglagesEnregistres } from "@/lib/ventes/serveur";
import { associerColonnes } from "./actions";

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unique = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Contenu({ params, searchParams }: PageProps<"/e/[orgId]/imports/[importId]/colonnes">) {
  const { orgId, importId } = await params;
  const recherche = await searchParams;
  const { supabase, org, role } = await contexteOrganisation(orgId);
  if (!FORMAT_UUID.test(importId)) notFound();
  const imp = await chargerImport(supabase, org.id, importId);
  if (!imp || !imp.sources) notFound();
  const pageImport = `/e/${org.id}/imports/${imp.id}`;
  if (imp.statut === "televerse") redirect(`${pageImport}?erreur=parametres_requis`);
  const admin = role === "admin";

  const tableau = await lireToutesLesLignes(supabase, imp);
  if ("erreur" in tableau) {
    return <Alerte texte={message(tableau.erreur)} />;
  }
  const { entetes, lignes } = tableau;

  // Choix en cours : URL (essai) > association enregistrée > modèle de la source > suggestion.
  const lire = (nom: string) => unique(recherche[nom]);
  const depuisUrl = correspondancesDepuis(lire);
  const formatsUrl = formatsDepuis(lire);
  const modele = await chargerModele(supabase, imp.source_id);
  const proposition = proposer(entetes, lignes, imp.sources.base_montant, modele);
  const enregistres = reglagesEnregistres(imp);
  let origine: string;
  let reglages: Reglages;
  if (depuisUrl) {
    const detectes = detecterFormats(lignes, depuisUrl);
    reglages = {
      correspondances: depuisUrl,
      formatDate: formatsUrl.formatDate ?? detectes.formatDate,
      separateurDecimal: formatsUrl.separateurDecimal ?? detectes.separateurDecimal,
    };
    origine = "Association modifiée, non encore enregistrée.";
  } else if (enregistres) {
    reglages = enregistres;
    origine = "Association enregistrée pour ce fichier.";
  } else {
    reglages = proposition;
    origine = proposition.origine === "modele"
      ? `Association reprise du modèle mémorisé pour la source « ${imp.sources.nom} ».`
      : "Association proposée d'après les en-têtes et les valeurs du fichier : vérifiez-la.";
  }

  const erreurs = erreursCorrespondances(reglages.correspondances, entetes.length);
  const normalisees = erreurs.length ? [] : normaliserLignes(lignes, reglages, imp.sources);
  const resume = erreurs.length ? null : resumer(normalisees);
  const exemples = normalisees.slice(0, 8);
  const exemple = (i: number) => lignes.find((l) => (l[i] ?? "").trim() !== "")?.[i] ?? "";

  return (
    <>
      <div>
        <Link href={pageImport} className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">← {imp.nom_fichier}</Link>
        <h1 className="text-2xl font-bold">Associer les colonnes</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Indiquez quelle colonne du fichier correspond à chaque information. Source « {imp.sources.nom} », montants{" "}
          {imp.sources.base_montant}, TVA par défaut {texteNombre(imp.sources.taux_tva)} %.
        </p>
      </div>
      <Alerte texte={message(lire("erreur"))} />
      <Alerte texte={origine} ton="info" />
      {proposition.origine === "modele" && proposition.colonnesManquantes.length > 0 && !depuisUrl && (
        <Alerte texte={`Colonnes du modèle absentes de ce fichier : ${proposition.colonnesManquantes.join(", ")}.`} />
      )}

      <form action={associerColonnes} className="flex flex-col gap-6">
        <input type="hidden" name="organisation_id" value={org.id} />
        <input type="hidden" name="import_id" value={imp.id} />
        <Carte titre="Colonnes">
          <div className="grid gap-4 sm:grid-cols-2">
            {CHAMPS.map((champ) => (
              <div key={champ.cle}>
                <Liste libelle={`${champ.libelle}${champ.requis ? " (obligatoire)" : ""}`} name={`c_${champ.cle}`}
                  defaultValue={reglages.correspondances[champ.cle] === undefined ? "" : String(reglages.correspondances[champ.cle])}>
                  <option value="">— Aucune —</option>
                  {entetes.map((e, i) => (
                    <option key={i} value={i}>{e}{exemple(i) ? ` (ex. ${exemple(i).slice(0, 30)})` : ""}</option>
                  ))}
                </Liste>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{champ.aide}</p>
              </div>
            ))}
          </div>
        </Carte>

        <Carte titre="Formats">
          <div className="grid gap-4 sm:grid-cols-2">
            <Liste libelle="Les dates sont écrites" name="format_date" defaultValue={reglages.formatDate}>
              {FORMATS_DATE.map((f) => <option key={f} value={f}>{LIBELLE_FORMAT_DATE[f]}</option>)}
            </Liste>
            <Liste libelle="Séparateur décimal des nombres" name="decimal" defaultValue={reglages.separateurDecimal}>
              {SEPARATEURS_DECIMAUX.map((s) => <option key={s} value={s}>{LIBELLE_DECIMAL[s]}</option>)}
            </Liste>
          </div>
          {!depuisUrl && !enregistres && proposition.origine === "suggestion" && proposition.dateAmbigue && (
            <p className="mt-3 text-sm text-amber-800 dark:text-amber-200">
              Aucune date du fichier ne permet de trancher entre jour/mois et mois/jour (par exemple 03/04/2026).
              Jour/mois est proposé : confirmez-le.
            </p>
          )}
          <div className="mt-4">
            <Bouton type="submit" name="intention" value="apercu" variante="secondaire">Actualiser l&apos;aperçu</Bouton>
          </div>
        </Carte>

        {erreurs.length > 0 && (
          <Carte titre="Association incomplète">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {erreurs.map((e, i) => (
                <li key={i}>
                  {e.code === "champ_requis" && `« ${CHAMPS.find((c) => c.cle === e.cle)?.libelle} » doit être associé à une colonne.`}
                  {e.code === "colonne_reutilisee" && `La colonne « ${entetes[e.colonne]} » est choisie pour plusieurs champs.`}
                  {e.code === "colonne_inconnue" && "Une colonne choisie n'existe pas dans ce fichier."}
                </li>
              ))}
            </ul>
          </Carte>
        )}

        {resume && (
          <Carte titre="Résultat avec cette association">
            <p className="text-sm">
              Sur {resume.lignes.toLocaleString("fr-FR")} lignes : <strong>{resume.valides.toLocaleString("fr-FR")} valides</strong>,{" "}
              {resume.averties.toLocaleString("fr-FR")} à vérifier (comptées), {resume.rejetees.toLocaleString("fr-FR")} rejetées (non comptées).
              {resume.debut && ` Du ${texteDate(resume.debut)} au ${texteDate(resume.fin)}, ${texteEuros(resume.montantTtc)} TTC.`}
            </p>
            {Object.keys(resume.anomalies).length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-sm">
                {Object.entries(resume.anomalies).map(([code, n]) => (
                  <li key={code}>{LIBELLE_ANOMALIE[code as keyof typeof LIBELLE_ANOMALIE]} : {n}</li>
                ))}
              </ul>
            )}
            <div className="-mx-4 mt-4 overflow-x-auto sm:mx-0">
              <table className="min-w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {["Ligne", "Date", "N°", "Activité", "Qté", "Montant TTC", "Montant HT", "Contrôle"].map((t) => (
                      <th key={t} scope="col" className="whitespace-nowrap border-b border-zinc-300 px-3 py-2 text-left font-semibold dark:border-zinc-700">{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {exemples.map((l) => (
                    <tr key={l.numero_ligne} className="odd:bg-zinc-50 dark:odd:bg-zinc-950">
                      <td className="px-3 py-1.5">{l.numero_ligne}</td>
                      <td className="whitespace-nowrap px-3 py-1.5">{texteDate(l.date_vente)}{l.heure ? ` ${l.heure.slice(0, 5)}` : ""}</td>
                      <td className="px-3 py-1.5">{l.reference ?? ""}</td>
                      <td className="max-w-48 truncate px-3 py-1.5" title={l.activite ?? ""}>{l.activite ?? ""}</td>
                      <td className="px-3 py-1.5 text-right">{texteNombre(l.quantite)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">{texteEuros(l.montant_ttc)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right">{texteEuros(l.montant_ht)}</td>
                      <td className="px-3 py-1.5">
                        {l.statut === "valide" ? "OK" : l.anomalies.map((a) => LIBELLE_ANOMALIE[a]).join(" ; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Carte>
        )}

        {admin && (
          <Carte>
            <label className="mb-4 flex items-start gap-2 text-sm">
              <input type="checkbox" name="memoriser" value="oui" defaultChecked className="mt-1" />
              <span>Mémoriser cette association pour les prochains fichiers de la source « {imp.sources.nom} ».</span>
            </label>
            <Bouton type="submit" name="intention" value="valider">Valider et intégrer les lignes</Bouton>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Les lignes valides et à vérifier compteront dans les indicateurs. Les lignes rejetées sont gardées pour consultation.
            </p>
          </Carte>
        )}
      </form>
    </>
  );
}

export default function PageColonnes(props: PageProps<"/e/[orgId]/imports/[importId]/colonnes">) {
  return (
    <Suspense fallback={<Chargement />}>
      <Contenu {...props} />
    </Suspense>
  );
}
