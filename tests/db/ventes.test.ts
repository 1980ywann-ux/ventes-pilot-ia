// Lignes de ventes, modèles de colonnes, fusion des sources et indicateurs :
// isolation entre entreprises et exactitude des calculs, sur données fictives.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { enAdmin, enTantQue, ecrire, erreur, fermer, lire } from "./aide";
import { creerJeuFictif, type JeuFictif } from "./jeu-fictif";

let j: JeuFictif;
let sourceEnLigneA: string;
let n = 0;

type Ligne = { date: string; ref?: string | null; activite?: string; montant: number; quantite?: number; statut?: string };

/** Crée un import intégré et ses lignes, en tant qu'administrateur. */
async function importIntegre(uid: string, org: string, source: string, lignes: Ligne[], importeLe = new Date()) {
  const id = randomUUID();
  const empreinte = (++n).toString(16).padStart(64, "0");
  await enTantQue(uid, async (c) => {
    await c.query(
      `insert into public.imports (id, organisation_id, source_id, nom_fichier, taille_octets, empreinte_sha256, format, chemin_stockage, importe_le)
       values ($1::uuid, $2::uuid, $3, 'f.csv', 10, $4::text, 'csv', $2::text || '/' || $1::text || '/' || $4 || '.csv', $5)`,
      [id, org, source, empreinte, importeLe]);
    let numero = 2;
    for (const l of lignes) {
      await c.query(
        `insert into public.lignes_ventes (organisation_id, import_id, source_id, numero_ligne, date_vente, reference, activite,
           quantite, montant, montant_ttc, montant_ht, taux_tva, est_remboursement, statut)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9::numeric, $9::numeric, round($9::numeric / 1.2, 2), 20, $9::numeric < 0, $10::public.statut_ligne)`,
        [org, id, source, numero++, l.date, l.ref ?? null, l.activite ?? null, l.quantite ?? 1, l.montant, l.statut ?? "valide"]);
    }
    await c.query("update public.imports set statut = 'integre' where id = $1", [id]);
    await c.query("select public.fusionner_ventes($1)", [org]);
  });
  return id;
}

type Indicateurs = {
  totaux: Record<string, number | string | null>;
  par_mois: { mois: string; ca_net_ttc: number }[];
  par_activite: { activite: string; ca_net_ttc: number }[];
  par_source: { nom: string; ca_net_ttc: number }[];
};

async function indicateurs(uid: string, org: string, extra: { source?: string; activite?: string } = {}) {
  const [{ r }] = await lire<{ r: Indicateurs }>(uid,
    "select public.indicateurs_ventes($1, '2026-01-01', '2026-12-31', $2, $3) as r", [org, extra.source ?? null, extra.activite ?? null]);
  return r;
}
const num = (v: unknown) => Number(v);

beforeAll(async () => {
  j = await creerJeuFictif("ventes.");
  sourceEnLigneA = await enTantQue(j.alice, async (c) =>
    (await c.query(
      "insert into public.sources (organisation_id, nom, type, base_montant, priorite) values ($1, 'Réservations', 'en_ligne', 'TTC', 2) returning id",
      [j.orgA])).rows[0].id as string);
});
afterAll(fermer);

describe("Exemple de référence : ventes brutes, remboursement, CA net", () => {
  let imp: string;
  beforeAll(async () => {
    imp = await importIntegre(j.alice, j.orgA, j.sourceA, [
      { date: "2026-01-05", ref: "T001", activite: "Activité A – Paddle", montant: 30, quantite: 2 },
      { date: "2026-01-06", ref: "T002", activite: "Activité B – Accrobranche été", montant: 12 },
      { date: "2026-01-20", ref: "R001", activite: "Activité A – Paddle", montant: -15 },
      { date: "2026-01-21", montant: 99, statut: "rejete" },
    ]);
  });
  afterAll(async () => {
    await ecrire(j.alice, "delete from public.imports where id = $1", [imp]);
  });

  it("ventes brutes 42, remboursements 15, CA net 27, 2 transactions, panier moyen 21", async () => {
    const { totaux } = await indicateurs(j.arthur, j.orgA);
    expect(num(totaux.ventes_brutes_ttc)).toBe(42);
    expect(num(totaux.remboursements_ttc)).toBe(15);
    expect(num(totaux.ca_net_ttc)).toBe(27);
    expect(num(totaux.nb_transactions)).toBe(2);
    expect(num(totaux.nb_remboursements)).toBe(1);
    expect(num(totaux.panier_moyen_ttc)).toBe(21);
    expect(num(totaux.quantite)).toBe(3);
  });

  it("une ligne rejetée ne compte jamais", async () => {
    const { totaux } = await indicateurs(j.alice, j.orgA);
    expect(num(totaux.nb_lignes)).toBe(3);
  });

  it("évolution mensuelle et classement des activités", async () => {
    const r = await indicateurs(j.alice, j.orgA);
    expect(r.par_mois).toEqual([expect.objectContaining({ mois: "2026-01", ca_net_ttc: 27 })]);
    expect(r.par_activite[0]).toMatchObject({ activite: "Activité A – Paddle", ca_net_ttc: 15 });
  });

  it("filtres par activité et par source", async () => {
    expect(num((await indicateurs(j.alice, j.orgA, { activite: "Activité B – Accrobranche été" })).totaux.ca_net_ttc)).toBe(12);
    expect(num((await indicateurs(j.alice, j.orgA, { source: sourceEnLigneA })).totaux.ca_net_ttc)).toBe(0);
  });

  it("B n'obtient aucun indicateur de A, même en appelant la fonction", async () => {
    const { totaux } = await indicateurs(j.bea, j.orgA);
    expect(num(totaux.nb_lignes)).toBe(0);
    expect(num(totaux.ca_net_ttc)).toBe(0);
  });
});

