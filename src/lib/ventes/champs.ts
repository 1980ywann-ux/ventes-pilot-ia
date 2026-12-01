// Champs normalisés d'une ligne de vente (étape 3 du plan) : chaque fichier,
// quelle que soit sa structure, est ramené à ces champs.

export type CleChamp =
  | "date"
  | "heure"
  | "reference"
  | "activite"
  | "categorie"
  | "quantite"
  | "prix_unitaire"
  | "montant"
  | "taux_tva"
  | "moyen_paiement";

export type Champ = {
  cle: CleChamp;
  libelle: string;
  aide: string;
  requis: boolean;
  /** En-têtes courants, comparés sans accents ni casse ni ponctuation. */
  synonymes: string[];
};

export const CHAMPS: Champ[] = [
  {
    cle: "date", libelle: "Date de la vente", requis: true,
    aide: "Jour de la vente ou de la prestation. Peut contenir l'heure.",
    synonymes: ["date", "date vente", "date de vente", "jour", "date transaction", "date operation", "date ticket",
      "date reservation", "date prestation", "date facture", "date commande", "date paiement", "le"],
  },
  {
    cle: "heure", libelle: "Heure", requis: false,
    aide: "Si l'heure est dans une colonne séparée.",
    synonymes: ["heure", "horaire", "heure vente", "heure ticket", "time"],
  },
  {
    cle: "reference", libelle: "N° de transaction", requis: false,
    aide: "Ticket, facture ou réservation. Sert à compter les transactions et à repérer une vente présente dans deux sources.",
    synonymes: ["n transaction", "no transaction", "numero transaction", "num transaction", "transaction", "ticket",
      "n ticket", "no ticket", "numero ticket", "reference", "ref", "n reference", "facture", "n facture", "numero facture",
      "commande", "n commande", "numero commande", "reservation", "n reservation", "numero reservation", "id", "identifiant"],
  },
  {
    cle: "activite", libelle: "Activité ou produit", requis: false,
    aide: "Ce qui a été vendu : activité, produit, formule.",
    synonymes: ["activite", "produit", "article", "prestation", "libelle", "designation", "offre", "formule", "intitule",
      "nom produit", "libelle article", "description"],
  },
  {
    cle: "categorie", libelle: "Catégorie", requis: false,
    aide: "Famille de produits ou type d'activité.",
    synonymes: ["categorie", "famille", "rayon", "type", "type activite", "univers", "groupe"],
  },
  {
    cle: "quantite", libelle: "Quantité", requis: false,
    aide: "Nombre d'unités, de places ou de participants. 1 si absente.",
    synonymes: ["quantite", "qte", "qty", "nb", "nombre", "participants", "personnes", "nb personnes", "places", "unites"],
  },
  {
    cle: "prix_unitaire", libelle: "Prix unitaire", requis: false,
    aide: "Sert à contrôler que quantité × prix = montant.",
    synonymes: ["prix unitaire", "pu", "prix", "tarif", "prix unit", "pu ttc", "pu ht", "prix unitaire ttc", "prix unitaire ht"],
  },
  {
    cle: "montant", libelle: "Montant de la ligne", requis: true,
    aide: "Montant encaissé pour la ligne, dans la base HT ou TTC de la source. Négatif pour un remboursement.",
    synonymes: ["montant", "montant ttc", "montant ht", "total", "total ttc", "total ht", "ca", "ca ttc", "ca ht",
      "chiffre d affaires", "prix total", "montant total", "net", "net a payer", "encaisse", "montant encaisse", "somme"],
  },
  {
    cle: "taux_tva", libelle: "Taux de TVA", requis: false,
    aide: "En %. Sinon, le taux par défaut de la source est utilisé.",
    synonymes: ["tva", "taux tva", "taux de tva", "tx tva", "vat", "taux"],
  },
  {
    cle: "moyen_paiement", libelle: "Moyen de paiement", requis: false,
    aide: "Carte, espèces, chèque-vacances…",
    synonymes: ["paiement", "moyen de paiement", "mode de paiement", "moyen paiement", "mode paiement", "reglement",
      "mode de reglement", "type paiement"],
  },
];

export const CLES_CHAMPS = CHAMPS.map((c) => c.cle);
export const CHAMP = Object.fromEntries(CHAMPS.map((c) => [c.cle, c])) as Record<CleChamp, Champ>;

/** Texte comparable : minuscules, sans accents, ponctuation remplacée par des espaces. */
export function simplifier(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[°º]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
