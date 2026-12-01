// Association des colonnes, interprétation des valeurs et contrôle qualité.
// Critère de validation : association complète sur 3 structures de fichiers
// fictives (caisse, réservations en ligne, factures Excel).
import { describe, expect, it } from "vitest";
import { construireApercu } from "@/lib/import/apercu";
import {
  detecterFormatDate, detecterSeparateurDecimal, lireDate, lireHeure, lireNombre,
} from "@/lib/ventes/interpretation";
import {
  appliquerModele, correspondancesDepuis, erreursCorrespondances, proposer, versModele, type Reglages,
} from "@/lib/ventes/mapping";
import { normaliserLignes, resumer } from "@/lib/ventes/normalisation";
import { classeurFictif, encoder, LIGNES_REFERENCE, versCsv } from "./fichiers-fictifs";

const JOUR = "2026-06-30";

describe("Nombres", () => {
  it.each([
    ["30,00", ",", 30], ["1 234,56", ",", 1234.56], ["1.234,56", ",", 1234.56], ["1 234,56 €", ",", 1234.56],
    ["-15,00", ",", -15], ["(15,00)", ",", -15], ["15,00-", ",", -15], ["−15,00", ",", -15],
    ["1,234.56", ".", 1234.56], ["12.5", ",", 12.5], ["12,5", ".", 12.5], ["1.234", ",", 1234], ["20 %", ",", 20], ["+3", ",", 3],
  ])("« %s » (décimale %s) → %d", (brut, dec, attendu) => {
    expect(lireNombre(brut, dec as "," | ".")).toBe(attendu);
  });

  it("vide → absent ; texte → illisible", () => {
    expect(lireNombre("  ", ",")).toBeUndefined();
    expect(lireNombre("gratuit", ",")).toBeNull();
    expect(lireNombre("12,3,4", ",")).toBeNull();
  });

  it("séparateur décimal détecté sur les valeurs", () => {
    expect(detecterSeparateurDecimal(["30,00", "12,50"])).toEqual({ separateur: ",", certain: true });
    expect(detecterSeparateurDecimal(["30.00", "1,234.50"])).toEqual({ separateur: ".", certain: true });
    expect(detecterSeparateurDecimal(["30", "12"]).certain).toBe(false);
  });
});

describe("Dates et heures", () => {
  it.each([
    ["05/01/2026", "jj/mm/aaaa", { date: "2026-01-05" }],
    ["01/05/2026", "mm/jj/aaaa", { date: "2026-01-05" }],
    ["5-1-26", "jj/mm/aaaa", { date: "2026-01-05" }],
    ["2026-01-05", "jj/mm/aaaa", { date: "2026-01-05" }],
    ["2026-01-05T14:30:00Z", "jj/mm/aaaa", { date: "2026-01-05", heure: "14:30:00" }],
    ["05/01/2026 14h30", "jj/mm/aaaa", { date: "2026-01-05", heure: "14:30:00" }],
    ["5 janv. 2026", "jj/mm/aaaa", { date: "2026-01-05" }],
    ["05-août-26", "jj/mm/aaaa", { date: "2026-08-05" }],
    ["46027", "jj/mm/aaaa", { date: "2026-01-05" }],
  ])("« %s » (%s)", (brut, format, attendu) => {
    expect(lireDate(brut, format as "jj/mm/aaaa")).toEqual(attendu);
  });

  it("dates impossibles refusées", () => {
    expect(lireDate("31/02/2026", "jj/mm/aaaa")).toBeNull();
    expect(lireDate("13/13/2026", "jj/mm/aaaa")).toBeNull();
    expect(lireDate("bientôt", "jj/mm/aaaa")).toBeNull();
    expect(lireDate("", "jj/mm/aaaa")).toBeUndefined();
  });

  it("heures", () => {
    expect(lireHeure("9:05")).toBe("09:05:00");
    expect(lireHeure("0,5")).toBe("12:00:00");
    expect(lireHeure("25:00")).toBeNull();
  });

  it("format détecté : jour en premier, mois en premier, ISO, ou ambigu", () => {
    expect(detecterFormatDate(["05/01/2026", "20/01/2026"])).toEqual({ format: "jj/mm/aaaa", ambigu: false });
    expect(detecterFormatDate(["01/05/2026", "01/20/2026"])).toEqual({ format: "mm/jj/aaaa", ambigu: false });
    expect(detecterFormatDate(["2026-01-05"])).toEqual({ format: "aaaa-mm-jj", ambigu: false });
    expect(detecterFormatDate(["03/04/2026"])).toEqual({ format: "jj/mm/aaaa", ambigu: true });
  });
});

// --- Trois structures de fichiers fictives -----------------------------------

