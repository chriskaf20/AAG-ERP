-- Les lignes antérieures conservent leur parcours. Les nouveaux dossiers
-- demandent un F-03 quel que soit le service, y compris la maintenance.
alter table public.dossiers add column f03_departement boolean not null default false;
alter table public.dossiers alter column f03_departement set default true;
alter table public.f03_versions add column modele text not null default 'WEB';

-- Le jeu historique de recette peut être chargé explicitement par le propriétaire.
-- Ni le formulaire, ni les requêtes directes des rôles web ne peuvent désactiver la règle.
create function atlas_prive.figer_perimetre_f03()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if current_user <> 'postgres' or auth.uid() is not null then new.f03_departement := true; end if;
  elsif new.f03_departement is distinct from old.f03_departement then
    raise exception 'Le régime F-03 est fixé à l’ouverture du dossier' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.figer_perimetre_f03() from public, anon, authenticated, service_role;
create trigger f03_perimetre before insert or update of f03_departement on public.dossiers
  for each row execute function atlas_prive.figer_perimetre_f03();

create function atlas_prive.modele_f03(d public.dossiers)
returns text language sql stable set search_path = '' as $$
  select case when d.type_site_web is not null and (not d.f03_departement or dep.code = 'DIG') then 'WEB'
              else dep.code::text end
    from public.departments dep where dep.id = d.department_id and dep.organization_id = d.organization_id;
$$;
revoke all on function atlas_prive.modele_f03(public.dossiers) from public, anon, authenticated, service_role;

create function atlas_prive.champs_f03(modele text)
returns text[] language sql immutable set search_path = '' as $$
  select case when modele = 'WEB' then array['objectif', 'public_vise', 'langues', 'pages', 'exclusions', 'fonctionnalites', 'domaine', 'hebergement', 'date_mise_en_ligne', 'remise_acces', 'contenus', 'criteres_reception', 'formation', 'interlocuteur_client']
    else array['objectif', 'interlocuteur_client', 'exclusions', 'contenus', 'date_livraison', 'criteres_reception'] ||
      case modele
        when 'AFF' then array['contexte', 'parties_prenantes', 'livrables', 'jalons', 'contraintes']
        when 'SUP' then array['articles', 'quantites', 'qualite', 'livraison', 'transport']
        when 'PEF' then array['missions', 'effectifs', 'horaires', 'equipements', 'niveau_service']
        when 'DIG' then array['utilisateurs', 'fonctionnalites', 'integrations', 'securite', 'deploiement']
        else array['prestations', 'contraintes']
      end
    end;
$$;
revoke all on function atlas_prive.champs_f03(text) from public, anon, authenticated, service_role;

-- Pour les anciens sites seulement, conserver la validation transverse Digital.
-- Le dossier et le département de chaque autre prestation fixent les droits.
create function atlas_prive.valideur_f03(d public.dossiers)
returns boolean language sql stable set search_path = '' as $$
  select case when not d.f03_departement and d.type_site_web is not null
    then atlas_regles.peut_valider_f03(d.organization_id)
    else exists (
      select 1 from public.user_roles r
      where r.organization_id=d.organization_id and r.user_id=auth.uid()
        and (r.role='super_admin' or (r.role='responsable_departement' and r.department_id=d.department_id))
        and public.role_effectif(r.role)
    ) end;
$$;
revoke all on function atlas_prive.valideur_f03(public.dossiers) from public, anon, authenticated, service_role;

create or replace function atlas_prive.verrouiller_dossier_f03(p_org uuid, p_dossier uuid, p_digital boolean default false)
returns public.dossiers language plpgsql set search_path = '' as $$
declare
  d public.dossiers;
begin
  select a.* into d from public.dossiers a
  where a.id=p_dossier and a.organization_id=p_org
    and case when p_digital then atlas_prive.valideur_f03(a)
        else atlas_regles.peut_rediger_f03(p_org,a.id) end
  for no key update;
  if not found then
    raise exception 'Action F-03 non autorisée pour ce dossier' using errcode='42501';
  end if;
  return d;
end;
$$;

