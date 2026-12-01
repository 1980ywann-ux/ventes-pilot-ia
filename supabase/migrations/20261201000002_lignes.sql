-- Étapes 4 et 5 du plan : normalisation des lignes et contrôle qualité.
-- Chaque ligne d'un fichier devient une ligne de vente aux champs
-- normalisés, avec son statut (valide, à vérifier, rejetée) et ses anomalies.
-- Les lignes ne sont jamais journalisées : le journal ne contient aucun
-- contenu de ventes (PRD section 13).

alter type public.statut_import add value if not exists 'integre';

-- Taux de TVA utilisé pour passer du HT au TTC (ou l'inverse) quand le
-- fichier ne donne pas le taux de chaque ligne. 20 % par défaut.
alter table public.sources
  add column taux_tva numeric(5, 2) not null default 20 check (taux_tva between 0 and 30);

-- Résultat de l'intégration, gardé sur l'import.
alter table public.imports
  add column periode_debut  date,
  add column periode_fin    date,
  add column resume         jsonb check (resume is null or jsonb_typeof(resume) = 'object'),
  add column integre_le     timestamptz,
  add constraint imports_periode check (periode_debut is null or periode_fin >= periode_debut),
  -- Permet aux lignes de vérifier entreprise et source de leur import.
  add constraint imports_id_source_organisation_unique unique (id, source_id, organisation_id);

grant update (periode_debut, periode_fin, resume, integre_le) on public.imports to authenticated;

create type public.statut_ligne as enum ('valide', 'averti', 'rejete');

create table public.lignes_ventes (
  id                 bigint generated always as identity primary key,
  organisation_id    uuid not null references public.organisations (id) on delete cascade,
  import_id          uuid not null,
  source_id          uuid not null,
  numero_ligne       integer not null check (numero_ligne >= 2),
  date_vente         date,
  heure              time,
  reference          text check (char_length(reference) <= 200),
  activite           text check (char_length(activite) <= 200),
  categorie          text check (char_length(categorie) <= 200),
  quantite           numeric(14, 3) not null default 1,
  prix_unitaire      numeric(14, 2),
  montant            numeric(14, 2),
  montant_ttc        numeric(14, 2),
  montant_ht         numeric(14, 2),
  taux_tva           numeric(5, 2) not null,
  moyen_paiement     text check (char_length(moyen_paiement) <= 200),
  est_remboursement  boolean not null default false,
  statut             public.statut_ligne not null,
  anomalies          text[] not null default '{}',
  -- Doublons (fonction fusionner_ventes) : ligne de référence et nature.
  --   potentiel    : même source, contenu identique. Compté tant qu'un
  --                  administrateur ne l'a pas écarté (doublon_ecarte).
  --   autre_source : même transaction dans une source plus fiable. Jamais
  --                  additionné, mais gardé et visible.
  -- Si la ligne de référence disparaît (import supprimé), doublon_de passe à
  -- null et la fusion est recalculée aussitôt.
  doublon_de         bigint references public.lignes_ventes (id) on delete set null,
  doublon_type       text check (doublon_type in ('potentiel', 'autre_source')),
  doublon_ecarte     boolean not null default false,
  unique (import_id, numero_ligne),
  -- Import, source et entreprise sont cohérents : vérifié par la base elle-même.
  foreign key (import_id, source_id, organisation_id)
    references public.imports (id, source_id, organisation_id) on delete cascade,
  -- Une ligne comptée a toujours une date et un montant.
  check (statut = 'rejete' or (date_vente is not null and montant is not null))
);
create index lignes_ventes_organisation_date_idx on public.lignes_ventes (organisation_id, date_vente);
create index lignes_ventes_import_idx on public.lignes_ventes (import_id, numero_ligne);
create index lignes_ventes_doublon_idx on public.lignes_ventes (doublon_de) where doublon_de is not null;

create trigger lignes_ventes_organisation_immuable before update on public.lignes_ventes
  for each row execute function prive.organisation_immuable();

alter table public.lignes_ventes enable row level security;

create policy lignes_ventes_lecture on public.lignes_ventes
  for select to authenticated using ((select prive.est_membre(organisation_id)));
create policy lignes_ventes_ajout on public.lignes_ventes
  for insert to authenticated with check ((select prive.est_admin(organisation_id)));
create policy lignes_ventes_suppression on public.lignes_ventes
  for delete to authenticated using ((select prive.est_admin(organisation_id)));

-- Une ligne déposée ne se modifie pas : on réintègre le fichier. Seule la
-- fusion (fonction fusionner_ventes) renseigne doublon_de.
revoke all on public.lignes_ventes from anon, authenticated;
grant select, insert, delete on public.lignes_ventes to authenticated;
