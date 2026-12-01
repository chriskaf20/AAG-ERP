-- L'API Auth et la fiche ERP doivent réussir dans la même transaction.
-- La demande ne contient ni mot de passe ni vérificateur de mot de passe.
create table atlas_prive.modifications_comptes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  acteur uuid not null references auth.users on delete cascade,
  cible uuid not null references auth.users on delete cascade,
  operation text not null check (operation in ('profil','mot_de_passe','desactiver','reactiver','supprimer')),
  profil jsonb not null,
  expire_le timestamptz not null default (clock_timestamp()+interval '5 minutes')
);
create index modifications_comptes_cible on atlas_prive.modifications_comptes(cible);
alter table atlas_prive.modifications_comptes enable row level security;
revoke all on atlas_prive.modifications_comptes from public,anon,authenticated,service_role;

create table atlas_prive.connexions_invalidees (
  user_id uuid primary key references auth.users on delete cascade,
  avant timestamptz not null
);
alter table atlas_prive.connexions_invalidees enable row level security;
revoke all on atlas_prive.connexions_invalidees from public,anon,authenticated,service_role;

create function atlas_prive.verifier_gestion_compte(p_org uuid,p_acteur uuid,p_cible uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  -- Sérialise les changements sensibles dans une organisation, entre autres deux désactivations croisées.
  perform 1 from public.organizations where id=p_org for update;
  perform pg_advisory_xact_lock(hashtextextended(p_cible::text,0));
  if p_acteur is null or p_acteur=p_cible or not exists (
    select from public.user_roles r join public.role_permissions d
      on d.organization_id=r.organization_id and d.role=r.role
    join public.profiles a on a.id=r.user_id
    where r.organization_id=p_org and r.user_id=p_acteur and d.permission='admin.users'
      and a.desactive_le is null and not a.doit_changer_mot_de_passe
  ) or not exists (select from public.user_roles where organization_id=p_org and user_id=p_cible)
    or exists (select from public.user_roles where user_id=p_cible and organization_id<>p_org)
    or exists (
      select from public.user_roles cible where cible.user_id=p_cible and cible.role in ('super_admin','admin_systeme')
        and not exists (select from public.user_roles a where a.organization_id=p_org and a.user_id=p_acteur
          and (a.role='super_admin' or a.role=cible.role))
    ) then
    raise exception 'Modification interdite pour ce compte ou cette organisation' using errcode='42501';
  end if;
end;
$$;
revoke all on function atlas_prive.verifier_gestion_compte(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.preparer_modification_compte(p_org uuid,p_user uuid,p_operation text,p_profil jsonb default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare demande uuid; adresse text := lower(btrim(p_profil->>'email'));
begin
  if not public.aal_suffisant() or not public.has_permission(p_org,'admin.users') then
    raise exception 'Administration non autorisée dans cette session' using errcode='42501';
  end if;
  perform atlas_prive.verifier_gestion_compte(p_org,auth.uid(),p_user);
  if p_operation='profil' then
    if jsonb_typeof(p_profil) is distinct from 'object' or p_profil - array['email','nom_complet','telephone','fonction'] <> '{}'
      or coalesce(length(btrim(p_profil->>'nom_complet')),0) not between 2 and 150
      or adresse is null or length(adresse)>254 or adresse !~ '^[^ @]+@[^ @]+[.][^ @]+$'
      or length(p_profil->>'telephone')>50 or length(p_profil->>'fonction')>150
      or (exists (select from public.user_roles where user_id=p_user and role<>'client')
          and not public.email_interne_valide(adresse)) then
      raise exception 'Coordonnées ou domaine de connexion invalides' using errcode='23514';
    end if;
  elsif p_operation is null or p_operation not in ('mot_de_passe','desactiver','reactiver','supprimer')
    or p_profil is distinct from '{}'::jsonb then
    raise exception 'Opération de compte invalide' using errcode='23514';
  end if;
  delete from atlas_prive.modifications_comptes where expire_le<=clock_timestamp()
    or (cible=p_user and operation=p_operation and acteur=auth.uid());
  insert into atlas_prive.modifications_comptes(organization_id,acteur,cible,operation,profil)
    values(p_org,auth.uid(),p_user,p_operation,p_profil) returning id into demande;
  return demande;
end;
$$;
revoke all on function public.preparer_modification_compte(uuid,uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.preparer_modification_compte(uuid,uuid,text,jsonb) to authenticated;

create function atlas_prive.appliquer_modification_compte() returns trigger
language plpgsql security definer set search_path='' as $$
declare d atlas_prive.modifications_comptes; compte auth.users;
begin
  select * into compte from auth.users where id=new.id;
  if tg_name='atlas_suppression_compte' then
    -- deleteUser(id,true) ne reçoit pas de métadonnées. L'autorisation est attachée à cette cible.
    select * into d from atlas_prive.modifications_comptes where cible=new.id and operation='supprimer'
      and expire_le>clock_timestamp() order by expire_le desc limit 1 for update;
  else
    select * into d from atlas_prive.modifications_comptes where cible=new.id
      and id=(new.raw_app_meta_data->>'atlas_operation')::uuid and operation<>'supprimer'
      and expire_le>clock_timestamp() for update;
  end if;
  if not found then raise exception 'Demande expirée ou introuvable' using errcode='42501'; end if;
  perform atlas_prive.verifier_gestion_compte(d.organization_id,d.acteur,d.cible);
  case d.operation
    when 'profil' then
      if lower(compte.email) is distinct from lower(btrim(d.profil->>'email')) then
        raise exception 'Adresse de connexion non confirmée' using errcode='23514';
      end if;
      update public.profiles set email=compte.email,nom_complet=btrim(d.profil->>'nom_complet'),
        telephone=nullif(btrim(d.profil->>'telephone'),''),fonction=nullif(btrim(d.profil->>'fonction'),'') where id=d.cible;
    when 'mot_de_passe' then
      -- Le déclencheur différé intervient après la rotation Auth et efface sa preuve.
      -- Seule une rotation ultérieure par le titulaire permettra de lever l'obligation.
      update public.profiles set doit_changer_mot_de_passe=true where id=d.cible;
    when 'desactiver','reactiver' then
      if coalesce(compte.banned_until>clock_timestamp(),false) <> (d.operation='desactiver') then
        raise exception 'État de connexion inattendu' using errcode='23514';
      end if;
      update public.profiles set desactive_le=case when d.operation='desactiver' then now() end where id=d.cible;
    when 'supprimer' then
      delete from public.portail_comptes where user_id=d.cible;
      delete from public.fonctions_membres where user_id=d.cible;
      delete from public.user_roles where user_id=d.cible;
      update public.profiles set email=null,telephone=null,fonction=null,desactive_le=coalesce(desactive_le,now())
        where id=d.cible;
  end case;
  if d.operation in ('desactiver','mot_de_passe','supprimer') then
    insert into atlas_prive.connexions_invalidees(user_id,avant) values(d.cible,clock_timestamp())
      on conflict (user_id) do update set avant=excluded.avant;
  end if;
  insert into public.audit_log(organization_id,table_name,record_id,action,motif,created_by)
    values(d.organization_id,'comptes',d.cible,case when d.operation='supprimer' then 'DELETE' else 'UPDATE' end,d.operation,d.acteur);
  delete from atlas_prive.modifications_comptes where id=d.id;
  return null;
end;
$$;
revoke all on function atlas_prive.appliquer_modification_compte() from public,anon,authenticated,service_role;
create constraint trigger atlas_modification_compte after update of raw_app_meta_data on auth.users
  deferrable initially deferred for each row
  when (new.raw_app_meta_data->>'atlas_operation' is not null and
    (new.raw_app_meta_data->>'atlas_operation') is distinct from (old.raw_app_meta_data->>'atlas_operation'))
  execute function atlas_prive.appliquer_modification_compte();
create constraint trigger atlas_suppression_compte after update of deleted_at on auth.users
  deferrable initially deferred for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function atlas_prive.appliquer_modification_compte();

-- Les données Auth et les états d'accès sont gérés via les opérations dédiées.
revoke update on public.profiles from authenticated,anon,public;
grant update (nom_complet,fonction,telephone,organization_id) on public.profiles to authenticated;
drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id=(select auth.uid()) and desactive_le is null)
  with check (id=(select auth.uid()) and (organization_id is null or organization_id in (select public.user_org_ids())));

create or replace function public.forcer_reinitialisation(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare org uuid;
begin
  select organization_id into org from public.user_roles where user_id=p_user limit 1;
  if not public.aal_suffisant() or not public.has_permission(org,'admin.users') then
    raise exception 'Réinitialisation interdite' using errcode='42501';
  end if;
  perform atlas_prive.verifier_gestion_compte(org,auth.uid(),p_user);
  update public.profiles set doit_changer_mot_de_passe=true where id=p_user;
end;
$$;

-- Une réactivation ou un rafraîchissement de JWT ne rétablit pas une ancienne session.
create function public.compte_desactive() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.profiles where id=auth.uid() and desactive_le is not null)
    or exists(select from atlas_prive.connexions_invalidees c where c.user_id=auth.uid()
      and not exists(select from auth.sessions s where s.id=(auth.jwt()->>'session_id')::uuid
        and s.user_id=c.user_id and s.created_at>c.avant));
$$;
revoke all on function public.compte_desactive() from public,anon;
grant execute on function public.compte_desactive() to authenticated,service_role;
create or replace function public.compte_restreint() returns boolean
language sql stable security definer set search_path='' as $$
  select public.compte_desactive() or exists(select from public.profiles where id=auth.uid() and doit_changer_mot_de_passe);
$$;
create or replace function public.user_org_ids() returns setof uuid
language sql stable security definer set search_path='' as $$
  select distinct organization_id from public.user_roles where user_id=auth.uid() and not public.compte_desactive();
$$;
create or replace function public.is_internal(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not public.compte_desactive() and exists(select from public.user_roles
    where user_id=auth.uid() and organization_id=p_org and role<>'client');
$$;
create or replace function public.has_dept_role(p_org uuid,p_dept uuid,p_roles public.app_role[]) returns boolean
language sql stable security definer set search_path='' as $$
  select not public.compte_desactive() and exists(select from public.user_roles
    where user_id=auth.uid() and organization_id=p_org and department_id=p_dept and role=any(p_roles));
$$;
create or replace function public.mot_de_passe_change() returns void
language plpgsql security definer set search_path='' as $$
begin
  if public.compte_desactive() then raise exception 'Reconnectez-vous pour continuer' using errcode='42501'; end if;
  update public.profiles set doit_changer_mot_de_passe=false where id=auth.uid() and doit_changer_mot_de_passe;
end;
$$;
do $$
declare t regclass;
begin
  for t in select c.oid::regclass from pg_class c join pg_namespace n on c.relnamespace=n.oid
    where c.relrowsecurity and (n.nspname='public' or (n.nspname='storage' and c.relname='objects'))
  loop
    execute format('create policy compte_actif on %s as restrictive for all to authenticated
      using (not (select public.compte_desactive())) with check (not (select public.compte_desactive()))',t);
  end loop;
end $$;

-- Une attribution ne doit pas se glisser entre la vérification du périmètre et l'écriture Auth.
create function atlas_prive.proteger_attributions() returns trigger language plpgsql security definer set search_path='' as $$
declare cible uuid := case when tg_op='DELETE' then old.user_id else new.user_id end;
  org uuid := case when tg_op='DELETE' then old.organization_id else new.organization_id end;
begin
  perform pg_advisory_xact_lock(hashtextextended(cible::text,0));
  if tg_op='UPDATE' and (new.organization_id<>old.organization_id or new.user_id<>old.user_id) then
    raise exception 'Le titulaire et son organisation sont fixes' using errcode='23514';
  end if;
  if tg_op<>'DELETE' and exists(select from auth.users where id=cible and deleted_at is not null) then
    raise exception 'Ce compte a été supprimé' using errcode='23514';
  end if;
  if current_setting('role',true)='authenticated' then
    if not exists(select from public.user_roles where user_id=cible and organization_id=org)
       or (exists(select from public.user_roles where user_id=cible and organization_id=org and role='super_admin')
         and not public.has_role(org,array['super_admin']::public.app_role[]))
       or (tg_op<>'DELETE' and new.role='super_admin' and not public.has_role(org,array['super_admin']::public.app_role[])) then
      raise exception 'Attribution interdite pour ce membre' using errcode='42501';
    end if;
    if tg_op='DELETE' and not exists(select from public.user_roles where user_id=cible and organization_id=org and id<>old.id)
       and not exists(select from public.employes where organization_id=org and user_id=cible and statut='sorti'
                      and public.has_permission(org,'rh.write')) then
      raise exception 'Remplacez le dernier rôle ou supprimez le compte depuis Utilisateurs' using errcode='23514';
    end if;
    if tg_op<>'INSERT' and cible=auth.uid() and old.role in ('gerant','admin_systeme','super_admin')
       and (tg_op='DELETE' or old.role<>new.role) then
      raise exception 'Vous ne pouvez pas retirer votre propre rôle d’administration' using errcode='42501';
    end if;
  end if;
  if tg_op='UPDATE' and old.role='client' and new.role<>'client' then
    delete from public.portail_comptes where organization_id=org and user_id=cible;
  elsif tg_op='UPDATE' and new.role='client' and old.role<>'client' then
    delete from public.fonctions_membres where organization_id=org and user_id=cible;
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$$;
revoke all on function atlas_prive.proteger_attributions() from public,anon,authenticated,service_role;
create trigger verifier_attribution before insert or update or delete on public.user_roles
  for each row execute function atlas_prive.proteger_attributions();
