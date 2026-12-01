-- Fusion des sources et doublons (points 4 du MVP et contrainte « une même
-- transaction présente dans plusieurs sources ne s'additionne pas »).
-- Aucune ligne n'est jamais supprimée : on la relie à sa ligne de référence.
--
-- 1. Doublons potentiels (même source) : une ligne au contenu identique
--    (date, heure, n° de transaction, activité, quantité, montant) à une
--    ligne antérieure, dans le même fichier ou dans un import qui chevauche.
--    Ils restent COMPTÉS tant qu'un administrateur ne les a pas écartés :
--    deux ventes identiques peuvent être réelles.
-- 2. Même transaction dans plusieurs sources : même n° de transaction, même
--    date, même montant TTC. Elle est comptée une seule fois, dans la source
--    la plus fiable (priorité la plus basse). Sans n° de transaction, on ne
--    rapproche jamais deux sources : impossible d'être sûr que c'est la même.
--
-- Seules les lignes non rejetées des imports intégrés participent. La
-- décision « écarté » d'un administrateur est conservée d'un calcul à l'autre.

create function public.fusionner_ventes(org uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if not prive.est_admin(org) then
    raise exception 'Action non autorisée' using errcode = '42501';
  end if;

  update public.lignes_ventes set doublon_de = null, doublon_type = null
  where organisation_id = org and (doublon_de is not null or doublon_type is not null);

  -- 1. Doublons potentiels, même source.
  with eligibles as (
    select l.id, l.source_id, l.date_vente, l.heure, l.reference, l.activite, l.quantite, l.montant,
           i.importe_le, l.import_id, l.numero_ligne
    from public.lignes_ventes l
    join public.imports i on i.id = l.import_id
    where l.organisation_id = org and l.statut <> 'rejete' and i.statut = 'integre'
  ),
  gardees as (
    select id, first_value(id) over (
      partition by source_id, date_vente, heure, reference, activite, quantite, montant
      order by importe_le, import_id, numero_ligne) as garde
    from eligibles
  )
  update public.lignes_ventes l set doublon_de = g.garde, doublon_type = 'potentiel'
  from gardees g where l.id = g.id and g.garde <> g.id;

  -- 2. Même transaction dans plusieurs sources.
  with eligibles as (
    select l.id, l.source_id, l.import_id, l.numero_ligne, l.date_vente, l.montant_ttc,
           lower(btrim(l.reference)) as ref, s.priorite
    from public.lignes_ventes l
    join public.imports i on i.id = l.import_id
    join public.sources s on s.id = l.source_id
    where l.organisation_id = org and l.statut <> 'rejete' and i.statut = 'integre'
      and l.doublon_de is null and nullif(btrim(l.reference), '') is not null
  ),
  numerotees as (
    -- Un ticket peut avoir deux lignes de même montant : on apparie la 1re
    -- de chaque source entre elles, puis la 2e, etc.
    select e.*, row_number() over (
      partition by e.source_id, e.ref, e.date_vente, e.montant_ttc order by e.import_id, e.numero_ligne) as occurrence
    from eligibles e
  ),
  gardees as (
    select id, source_id,
      first_value(id) over w as garde,
      first_value(source_id) over w as source_gardee
    from numerotees
    window w as (partition by ref, date_vente, montant_ttc, occurrence order by priorite, source_id)
  )
  update public.lignes_ventes l set doublon_de = g.garde, doublon_type = 'autre_source'
  from gardees g where l.id = g.id and g.source_id <> g.source_gardee;

  -- Une décision n'a de sens que pour un doublon potentiel.
  update public.lignes_ventes set doublon_ecarte = false
  where organisation_id = org and doublon_ecarte and doublon_type is distinct from 'potentiel';

  select count(*) into n from public.lignes_ventes where organisation_id = org and doublon_type is not null;
  return n;
end;
$$;

-- Décision d'un administrateur sur les doublons potentiels : d'un import
-- entier, ou d'une seule ligne. Réversible.
create function public.decider_doublons(org uuid, import uuid, ecarter boolean, ligne bigint default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if not prive.est_admin(org) then
    raise exception 'Action non autorisée' using errcode = '42501';
  end if;
  update public.lignes_ventes l set doublon_ecarte = ecarter
  where l.organisation_id = org and l.import_id = decider_doublons.import
    and l.doublon_type = 'potentiel' and (decider_doublons.ligne is null or l.id = decider_doublons.ligne);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Une ligne compte-t-elle dans les indicateurs ? Seule définition, utilisée partout.
create function prive.ligne_comptee(statut public.statut_ligne, doublon_type text, doublon_ecarte boolean)
returns boolean
language sql immutable set search_path = '' as $$
  select statut <> 'rejete'
    and (doublon_type is null or (doublon_type = 'potentiel' and not doublon_ecarte));
$$;

revoke all on function public.fusionner_ventes(uuid), public.decider_doublons(uuid, uuid, boolean, bigint),
  prive.ligne_comptee(public.statut_ligne, text, boolean) from public, anon;
grant execute on function public.fusionner_ventes(uuid), public.decider_doublons(uuid, uuid, boolean, bigint),
  prive.ligne_comptee(public.statut_ligne, text, boolean) to authenticated;
