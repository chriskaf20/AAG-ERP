-- Les demandes déjà réservées gardent leur premier département et restent consommables.
alter table atlas_prive.creations_comptes
  add column autres_departements uuid[] not null default '{}';

create function atlas_prive.preparer_compte_atlas(
  p_org uuid, p_email text, p_nom text, p_roles public.app_role[], p_departements uuid[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  demande uuid;
  choix uuid[] := array(select distinct id from unnest(p_departements) id order by id);
begin
  -- Réutiliser le contrôle des droits, de la 2FA, du domaine et du premier département.
  demande := public.preparer_creation_compte(p_org, p_email, p_nom, p_roles, choix[1], '{}');
  if exists (
    select from unnest(choix) x(id)
    where not exists (select from public.departments d where d.id = x.id and d.organization_id = p_org)
  ) then
    raise exception 'Choisissez les départements de cette organisation' using errcode = '23514';
  end if;
  update atlas_prive.creations_comptes set autres_departements = choix[2:] where id = demande;
  return demande;
end;
$$;
revoke all on function atlas_prive.preparer_compte_atlas(uuid,text,text,public.app_role[],uuid[]) from public, anon, service_role;
grant execute on function atlas_prive.preparer_compte_atlas(uuid,text,text,public.app_role[],uuid[]) to authenticated;

-- La référence est résolue à la définition, sans ouvrir le schéma privé aux utilisateurs.
create function public.preparer_compte_atlas(
  p_org uuid, p_email text, p_nom text, p_roles public.app_role[], p_departements uuid[]
) returns uuid language sql security invoker set search_path = ''
return atlas_prive.preparer_compte_atlas(p_org, p_email, p_nom, p_roles, p_departements);
revoke all on function public.preparer_compte_atlas(uuid,text,text,public.app_role[],uuid[]) from public, anon, service_role;
grant execute on function public.preparer_compte_atlas(uuid,text,text,public.app_role[],uuid[]) to authenticated;

-- Vérifier aussi les ajouts et remplacements effectués sur la page Rôles.
create function atlas_prive.verifier_departement_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.departments where id = new.department_id and organization_id = new.organization_id) then
    raise exception 'Département invalide pour cette organisation' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.verifier_departement_role() from public, anon, authenticated, service_role;
create trigger verifier_departement_role before insert or update of organization_id, department_id on public.user_roles
  for each row when (new.department_id is not null) execute function atlas_prive.verifier_departement_role();

create or replace function atlas_prive.rattacher_creation_compte() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d atlas_prive.creations_comptes;
begin
  delete from atlas_prive.creations_comptes where id = new.id and email = lower(new.email)
    and created_at >= now() - interval '15 minutes' returning * into d;
  if not found or nullif(new.encrypted_password,'') is null then
    raise exception 'Demande de création introuvable ou expirée' using errcode = '23514';
  end if;
  if not exists(select from public.profiles where id = d.created_by and desactive_le is null and not doit_changer_mot_de_passe)
     or not exists(select from public.user_roles r join public.role_permissions p
       on p.organization_id = r.organization_id and p.role = r.role
       where r.organization_id = d.organization_id and r.user_id = d.created_by and p.permission = 'admin.users')
     or ('super_admin' = any(d.roles) and not exists(select from public.user_roles r
       where r.organization_id = d.organization_id and r.user_id = d.created_by and r.role = 'super_admin')) then
    raise exception 'Le créateur ne possède plus les droits nécessaires' using errcode = '42501';
  end if;
  update public.profiles set nom_complet = d.nom, organization_id = d.organization_id, doit_changer_mot_de_passe = true
    where id = new.id;
  insert into public.user_roles(organization_id, user_id, role, department_id, created_by)
    select d.organization_id, new.id, r, case when r = 'responsable_departement' then d.departement end, d.created_by
    from unnest(d.roles) r;
  if 'responsable_departement' = any(d.roles) then
    insert into public.user_roles(organization_id, user_id, role, department_id, created_by)
      select d.organization_id, new.id, 'responsable_departement', dept, d.created_by
      from unnest(d.autres_departements) dept;
  end if;
  return new;
end;
$$;

create function atlas_prive.verifier_responsable_dossier() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id
    and new.department_id = old.department_id and new.organization_id = old.organization_id then
    return new;
  end if;
  if not exists (
    select from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.organization_id = new.organization_id and r.user_id = new.responsable_id and p.desactive_le is null
      and (r.role = 'super_admin' or (r.role = 'responsable_departement' and r.department_id = new.department_id))
  ) then
    raise exception 'Choisissez un responsable actif du département ou un administrateur' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.verifier_responsable_dossier() from public, anon, authenticated, service_role;
create trigger verifier_responsable_dossier before insert or update of responsable_id, department_id, organization_id on public.dossiers
  for each row when (new.responsable_id is not null) execute function atlas_prive.verifier_responsable_dossier();

-- Une soumission F-01 crée toutes les lignes ou aucune, avec les droits de l’appelant.
create function public.ouvrir_dossier(p_org uuid, p_id uuid, p_fiche jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  fiche public.dossiers;
  nouveau_client boolean := (p_fiche->>'nouveau_client')::boolean;
begin
  if p_id is null or not public.has_permission(p_org, 'dossiers.create') then
    raise exception 'Ouverture de dossier non autorisée' using errcode = '42501';
  end if;
  -- Une nouvelle tentative après perte de la réponse réutilise le dossier de cet auteur.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  if exists (select from public.dossiers where id = p_id and organization_id = p_org and created_by = auth.uid()) then
    return p_id;
  end if;
  fiche := jsonb_populate_record(null::public.dossiers, p_fiche);
  if nouveau_client then
    insert into public.clients(organization_id, type, raison_sociale, adresse, telephone, email)
    values (p_org, (p_fiche->>'client_type')::public.client_type, p_fiche->>'client_raison_sociale',
      p_fiche->>'client_adresse', p_fiche->>'client_telephone', p_fiche->>'client_email')
    returning id into fiche.client_id;
    fiche.contact_id := null;
  end if;
  if fiche.contact_id is null then
    insert into public.contacts(organization_id, client_id, nom, fonction, telephone, email, est_signataire)
    values (p_org, fiche.client_id, p_fiche->>'contact_nom', p_fiche->>'contact_fonction',
      p_fiche->>'contact_telephone', p_fiche->>'contact_email', 'piece_identite' = any(fiche.pieces_recues))
    returning id into fiche.contact_id;
  end if;
  insert into public.dossiers(id, organization_id, date_reception, canal, client_id, contact_id, service, type_site_web,
    besoin, delai_souhaite, budget_indicatif, budget_devise, department_id, responsable_id, pieces_recues,
    pieces_autres, accuse_reception_envoye)
  values (p_id, p_org, fiche.date_reception, fiche.canal, fiche.client_id, fiche.contact_id, fiche.service,
    nullif(fiche.type_site_web,''), fiche.besoin, fiche.delai_souhaite, fiche.budget_indicatif, fiche.budget_devise,
    fiche.department_id, fiche.responsable_id, fiche.pieces_recues, fiche.pieces_autres, fiche.accuse_reception_envoye);
  return p_id;
end;
$$;
revoke all on function public.ouvrir_dossier(uuid,uuid,jsonb) from public, anon, service_role;
grant execute on function public.ouvrir_dossier(uuid,uuid,jsonb) to authenticated;