const CAISSE = versCsv([
  ...LIGNES_REFERENCE,
  ["", "", "Total", "", "", "27,00"],
], ";");

const RESERVATIONS = versCsv([
  ["Référence réservation", "Date prestation", "Formule", "Participants", "Moyen de paiement", "Total TTC"],
  ["RES-1001", "2026-01-05T10:00:00", "Paddle 1h", "2", "Carte", "30.00"],
  ["RES-1002", "2026-01-06T14:30:00", "Accrobranche parcours vert", "3", "Chèque-vacances", "36.00"],
  ["RES-1003", "2026-01-07T09:00:00", "Paddle 1h", "1", "Carte", "15.00"],
], ",");

async function factures() {
  return classeurFictif((c) => {
    const f = c.addWorksheet("Factures");
    f.addRow(["N° facture", "Date facture", "Client", "Désignation", "Qté", "PU HT", "Montant HT", "Taux TVA"]);
    f.addRow(["F-001", new Date(Date.UTC(2026, 0, 12)), "CE Fictif", "Séminaire team building", 20, 25, 500, 0.2]);
    f.addRow(["F-002", new Date(Date.UTC(2026, 0, 20)), "École fictive", "Sortie scolaire", 30, 10, 300, 0.1]);
    f.addRow(["F-003", new Date(Date.UTC(2026, 0, 25)), "École fictive", "Avoir sortie scolaire", -5, 10, -50, 0.1]);
  });
}

async function lire(nom: string, octets: Uint8Array) {
  return construireApercu(nom, octets, {}, true);
}

describe("Structure 1 : export de caisse (CSV ; virgule décimale, jj/mm)", () => {
  it("association complète proposée, formats détectés", async () => {
    const { entetes, lignes } = await lire("caisse.csv", encoder(CAISSE, "windows-1252"));
    const p = proposer(entetes, lignes, "TTC", null);
    expect(p.origine).toBe("suggestion");
    expect(p.correspondances).toEqual({ date: 0, reference: 1, activite: 2, quantite: 3, prix_unitaire: 4, montant: 5 });
    expect(p.formatDate).toBe("jj/mm/aaaa");
    expect(p.dateAmbigue).toBe(false);
    expect(p.separateurDecimal).toBe(",");
    expect(erreursCorrespondances(p.correspondances, entetes.length)).toEqual([]);
  });

  it("exemple de référence : 42 € de ventes, 15 € remboursés, ligne de total rejetée", async () => {
    const { entetes, lignes } = await lire("caisse.csv", encoder(CAISSE, "windows-1252"));
    const p = proposer(entetes, lignes, "TTC", null);
    const n = normaliserLignes(lignes, p, { base_montant: "TTC", taux_tva: 20 }, JOUR);
    expect(n.map((l) => l.montant_ttc)).toEqual([30, 12, -15, 27]);
    expect(n[0]).toMatchObject({ date_vente: "2026-01-05", reference: "T001", quantite: 2, prix_unitaire: 15, montant_ht: 25, statut: "valide" });
    expect(n[2]).toMatchObject({ est_remboursement: true, statut: "valide" });
    expect(n[3]).toMatchObject({ statut: "rejete", anomalies: expect.arrayContaining(["ligne_de_total", "date_manquante"]) });
    expect(resumer(n)).toMatchObject({ lignes: 4, valides: 3, rejetees: 1, debut: "2026-01-05", fin: "2026-01-20", montantTtc: 27, remboursements: 1 });
  });
});

describe("Structure 2 : réservations en ligne (CSV , point décimal, ISO avec heure)", () => {
  it("association complète proposée, y compris moyen de paiement", async () => {
    const { entetes, lignes } = await lire("resa.csv", encoder(RESERVATIONS, "utf-8"));
    const p = proposer(entetes, lignes, "TTC", null);
    expect(p.correspondances).toEqual({ reference: 0, date: 1, activite: 2, quantite: 3, moyen_paiement: 4, montant: 5 });
    expect(p.formatDate).toBe("aaaa-mm-jj");
    expect(p.separateurDecimal).toBe(".");
    const n = normaliserLignes(lignes, p, { base_montant: "TTC", taux_tva: 20 }, JOUR);
    expect(n[1]).toMatchObject({ date_vente: "2026-01-06", heure: "14:30:00", montant_ttc: 36, moyen_paiement: "Chèque-vacances", quantite: 3 });
    expect(resumer(n)).toMatchObject({ valides: 3, montantTtc: 81 });
  });
});

