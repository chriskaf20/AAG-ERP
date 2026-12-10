-- Le domaine s'applique aux identités Auth (y compris le portail) et aux réservations.
create or replace function public.email_interne_valide(p_email text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(length(p_email) <= 254 and lower(p_email) ~ '^[^@[:space:]]+@atlasafricagroup[.]com$', false);
$$;

create function atlas_prive.verifier_domaine_auth() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is null and (not public.email_interne_valide(new.email)
     or (nullif(new.email_change, '') is not null and not public.email_interne_valide(new.email_change))) then
    raise exception 'Utilisez une adresse @atlasafricagroup.com' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.verifier_domaine_auth() from public,anon,authenticated,service_role;
-- Le rôle Auth n'a pas accès aux fonctions applicatives de validation.
grant execute on function public.email_interne_valide(text) to supabase_auth_admin;
create trigger atlas_domaine_auth before insert or update of email,email_change on auth.users
  for each row execute function atlas_prive.verifier_domaine_auth();

-- Les contraintes NOT VALID laissent expirer les anciennes réservations hors domaine.
alter table atlas_prive.creations_comptes add constraint creation_domaine_atlas
  check (public.email_interne_valide(email)) not valid;
alter table atlas_prive.invitations_utilisateurs add constraint invitation_domaine_atlas
  check (public.email_interne_valide(email)) not valid;

-- Nettoyage des anciennes affectations. Les signatures, l'audit et le poste contractuel RH sont conservés.
drop trigger employe_fonctions on public.employes;
drop function atlas_prive.employe_fonctions();
drop trigger invitation_fonctions on atlas_prive.invitations_utilisateurs;
drop function atlas_prive.invitation_fonctions();
drop function public.definir_fonctions_membre(uuid,uuid,public.fonction_organigramme[]);
drop function public.preparer_invitation_fonctions(uuid,text,text,text,public.app_role,uuid,public.fonction_organigramme[]);
delete from public.fonctions_membres;
update public.employes set fonctions=null where fonctions is not null;
update public.profiles set fonction=null where fonction is not null;
update atlas_prive.creations_comptes set fonctions='{}' where cardinality(fonctions)>0 and public.email_interne_valide(email);
update atlas_prive.invitations_utilisateurs set fonctions='{}',fonction=null
 where (cardinality(fonctions)>0 or fonction is not null) and public.email_interne_valide(email);
revoke insert (organization_id,user_id,fonctions), update (fonctions) on public.fonctions_membres from authenticated;
revoke update (fonction) on public.profiles from authenticated;
alter table public.fonctions_membres add constraint affectations_retirees check(false);
alter table public.employes add constraint employe_sans_fonctions check(fonctions is null);
alter table public.profiles add constraint profil_sans_fonction check(fonction is null);
alter table atlas_prive.invitations_utilisateurs add constraint invitation_sans_fonctions
  check(cardinality(fonctions)=0 and fonction is null) not valid;
alter table atlas_prive.creations_comptes add constraint creation_sans_fonctions check(cardinality(fonctions)=0) not valid;

-- Héritage limité aux opérations de gérance et d'administration de la même organisation.
create or replace function public.has_role(p_org uuid,p_roles public.app_role[])
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.user_roles r
    where r.user_id=auth.uid() and r.organization_id=p_org and public.role_effectif(r.role)
      and (r.role=any(p_roles) or (r.role='super_admin' and p_roles && array['gerant','admin_systeme']::public.app_role[])));
$$;

create or replace function public.achat_autorise(p_org uuid, p_departement uuid, p_perm public.app_permission)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles r
    where r.organization_id = p_org and r.user_id = auth.uid()
      and public.role_a(p_org, r.role, p_perm)
      and (r.role in ('super_admin', 'gerant', 'directeur_operations', 'daf')
        or (r.role = 'acheteur' and r.department_id = p_departement))
  );
$$;
create or replace function atlas_prive.rattacher_creation_compte() returns trigger
language plpgsql security definer set search_path='' as $$
declare d atlas_prive.creations_comptes;
begin
  delete from atlas_prive.creations_comptes where id=new.id and email=lower(new.email)
    and created_at>=now()-interval '15 minutes' returning * into d;
  if not found or nullif(new.encrypted_password,'') is null then
    raise exception 'Demande de création introuvable ou expirée' using errcode='23514';
  end if;
  if not exists(select from public.profiles where id=d.created_by and desactive_le is null and not doit_changer_mot_de_passe)
     or not exists(select from public.user_roles r join public.role_permissions p
         on p.organization_id=r.organization_id and p.role=r.role
         where r.organization_id=d.organization_id and r.user_id=d.created_by and p.permission='admin.users')
     or exists(select from unnest(d.roles) role_demande where role_demande in ('super_admin','admin_systeme')
         and not exists(select from public.user_roles r where r.organization_id=d.organization_id
           and r.user_id=d.created_by and (r.role=role_demande or r.role='super_admin'))) then
    raise exception 'Le créateur ne possède plus les droits nécessaires' using errcode='42501';
  end if;
  update public.profiles set nom_complet=d.nom,organization_id=d.organization_id,doit_changer_mot_de_passe=true
    where id=new.id;
  insert into public.user_roles(organization_id,user_id,role,department_id,created_by)
    select d.organization_id,new.id,r,
      case when r in ('responsable_departement','acheteur','responsable_rh') then d.departement end,d.created_by
    from unnest(d.roles) r;
  return new;
end;
$$;

-- La première connexion doit aussi fermer les lectures directes des tables et du stockage.
-- Les procédures Auth de rotation lisent le profil sous leur propre rôle.
create or replace function public.user_org_ids() returns setof uuid
language sql stable security definer set search_path='' as $$
  select distinct organization_id from public.user_roles where user_id=auth.uid() and not public.compte_restreint();
$$;
create or replace function public.is_internal(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not public.compte_restreint() and exists(select from public.user_roles
    where user_id=auth.uid() and organization_id=p_org and role<>'client');
$$;
create or replace function public.has_dept_role(p_org uuid,p_dept uuid,p_roles public.app_role[]) returns boolean
language sql stable security definer set search_path='' as $$
  select not public.compte_restreint() and exists(select from public.user_roles
    where user_id=auth.uid() and organization_id=p_org and department_id=p_dept and role=any(p_roles));
$$;
do $$
declare cible record;
begin
  for cible in select schemaname,tablename from pg_policies where policyname='compte_actif'
    and (schemaname='public' or (schemaname='storage' and tablename='objects'))
  loop
    if cible.schemaname='public' and cible.tablename='profiles' then
      alter policy compte_actif on public.profiles
        using (not (select public.compte_restreint()) or (id=(select auth.uid()) and not (select public.compte_desactive())))
        with check (not (select public.compte_restreint()));
    else
      execute format('alter policy compte_actif on %I.%I using (not (select public.compte_restreint()))
        with check (not (select public.compte_restreint()))',cible.schemaname,cible.tablename);
    end if;
  end loop;
end;
$$;
