import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Indicateurs, Qualite } from "@/lib/ventes/indicateurs";
import { variation } from "@/lib/ventes/indicateurs";
import { chiffresNonRetrouves } from "./verification";

// Commentaire généré par IA (point 8 du MVP). Règles :
// - l'IA ne reçoit QUE des indicateurs déjà calculés (agrégats), jamais de lignes ;
// - elle ne calcule rien : les variations lui sont fournies, calculées ici ;
// - tout nombre du commentaire absent des indicateurs fournis est signalé ;
// - désactivé tant que l'entreprise n'a pas activé l'option IA et que la clé
//   ANTHROPIC_API_KEY n'est pas configurée sur le serveur.

export const MODELE_IA = "claude-opus-5-5";

export function iaConfiguree(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export type Contexte = {
  entreprise: string;
  periode: { debut: string; fin: string };
  filtres: { source: string | null; activite: string | null };
  courant: Indicateurs;
  precedent: Indicateurs | null;
  periodePrecedente: { debut: string; fin: string };
  qualite: Qualite | null;
};

/** Données transmises à l'IA : agrégats arrondis et variations précalculées. */
export function donneesPourIa(c: Contexte) {
  const t = c.courant.totaux;
  const p = c.precedent?.totaux;
  const r2 = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(Number(n) * 100) / 100);
  return {
    periode: c.periode,
    filtres: c.filtres,
    totaux: {
      ventes_brutes_ttc: r2(t.ventes_brutes_ttc),
      remboursements_ttc: r2(t.remboursements_ttc),
      ca_net_ttc: r2(t.ca_net_ttc),
      ca_net_ht: r2(t.ca_net_ht),
      nb_transactions: t.nb_transactions,
      panier_moyen_ttc: r2(t.panier_moyen_ttc),
      quantite_vendue: r2(t.quantite),
      nb_remboursements: t.nb_remboursements,
    },
    periode_precedente: p && p.nb_lignes > 0 ? {
      dates: c.periodePrecedente,
      ca_net_ttc: r2(p.ca_net_ttc),
      nb_transactions: p.nb_transactions,
      panier_moyen_ttc: r2(p.panier_moyen_ttc),
      variation_ca_net_pourcent: variation(t.ca_net_ttc, p.ca_net_ttc),
      variation_transactions_pourcent: variation(t.nb_transactions, p.nb_transactions),
      variation_panier_moyen_pourcent: variation(t.panier_moyen_ttc, p.panier_moyen_ttc),
    } : null,
    evolution_mensuelle: c.courant.par_mois.map((m) => ({ mois: m.mois, ca_net_ttc: r2(m.ca_net_ttc), nb_transactions: m.nb_transactions })),
    top_activites: c.courant.par_activite.slice(0, 10).map((a) => ({ activite: a.activite, ca_net_ttc: r2(a.ca_net_ttc), quantite: r2(a.quantite) })),
    par_source: c.courant.par_source.map((s) => ({ source: s.nom, ca_net_ttc: r2(s.ca_net_ttc) })),
    qualite_des_donnees: c.qualite ? {
      lignes_comptees: c.qualite.comptees,
      lignes_rejetees: c.qualite.rejetees,
      lignes_a_verifier: c.qualite.averties,
      doublons_potentiels_non_tranches: c.qualite.doublons_potentiels,
      ventes_presentes_dans_plusieurs_sources: c.qualite.autres_sources,
    } : null,
  };
}

const CONSIGNES = `Tu rédiges un court commentaire de gestion, en français, pour le responsable d'un site de loisirs.
Règles impératives :
- Utilise exclusivement les chiffres présents dans les données JSON fournies. N'invente, n'estime et ne calcule aucun chiffre (pas de somme, de moyenne, de pourcentage ni d'arrondi nouveau). Les variations sont déjà calculées : reprends-les telles quelles.
- Si une information manque (pas de période précédente, une seule source, peu de données), dis-le simplement plutôt que de supposer.
- N'avance aucune cause externe (météo, concurrence, vacances…) : tu ne connais que ces données.
- Mentionne en une phrase la qualité des données si des lignes sont rejetées, à vérifier, ou si des doublons potentiels ne sont pas tranchés.
- 120 à 180 mots, en texte simple, 3 courts paragraphes au plus, sans titre ni liste, sans mise en forme Markdown.
- Montants en euros au format français (ex. 1 234,56 €).`;

export type Commentaire = { texte: string; chiffresNonRetrouves: string[]; modele: string };

export async function genererCommentaire(c: Contexte): Promise<Commentaire> {
  const donnees = donneesPourIa(c);
  const client = new Anthropic();
  const reponse = await client.beta.messages.create({
    model: MODELE_IA,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: CONSIGNES,
    messages: [{
      role: "user",
      content: `Entreprise : ${c.entreprise}\nIndicateurs calculés (JSON) :\n${JSON.stringify(donnees)}`,
    }],
  });
  if (reponse.stop_reason === "refusal") throw new Error("commentaire refusé");
  const texte = reponse.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("\n")
    .trim();
  if (!texte) throw new Error("commentaire vide");
  return { texte, chiffresNonRetrouves: chiffresNonRetrouves(texte, donnees), modele: reponse.model };
}
