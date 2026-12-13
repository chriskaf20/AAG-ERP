-- Le principal reste sur dossiers. Les agents et les responsables d'incident
-- ne deviennent pas coresponsables par leur simple affectation.
create table public.dossier_coresponsables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default clock_timestamp(),
  unique (dossier_id, user_id)
);
create index dossier_coresp_membre on public.dossier_coresponsables(user_id, dossier_id);
create index dossier_coresp_org on public.dossier_coresponsables(organization_id);
create index dossier_coresp_auteur on public.dossier_coresponsables(created_by);
alter table public.dossier_coresponsables enable row level security;
revoke all on public.dossier_coresponsables from public, anon, authenticated, service_role;
grant select on public.dossier_coresponsables to authenticated;
create policy responsables_visibles on public.dossier_coresponsables for select to authenticated
  using (atlas_regles.dossier_visible_interne(dossier_id) and (select atlas_regles.aal_suffisant()));
create trigger audit after insert or delete on public.dossier_coresponsables
  for each row execute function public.tg_audit();

-- On vérifie le rôle à chaque accès. Une ancienne désignation ne suffit
-- jamais après la perte du rôle Opérations ou Administrateur.
create function atlas_prive.est_coresponsable(p_org uuid, p_dossier uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select from public.dossier_coresponsables c
    join public.user_roles r on r.user_id=c.user_id and r.organization_id=c.organization_id
    where c.organization_id=p_org and c.dossier_id=p_dossier and c.user_id=auth.uid()
      and r.role in ('responsable_departement','super_admin') and public.role_effectif(r.role)
      and atlas_regles.aal_suffisant()
  );
$$;
revoke all on function atlas_prive.est_coresponsable(uuid,uuid) from public,anon,authenticated,service_role;

-- L'exception suit le dossier précis et la permission du rôle Opérations.
-- Elle n'ouvre aucun autre dossier du client ou du département.

