-- Étape 3 du plan : association des colonnes d'un fichier aux champs
-- normalisés, avec un modèle mémorisé par source. Le fichier suivant d'une
-- même source reprend automatiquement l'association validée.

alter type public.statut_import add value if not exists 'colonnes_associees';

-- Un modèle par source : champ normalisé → en-tête de colonne.
create table public.modeles_colonnes (
  organisation_id     uuid not null references public.organisations (id) on delete cascade,
  source_id           uuid not null,
  correspondances     jsonb not null check (jsonb_typeof(correspondances) = 'object'),
  format_date         text not null check (format_date in ('jj/mm/aaaa', 'mm/jj/aaaa', 'aaaa-mm-jj')),
  separateur_decimal  text not null check (separateur_decimal in (',', '.')),
  mis_a_jour_par      uuid references auth.users (id) on delete set null default auth.uid(),
  mis_a_jour_le       timestamptz not null default now(),
  primary key (source_id),
  foreign key (source_id, organisation_id) references public.sources (id, organisation_id) on delete cascade
);
create index modeles_colonnes_organisation_idx on public.modeles_colonnes (organisation_id);

create trigger modeles_colonnes_organisation_immuable before update on public.modeles_colonnes
  for each row execute function prive.organisation_immuable();
-- Le modèle ne contient que des noms de colonnes : il peut être journalisé.
create trigger modeles_colonnes_journal after insert or update or delete on public.modeles_colonnes
  for each row execute function prive.journaliser();

alter table public.modeles_colonnes enable row level security;

create policy modeles_colonnes_lecture on public.modeles_colonnes
  for select to authenticated using ((select prive.est_membre(organisation_id)));
create policy modeles_colonnes_ajout on public.modeles_colonnes
  for insert to authenticated with check ((select prive.est_admin(organisation_id)));
create policy modeles_colonnes_modification on public.modeles_colonnes
  for update to authenticated
  using ((select prive.est_admin(organisation_id)))
  with check ((select prive.est_admin(organisation_id)));
create policy modeles_colonnes_suppression on public.modeles_colonnes
  for delete to authenticated using ((select prive.est_admin(organisation_id)));

revoke all on public.modeles_colonnes from anon, authenticated;
grant select, insert, delete on public.modeles_colonnes to authenticated;
grant update (correspondances, format_date, separateur_decimal, mis_a_jour_par, mis_a_jour_le)
  on public.modeles_colonnes to authenticated;

-- L'association validée pour un import (champ → numéro de colonne).
alter table public.imports
  add column correspondances     jsonb check (correspondances is null or jsonb_typeof(correspondances) = 'object'),
  add column format_date         text check (format_date in ('jj/mm/aaaa', 'mm/jj/aaaa', 'aaaa-mm-jj')),
  add column separateur_decimal  text check (separateur_decimal in (',', '.'));

grant update (correspondances, format_date, separateur_decimal) on public.imports to authenticated;
