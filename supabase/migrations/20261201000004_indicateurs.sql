-- Indicateurs de ventes (points 5 et 6 du MVP). Calculés ici, en SQL
-- déterministe : jamais par l'IA.
--
-- Fonctions « security invoker » : elles s'exécutent avec les droits de
-- l'utilisateur, donc la RLS s'applique ; un non-membre n'obtient rien.
--
-- Ventes comptées : voir prive.ligne_comptee (lignes non rejetées d'imports
-- intégrés, hors même transaction d'une autre source et hors doublons
-- potentiels écartés par un administrateur).
-- Montants en TTC (le HT est aussi donné pour le CA).
--   ventes brutes  = somme des lignes positives
--   remboursements = somme des lignes négatives (en valeur absolue)
--   CA net         = ventes brutes - remboursements
-- Transaction : même source, même jour, même n° de transaction ; une ligne
-- sans n° de transaction est une transaction à elle seule. Le panier moyen
-- est le montant moyen des transactions positives.

create function public.indicateurs_ventes(
  org uuid, debut date, fin date, source uuid default null, activite text default null
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with v as (
    select l.*
    from public.lignes_ventes l
    join public.imports i on i.id = l.import_id
    where l.organisation_id = org and i.statut = 'integre'
      and prive.ligne_comptee(l.statut, l.doublon_type, l.doublon_ecarte)
      and l.date_vente between debut and fin
      and (indicateurs_ventes.source is null or l.source_id = indicateurs_ventes.source)
      and (indicateurs_ventes.activite is null or coalesce(l.activite, '') = indicateurs_ventes.activite)
  ),
  tx as (
    select source_id, date_vente, coalesce(lower(btrim(reference)), 'ligne ' || id) as cle,
           sum(montant_ttc) as ttc
    from v group by 1, 2, 3
  ),
  ventes as (select * from tx where ttc > 0)
  select jsonb_build_object(
    'totaux', (
      select jsonb_build_object(
        'ventes_brutes_ttc', coalesce(sum(montant_ttc) filter (where montant_ttc > 0), 0),
        'remboursements_ttc', coalesce(-sum(montant_ttc) filter (where montant_ttc < 0), 0),
        'ca_net_ttc', coalesce(sum(montant_ttc), 0),
        'ca_net_ht', coalesce(sum(montant_ht), 0),
        'nb_remboursements', count(*) filter (where montant_ttc < 0),
        'quantite', coalesce(sum(quantite) filter (where montant_ttc > 0), 0),
        'nb_lignes', count(*),
        'nb_transactions', (select count(*) from ventes),
        'panier_moyen_ttc', (select round(avg(ttc), 2) from ventes),
        'premiere_vente', min(date_vente),
        'derniere_vente', max(date_vente)
      ) from v
    ),
    'par_jour', coalesce((
      select jsonb_agg(jsonb_build_object('date', d, 'ca_net_ttc', ca, 'nb_transactions', n) order by d)
      from (select date_vente as d, sum(ttc) as ca, count(*) filter (where ttc > 0) as n from tx group by 1) j
    ), '[]'::jsonb),
    'par_mois', coalesce((
      select jsonb_agg(jsonb_build_object('mois', to_char(m.mois, 'YYYY-MM'), 'ca_net_ttc', m.ca,
        'ventes_brutes_ttc', m.vb, 'remboursements_ttc', m.rb, 'quantite', m.q, 'nb_transactions', coalesce(t.n, 0))
        order by m.mois)
      from (
        select date_trunc('month', date_vente)::date as mois, sum(montant_ttc) as ca,
               coalesce(sum(montant_ttc) filter (where montant_ttc > 0), 0) as vb,
               coalesce(-sum(montant_ttc) filter (where montant_ttc < 0), 0) as rb,
               coalesce(sum(quantite) filter (where montant_ttc > 0), 0) as q
        from v group by 1
      ) m
      left join (
        select date_trunc('month', date_vente)::date as mois, count(*) filter (where ttc > 0) as n from tx group by 1
      ) t using (mois)
    ), '[]'::jsonb),
    'par_jour_semaine', coalesce((
      select jsonb_agg(jsonb_build_object('jour', j, 'ca_net_ttc', ca) order by j)
      from (select extract(isodow from date_vente)::int as j, sum(montant_ttc) as ca from v group by 1) s
    ), '[]'::jsonb),
    'par_activite', coalesce((
      select jsonb_agg(jsonb_build_object('activite', a, 'ca_net_ttc', ca, 'quantite', q, 'nb_lignes', n) order by ca desc, a)
      from (
        select coalesce(activite, 'Non précisée') as a, sum(montant_ttc) as ca,
               coalesce(sum(quantite) filter (where montant_ttc > 0), 0) as q, count(*) as n
        from v group by 1 order by 2 desc, 1 limit 20
      ) s
    ), '[]'::jsonb),
    'par_paiement', coalesce((
      select jsonb_agg(jsonb_build_object('moyen', m, 'ca_net_ttc', ca) order by ca desc, m)
      from (select moyen_paiement as m, sum(montant_ttc) as ca from v where moyen_paiement is not null group by 1 order by 2 desc limit 10) s
    ), '[]'::jsonb),
    'par_source', coalesce((
      select jsonb_agg(jsonb_build_object('source_id', s.id, 'nom', s.nom, 'ca_net_ttc', x.ca, 'nb_lignes', x.n) order by x.ca desc, s.nom)
      from (select source_id, sum(montant_ttc) as ca, count(*) as n from v group by 1) x
      join public.sources s on s.id = x.source_id
    ), '[]'::jsonb)
  );
$$;

-- Qualité des données d'une période : ce qui est écarté, signalé ou à décider.
create function public.qualite_ventes(org uuid, debut date, fin date)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'nb_lignes', count(*),
    'comptees', count(*) filter (where prive.ligne_comptee(l.statut, l.doublon_type, l.doublon_ecarte)),
    'averties', count(*) filter (where l.statut = 'averti' and prive.ligne_comptee(l.statut, l.doublon_type, l.doublon_ecarte)),
    'rejetees', count(*) filter (where l.statut = 'rejete'),
    'doublons_potentiels', count(*) filter (where l.doublon_type = 'potentiel' and not l.doublon_ecarte),
    'doublons_ecartes', count(*) filter (where l.doublon_type = 'potentiel' and l.doublon_ecarte),
    'autres_sources', count(*) filter (where l.doublon_type = 'autre_source'),
    'imports', count(distinct l.import_id)
  )
  from public.lignes_ventes l
  join public.imports i on i.id = l.import_id
  where l.organisation_id = org and i.statut = 'integre'
    and (l.date_vente between debut and fin
         or (l.date_vente is null and i.periode_debut <= fin and i.periode_fin >= debut));
$$;

-- Bornes des ventes et activités disponibles, pour les filtres.
create function public.filtres_ventes(org uuid)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with v as (
    select l.date_vente, l.activite, l.montant_ttc
    from public.lignes_ventes l
    join public.imports i on i.id = l.import_id
    where l.organisation_id = org and i.statut = 'integre'
      and prive.ligne_comptee(l.statut, l.doublon_type, l.doublon_ecarte)
  )
  select jsonb_build_object(
    'premiere_vente', (select min(date_vente) from v),
    'derniere_vente', (select max(date_vente) from v),
    'activites', coalesce((
      select jsonb_agg(a order by ca desc, a)
      from (select activite as a, sum(montant_ttc) as ca from v where activite is not null group by 1 order by 2 desc, 1 limit 300) s
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.indicateurs_ventes(uuid, date, date, uuid, text), public.qualite_ventes(uuid, date, date),
  public.filtres_ventes(uuid) from public, anon;
grant execute on function public.indicateurs_ventes(uuid, date, date, uuid, text), public.qualite_ventes(uuid, date, date),
  public.filtres_ventes(uuid) to authenticated;