CREATE OR REPLACE FUNCTION atlas_regles.dossier_perm(p_dossier uuid, p_perm public.app_permission DEFAULT NULL::public.app_permission)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.dossiers d
    join public.user_roles ur on ur.organization_id = d.organization_id and ur.user_id = auth.uid()
    where d.id = p_dossier
      and (p_perm is null or public.role_a(d.organization_id, ur.role, p_perm))
      and (
        public.role_a(d.organization_id, ur.role, 'dossiers.read_all')
        or ((ur.department_id = d.department_id or
             (ur.role = 'responsable_departement' and atlas_prive.est_coresponsable(d.organization_id,d.id)))
            and public.role_a(d.organization_id, ur.role, 'dossiers.read_dept'))
        or (d.responsable_id = auth.uid() and public.role_a(d.organization_id, ur.role, 'dossiers.read_own'))
        or (public.role_a(d.organization_id, ur.role, 'dossiers.read_assigned')
            and exists (select 1 from public.dossier_affectations a where a.dossier_id = d.id and a.user_id = auth.uid()))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION atlas_regles.dossier_visible_interne(p_dossier uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.dossiers d
    join public.user_roles ur on ur.organization_id = d.organization_id and ur.user_id = auth.uid()
    where d.id = p_dossier
      and (public.role_a(d.organization_id, ur.role, 'dossiers.read_all')
        or ((ur.department_id = d.department_id or
             (ur.role = 'responsable_departement' and atlas_prive.est_coresponsable(d.organization_id,d.id)))
            and public.role_a(d.organization_id, ur.role, 'dossiers.read_dept'))
        or (d.responsable_id = auth.uid() and public.role_a(d.organization_id, ur.role, 'dossiers.read_own')))
  );
$function$;


-- Le contrôle de la ligne modifiée ne doit pas permettre de déplacer
-- un dossier vers une autre organisation ou un département non autorisé.
create function atlas_regles.modification_coresponsable(p_org uuid,p_dossier uuid,p_dept uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.dossiers d where d.id=p_dossier and d.organization_id=p_org
    and d.department_id=p_dept and atlas_prive.est_coresponsable(p_org,p_dossier)
    and atlas_regles.dossier_perm(p_dossier,'dossiers.verify'));
$$;
revoke all on function atlas_regles.modification_coresponsable(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function atlas_regles.modification_coresponsable(uuid,uuid,uuid) to authenticated;
alter policy dossiers_update on public.dossiers with check (
  atlas_regles.peut_sur(organization_id,department_id,responsable_id,'dossiers.verify')
  or atlas_regles.modification_coresponsable(organization_id,id,department_id)
);

create function atlas_prive.coherence_responsables()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select from public.dossier_coresponsables c where c.dossier_id=old.id
    and (c.organization_id<>new.organization_id or c.user_id=new.responsable_id)) then
    raise exception 'Affectation de responsable incohérente' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.coherence_responsables() from public,anon,authenticated,service_role;
create trigger coherence_responsables before update of responsable_id,organization_id on public.dossiers
  for each row execute function atlas_prive.coherence_responsables();

-- p_attendus représente l'équipe affichée, principal en premier, puis UUID triés.
-- Le verrou et la comparaison empêchent un deuxième enregistrement d'écraser le premier.
create function atlas_prive.definir_responsables(p_dossier uuid,p_principal uuid,p_autres uuid[],p_attendus uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare
  d public.dossiers;
  actuels uuid[];
begin
  select * into d from public.dossiers where id=p_dossier
    and atlas_regles.dossier_perm(id,'dossiers.verify') and atlas_regles.aal_suffisant()
    for update;
  if not found or auth.uid() is null or public.compte_restreint() then
    raise exception 'Modification des responsables non autorisée' using errcode='42501';
  end if;
  select array(select user_id from public.dossier_coresponsables where dossier_id=d.id order by user_id)
    into actuels;
  if p_attendus is distinct from (case when d.responsable_id is null then actuels
                                    else array_prepend(d.responsable_id,actuels) end) then
    raise exception 'Les responsables ont changé. Rechargez la fiche.' using errcode='23514';
  end if;
  if p_principal is null or p_autres is null or p_principal=any(p_autres)
    or cardinality(p_autres) <> (select count(distinct u) from unnest(p_autres) u) then
    raise exception 'Choisissez un responsable principal et des coresponsables distincts' using errcode='23514';
  end if;
  if exists (
    select from unnest(array_prepend(p_principal,p_autres)) u where not exists (
      select from public.user_roles r join public.profiles p on p.id=r.user_id
      where r.organization_id=d.organization_id and r.user_id=u and p.desactive_le is null
        and (r.role='super_admin' or (r.role='responsable_departement' and r.department_id is not null
             and (u<>p_principal or r.department_id=d.department_id)))
    )
  ) then
    raise exception 'Responsable inactif ou non habilité. Le principal doit relever du département pilote ou être administrateur.' using errcode='23514';
  end if;

  delete from public.dossier_coresponsables where dossier_id=d.id and not (user_id=any(p_autres));
  if d.responsable_id is distinct from p_principal then
    update public.dossiers set responsable_id=p_principal where id=d.id;
  end if;
  insert into public.dossier_coresponsables(organization_id,dossier_id,user_id)
    select d.organization_id,d.id,u from unnest(p_autres) u where not (u=any(actuels));
end;
$$;
create function public.definir_responsables(p_dossier uuid,p_principal uuid,p_autres uuid[],p_attendus uuid[])
returns void language sql security invoker set search_path=''
begin atomic
  select atlas_prive.definir_responsables(p_dossier,p_principal,p_autres,p_attendus);
end;
revoke all on function public.definir_responsables(uuid,uuid,uuid[],uuid[]),
  atlas_prive.definir_responsables(uuid,uuid,uuid[],uuid[]) from public,anon,service_role;
grant execute on function public.definir_responsables(uuid,uuid,uuid[],uuid[]),
  atlas_prive.definir_responsables(uuid,uuid,uuid[],uuid[]) to authenticated;


CREATE OR REPLACE FUNCTION public.ouvrir_dossier(p_org uuid, p_id uuid, p_fiche jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  fiche public.dossiers;
  nouveau_client boolean := (p_fiche->>'nouveau_client')::boolean;
begin
  if p_id is null or not atlas_regles.has_permission(p_org, 'dossiers.create') then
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
  if p_fiche ? 'coresponsables' and p_fiche->'coresponsables' <> '[]'::jsonb then
    perform public.definir_responsables(p_id,fiche.responsable_id,
      array(select x::uuid from jsonb_array_elements_text(p_fiche->'coresponsables') x),array[fiche.responsable_id]);
  end if;
  return p_id;
end;
$function$;

-- Les règles de signature client et les permissions du rôle restent inchangées.

CREATE OR REPLACE FUNCTION atlas_regles.peut_rediger_f03(p_org uuid, p_dossier uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.dossiers d
    where d.id = p_dossier and d.organization_id = p_org
      and (d.responsable_id = auth.uid() or atlas_prive.est_coresponsable(d.organization_id,d.id)) and atlas_regles.is_internal(p_org)
  );
$function$;

CREATE OR REPLACE FUNCTION atlas_regles.mission_visible(p_mission uuid)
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
        atlas_regles.mission_membre(m.id)
        or ((d.responsable_id = auth.uid() or atlas_prive.est_coresponsable(d.organization_id,d.id)) and atlas_regles.is_internal(m.organization_id))
        or atlas_regles.dossier_perm(d.id, 'execution.write')
        or atlas_regles.has_role(m.organization_id, array['gerant']::public.app_role[])
      )
  );
$function$;

CREATE OR REPLACE FUNCTION atlas_prive.mission_detail(p_mission uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'mission', to_jsonb(m),
    'dossier', jsonb_build_object('id', d.id, 'numero', d.numero, 'statut', d.statut, 'service', d.service,
                                  'voir', atlas_regles.dossier_perm(d.id)),
    'client', jsonb_build_object('raison_sociale', c.raison_sociale, 'adresse', c.adresse,
                                 'ville', c.ville, 'telephone', c.telephone),
    'agents', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'nom', p.nom_complet) order by p.nom_complet)
      from public.mission_agents a join public.profiles p on p.id = a.user_id
      where a.mission_id = m.id), '[]'::jsonb),
    'rapports', coalesce((
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'redacteur', (select nom_complet from public.profiles where id = r.redige_par),
        'valideur', (select nom_complet from public.profiles where id = r.valide_par),
        'signature', (select jsonb_build_object('nom', s.nom_signataire, 'image', s.image_png, 'signe_le', s.signe_le)
                        from public.signatures s where s.id = r.signature_client_id),
        'photos', coalesce((
          select jsonb_agg(jsonb_build_object('id', ph.id, 'chemin', ph.chemin, 'legende', ph.legende,
                                              'largeur', ph.largeur, 'hauteur', ph.hauteur) order by ph.created_at, ph.id)
          from public.rapport_photos ph where ph.rapport_id = r.id), '[]'::jsonb)) order by r.version desc)
      from public.rapports_intervention r where r.mission_id = m.id), '[]'::jsonb),
    'peut_rediger', atlas_regles.mission_redaction(m.id),
    'peut_signer', public.mission_signature_autorisee(m.id),
    'peut_gerer', atlas_regles.mission_gestion(m.id),
    'peut_valider', coalesce((d.responsable_id = auth.uid() or atlas_prive.est_coresponsable(d.organization_id,d.id)) and atlas_regles.has_permission(d.organization_id, 'missions.report'), false)
  )
  from public.missions m
  join public.dossiers d on d.id = m.dossier_id
  left join public.clients c on c.id = d.client_id
  where m.id = p_mission and atlas_regles.mission_visible(m.id);
