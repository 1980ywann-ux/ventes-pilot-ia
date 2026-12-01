// Choix de la période et vérification du commentaire IA (code pur).
import { describe, expect, it } from "vitest";
import { chiffresNonRetrouves } from "@/lib/ia/verification";
import { lireFiltres, periodePrecedente, variation } from "@/lib/ventes/indicateurs";

const bornes = { premiere_vente: "2025-11-14", derniere_vente: "2026-03-09", activites: [] };

describe("Périodes", () => {
  it("par défaut : le mois de la dernière vente", () => {
    expect(lireFiltres({}, bornes)).toMatchObject({ periode: "mois", debut: "2026-03-01", fin: "2026-03-31" });
  });
  it("3 et 12 derniers mois, toute la période", () => {
    expect(lireFiltres({ periode: "trimestre" }, bornes)).toMatchObject({ debut: "2026-01-01", fin: "2026-03-31" });
    expect(lireFiltres({ periode: "annee" }, bornes)).toMatchObject({ debut: "2025-04-01", fin: "2026-03-31" });
    expect(lireFiltres({ periode: "tout" }, bornes)).toMatchObject({ debut: "2025-11-01", fin: "2026-03-31" });
  });
  it("dates modifiées à la main : période personnalisée", () => {
    expect(lireFiltres({ periode: "mois", du: "2026-03-01", au: "2026-03-15" }, bornes))
      .toMatchObject({ periode: "personnalisee", debut: "2026-03-01", fin: "2026-03-15" });
  });
  it("dates invalides refusées ; filtres nettoyés", () => {
    expect(lireFiltres({ du: "2026-03-15", au: "2026-03-01" }, bornes)).toBeNull();
    expect(lireFiltres({ du: "hier" }, bornes)).toBeNull();
    expect(lireFiltres({ source: "pas-un-uuid" }, bornes)?.source).toBeNull();
  });
  it("période précédente : mois civils précédents, sinon même durée", () => {
    expect(periodePrecedente("2026-03-01", "2026-03-31")).toEqual({ debut: "2026-02-01", fin: "2026-02-28" });
    expect(periodePrecedente("2026-01-01", "2026-03-31")).toEqual({ debut: "2025-10-01", fin: "2025-12-31" });
    expect(periodePrecedente("2026-03-10", "2026-03-16")).toEqual({ debut: "2026-03-03", fin: "2026-03-09" });
  });
  it("variation : null sans comparaison possible", () => {
    expect(variation(110, 100)).toBe(10);
    expect(variation(100, 0)).toBeNull();
    expect(variation(100, null)).toBeNull();
  });
});

describe("Commentaire IA : aucun chiffre inventé", () => {
  const donnees = { totaux: { ca_net_ttc: 1234.56, nb_transactions: 48 }, variation: 12.5 };
  it("les chiffres fournis passent, sous leurs écritures françaises", () => {
    expect(chiffresNonRetrouves("Le CA net atteint 1 234,56 € (environ 1 235 €) pour 48 transactions, +12,5 %.", donnees)).toEqual([]);
  });
  it("un chiffre absent des indicateurs est signalé", () => {
    expect(chiffresNonRetrouves("Le panier moyen est de 25,72 € pour 48 transactions.", donnees)).toEqual(["25,72"]);
  });
});
