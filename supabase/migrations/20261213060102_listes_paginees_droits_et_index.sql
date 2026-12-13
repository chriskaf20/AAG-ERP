-- Les déclencheurs sont appelés par PostgreSQL et ne constituent pas des RPC.
do $$
declare
  fonction regprocedure;
begin
  for fonction in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
      and p.prosecdef and (p.proname like 'tg\_%' escape '\' or p.proname = 'handle_new_user')
      and not exists (select from pg_depend dep where dep.classid = 'pg_proc'::regclass
                      and dep.objid = p.oid and dep.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fonction);
  end loop;
end;
$$;

alter policy employes_select on public.employes using (
  public.has_permission(organization_id, 'rh.read')
  or public.has_permission(organization_id, 'rh.personnel')
  or user_id = (select auth.uid())
);

create index creations_comptes_auteur_idx on atlas_prive.creations_comptes(created_by);
create index creations_comptes_departement_idx on atlas_prive.creations_comptes(departement);
create index creations_comptes_org_idx on atlas_prive.creations_comptes(organization_id);
create index modifications_comptes_acteur_idx on atlas_prive.modifications_comptes(acteur);
create index modifications_comptes_org_idx on atlas_prive.modifications_comptes(organization_id);
create index sauvegardes_telecharge_par_idx on atlas_prive.sauvegardes(telecharge_par);
create index fonctions_membres_auteur_idx on public.fonctions_membres(created_by);
create index dossiers_liste_idx on public.dossiers(organization_id, created_at desc, id);
create index factures_liste_idx on public.factures(organization_id, created_at desc, id);
create index devis_liste_idx on public.devis(organization_id, created_at desc, id) where statut <> 'remplace';

-- Conserver tous les chiffres après le dossier 999 de chaque exercice.
create or replace function public.tg_dossiers_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefixe text;
  v_num integer;
begin
  -- Cohérence des références avec l'organisation
  if not exists (select 1 from public.clients
                 where id = new.client_id and organization_id = new.organization_id) then
    raise exception 'Client invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.departments
                 where id = new.department_id and organization_id = new.organization_id) then
    raise exception 'Département invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  if new.contact_id is not null and not exists (
    select 1 from public.contacts where id = new.contact_id and client_id = new.client_id) then
    raise exception 'Le contact n''appartient pas au client' using errcode = 'check_violation';
  end if;

  -- Un dossier créé par un utilisateur démarre toujours à « nouveau »
  -- (seules les données de test, sans utilisateur connecté, peuvent fixer un statut)
  if auth.uid() is not null then
    new.statut := 'nouveau';
    new.statut_motif := null;
    new.statut_change_le := null;
  end if;

  select prefixe_dossier into v_prefixe
  from public.organizations where id = new.organization_id;

  new.annee := extract(year from coalesce(new.date_reception, current_date))::integer;

  insert into public.dossier_counters as c (organization_id, annee, dernier)
  values (new.organization_id, new.annee, 1)
  on conflict (organization_id, annee)
    do update set dernier = c.dernier + 1
  returning dernier into v_num;

  new.numero := v_prefixe || '-' || new.annee || '-' || lpad(v_num::text, greatest(3, length(v_num::text)), '0');
  return new;
end;
$$;

-- Les requêtes REST appliquent le tri, le décompte et la plage sur les résultats filtrés.
-- Les corps SQL sont résolus à la création et toutes les lectures respectent la RLS.
create function public.liste_clients(p_org uuid, p_q text, p_type text)
returns table(id uuid, raison_sociale text, type public.client_type, rccm text, nif text,
  telephone text, email text, ville text, nb_dossiers bigint)
language sql stable security invoker
begin atomic
  select c.id, c.raison_sociale, c.type, c.rccm, c.nif, c.telephone, c.email, c.ville,
    (select count(*) from public.dossiers d where d.client_id = c.id and d.organization_id = p_org)
  from public.clients c
  where c.organization_id = p_org and (p_type = '' or c.type::text = p_type)
    and (p_q = '' or strpos(lower(concat_ws(chr(31), c.raison_sociale, c.rccm, c.nif, c.telephone, c.email, c.ville)), lower(p_q)) > 0);
end;