$function$;

CREATE OR REPLACE FUNCTION atlas_prive.valider_rapport(p_rapport uuid)
 RETURNS public.rapports_intervention
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.rapports_intervention;
  m public.missions;
begin
  select * into r from public.rapports_intervention where id = p_rapport for update;
  if not found or not exists (
    select 1 from public.dossiers d where d.id = r.dossier_id and (d.responsable_id = auth.uid() or atlas_prive.est_coresponsable(d.organization_id,d.id))
      and atlas_regles.has_permission(d.organization_id, 'missions.report')
  ) then
    raise exception 'Validation réservée aux responsables du dossier' using errcode = 'insufficient_privilege';
  end if;
  select * into m from public.missions where id = r.mission_id for update;
  if m.type <> 'interne' then
    raise exception 'Mission terrain : le rapport doit être signé par le client' using errcode = 'check_violation';
  end if;
  if m.statut = 'annulee' or not exists (select 1 from public.mission_agents where mission_id = m.id) then
    raise exception 'Validation impossible : mission annulée ou sans affectation' using errcode = 'check_violation';
  end if;
  if r.valide_le is not null then
    raise exception 'Rapport déjà validé' using errcode = 'check_violation';
  end if;

  perform set_config('atlas.execution_systeme', 'on', true);
  update public.rapports_intervention
     set valide_par = auth.uid(), valide_le = clock_timestamp()
   where id = r.id returning * into r;
  update public.missions set statut = 'terminee' where id = m.id;
  perform set_config('atlas.execution_systeme', 'off', true);

  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (r.organization_id, 'rapports_intervention', r.id, 'VALIDATION',
          jsonb_build_object('valide_par', auth.uid(), 'mission', m.id), auth.uid());
  return r;
