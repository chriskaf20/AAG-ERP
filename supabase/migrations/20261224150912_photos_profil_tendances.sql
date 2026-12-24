-- Photos de profil et tendances mensuelles du tableau de bord.

-- 1. Photo de profil : un fichier JPEG par utilisateur, rangé dans son propre dossier
--    du bucket privé « avatars » ({user_id}/{uuid}.jpg). La base refuse tout autre chemin.
alter table public.profiles add column photo text
  constraint profiles_photo_chemin check (photo is null or photo ~ ('^' || id::text || '/[0-9a-f-]{36}\.jpg$'));
comment on column public.profiles.photo is 'Chemin de la photo de profil dans le bucket avatars ({user_id}/{uuid}.jpg).';
grant update (photo) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg'])
on conflict (id) do nothing;

-- Une photo est visible des personnes qui partagent une organisation avec son titulaire.
create function atlas_regles.photo_profil_visible(p_chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.compte_desactive() and exists (
    select from public.user_roles moi
    join public.user_roles titulaire on titulaire.organization_id = moi.organization_id
    where moi.user_id = auth.uid() and titulaire.user_id::text = (storage.foldername(p_chemin))[1]
  );
$$;
revoke all on function atlas_regles.photo_profil_visible(text) from public, anon, service_role;
grant execute on function atlas_regles.photo_profil_visible(text) to authenticated;

create policy avatars_lecture on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and atlas_regles.photo_profil_visible(name));
-- Chacun dépose et retire uniquement les fichiers de son propre dossier.
create policy avatars_depot on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not (select public.compte_restreint()));
create policy avatars_retrait on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2. Tendances : montants signés, facturés, encaissés (USD) et dossiers reçus sur une période.
create function atlas_prive.montants_periode(p_org uuid, p_debut date, p_fin date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'signe_ht_usd', (select coalesce(sum(case when devise = 'CDF' then total_ht / taux_cdf else total_ht end), 0)
                       from public.devis where organization_id = p_org and statut = 'signe'
                        and signe_le >= p_debut and signe_le < p_fin + 1),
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
create function atlas_prive.rapport_tendances(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mois date := date_trunc('month', current_date)::date;
  v_annee date := date_trunc('year', current_date)::date;
begin
  if not atlas_regles.has_permission(p_org, 'reports.read') then
    raise exception 'Rapports non autorisés' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'mois', (
      select jsonb_agg(jsonb_build_object('mois', to_char(m, 'YYYY-MM'))
               || atlas_prive.montants_periode(p_org, m::date, (m + interval '1 month')::date - 1) order by m)
      from generate_series(v_mois - interval '11 months', v_mois, interval '1 month') m
    ),
    'courant', atlas_prive.montants_periode(p_org, v_mois, current_date),
    'precedent', atlas_prive.montants_periode(p_org, (v_mois - interval '1 month')::date, (current_date - interval '1 month')::date),
    'services', (
      select coalesce(jsonb_agg(jsonb_build_object('nom', nom, 'devis', devis, 'ca_ht_usd', ca) order by ca desc), '[]')
      from (
        select coalesce(s.nom, 'Hors catalogue') as nom, count(distinct d.id) as devis,
               sum(case when d.devise = 'CDF' then l.montant_ht / d.taux_cdf else l.montant_ht end) as ca
        from public.devis_lignes l
        join public.devis d on d.id = l.devis_id
        left join public.services s on s.id = l.service_id
        where d.organization_id = p_org and d.statut = 'signe' and d.signe_le >= v_annee
        group by coalesce(s.nom, 'Hors catalogue')
        order by ca desc
        limit 5
      ) t
    ),
    'services_total_ht_usd', (
      select coalesce(sum(case when d.devise = 'CDF' then l.montant_ht / d.taux_cdf else l.montant_ht end), 0)
      from public.devis_lignes l join public.devis d on d.id = l.devis_id
      where d.organization_id = p_org and d.statut = 'signe' and d.signe_le >= v_annee
    )
  );
end;
$$;

create function public.rapport_tendances(p_org uuid)
returns jsonb language sql stable security invoker set search_path = ''
begin atomic
  select atlas_prive.rapport_tendances(p_org);
end;

revoke all on function public.rapport_tendances(uuid), atlas_prive.rapport_tendances(uuid)
  from public, anon, service_role;
grant execute on function public.rapport_tendances(uuid), atlas_prive.rapport_tendances(uuid) to authenticated;