describe("Structure 3 : factures Excel (montants HT, TVA par ligne)", () => {
  it("association complète proposée : le montant HT est choisi pour une source HT", async () => {
    const { entetes, lignes } = await lire("factures.xlsx", await factures());
    const p = proposer(entetes, lignes, "HT", null);
    expect(p.correspondances).toMatchObject({ reference: 0, date: 1, activite: 3, quantite: 4, prix_unitaire: 5, montant: 6, taux_tva: 7 });
    expect(erreursCorrespondances(p.correspondances, entetes.length)).toEqual([]);
  });

  it("TTC calculé avec le taux de chaque ligne ; l'avoir est un remboursement", async () => {
    const { entetes, lignes } = await lire("factures.xlsx", await factures());
    const p = proposer(entetes, lignes, "HT", null);
    const n = normaliserLignes(lignes, p, { base_montant: "HT", taux_tva: 20 }, JOUR);
    expect(n.map((l) => [l.date_vente, l.montant_ht, l.montant_ttc, l.taux_tva])).toEqual([
      ["2026-01-12", 500, 600, 20], ["2026-01-20", 300, 330, 10], ["2026-01-25", -50, -55, 10],
    ]);
    expect(n[2]).toMatchObject({ est_remboursement: true, statut: "valide" });
  });
});

describe("Modèle mémorisé par source", () => {
  it("un fichier suivant aux colonnes réordonnées reprend le modèle", async () => {
    const { entetes, lignes } = await lire("caisse.csv", encoder(CAISSE, "windows-1252"));
    const p = proposer(entetes, lignes, "TTC", null);
    const modele = versModele(p, entetes);
    expect(modele.correspondances).toMatchObject({ date: "Date", montant: "Montant TTC" });

    const fevrier = versCsv([
      ["Montant TTC", "Activité", "date", "N° transaction"],
      ["8,00", "Buvette", "03/02/2026", "T100"],
    ], ";");
    const suivant = await lire("caisse-fevrier.csv", encoder(fevrier, "utf-8"));
    const p2 = proposer(suivant.entetes, suivant.lignes, "TTC", modele);
    expect(p2.origine).toBe("modele");
    expect(p2.correspondances).toEqual({ montant: 0, activite: 1, date: 2, reference: 3 });
    expect(p2.colonnesManquantes).toEqual(["Quantité", "Prix unitaire"]);
  });

  it("un modèle qui ne retrouve pas la date ou le montant cède la place à une suggestion", () => {
    const modele = { correspondances: { date: "Jour", montant: "CA" }, format_date: "jj/mm/aaaa" as const, separateur_decimal: "," as const };
    expect(appliquerModele(modele, ["Date", "Montant"]).manquantes).toEqual(["Jour", "CA"]);
    expect(proposer(["Date", "Montant"], [["05/01/2026", "3,00"]], "TTC", modele).origine).toBe("suggestion");
  });
});

describe("Contrôles", () => {
  const r: Reglages = { correspondances: { date: 0, montant: 1, quantite: 2, prix_unitaire: 3 }, formatDate: "jj/mm/aaaa", separateurDecimal: "," };
  const source = { base_montant: "TTC" as const, taux_tva: 20 };

  it("association incomplète ou colonne utilisée deux fois", () => {
    expect(erreursCorrespondances({ date: 0 }, 3)).toEqual([{ code: "champ_requis", cle: "montant" }]);
    expect(erreursCorrespondances({ date: 0, montant: 0 }, 3)).toEqual([{ code: "colonne_reutilisee", colonne: 0 }]);
    expect(erreursCorrespondances({ date: 0, montant: 5 }, 3)).toEqual([{ code: "colonne_inconnue", cle: "montant" }]);
  });

  it("anomalies bloquantes et avertissements", () => {
    const n = normaliserLignes([
      ["", "10,00", "1", "10,00"],
      ["32/01/2026", "10,00", "1", "10,00"],
      ["05/01/2026", "", "1", "10,00"],
      ["05/01/2026", "dix", "1", "10,00"],
      ["05/01/2026", "25,00", "2", "10,00"],
      ["05/01/2027", "10,00", "1", "10,00"],
      ["05/01/2026", "0,00", "x", ""],
    ], r, source, JOUR);
    expect(n.map((l) => [l.statut, l.anomalies])).toEqual([
      ["rejete", ["date_manquante"]],
      ["rejete", ["date_invalide"]],
      ["rejete", ["montant_manquant"]],
      ["rejete", ["montant_invalide"]],
      ["averti", ["calcul_incoherent"]],
      ["averti", ["date_future"]],
      ["averti", ["montant_nul", "quantite_invalide"]],
    ]);
  });

  it("choix lus depuis un formulaire : vide = aucune colonne", () => {
    const f = new Map([["c_date", "0"], ["c_montant", "2"], ["c_activite", ""]]);
    expect(correspondancesDepuis((k) => f.get(k))).toEqual({ date: 0, montant: 2 });
    expect(correspondancesDepuis(() => null)).toBeNull();
  });
});
