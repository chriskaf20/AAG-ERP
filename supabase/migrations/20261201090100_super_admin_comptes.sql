-- Compte propriétaire (super_admin) et règles des comptes :
-- 1. super_admin : toutes les permissions, effectives seulement en aal2 ; seul un super_admin
--    attribue ou retire ce rôle ; le dernier super_admin d'une organisation ne peut pas être retiré.
-- 2. Changement de mot de passe obligatoire (profiles.doit_changer_mot_de_passe) : tant qu'il est
--    attendu, aucune permission n'est effective ; le drapeau est aussi placé dans le jeton (hook).
-- 3. Domaine des comptes internes : @atlasafricagroup.com ; le rôle client accepte tout domaine et
--    ne se cumule avec aucun rôle interne ; @atlas-erp.test toléré jusqu'à la mise en production.

-- 1. Changement de mot de passe obligatoire --------------------------------------
-- Comptes existants (démo, recette) : pas de changement imposé ; tout nouveau compte (création,
-- invitation) en reçoit l'obligation via handle_new_user.
alter table public.profiles add column doit_changer_mot_de_passe boolean not null default false;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nom_complet, email, created_by, doit_changer_mot_de_passe)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nom_complet', split_part(new.email, '@', 1)),
    new.email,
    new.id,
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create function public.compte_restreint()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select doit_changer_mot_de_passe from public.profiles where id = auth.uid()), false);
$$;

-- Un rôle de l'utilisateur courant est-il effectif dans cette session ?
create function public.role_effectif(p_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.compte_restreint()
     and (p_role <> 'super_admin' or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
$$;
revoke execute on function public.compte_restreint() from public, anon;
revoke execute on function public.role_effectif(public.app_role) from public, anon;
grant execute on function public.compte_restreint() to authenticated, service_role;
grant execute on function public.role_effectif(public.app_role) to authenticated, service_role;

create or replace function public.role_a(p_org uuid, p_role public.app_role, p_perm public.app_permission)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.role_permissions
                  where organization_id = p_org and role = p_role and permission = p_perm)
     and public.role_effectif(p_role);
$$;

create or replace function public.has_permission(p_org uuid, p_perm public.app_permission)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.role_permissions rp on rp.organization_id = ur.organization_id and rp.role = ur.role
    where ur.user_id = auth.uid() and ur.organization_id = p_org and rp.permission = p_perm
      and public.role_effectif(ur.role)
  );
$$;

create or replace function public.mes_permissions(p_org uuid)
returns public.app_permission[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct rp.permission order by rp.permission), '{}')
  from public.user_roles ur
  join public.role_permissions rp on rp.organization_id = ur.organization_id and rp.role = ur.role
  where ur.user_id = auth.uid() and ur.organization_id = p_org and public.role_effectif(ur.role);
$$;

create or replace function public.has_role(p_org uuid, p_roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and organization_id = p_org and role = any (p_roles)
      and public.role_effectif(role)
  );
$$;

-- Le super_admin est soumis à la 2FA comme le gérant, la DAF et l'admin
create or replace function public.aal_suffisant()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is null
      or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from public.user_roles
                      where user_id = auth.uid() and role in ('gerant', 'daf', 'admin_systeme', 'super_admin'));
$$;

-- L'utilisateur courant change son mot de passe (appelé après la mise à jour Auth)
create function public.mot_de_passe_change()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set doit_changer_mot_de_passe = false
   where id = auth.uid() and doit_changer_mot_de_passe;
$$;
revoke execute on function public.mot_de_passe_change() from public, anon;
grant execute on function public.mot_de_passe_change() to authenticated;

-- Réinitialisation imposée par un administrateur (admin.users dans une organisation commune)
create function public.forcer_reinitialisation(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user = auth.uid() then
    raise exception 'Utilisez « Mon profil » pour changer votre propre mot de passe' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_roles cible
                  where cible.user_id = p_user and public.has_permission(cible.organization_id, 'admin.users')) then
    raise exception 'Action non autorisée pour vos rôles' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_roles where user_id = p_user and role = 'super_admin')
     and not public.has_role_global('super_admin') then
    raise exception 'Seul un super administrateur peut réinitialiser ce compte' using errcode = '42501';
  end if;
  update public.profiles set doit_changer_mot_de_passe = true where id = p_user;
end;
$$;

-- 2. super_admin : permissions et garde-fous ------------------------------------------
create function public.has_role_global(p_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = p_role)
     and public.role_effectif(p_role);