create function public.liste_dossiers(p_org uuid, p_q text, p_statut text, p_dept text, p_resp text)
returns table(id uuid, numero text, statut public.dossier_statut, service text, date_reception date,
  delai_souhaite date, budget_indicatif numeric, budget_devise public.devise, department_id uuid,
  departement text, responsable_id uuid, responsable text, client text, created_at timestamptz)
language sql stable security invoker
begin atomic
  select d.id, d.numero, d.statut, d.service, d.date_reception, d.delai_souhaite, d.budget_indicatif,
    d.budget_devise, d.department_id, coalesce(dep.code::text, '—'), d.responsable_id,
    coalesce(pr.nom_complet, '—'), coalesce(c.raison_sociale, '—'), d.created_at
  from public.dossiers d
  left join public.clients c on c.id = d.client_id
  left join public.departments dep on dep.id = d.department_id
  left join public.profiles pr on pr.id = d.responsable_id
  where d.organization_id = p_org
    and (p_statut = '' or d.statut::text = p_statut
      or (p_statut = 'actifs' and d.statut not in ('cloture','refuse','classe_sans_suite'))
      or (p_statut = 'a_verifier' and d.statut in ('en_verification','complement_requis')))
    and (p_dept = '' or d.department_id::text = p_dept)
    and (p_resp = '' or d.responsable_id::text = p_resp)
    and (p_q = '' or strpos(lower(concat_ws(chr(31), d.numero, c.raison_sociale, d.service)), lower(p_q)) > 0);
end;

create function public.responsables_visibles(p_org uuid)
returns table(id uuid, nom text) language sql stable security invoker
begin atomic
  select distinct d.responsable_id, coalesce(pr.nom_complet, '—')
  from public.dossiers d left join public.profiles pr on pr.id = d.responsable_id
  where d.organization_id = p_org and d.responsable_id is not null;
end;

create function public.liste_factures(p_org uuid, p_q text, p_statut text)
returns table(id uuid, numero text, statut public.facture_statut, type public.facture_type, normalisee boolean,
  dossier_id uuid, dossier text, client text, date date, echeance date, montant numeric, reste numeric,
  devise public.devise, created_at timestamptz)
language sql stable security invoker
begin atomic
  select f.id, coalesce(f.numero, 'Brouillon'), f.statut, f.type, f.normalisee_le is not null,
    f.dossier_id, coalesce(d.numero, '—'), coalesce(c.raison_sociale, '—'), f.date_emission, f.echeance,
    f.total_ttc, f.solde_du, f.devise, f.created_at
  from public.factures f
  left join public.dossiers d on d.id = f.dossier_id
  left join public.clients c on c.id = d.client_id
  where f.organization_id = p_org and (p_statut = '' or f.statut::text = p_statut)
    and (p_q = '' or strpos(lower(concat_ws(chr(31), coalesce(f.numero, 'Brouillon'), c.raison_sociale, d.numero)), lower(p_q)) > 0);
end;

create function public.liste_devis(p_org uuid, p_q text, p_statut text)
returns table(id uuid, numero text, statut public.devis_statut, dossier_id uuid, dossier text, client text,
  date date, echeance date, montant numeric, reste numeric, devise public.devise, created_at timestamptz)
language sql stable security invoker
begin atomic
  select v.id, v.numero || ' v' || v.version, v.statut, v.dossier_id, coalesce(d.numero, '—'),
    coalesce(c.raison_sociale, '—'), v.date_devis, v.date_validite, v.total_ttc, null::numeric, v.devise, v.created_at
  from public.devis v
  left join public.dossiers d on d.id = v.dossier_id
  left join public.clients c on c.id = d.client_id
  where v.organization_id = p_org and v.statut <> 'remplace' and (p_statut = '' or v.statut::text = p_statut)
    and (p_q = '' or strpos(lower(concat_ws(chr(31), v.numero || ' v' || v.version, c.raison_sociale, d.numero)), lower(p_q)) > 0);
end;

revoke all on function public.liste_clients(uuid,text,text), public.liste_dossiers(uuid,text,text,text,text),
  public.responsables_visibles(uuid), public.liste_factures(uuid,text,text), public.liste_devis(uuid,text,text)
  from public, anon;
grant execute on function public.liste_clients(uuid,text,text), public.liste_dossiers(uuid,text,text,text,text),
  public.responsables_visibles(uuid), public.liste_factures(uuid,text,text), public.liste_devis(uuid,text,text)
  to authenticated;