-- Les versions restent visibles selon les droits du dossier. Seules les fiches
-- web historiques bénéficient de l'exception de lecture inter-départements.
create function atlas_regles.lecture_web_historique(p_org uuid, p_dossier uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and atlas_regles.peut_valider_f03(p_org) and exists (
    select from public.dossiers d where d.id=p_dossier and d.organization_id=p_org
      and not d.f03_departement and d.type_site_web is not null
  );
$$;
revoke all on function atlas_regles.lecture_web_historique(uuid,uuid) from public, anon, service_role;
grant execute on function atlas_regles.lecture_web_historique(uuid,uuid) to authenticated;
alter policy f03_versions_select on public.f03_versions using (
  atlas_regles.dossier_visible_interne(dossier_id)
  or atlas_regles.peut_rediger_f03(organization_id,dossier_id)
  or atlas_regles.lecture_web_historique(organization_id,dossier_id)
);

-- Extension du résultat de la liste et de la fiche, sans changer les paramètres.
drop function public.dossiers_f03(uuid,uuid);
drop function atlas_prive.dossiers_f03(uuid,uuid);
create function atlas_prive.dossiers_f03(p_org uuid, p_dossier uuid default null)
returns table(id uuid, numero text, service text, type_site_web text, client text,
  peut_rediger boolean, peut_valider boolean, departement text, modele text, obligatoire boolean,
  version integer, etat text, accord boolean)
language sql stable security definer set search_path = '' as $$
  select d.id,d.numero,d.service,d.type_site_web,c.raison_sociale,
    atlas_regles.peut_rediger_f03(p_org,d.id),atlas_prive.valideur_f03(d),dep.code::text,
    atlas_prive.modele_f03(d),d.f03_departement or d.type_site_web is not null,
    v.version,case when v.modele=atlas_prive.modele_f03(d) then v.etat end,
    v.modele=atlas_prive.modele_f03(d) and v.accord_enregistre_le is not null
  from public.dossiers d
  join public.clients c on c.id=d.client_id and c.organization_id=d.organization_id
  join public.departments dep on dep.id=d.department_id and dep.organization_id=d.organization_id
  left join lateral atlas_prive.version_courante_f03(d.id) v on true
  where auth.uid() is not null and d.organization_id=p_org and (p_dossier is null or d.id=p_dossier)
    and (atlas_regles.dossier_visible_interne(d.id) or atlas_regles.peut_rediger_f03(p_org,d.id)
      or atlas_regles.lecture_web_historique(p_org,d.id))
  order by d.date_reception desc,d.numero desc;
$$;
create function public.dossiers_f03(p_org uuid, p_dossier uuid default null)
returns table(id uuid, numero text, service text, type_site_web text, client text,
  peut_rediger boolean, peut_valider boolean, departement text, modele text, obligatoire boolean,
  version integer, etat text, accord boolean)
language sql stable security invoker set search_path = ''
begin atomic
  select * from atlas_prive.dossiers_f03(p_org,p_dossier);
end;
revoke all on function public.dossiers_f03(uuid,uuid),atlas_prive.dossiers_f03(uuid,uuid)
  from public,anon,service_role;
grant execute on function public.dossiers_f03(uuid,uuid),atlas_prive.dossiers_f03(uuid,uuid)
  to authenticated;

create or replace function atlas_prive.enregistrer_f03(p_org uuid, p_dossier uuid, p_version integer, p_contenu jsonb,
                                      p_soumettre boolean, p_modifie_le timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.dossiers;
  v public.f03_versions;
  v_id uuid;
  v_devis text;
  v_etat text := case when p_soumettre then 'soumis' else 'brouillon' end;
  v_date timestamptz := case when p_soumettre then clock_timestamp() end;
  v_champs text[];
  modele_actuel text;
  cible text;
begin
  d := atlas_prive.verrouiller_dossier_f03(p_org, p_dossier);
  v := atlas_prive.version_courante_f03(d.id);
  modele_actuel := atlas_prive.modele_f03(d);
  v_champs := atlas_prive.champs_f03(modele_actuel);
  cible := case when modele_actuel = 'WEB' then 'date_mise_en_ligne' else 'date_livraison' end;

  if jsonb_typeof(p_contenu) is distinct from 'object' or p_version is null then
    raise exception 'Contenu F-03 invalide' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from jsonb_each(p_contenu) f
    where not (f.key = any(v_champs)) or jsonb_typeof(f.value) <> 'string'
      or length(p_contenu ->> f.key) > 4000
  ) then
    raise exception 'Champs F-03 invalides' using errcode = 'check_violation';
  end if;
  if coalesce(p_contenu ->> cible, '') <> ''
     and ((p_contenu ->> cible) !~ '^\d{4}-\d{2}-\d{2}$'
          or not pg_input_is_valid(p_contenu ->> cible, 'date')) then
    raise exception 'Date cible invalide' using errcode = 'check_violation';
  end if;
  if p_soumettre and exists (
    select 1 from unnest(v_champs) c where coalesce(p_contenu ->> c, '') !~ '[^[:space:]]'
  ) then
    raise exception 'Renseignez tous les champs F-03 avant de soumettre' using errcode = 'check_violation';
  end if;

  if p_modifie_le is null and p_version = coalesce(v.version, 0) + 1
     and (v.id is null or v.modele <> modele_actuel or v.etat in ('a_corriger', 'valide')) then
    select numero || ' v' || version into v_devis from public.devis
    where dossier_id = d.id and organization_id = d.organization_id and statut = 'signe'
    order by signe_le desc nulls last, version desc, id desc limit 1;

    insert into public.f03_versions (organization_id, dossier_id, version, modele, contenu, devis_reference, etat, soumis_le)
    values (d.organization_id, d.id, p_version, modele_actuel, p_contenu, v_devis, v_etat, v_date)
    returning id into v_id;
    return v_id;
  end if;

  if v.modele = modele_actuel and v.version = p_version and v.etat = 'brouillon' and v.updated_at = p_modifie_le then
    update public.f03_versions
    set contenu = p_contenu, etat = v_etat, soumis_le = v_date, updated_at = clock_timestamp()
    where id = v.id;
    return v.id;
  end if;

  raise exception 'Version F-03 modifiée ou fermée. Rechargez la fiche.' using errcode = 'check_violation';
end;
$$;

create or replace function atlas_prive.decider_f03(p_org uuid, p_dossier uuid, p_version integer, p_valide boolean,
                                  p_motif text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.dossiers;
  v public.f03_versions;
begin
  d := atlas_prive.verrouiller_dossier_f03(p_org, p_dossier, true);
  v := atlas_prive.version_courante_f03(d.id);
  if v.modele is distinct from atlas_prive.modele_f03(d) then
    raise exception 'Préparez une nouvelle version pour ce département' using errcode = '23514';
  end if;
  if v.version is distinct from p_version or v.etat is distinct from 'soumis' then
    raise exception 'Cette version F-03 doit être la version courante soumise' using errcode = 'check_violation';
  end if;
  if p_valide is null or (not p_valide and (coalesce(p_motif, '') !~ '[^[:space:]]' or length(btrim(p_motif)) > 4000)) then
    raise exception 'Indiquez le motif des corrections demandées' using errcode = 'check_violation';
  end if;
  update public.f03_versions
  set etat = case when p_valide then 'valide' else 'a_corriger' end,
      motif = case when not p_valide then btrim(p_motif) end,
      decision_le = clock_timestamp(), decision_par = auth.uid(), updated_at = clock_timestamp()
  where id = v.id;
end;
$$;

create or replace function atlas_prive.consigner_accord_f03(p_org uuid, p_dossier uuid, p_version integer,
                                          p_date date, p_reference text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.dossiers;
  v public.f03_versions;
begin
  d := atlas_prive.verrouiller_dossier_f03(p_org, p_dossier);
  v := atlas_prive.version_courante_f03(d.id);
  if v.modele is distinct from atlas_prive.modele_f03(d) then
    raise exception 'Préparez une nouvelle version pour ce département' using errcode = '23514';
  end if;
  if v.id is null or v.version is distinct from p_version or v.etat not in ('soumis', 'valide')
     or v.accord_enregistre_le is not null then
    raise exception 'L’accord doit concerner la version courante soumise ou validée et rester unique'
      using errcode = 'check_violation';
  end if;
  if p_date is null or p_date > (now() at time zone 'Africa/Lubumbashi')::date
     or coalesce(p_reference, '') !~ '[^[:space:]]' or length(btrim(p_reference)) > 4000 then
    raise exception 'Indiquez la date et la référence de l’accord client' using errcode = 'check_violation';
  end if;
  update public.f03_versions
  set accord_date = p_date, accord_reference = btrim(p_reference), accord_par = auth.uid(),
      accord_enregistre_le = clock_timestamp(), updated_at = clock_timestamp()
  where id = v.id;
end;
$$;

create or replace function atlas_prive.tg_f03_avant_en_cours()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v public.f03_versions;
begin
  if not new.f03_departement and new.type_site_web is null then return new; end if;
  v := atlas_prive.version_courante_f03(new.id);
  if v.etat is distinct from 'valide' or v.accord_enregistre_le is null
     or v.modele is distinct from atlas_prive.modele_f03(new) then
    if new.f03_departement then
      raise exception 'F-03 requis avant le démarrage. Faites valider la version courante par le département et consignez l’accord client.'
        using errcode = '23514';
    end if;
    raise exception 'Passage en cours impossible : validez la version courante du F-03 avec Digital et consignez l’accord client'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
notify pgrst, 'reload schema';