$$;
revoke execute on function public.has_role_global(public.app_role) from public, anon;
grant execute on function public.has_role_global(public.app_role) to authenticated, service_role;
revoke execute on function public.forcer_reinitialisation(uuid) from public, anon;
grant execute on function public.forcer_reinitialisation(uuid) to authenticated;

create function public.initialiser_permissions_super_admin(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.role_permissions (organization_id, role, permission)
  select p_org, 'super_admin'::public.app_role, p
    from unnest(enum_range(null::public.app_permission)) p
  on conflict (organization_id, role, permission) do nothing;
$$;
revoke execute on function public.initialiser_permissions_super_admin(uuid) from public, anon, authenticated, service_role;
select public.initialiser_permissions_super_admin(id) from public.organizations;

create or replace function public.tg_organizations_permissions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.initialiser_permissions(new.id);
  perform public.initialiser_permissions_phase3(new.id);
  perform public.initialiser_permissions_achats(new.id);
  perform public.initialiser_permissions_rh(new.id);
  perform public.initialiser_permissions_super_admin(new.id);
  return null;
end;
$$;

-- Comptes de recette tolérés tant que la mise en production n'a pas été lancée
create function public.domaine_test_tolere()
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.organizations where parametres ? 'mise_en_production');
$$;

create function public.email_interne_valide(p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select lower(coalesce(p_email, '')) like '%@atlasafricagroup.com'
      or (lower(coalesce(p_email, '')) like '%@atlas-erp.test' and public.domaine_test_tolere());
$$;
revoke execute on function public.domaine_test_tolere() from public, anon;
revoke execute on function public.email_interne_valide(text) from public, anon;
grant execute on function public.domaine_test_tolere() to authenticated, service_role;
grant execute on function public.email_interne_valide(text) to authenticated, service_role;

create function public.tg_user_roles_regles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  -- Attribution ou retrait du rôle super_admin : réservé à un super_admin (appels serveur exceptés)
  if auth.uid() is not null
     and ((tg_op <> 'DELETE' and new.role = 'super_admin') or (tg_op <> 'INSERT' and old.role = 'super_admin'))
     and not public.has_role_global('super_admin') then
    raise exception 'Seul un super administrateur peut attribuer ou retirer ce rôle' using errcode = '42501';
  end if;

  -- Jamais sans super_admin : le dernier ne peut être retiré (sauf suppression de l'organisation)
  if tg_op <> 'INSERT' and old.role = 'super_admin'
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.user_id <> old.user_id)
     and exists (select 1 from public.organizations where id = old.organization_id)
     and not exists (select 1 from public.user_roles
                      where organization_id = old.organization_id and role = 'super_admin' and id <> old.id) then
    raise exception 'Impossible de retirer le dernier super administrateur' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  select email into v_email from auth.users where id = new.user_id;
  if new.role = 'client' then
    if exists (select 1 from public.user_roles where user_id = new.user_id and role <> 'client' and id <> new.id) then
      raise exception 'Un compte client ne peut pas avoir de rôle interne' using errcode = '23514';
    end if;
  else
    if exists (select 1 from public.user_roles where user_id = new.user_id and role = 'client' and id <> new.id) then
      raise exception 'Un compte client ne peut pas recevoir de rôle interne' using errcode = '23514';
    end if;
    if not public.email_interne_valide(v_email) then
      raise exception 'Un compte interne doit avoir une adresse @atlasafricagroup.com' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger user_roles_regles before insert or update or delete on public.user_roles
  for each row execute function public.tg_user_roles_regles();

-- Invitations : mêmes règles dès la demande
create function atlas_prive.tg_invitation_regles()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'super_admin' and not public.has_role_global('super_admin') then
    raise exception 'Seul un super administrateur peut inviter un super administrateur' using errcode = '42501';
  end if;
  if new.role <> 'client' and not public.email_interne_valide(new.email) then
    raise exception 'Un compte interne doit avoir une adresse @atlasafricagroup.com' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger invitation_regles before insert or update on atlas_prive.invitations_utilisateurs
  for each row execute function atlas_prive.tg_invitation_regles();

-- 3. Drapeau dans le jeton (hook « custom access token » de Supabase Auth) -------------------
create function public.custom_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_doit boolean;
begin
  select doit_changer_mot_de_passe into v_doit from public.profiles where id = (event ->> 'user_id')::uuid;
  return jsonb_set(event, '{claims,doit_changer_mot_de_passe}', to_jsonb(coalesce(v_doit, false)));
end;
$$;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema public to supabase_auth_admin;
    grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
    grant select on public.profiles to supabase_auth_admin;
  end if;
end $$;
