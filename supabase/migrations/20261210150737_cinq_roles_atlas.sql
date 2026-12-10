-- Les anciens libellés de l'enum restent lisibles dans l'historique.
-- Les attributions, réservations et permissions actives acceptent les cinq rôles.
alter table public.user_roles add constraint roles_atlas_attribuables check (role in ('super_admin','gerant','responsable_departement','daf','client')),
  add constraint roles_atlas_departement check ((role='responsable_departement') = (department_id is not null));
alter table atlas_prive.creations_comptes add constraint roles_creation_atlas check (roles <@ array['super_admin','gerant','responsable_departement','daf','client']::public.app_role[]) not valid;
alter table atlas_prive.invitations_utilisateurs add constraint role_invitation_atlas check (role in ('super_admin','gerant','responsable_departement','daf','client')) not valid;

CREATE OR REPLACE FUNCTION public.initialiser_permissions(p_org uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.role_permissions (organization_id, role, permission)
  select p_org, x.role::public.app_role, x.perm::public.app_permission
  from (values
    ('gerant', 'dossiers.read_all'),
    ('gerant', 'dossiers.decide'),
    ('gerant', 'dossiers.verify'),
    ('gerant', 'clients.read'),
    ('gerant', 'devis.read'),
    ('gerant', 'devis.validate'),
    ('gerant', 'devis.send'),
    ('gerant', 'factures.read'),
    ('gerant', 'achats.read'),
    ('gerant', 'achats.validate'),
    ('gerant', 'marges.read'),
    ('gerant', 'reports.read'),
    ('gerant', 'audit.read'),
    ('responsable_departement', 'dossiers.read_dept'),
    ('responsable_departement', 'dossiers.create'),
    ('responsable_departement', 'dossiers.verify'),
    ('responsable_departement', 'clients.read'),
    ('responsable_departement', 'clients.write'),
    ('responsable_departement', 'devis.read'),
    ('responsable_departement', 'devis.write'),
    ('responsable_departement', 'devis.send'),
    ('responsable_departement', 'achats.read'),
    ('responsable_departement', 'achats.write'),
    ('responsable_departement', 'fournisseurs.manage'),
    ('responsable_departement', 'missions.read_assigned'),
    ('responsable_departement', 'missions.report'),
    ('responsable_departement', 'execution.write'),
    ('responsable_departement', 'reception.write'),
    ('daf', 'dossiers.read_all'),
    ('daf', 'clients.read'),
    ('daf', 'devis.read'),
    ('daf', 'factures.read'),
    ('daf', 'factures.write'),
    ('daf', 'paiements.write'),
    ('daf', 'normalisation.write'),
    ('daf', 'marges.read'),
    ('daf', 'achats.read'),
    ('daf', 'reports.read'),
    ('daf', 'rh.read'),
    ('daf', 'rh.write'),
    ('daf', 'rh.personnel')
  ) as x(role, perm)
  on conflict (organization_id, role, permission) do nothing;
$function$;

CREATE OR REPLACE FUNCTION public.tg_organizations_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.initialiser_permissions(new.id);
  perform public.initialiser_permissions_super_admin(new.id);
  return null;
end;
$function$;

delete from public.role_permissions where role <> 'super_admin';
select public.initialiser_permissions(id) from public.organizations;
alter table public.role_permissions add constraint permissions_roles_atlas check (role in ('super_admin','gerant','responsable_departement','daf','client'));
drop function public.initialiser_permissions_phase3(uuid), public.initialiser_permissions_achats(uuid), public.initialiser_permissions_rh(uuid);

CREATE OR REPLACE FUNCTION public.tg_user_roles_regles()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not public.email_interne_valide(v_email) then
    raise exception 'Adresse Atlas requise' using errcode='23514';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.preparer_creation_compte(p_org uuid, p_email text, p_nom text, p_roles app_role[], p_departement uuid, p_fonctions fonction_organigramme[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  adresse text := lower(btrim(p_email));
  roles_distincts public.app_role[] := array(select distinct r from unnest(p_roles) r order by r);
  postes public.fonction_organigramme[] := array(select distinct f from unnest(p_fonctions) f order by f);
  nouveau uuid;
begin
  if auth.uid() is null or not public.has_permission(p_org,'admin.users') or not public.aal_suffisant()
     or not exists (select from public.profiles where id=auth.uid() and desactive_le is null)
     or ('super_admin'=any(roles_distincts) and not public.has_role(p_org,array['super_admin']::public.app_role[])) then
    raise exception 'Création non autorisée pour ces rôles' using errcode='42501';
  end if;
  if adresse is null or adresse !~ '^[^ @]+@[^ @]+[.][^ @]+$' or length(adresse)>254
     or p_nom is null or length(btrim(p_nom)) not between 2 and 150
     or cardinality(roles_distincts)=0 or array_position(roles_distincts,null) is not null
     or array_position(postes,null) is not null then
    raise exception 'Indiquez un nom, une adresse et des rôles valides' using errcode='23514';
  end if;
  if not roles_distincts <@ array['super_admin','gerant','responsable_departement','daf','client']::public.app_role[] or cardinality(postes)>0 then
    raise exception 'Rôles non attribuables' using errcode='23514';
  end if;
  if not public.email_interne_valide(adresse) then
    raise exception 'Adresse interne non autorisée' using errcode='23514';
  end if;
  if (roles_distincts && array['responsable_departement']::public.app_role[]) <> (p_departement is not null)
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
$function$;

CREATE OR REPLACE FUNCTION atlas_prive.proteger_attributions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if tg_op<>'INSERT' and old.role='client' and (tg_op='DELETE' or new.role<>'client') then
    delete from public.portail_comptes where organization_id=org and user_id=cible;
  elsif tg_op='UPDATE' and new.role='client' and old.role<>'client' then
    delete from public.fonctions_membres where organization_id=org and user_id=cible;
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.achat_autorise(p_org uuid, p_departement uuid, p_perm app_permission)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles r
    where r.organization_id = p_org and r.user_id = auth.uid()
      and public.role_a(p_org, r.role, p_perm)
      and (r.role in ('super_admin', 'gerant', 'daf')
        or (r.role = 'responsable_departement' and r.department_id = p_departement))
  );
$function$;

CREATE OR REPLACE FUNCTION public.mission_visible(p_mission uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.missions m
    join public.dossiers d on d.id = m.dossier_id and d.organization_id = m.organization_id
    where m.id = p_mission
      and (
        public.mission_membre(m.id)
        or (d.responsable_id = auth.uid() and public.is_internal(m.organization_id))
        or public.dossier_perm(d.id, 'execution.write')
        or public.has_role(m.organization_id, array['gerant']::public.app_role[])
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.tg_mission_agents_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.missions;
begin
  select * into m from public.missions where id = coalesce(new.mission_id, old.mission_id);
  if tg_op = 'DELETE' then
    if m.statut = 'terminee' then
      raise exception 'Mission terminée : affectations non modifiables' using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Affectation non modifiable (retirez puis ajoutez)' using errcode = 'check_violation';
  end if;
  if m.id is null or m.organization_id <> new.organization_id then
    raise exception 'Mission invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  if m.statut not in ('planifiee', 'en_cours') then
    raise exception 'Mission % : affectation impossible', m.statut using errcode = 'check_violation';
  end if;
  if m.type = 'terrain' and not exists (
    select 1 from public.user_roles
     where user_id = new.user_id and organization_id = m.organization_id and role in ('super_admin','responsable_departement')
       and (role='super_admin' or department_id=(select d.department_id from public.dossiers d where d.id=m.dossier_id))) then
    raise exception 'Mission terrain : affectez un membre des opérations du département ou un administrateur'
      using errcode = 'check_violation';
  end if;
  if m.type = 'interne' and not exists (
    select 1 from public.user_roles ur
     where ur.user_id = new.user_id and ur.organization_id = m.organization_id
       and ur.role <> 'client') then
    raise exception 'Mission interne : la personne doit être un membre interne de l''organisation'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.signer_rapport(p_rapport uuid, p_nom text, p_image text)
 RETURNS rapports_intervention
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.rapports_intervention;
  m public.missions;
  v_sig uuid;
begin
  select * into r from public.rapports_intervention where id = p_rapport for update;
  if not found or not public.mission_signature_autorisee(r.mission_id) then
    raise exception 'Action non autorisée' using errcode = 'insufficient_privilege';
  end if;
  select * into m from public.missions where id = r.mission_id for update;
  if m.type <> 'terrain' then
    raise exception 'Mission interne : le rapport se valide, il ne se signe pas' using errcode = 'check_violation';
  end if;
  if m.statut = 'annulee' or not exists (
    select 1 from public.mission_agents a
    join public.user_roles ur on ur.user_id = a.user_id and ur.organization_id = m.organization_id
    where a.mission_id = m.id and ur.role in ('responsable_departement','super_admin')
  ) then
    raise exception 'Signature impossible : mission annulée ou aucun membre des opérations affecté' using errcode = 'check_violation';
  end if;
  if r.signe_le is not null then
    raise exception 'Rapport déjà signé' using errcode = 'check_violation';
  end if;

  insert into public.signatures (organization_id, dossier_id, objet_type, objet_id, partie,
                                 nom_signataire, image_png, user_id)
  values (r.organization_id, r.dossier_id, 'rapport_intervention', r.id, 'client', trim(p_nom), p_image, auth.uid())
  returning id into v_sig;

  perform set_config('atlas.execution_systeme', 'on', true);
  update public.rapports_intervention
     set signature_client_id = v_sig, signe_le = clock_timestamp()
   where id = r.id returning * into r;
  update public.missions set statut = 'terminee' where id = m.id;
  perform set_config('atlas.execution_systeme', 'off', true);

  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (r.organization_id, 'rapports_intervention', r.id, 'VALIDATION',
          jsonb_build_object('signature_client', v_sig, 'nom', trim(p_nom), 'mission', m.id), auth.uid());
  return r;
end;
$function$;

CREATE OR REPLACE FUNCTION public.erreurs_recentes(p_limite integer DEFAULT 100)
 RETURNS SETOF atlas_prive.erreurs_serveur
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role = 'super_admin'
                    and public.role_effectif(role)) then
    raise exception 'Action non autorisée pour vos rôles' using errcode = '42501';
  end if;
  return query select * from atlas_prive.erreurs_serveur
                order by created_at desc limit least(greatest(p_limite, 1), 500);
end;
$function$;

CREATE OR REPLACE FUNCTION public.portail_lier_compte(p_org uuid, p_client uuid, p_user uuid, p_actif boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.has_permission(p_org,'admin.users') then
    raise exception 'Gestion des accès du portail réservée à l’administration' using errcode='insufficient_privilege';
  end if;
  if not exists(select 1 from public.clients where organization_id=p_org and id=p_client) then
    raise exception 'Client introuvable pour cette organisation' using errcode='check_violation';
  end if;
  if p_actif then
    if not exists(select 1 from public.user_roles where organization_id=p_org and user_id=p_user and role='client') then
      raise exception 'Ce compte doit avoir le rôle Client dans cette organisation' using errcode='check_violation';
    end if;
    insert into public.portail_comptes(organization_id,client_id,user_id) values (p_org,p_client,p_user)
    on conflict (organization_id,user_id) do nothing;
    if not found and not exists(select 1 from public.portail_comptes where organization_id=p_org and client_id=p_client and user_id=p_user) then
      raise exception 'Ce compte est déjà rattaché à un autre client' using errcode='check_violation';
    end if;
  else
    delete from public.portail_comptes where organization_id=p_org and client_id=p_client and user_id=p_user;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.portail_comptes_gerant(p_org uuid)
 RETURNS TABLE(user_id uuid, client_id uuid, nom text, email text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.user_id,c.client_id,p.nom_complet,u.email::text
  from public.user_roles r join auth.users u on u.id=r.user_id
  left join public.profiles p on p.id=r.user_id
  left join public.portail_comptes c on c.organization_id=r.organization_id and c.user_id=r.user_id
  where r.organization_id=p_org and r.role='client'
    and public.has_permission(p_org,'admin.users')
  order by p.nom_complet,u.email;
$function$;

-- Les permissions d'un second rôle ne doivent pas élargir l'écriture Opérations à un autre département.
create function public.client_modifiable(p_client uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.clients c where c.id=p_client
    and public.has_permission(c.organization_id,'clients.write')
    and (public.has_role(c.organization_id,array['super_admin']::public.app_role[])
      or c.created_by=auth.uid() or exists(select from public.dossiers d where d.client_id=c.id and public.dossier_perm(d.id,'clients.write'))));
$$;
revoke all on function public.client_modifiable(uuid) from public,anon;
grant execute on function public.client_modifiable(uuid) to authenticated;
create or replace function public.can_see_client(p_client uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.clients c where c.id=p_client and public.has_permission(c.organization_id,'clients.read')
   and (public.has_permission(c.organization_id,'dossiers.read_all') or c.created_by=auth.uid()
     or exists(select from public.dossiers d where d.client_id=c.id and public.dossier_perm(d.id))));
$$;
alter policy clients_update on public.clients using (public.client_modifiable(id)) with check (public.client_modifiable(id));
alter policy clients_delete on public.clients using(public.has_role(organization_id,array['super_admin']::public.app_role[]));
alter policy contacts_insert on public.contacts with check (public.client_modifiable(client_id));
alter policy contacts_update on public.contacts using (public.client_modifiable(client_id)) with check (public.client_modifiable(client_id));
alter policy contacts_delete on public.contacts using (public.client_modifiable(client_id));

CREATE OR REPLACE FUNCTION public.storage_client_acces(p_name text, p_ecriture boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.clients c
    where c.organization_id::text = (storage.foldername(p_name))[1]
      and c.id::text = (storage.foldername(p_name))[2]
      and case when p_ecriture then public.client_modifiable(c.id)
               else public.can_see_client(c.id) end
  );
$function$;
alter policy documents_insert on public.documents with check (
  (dossier_id is not null and public.can_edit_dossier(dossier_id)) or
  (dossier_id is null and public.client_modifiable(client_id)));
alter policy documents_update on public.documents using (
  (dossier_id is not null and public.can_edit_dossier(dossier_id)) or
  (dossier_id is null and public.client_modifiable(client_id))) with check (
  (dossier_id is not null and public.can_edit_dossier(dossier_id)) or
  (dossier_id is null and public.client_modifiable(client_id)));
create policy audit_rh_visible on public.audit_log as restrictive for select to authenticated
 using(table_name not in ('employes','employes_personnel','contrats_travail','employe_documents')
       or public.has_permission(organization_id,'rh.personnel'));

-- Une archive hebdomadaire recouvre toutes les organisations, y compris leurs données RH.
create function atlas_prive.acces_sauvegarde_globale() returns boolean
language sql stable security definer set search_path='' as $$
  select not public.compte_restreint() and auth.jwt()->>'aal'='aal2'
    and exists(select from public.user_roles where user_id=auth.uid() and role='super_admin')
    and not exists(select from public.organizations o where not exists(
      select from public.user_roles r where r.organization_id=o.id and r.user_id=auth.uid() and r.role='super_admin'));
$$;
revoke all on function atlas_prive.acces_sauvegarde_globale() from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.telecharger_sauvegarde(p_jour date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_chemin text;
begin
  if not atlas_prive.acces_sauvegarde_globale() then
    raise exception 'Archive réservée à l’administrateur' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Double authentification requise' using errcode = '42501';
  end if;
  update atlas_prive.sauvegardes set telecharge_le = now(), telecharge_par = auth.uid()
   where jour = p_jour returning chemin into v_chemin;
  if v_chemin is null then
    raise exception 'Sauvegarde introuvable ou supprimée' using errcode = 'P0002';
  end if;
  return v_chemin;
end;
$function$;

CREATE OR REPLACE FUNCTION public.etat_sauvegardes()
 RETURNS TABLE(derniere_archive date, dernier_telechargement timestamp with time zone, jours_sans_telechargement integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select max(jour) from atlas_prive.sauvegardes),
         (select max(telecharge_le) from atlas_prive.sauvegardes),
         (current_date - coalesce((select max(telecharge_le) from atlas_prive.sauvegardes)::date,
                                  (select min(jour) from atlas_prive.sauvegardes)))::integer
   where atlas_prive.acces_sauvegarde_globale();
$function$;