describe("Doublons potentiels : signalés, jamais écartés automatiquement", () => {
  let premier: string;
  let second: string;
  beforeAll(async () => {
    premier = await importIntegre(j.alice, j.orgA, j.sourceA, [
      { date: "2026-02-01", ref: "T10", activite: "Kayak", montant: 20 },
      { date: "2026-02-02", ref: "T11", activite: "Kayak", montant: 20 },
    ], new Date("2026-03-01"));
    // Export qui chevauche le premier : T11 y figure de nouveau.
    second = await importIntegre(j.alice, j.orgA, j.sourceA, [
      { date: "2026-02-02", ref: "T11", activite: "Kayak", montant: 20 },
      { date: "2026-02-03", ref: "T12", activite: "Kayak", montant: 20 },
    ], new Date("2026-03-02"));
  });
  afterAll(async () => {
    await ecrire(j.alice, "delete from public.imports where id = any($1)", [[premier, second]]);
  });

  const caFevrier = async () => {
    const [{ r }] = await lire<{ r: Indicateurs }>(j.alice, "select public.indicateurs_ventes($1, '2026-02-01', '2026-02-28') as r", [j.orgA]);
    return num(r.totaux.ca_net_ttc);
  };

  it("la ligne répétée est reliée à l'originale, mais reste comptée", async () => {
    const doublons = await lire<{ import_id: string; doublon_type: string }>(j.alice,
      "select import_id, doublon_type from public.lignes_ventes where doublon_de is not null and organisation_id = $1", [j.orgA]);
    expect(doublons).toEqual([{ import_id: second, doublon_type: "potentiel" }]);
    expect(await caFevrier()).toBe(80);
  });

  it("l'administrateur l'écarte : elle ne compte plus ; il revient en arrière : elle recompte", async () => {
    await lire(j.alice, "select public.decider_doublons($1, $2, true)", [j.orgA, second]);
    expect(await caFevrier()).toBe(60);
    const [{ r }] = await lire<{ r: Record<string, number> }>(j.alice, "select public.qualite_ventes($1, '2026-02-01', '2026-02-28') as r", [j.orgA]);
    expect(r).toMatchObject({ doublons_ecartes: 1, doublons_potentiels: 0 });
    await lire(j.alice, "select public.decider_doublons($1, $2, false)", [j.orgA, second]);
    expect(await caFevrier()).toBe(80);
  });

  it("la décision survit à un nouveau calcul de la fusion", async () => {
    await lire(j.alice, "select public.decider_doublons($1, $2, true)", [j.orgA, second]);
    await lire(j.alice, "select public.fusionner_ventes($1)", [j.orgA]);
    expect(await caFevrier()).toBe(60);
  });

  it("le lecteur et l'autre entreprise ne peuvent ni décider ni relancer la fusion", async () => {
    expect(await erreur(j.arthur, "select public.decider_doublons($1, $2, false)", [j.orgA, second])).toMatch(/non autorisée/);
    expect(await erreur(j.bea, "select public.decider_doublons($1, $2, false)", [j.orgA, second])).toMatch(/non autorisée/);
    expect(await erreur(j.bea, "select public.fusionner_ventes($1)", [j.orgA])).toMatch(/non autorisée/);
  });
});