end;
$function$;

create or replace function public.liste_dossiers(p_org uuid, p_q text, p_statut text, p_dept text, p_resp text)
returns table(id uuid, numero text, statut public.dossier_statut, service text, date_reception date,
  delai_souhaite date, budget_indicatif numeric, budget_devise public.devise, department_id uuid,
  departement text, responsable_id uuid, responsable text, client text, created_at timestamptz)
language sql stable security invoker
begin atomic
  select d.id, d.numero, d.statut, d.service, d.date_reception, d.delai_souhaite, d.budget_indicatif,
    d.budget_devise, d.department_id, coalesce(dep.code::text, '—'), d.responsable_id,
    coalesce(nullif(concat_ws(' · ',nullif(pr.nom_complet,''),(
      select string_agg(coalesce(nullif(p.nom_complet,''),p.email,'—'), ' · ' order by p.nom_complet,c2.user_id)
        from public.dossier_coresponsables c2 join public.profiles p on p.id=c2.user_id
        where c2.dossier_id=d.id)),''),'—'), coalesce(c.raison_sociale, '—'), d.created_at
  from public.dossiers d
  left join public.clients c on c.id = d.client_id
  left join public.departments dep on dep.id = d.department_id
  left join public.profiles pr on pr.id = d.responsable_id
  where d.organization_id = p_org
    and (p_statut = '' or d.statut::text = p_statut
      or (p_statut = 'actifs' and d.statut not in ('cloture','refuse','classe_sans_suite'))
      or (p_statut = 'a_verifier' and d.statut in ('en_verification','complement_requis')))
    and (p_dept = '' or d.department_id::text = p_dept)
    and (p_resp = '' or d.responsable_id::text = p_resp or exists (
      select from public.dossier_coresponsables c2 where c2.dossier_id=d.id and c2.user_id::text=p_resp))
    and (p_q = '' or strpos(lower(concat_ws(chr(31), d.numero, c.raison_sociale, d.service)), lower(p_q)) > 0);
end;

create or replace function public.responsables_visibles(p_org uuid)
returns table(id uuid, nom text) language sql stable security invoker
begin atomic
  select distinct d.responsable_id, coalesce(pr.nom_complet, '—')
  from public.dossiers d left join public.profiles pr on pr.id = d.responsable_id
  where d.organization_id = p_org and d.responsable_id is not null
  union
  select c.user_id,coalesce(nullif(p.nom_complet,''),p.email,'—')
  from public.dossier_coresponsables c join public.profiles p on p.id=c.user_id
  where c.organization_id=p_org;
end;

