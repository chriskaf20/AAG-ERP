-- Réservation des seuls attributs métier. Le secret temporaire est fourni directement à Supabase Auth.
create table atlas_prive.creations_comptes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  email text not null,
  nom text not null,
  roles public.app_role[] not null,
  departement uuid references public.departments on delete cascade,
  fonctions public.fonction_organigramme[] not null,
  created_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create index creations_comptes_date_idx on atlas_prive.creations_comptes(created_at);
alter table atlas_prive.creations_comptes enable row level security;
revoke all on atlas_prive.creations_comptes from public,anon,authenticated,service_role;

create function public.preparer_creation_compte(p_org uuid,p_email text,p_nom text,p_roles public.app_role[],
  p_departement uuid,p_fonctions public.fonction_organigramme[]) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  adresse text := lower(btrim(p_email));
  roles_distincts public.app_role[] := array(select distinct r from unnest(p_roles) r order by r);
  postes public.fonction_organigramme[] := array(select distinct f from unnest(p_fonctions) f order by f);
  nouveau uuid;
begin
  if auth.uid() is null or not public.has_permission(p_org,'admin.users') or not public.aal_suffisant()
     or not exists (select from public.profiles where id=auth.uid() and desactive_le is null)
     or ('admin_systeme'=any(roles_distincts) and not public.has_role(p_org,array['admin_systeme']::public.app_role[]))
     or ('super_admin'=any(roles_distincts) and not public.has_role(p_org,array['super_admin']::public.app_role[])) then
    raise exception 'Création non autorisée pour ces rôles' using errcode='42501';
  end if;
  if adresse is null or adresse !~ '^[^ @]+@[^ @]+[.][^ @]+$' or length(adresse)>254
     or p_nom is null or length(btrim(p_nom)) not between 2 and 150
     or cardinality(roles_distincts)=0 or array_position(roles_distincts,null) is not null
     or array_position(postes,null) is not null then
    raise exception 'Indiquez un nom, une adresse et des rôles valides' using errcode='23514';
  end if;
  if 'client'=any(roles_distincts) then
    if cardinality(roles_distincts)<>1 or cardinality(postes)>0 then
      raise exception 'Le rôle client est réservé au portail' using errcode='23514';
    end if;
  elsif not public.email_interne_valide(adresse) then
    raise exception 'Adresse interne non autorisée' using errcode='23514';
  end if;
  if (roles_distincts && array['responsable_departement','acheteur','responsable_rh']::public.app_role[]) <> (p_departement is not null)
     or (p_departement is not null and not exists(select from public.departments where id=p_departement and organization_id=p_org)) then
    raise exception 'Choisissez un département de cette organisation' using errcode='23514';
  end if;
  if exists(select from auth.users where lower(email)=adresse) then
    raise exception 'Un compte existe déjà pour cette adresse.' using errcode='23505';
  end if;
  delete from atlas_prive.creations_comptes where created_at < now()-interval '15 minutes';
  insert into atlas_prive.creations_comptes(organization_id,email,nom,roles,departement,fonctions,created_by)
    values(p_org,adresse,btrim(p_nom),roles_distincts,p_departement,postes,auth.uid()) returning id into nouveau;
  return nouveau;
end;
$$;
revoke all on function public.preparer_creation_compte(uuid,text,text,public.app_role[],uuid,public.fonction_organigramme[]) from public,anon,service_role;
grant execute on function public.preparer_creation_compte(uuid,text,text,public.app_role[],uuid,public.fonction_organigramme[]) to authenticated;

-- Auth crée l'identifiant réservé côté serveur. Le marqueur ne porte ni rôle ni autorisation.
create function atlas_prive.rattacher_creation_compte() returns trigger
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
           and r.user_id=d.created_by and r.role=role_demande)) then
    raise exception 'Le créateur ne possède plus les droits nécessaires' using errcode='42501';
  end if;
  update public.profiles set nom_complet=d.nom,organization_id=d.organization_id,doit_changer_mot_de_passe=true
    where id=new.id;
  insert into public.user_roles(organization_id,user_id,role,department_id,created_by)
    select d.organization_id,new.id,r,
      case when r in ('responsable_departement','acheteur','responsable_rh') then d.departement end,d.created_by
    from unnest(d.roles) r;
  if cardinality(d.fonctions)>0 then
    insert into public.fonctions_membres(organization_id,user_id,fonctions,created_by)
      values(d.organization_id,new.id,d.fonctions,d.created_by);
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.rattacher_creation_compte() from public,anon,authenticated,service_role;
-- Le profil est inséré par on_auth_user_created, dans la même transaction, avant ce trigger.
create trigger zz_atlas_creation_compte after insert on auth.users for each row
  when (new.raw_user_meta_data ->> 'atlas_creation' = 'true')
  execute function atlas_prive.rattacher_creation_compte();

-- Preuve d'une rotation effective dans Auth. Seul l'identifiant est conservé, jamais le secret ni son empreinte.
create table atlas_prive.rotations_mdp (user_id uuid primary key references auth.users on delete cascade);
alter table atlas_prive.rotations_mdp enable row level security;
revoke all on atlas_prive.rotations_mdp from public,anon,authenticated,service_role;

create function atlas_prive.noter_rotation_mdp() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.profiles where id=new.id and doit_changer_mot_de_passe for update;
  if found then
    insert into atlas_prive.rotations_mdp(user_id) values(new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger atlas_rotation_mdp after update of encrypted_password on auth.users for each row
  when (old.encrypted_password is distinct from new.encrypted_password and nullif(new.encrypted_password,'') is not null)
  execute function atlas_prive.noter_rotation_mdp();

create function atlas_prive.controler_rotation_mdp() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.doit_changer_mot_de_passe or old.doit_changer_mot_de_passe then
    delete from atlas_prive.rotations_mdp where user_id=new.id;
    if old.doit_changer_mot_de_passe and not new.doit_changer_mot_de_passe and auth.uid() is not null then
      if not found or auth.uid()<>new.id then
        raise exception 'Choisissez votre nouveau mot de passe avant de continuer.' using errcode='23514';
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger atlas_controle_rotation before update of doit_changer_mot_de_passe on public.profiles
  for each row execute function atlas_prive.controler_rotation_mdp();
revoke all on function atlas_prive.noter_rotation_mdp(),atlas_prive.controler_rotation_mdp() from public,anon,authenticated,service_role;