describe("Même transaction dans deux sources : comptée une fois", () => {
  let caisse: string;
  let enLigne: string;
  beforeAll(async () => {
    caisse = await importIntegre(j.alice, j.orgA, j.sourceA, [
      { date: "2026-04-10", ref: "RES-1", activite: "Paddle", montant: 40 },
      { date: "2026-04-10", ref: "T50", activite: "Buvette", montant: 5 },
    ]);
    enLigne = await importIntegre(j.alice, j.orgA, sourceEnLigneA, [
      { date: "2026-04-10", ref: "res-1", activite: "Paddle (réservation)", montant: 40 },
      { date: "2026-04-11", ref: "RES-2", activite: "Paddle (réservation)", montant: 40 },
      { date: "2026-04-11", activite: "Sans référence", montant: 40 },
    ]);
  });
  afterAll(async () => {
    await ecrire(j.alice, "delete from public.imports where id = any($1)", [[caisse, enLigne]]);
  });

  it("gardée dans la source prioritaire, l'autre ligne reste visible sans être additionnée", async () => {
    const [{ r }] = await lire<{ r: Indicateurs }>(j.alice, "select public.indicateurs_ventes($1, '2026-04-01', '2026-04-30') as r", [j.orgA]);
    expect(num(r.totaux.ca_net_ttc)).toBe(125);
    const lignes = await lire<{ source_id: string; doublon_type: string | null }>(j.alice,
      "select source_id, doublon_type from public.lignes_ventes where reference ilike 'res-1'");
    expect(lignes).toEqual(expect.arrayContaining([
      { source_id: j.sourceA, doublon_type: null },
      { source_id: sourceEnLigneA, doublon_type: "autre_source" },
    ]));
  });

  it("supprimer l'import prioritaire fait recompter la vente dans l'autre source", async () => {
    await ecrire(j.alice, "delete from public.imports where id = $1", [caisse]);
    await lire(j.alice, "select public.fusionner_ventes($1)", [j.orgA]);
    const [{ r }] = await lire<{ r: Indicateurs }>(j.alice, "select public.indicateurs_ventes($1, '2026-04-01', '2026-04-30') as r", [j.orgA]);
    expect(num(r.totaux.ca_net_ttc)).toBe(120);
  });
});

describe("Isolation des lignes et des modèles", () => {
  let imp: string;
  beforeAll(async () => {
    imp = await importIntegre(j.alice, j.orgA, j.sourceA, [{ date: "2026-05-01", ref: "Z1", montant: 10 }]);
    await enTantQue(j.alice, (c) => c.query(
      `insert into public.modeles_colonnes (organisation_id, source_id, correspondances, format_date, separateur_decimal)
       values ($1, $2, '{"date":"Date","montant":"Montant TTC"}', 'jj/mm/aaaa', ',')`, [j.orgA, j.sourceA]));
  });

  it("B ne voit ni les lignes ni les modèles de A", async () => {
    expect(await lire(j.bea, "select * from public.lignes_ventes where organisation_id = $1", [j.orgA])).toEqual([]);
    expect(await lire(j.bea, "select * from public.modeles_colonnes where organisation_id = $1", [j.orgA])).toEqual([]);
  });

  it("le lecteur de A voit lignes et modèle, sans pouvoir les modifier", async () => {
    expect((await lire(j.arthur, "select * from public.lignes_ventes where import_id = $1", [imp])).length).toBe(1);
    expect((await lire(j.arthur, "select * from public.modeles_colonnes")).length).toBe(1);
    expect(await ecrire(j.arthur, "delete from public.lignes_ventes where import_id = $1", [imp])).toBe(0);
    expect(await ecrire(j.arthur, "update public.modeles_colonnes set format_date = 'mm/jj/aaaa'")).toBe(0);
    expect(await erreur(j.arthur,
      `insert into public.lignes_ventes (organisation_id, import_id, source_id, numero_ligne, date_vente, montant, taux_tva, statut)
       values ($1, $2, $3, 99, '2026-05-01', 1, 20, 'valide')`, [j.orgA, imp, j.sourceA])).toMatch(/row-level security/);
  });

  it("B ne peut pas glisser une ligne dans un import de A, ni dans le sien avec la source de A", async () => {
    expect(await erreur(j.bea,
      `insert into public.lignes_ventes (organisation_id, import_id, source_id, numero_ligne, date_vente, montant, taux_tva, statut)
       values ($1, $2, $3, 99, '2026-05-01', 1, 20, 'valide')`, [j.orgA, imp, j.sourceA])).toMatch(/row-level security/);
    const impB = await importIntegre(j.bea, j.orgB, j.sourceB, [{ date: "2026-05-01", montant: 1 }]);
    expect(await erreur(j.bea,
      `insert into public.lignes_ventes (organisation_id, import_id, source_id, numero_ligne, date_vente, montant, taux_tva, statut)
       values ($1, $2, $3, 99, '2026-05-01', 1, 20, 'valide')`, [j.orgB, impB, j.sourceA])).toMatch(/foreign key|violates/);
  });

  it("une ligne ne se modifie pas directement (doublon compris)", async () => {
    expect(await erreur(j.alice, "update public.lignes_ventes set montant = 1000 where import_id = $1", [imp])).toMatch(/permission denied/);
    expect(await erreur(j.alice, "update public.lignes_ventes set doublon_ecarte = true where import_id = $1", [imp])).toMatch(/permission denied/);
  });

  it("une ligne comptée a toujours une date et un montant", async () => {
    expect(await erreur(j.alice,
      `insert into public.lignes_ventes (organisation_id, import_id, source_id, numero_ligne, montant, taux_tva, statut)
       values ($1, $2, $3, 98, 1, 20, 'valide')`, [j.orgA, imp, j.sourceA])).toMatch(/check constraint/);
  });

  it("le journal ne contient aucun contenu de ventes", async () => {
    const [{ n: lignes }] = await enAdmin<{ n: string }>("select count(*) as n from public.journal_audit where objet = 'lignes_ventes'");
    expect(Number(lignes)).toBe(0);
  });
});