CREATE OR REPLACE FUNCTION public.donnees_accueil(p_org uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'dossiers', case when atlas_regles.has_permission(p_org, 'dossiers.read_all')
                        or atlas_regles.has_permission(p_org, 'dossiers.read_dept')
                        or atlas_regles.has_permission(p_org, 'dossiers.read_own') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'numero', d.numero, 'statut', d.statut, 'service', d.service,
        'date_reception', d.date_reception, 'responsable_id', d.responsable_id,
        'coresponsable', exists (select from public.dossier_coresponsables cr
          where cr.dossier_id=d.id and cr.user_id=(select auth.uid())),
        'clients', jsonb_build_object('raison_sociale', c.raison_sociale)) order by d.created_at desc)
      from public.dossiers d left join public.clients c on c.id = d.client_id
      where d.organization_id = p_org), '[]'::jsonb) end,
    'verifs', case when atlas_regles.has_permission(p_org, 'dossiers.decide') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'decision', v.decision,
        'dossiers', jsonb_build_object('id', d.id, 'numero', d.numero, 'statut', d.statut,
                                       'clients', jsonb_build_object('raison_sociale', c.raison_sociale))))
      from public.verifications v
      join public.dossiers d on d.id = v.dossier_id
      left join public.clients c on c.id = d.client_id
      where v.organization_id = p_org and v.valide_le is null and v.decision is not null
        and d.statut = 'en_verification'), '[]'::jsonb) end,
    'devis_a_valider', case when atlas_regles.has_permission(p_org, 'devis.validate') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'numero', v.numero, 'version', v.version, 'total_ttc_usd', v.total_ttc_usd,
        'dossier_id', v.dossier_id,
        'dossiers', jsonb_build_object('numero', d.numero, 'clients', jsonb_build_object('raison_sociale', c.raison_sociale))))
      from public.devis v
      join public.dossiers d on d.id = v.dossier_id
      left join public.clients c on c.id = d.client_id
      where v.organization_id = p_org and v.statut = 'brouillon' and v.depasse_seuil and v.soumis_le is not null), '[]'::jsonb) end,
    'devis_a_envoyer', case when atlas_regles.has_permission(p_org, 'devis.send') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'numero', v.numero, 'version', v.version, 'statut', v.statut,
        'depasse_seuil', v.depasse_seuil, 'total_ttc', v.total_ttc, 'devise', v.devise, 'dossier_id', v.dossier_id,
        'dossiers', jsonb_build_object('numero', d.numero, 'clients', jsonb_build_object('raison_sociale', c.raison_sociale))))
      from public.devis v
      join public.dossiers d on d.id = v.dossier_id
      left join public.clients c on c.id = d.client_id
      where v.organization_id = p_org and v.statut in ('brouillon', 'valide') and v.soumis_le is not null
        and atlas_regles.dossier_perm(v.dossier_id, 'devis.send')), '[]'::jsonb) end,
    'factures', case when atlas_regles.has_permission(p_org, 'factures.write') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'type', f.type, 'statut', f.statut, 'solde_du', f.solde_du,
        'devise', f.devise, 'taux_cdf', f.taux_cdf, 'echeance', f.echeance))
      from public.factures f where f.organization_id = p_org), '[]'::jsonb) end,
    'notifications', coalesce((
      select jsonb_agg(x order by x.created_at desc) from (
        select n.id, n.titre, n.message, n.lien, n.created_at from public.notifications n
        where n.user_id = auth.uid() and n.organization_id = p_org and n.lu_le is null
        order by n.created_at desc limit 5) x), '[]'::jsonb),
    'indicateurs', case when atlas_regles.has_permission(p_org, 'reports.read') then public.rapport_indicateurs(p_org) end,
    'missions_jour', case when atlas_regles.has_permission(p_org, 'missions.read_assigned') then coalesce((
      select jsonb_agg(x order by x ->> 'debut')
      from jsonb_array_elements(public.mes_missions(p_org)) x
      where ((x ->> 'debut')::timestamptz at time zone 'Africa/Lubumbashi')::date
              <= (now() at time zone 'Africa/Lubumbashi')::date
        and (coalesce(x ->> 'fin', x ->> 'debut')::timestamptz at time zone 'Africa/Lubumbashi')::date
              >= (now() at time zone 'Africa/Lubumbashi')::date), '[]'::jsonb) end,
    'reserves_echeance', case when atlas_regles.has_permission(p_org, 'reception.write') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'description', r.description, 'date_limite', r.date_limite,
        'dossier_id', d.id, 'numero', d.numero, 'client', c.raison_sociale) order by r.date_limite)
      from public.reserves r
      join public.pv_reception p on p.id = r.pv_id
      join public.dossiers d on d.id = r.dossier_id
      left join public.clients c on c.id = d.client_id
      where r.organization_id = p_org and r.statut = 'ouverte' and p.signe_le is not null
        and r.date_limite <= current_date + 7
        and atlas_regles.dossier_perm(r.dossier_id, 'reception.write')), '[]'::jsonb) end,
    'points_retard', case when atlas_regles.has_permission(p_org, 'execution.write') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'numero', d.numero, 'client', c.raison_sociale, 'dernier_point', x.dernier,
        'depuis', greatest(x.dernier, d.statut_change_le::date)) order by greatest(x.dernier, d.statut_change_le::date))
      from public.dossiers d
      left join public.clients c on c.id = d.client_id
      cross join lateral (select max(pa.date_point) as dernier
                            from public.points_avancement pa where pa.dossier_id = d.id) x
      where d.organization_id = p_org and d.statut = 'en_cours'
        and greatest(x.dernier, d.statut_change_le::date) <= current_date - 7
        and atlas_regles.dossier_perm(d.id, 'execution.write')), '[]'::jsonb) end
  );
$function$;

notify pgrst, 'reload schema';
