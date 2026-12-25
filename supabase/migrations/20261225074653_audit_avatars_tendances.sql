-- Audit : avatars internes, écriture exclusivement via l'action serveur, dates civiles de Lubumbashi.
-- Les anciens chemins UUID restent lisibles lorsqu'ils sont actifs ; aucune donnée existante supprimée.
create or replace function atlas_regles.photo_profil_visible(p_chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not atlas_prive.compte_restreint() and exists (
    select from public.profiles p
    where p.photo = p_chemin and p.desactive_le is null and (
      p.id = auth.uid() or exists (
        select from public.user_roles moi
        join public.user_roles titulaire on titulaire.organization_id = moi.organization_id
        where moi.user_id = auth.uid() and titulaire.user_id = p.id
          and moi.role in ('super_admin','gerant','responsable_departement','daf')
          and titulaire.role in ('super_admin','gerant','responsable_departement','daf')
      )
    )
  );
$$;
-- Aucun dépôt/retrait direct depuis les sessions web : seuls les octets normalisés côté serveur entrent.
drop policy avatars_depot on storage.objects;
drop policy avatars_retrait on storage.objects;

create or replace function atlas_prive.montants_periode(p_org uuid, p_debut date, p_fin date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'signe_ht_usd', (select coalesce(sum(case when devise = 'CDF' then total_ht / taux_cdf else total_ht end), 0)
                       from public.devis where organization_id = p_org and statut = 'signe'
                        and signe_le >= (p_debut::timestamp at time zone 'Africa/Lubumbashi')
                        and signe_le < ((p_fin + 1)::timestamp at time zone 'Africa/Lubumbashi')),
    'facture_ht_usd', (select coalesce(sum(case when devise = 'CDF' then total_ht / taux_cdf else total_ht end), 0)
                         from public.factures where organization_id = p_org and statut not in ('brouillon', 'annulee')
                          and date_emission between p_debut and p_fin),
    'encaisse_usd', (select coalesce(sum(case when p.devise = 'CDF' then p.montant / f.taux_cdf else p.montant end), 0)
                       from public.paiements p join public.factures f on f.id = p.facture_id
                      where p.organization_id = p_org and p.date_paiement between p_debut and p_fin),
    'dossiers', (select count(*) from public.dossiers where organization_id = p_org
                   and date_reception between p_debut and p_fin)
  );
$$;
revoke all on function atlas_prive.montants_periode(uuid, date, date) from public, anon, authenticated, service_role;

-- Douze derniers mois, mois en cours comparé à la même période du mois précédent,
-- et les cinq services au plus fort chiffre d'affaires signé de l'année.
create or replace function atlas_prive.rapport_tendances(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_jour date := (now() at time zone 'Africa/Lubumbashi')::date;
  v_mois date := date_trunc('month', v_jour)::date;
  v_annee date := date_trunc('year', v_jour)::date;
begin
  if not atlas_regles.has_permission(p_org, 'reports.read') then
    raise exception 'Rapports non autorisés' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'mois', (
      select jsonb_agg(jsonb_build_object('mois', to_char(m, 'YYYY-MM'))
               || atlas_prive.montants_periode(p_org, m::date, least((m + interval '1 month')::date - 1, v_jour)) order by m)
      from generate_series(v_mois - interval '11 months', v_mois, interval '1 month') m
    ),
    'courant', atlas_prive.montants_periode(p_org, v_mois, v_jour),
    'precedent', atlas_prive.montants_periode(p_org, (v_mois - interval '1 month')::date, (v_jour - interval '1 month')::date),
    'services', (
      select coalesce(jsonb_agg(jsonb_build_object('nom', nom, 'devis', devis, 'ca_ht_usd', ca) order by ca desc), '[]')
      from (
        select coalesce(s.nom, 'Hors catalogue') as nom, count(distinct d.id) as devis,
               sum(case when d.devise = 'CDF' then l.montant_ht / d.taux_cdf else l.montant_ht end) as ca
        from public.devis_lignes l
        join public.devis d on d.id = l.devis_id
        left join public.services s on s.id = l.service_id
        where d.organization_id = p_org and d.statut = 'signe' and d.signe_le >= (v_annee::timestamp at time zone 'Africa/Lubumbashi')
          and d.signe_le < ((v_jour + 1)::timestamp at time zone 'Africa/Lubumbashi')
        group by coalesce(s.nom, 'Hors catalogue')
        order by ca desc
        limit 5
      ) t
    ),
    'services_total_ht_usd', (
      select coalesce(sum(case when d.devise = 'CDF' then l.montant_ht / d.taux_cdf else l.montant_ht end), 0)
      from public.devis_lignes l join public.devis d on d.id = l.devis_id
      where d.organization_id = p_org and d.statut = 'signe' and d.signe_le >= (v_annee::timestamp at time zone 'Africa/Lubumbashi')
          and d.signe_le < ((v_jour + 1)::timestamp at time zone 'Africa/Lubumbashi')
    )
  );
end;
$$;


create or replace function atlas_prive.rapport_indicateurs(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jour date := (now() at time zone 'Africa/Lubumbashi')::date;
  v_debut date := date_trunc('year', v_jour)::date;
  v_debut_ts timestamptz := v_debut::timestamp at time zone 'Africa/Lubumbashi';
  v_fin_ts timestamptz := (v_jour + 1)::timestamp at time zone 'Africa/Lubumbashi';
begin
  if not atlas_regles.has_permission(p_org, 'reports.read') then
    raise exception 'Rapports non autorisés' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'annee', extract(year from v_jour),
    'dossiers_par_statut', (select coalesce(jsonb_object_agg(statut, n), '{}') from (
        select statut, count(*) n from public.dossiers where organization_id = p_org group by statut) s),
    'devis_signes', (select count(*) from public.devis where organization_id = p_org and statut = 'signe' and signe_le >= v_debut_ts and signe_le < v_fin_ts),
    'ca_signe_ht_usd', (select coalesce(sum(case when devise = 'CDF' then total_ht / taux_cdf else total_ht end), 0)
                          from public.devis where organization_id = p_org and statut = 'signe' and signe_le >= v_debut_ts and signe_le < v_fin_ts),
    'ca_facture_ht_usd', (select coalesce(sum(case when devise = 'CDF' then total_ht / taux_cdf else total_ht end), 0)
                            from public.factures where organization_id = p_org
                              and statut not in ('brouillon', 'annulee') and date_emission between v_debut and v_jour),
    'encaisse_usd', (select coalesce(sum(case when p.devise = 'CDF' then p.montant / f.taux_cdf else p.montant end), 0)
                       from public.paiements p join public.factures f on f.id = p.facture_id
                      where p.organization_id = p_org and p.date_paiement between v_debut and v_jour),
    'impayes_usd', (select coalesce(sum(case when devise = 'CDF' then solde_du / taux_cdf else solde_du end), 0)
                      from public.factures where organization_id = p_org
                        and statut in ('emise', 'normalisee', 'partiellement_payee', 'en_retard')),
    'marge_signee_usd', case when atlas_regles.has_permission(p_org, 'marges.read') then
        (select coalesce(sum(case when devise = 'CDF' then marge / taux_cdf else marge end), 0)
           from public.devis where organization_id = p_org and statut = 'signe' and signe_le >= v_debut_ts and signe_le < v_fin_ts) end
  );
end;
$$;

notify pgrst, 'reload schema';
