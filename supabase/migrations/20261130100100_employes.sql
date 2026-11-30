-- Lot A (employés) : fiche, poste, département, contrat de travail, documents (permis, aptitude
-- médicale…), lien avec le compte utilisateur, sortie d'un employé.
-- Lecture de l'annuaire : rh.read ; données sensibles : rh.personnel ; écriture : rh.write.
-- Chaque employé lit sa propre fiche.

-- 1. Permissions --------------------------------------------------------------
create function public.initialiser_permissions_rh(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.role_permissions (organization_id, role, permission)
  select p_org, r::public.app_role, 'rh.read'::public.app_permission
    from unnest(array['gerant', 'associe', 'directeur_operations', 'daf', 'responsable_rh']) r
  union all
  select p_org, r::public.app_role, 'rh.write'::public.app_permission
    from unnest(array['gerant', 'responsable_rh']) r
  union all
  select p_org, r::public.app_role, 'rh.personnel'::public.app_permission
    from unnest(array['gerant', 'responsable_rh', 'daf']) r
  on conflict (organization_id, role, permission) do nothing;
$$;
revoke execute on function public.initialiser_permissions_rh(uuid) from public, anon, authenticated, service_role;

select public.initialiser_permissions_rh(id) from public.organizations;

create or replace function public.tg_organizations_permissions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.initialiser_permissions(new.id);
  perform public.initialiser_permissions_phase3(new.id);
  perform public.initialiser_permissions_achats(new.id);
  perform public.initialiser_permissions_rh(new.id);
  return null;
end;
$$;

-- 2. Employés -----------------------------------------------------------------
create table public.employes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  matricule text not null,
  user_id uuid references public.profiles (id) on delete set null,
  nom text not null check (length(trim(nom)) between 1 and 100),
  prenom text not null check (length(trim(prenom)) between 1 and 100),
  poste text not null check (length(trim(poste)) between 1 and 150),
  department_id uuid references public.departments (id) on delete set null,
  telephone text,
  email text,
  date_embauche date not null,
  statut text not null default 'actif' check (statut in ('actif', 'sorti')),
  date_sortie date,
  motif_sortie text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (organization_id, matricule),
  unique (organization_id, user_id),
  check ((statut = 'sorti') = (date_sortie is not null)),
  check (date_sortie is null or date_sortie >= date_embauche)
);
create index employes_department_idx on public.employes (department_id);
create index employes_user_idx on public.employes (user_id);
create index employes_created_by_idx on public.employes (created_by);

-- Matricule EMP-0001, sans trou, jamais modifié
create function public.tg_employes_matricule()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_num integer;
begin
  if tg_op = 'INSERT' then
    insert into public.compteurs as c (organization_id, type, annee, dernier)
    values (new.organization_id, 'EMP', 0, 1)
    on conflict (organization_id, type, annee) do update set dernier = c.dernier + 1
    returning dernier into v_num;
    new.matricule := 'EMP-' || lpad(v_num::text, greatest(4, length(v_num::text)), '0');
  elsif new.matricule is distinct from old.matricule then
    raise exception 'Le matricule ne se modifie pas' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.statut = 'sorti' and new.statut = 'actif' then
    raise exception 'Un employé sorti ne se réactive pas : créez une nouvelle fiche' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger employes_matricule before insert or update on public.employes
  for each row execute function public.tg_employes_matricule();
create trigger employes_meta before insert or update on public.employes
  for each row execute function public.tg_meta();
create trigger audit after insert or update or delete on public.employes
  for each row execute function public.tg_audit();

-- 3. Données personnelles sensibles (1 ligne par employé) ----------------------
create table public.employes_personnel (
  employe_id uuid primary key references public.employes (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  date_naissance date,
  adresse text,
  numero_cnss text,
  contact_urgence text,
  salaire_base numeric(14, 2) check (salaire_base is null or salaire_base >= 0),
  devise text not null default 'USD' check (devise in ('USD', 'CDF')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index employes_personnel_org_idx on public.employes_personnel (organization_id);
create index employes_personnel_created_by_idx on public.employes_personnel (created_by);
create trigger employes_personnel_meta before insert or update on public.employes_personnel
  for each row execute function public.tg_meta();
create trigger audit after insert or update or delete on public.employes_personnel
  for each row execute function public.tg_audit();

-- 4. Contrats de travail -------------------------------------------------------
create table public.contrats_travail (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employe_id uuid not null references public.employes (id) on delete cascade,
  type text not null check (type in ('cdi', 'cdd', 'stage', 'journalier', 'consultant')),
  date_debut date not null,
  date_fin date,
  salaire_mensuel numeric(14, 2) check (salaire_mensuel is null or salaire_mensuel >= 0),
  devise text not null default 'USD' check (devise in ('USD', 'CDF')),
  statut text not null default 'actif' check (statut in ('actif', 'termine')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (date_fin is null or date_fin >= date_debut),
  check (type <> 'cdd' or date_fin is not null)
);
create index contrats_travail_employe_idx on public.contrats_travail (employe_id);
create index contrats_travail_org_idx on public.contrats_travail (organization_id);
create index contrats_travail_created_by_idx on public.contrats_travail (created_by);
create trigger contrats_travail_meta before insert or update on public.contrats_travail
  for each row execute function public.tg_meta();
create trigger audit after insert or update or delete on public.contrats_travail
  for each row execute function public.tg_audit();

-- 5. Documents (permis de conduire, aptitude médicale, pièce d'identité…) ------
create table public.employe_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employe_id uuid not null references public.employes (id) on delete cascade,
  type text not null check (type in ('permis_conduire', 'aptitude_medicale', 'piece_identite',
                                     'diplome', 'contrat_signe', 'autre')),
  numero text,
  categorie text,
  date_delivrance date,
  date_expiration date,
  fichier_path text,
  fichier_nom text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (date_expiration is null or date_delivrance is null or date_expiration >= date_delivrance),
  check (type not in ('permis_conduire', 'aptitude_medicale') or date_expiration is not null)
);
create index employe_documents_employe_idx on public.employe_documents (employe_id, type);
create index employe_documents_org_idx on public.employe_documents (organization_id);
create index employe_documents_created_by_idx on public.employe_documents (created_by);
create trigger employe_documents_meta before insert or update on public.employe_documents
  for each row execute function public.tg_meta();
create trigger audit after insert or update or delete on public.employe_documents
  for each row execute function public.tg_audit();

-- Cohérence d'organisation des tables filles
create function public.tg_employe_meme_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.employes e where e.id = new.employe_id and e.organization_id = new.organization_id) then
    raise exception 'Employé d''une autre organisation' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger employe_meme_org before insert or update on public.employes_personnel
  for each row execute function public.tg_employe_meme_org();
create trigger employe_meme_org before insert or update on public.contrats_travail
  for each row execute function public.tg_employe_meme_org();
create trigger employe_meme_org before insert or update on public.employe_documents
  for each row execute function public.tg_employe_meme_org();

-- 6. RLS ------------------------------------------------------------------------
alter table public.employes enable row level security;
alter table public.employes_personnel enable row level security;
alter table public.contrats_travail enable row level security;
alter table public.employe_documents enable row level security;
revoke all on public.employes, public.employes_personnel, public.contrats_travail, public.employe_documents
  from anon, authenticated;
grant select, insert on public.employes, public.employes_personnel, public.contrats_travail, public.employe_documents
  to authenticated;
grant update (user_id, nom, prenom, poste, department_id, telephone, email, date_embauche) on public.employes to authenticated;
grant update (date_naissance, adresse, numero_cnss, contact_urgence, salaire_base, devise) on public.employes_personnel to authenticated;
grant update (date_fin, salaire_mensuel, devise, statut) on public.contrats_travail to authenticated;
grant delete on public.employe_documents to authenticated;

-- L'employé lié à l'utilisateur courant
create function public.est_mon_employe(p_employe uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employes where id = p_employe and user_id = auth.uid());
$$;
revoke execute on function public.est_mon_employe(uuid) from public, anon;
grant execute on function public.est_mon_employe(uuid) to authenticated;

create policy employes_select on public.employes for select to authenticated
  using (public.has_permission(organization_id, 'rh.read')
      or public.has_permission(organization_id, 'rh.personnel')
      or user_id = auth.uid());
create policy employes_insert on public.employes for insert to authenticated
  with check (public.has_permission(organization_id, 'rh.write') and statut = 'actif');
create policy employes_update on public.employes for update to authenticated
  using (public.has_permission(organization_id, 'rh.write') and statut = 'actif')
  with check (public.has_permission(organization_id, 'rh.write'));

do $$
declare
  t text;
begin
  foreach t in array array['employes_personnel', 'contrats_travail', 'employe_documents'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated
      using (public.has_permission(organization_id, ''rh.personnel'') or public.est_mon_employe(employe_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (public.has_permission(organization_id, ''rh.write'') and public.has_permission(organization_id, ''rh.personnel''))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated
      using (public.has_permission(organization_id, ''rh.write'') and public.has_permission(organization_id, ''rh.personnel''))
      with check (public.has_permission(organization_id, ''rh.write''))', t);
    -- 2FA exigée (gérant, DAF, admin) comme pour les autres écritures sensibles
    execute format('create trigger exiger_aal2 before insert or update or delete on public.%I
                    for each row execute function public.exiger_aal2()', t);
    execute format('create policy aal2_insertion on public.%I as restrictive for insert to authenticated
                    with check (public.aal_suffisant())', t);
    execute format('create policy aal2_modification on public.%I as restrictive for update to authenticated
                    using (public.aal_suffisant()) with check (public.aal_suffisant())', t);
  end loop;
end $$;
create policy employe_documents_delete on public.employe_documents for delete to authenticated
  using (public.has_permission(organization_id, 'rh.write') and public.has_permission(organization_id, 'rh.personnel')
         and public.aal_suffisant());

-- 7. Aptitude à conduire (utilisée par AAG Mobilité) -----------------------------
-- Vrai si l'employé est actif, avec un permis de conduire et une aptitude médicale valides à la date.
create function public.employe_peut_conduire(p_employe uuid, p_date date default current_date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employes e
     where e.id = p_employe and e.statut = 'actif'
       and (public.has_permission(e.organization_id, 'rh.read')
            or public.has_permission(e.organization_id, 'rh.personnel')
            or public.has_permission(e.organization_id, 'execution.write')
            or e.user_id = auth.uid() or auth.uid() is null)
       and exists (select 1 from public.employe_documents d
                    where d.employe_id = e.id and d.type = 'permis_conduire' and d.date_expiration >= p_date
                      and (d.date_delivrance is null or d.date_delivrance <= p_date))
       and exists (select 1 from public.employe_documents d
                    where d.employe_id = e.id and d.type = 'aptitude_medicale' and d.date_expiration >= p_date
                      and (d.date_delivrance is null or d.date_delivrance <= p_date))
  );
$$;
revoke execute on function public.employe_peut_conduire(uuid, date) from public, anon;
grant execute on function public.employe_peut_conduire(uuid, date) to authenticated, service_role;

-- 8. Alertes : permis et aptitudes expirant dans les 30 jours (ou déjà expirés) ------
create function public.alertes_rh(p_org uuid, p_jours integer default 30)
returns table (employe_id uuid, matricule text, nom text, type text, date_expiration date, jours_restants integer)
language sql stable security definer set search_path = '' as $$
  select e.id, e.matricule, e.prenom || ' ' || e.nom, d.type, d.date_expiration, (d.date_expiration - current_date)::integer
    from public.employes e
    join lateral (
      select distinct on (x.type) x.type, x.date_expiration
        from public.employe_documents x
       where x.employe_id = e.id and x.type in ('permis_conduire', 'aptitude_medicale')
       order by x.type, x.date_expiration desc
    ) d on true
   where e.organization_id = p_org and e.statut = 'actif'
     and d.date_expiration <= current_date + p_jours
     and (public.has_permission(p_org, 'rh.read') or public.has_permission(p_org, 'rh.personnel'))
   order by d.date_expiration;
$$;
revoke execute on function public.alertes_rh(uuid, integer) from public, anon;
grant execute on function public.alertes_rh(uuid, integer) to authenticated;

-- 9. Sortie d'un employé : fiche close, rôles retirés, compte désactivé (le blocage Auth est fait par
-- l'application avec le même contrôle). Irréversible : une réembauche crée une nouvelle fiche.
create function public.enregistrer_sortie_employe(p_employe uuid, p_date date, p_motif text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  e public.employes;
begin
  select * into e from public.employes where id = p_employe for update;
  if not found or not public.has_permission(e.organization_id, 'rh.write') then
    raise exception 'Action non autorisée pour vos rôles' using errcode = '42501';
  end if;
  if not public.aal_suffisant() then
    raise exception 'Double authentification requise pour cette opération' using errcode = '42501';
  end if;
  if e.statut = 'sorti' then
    raise exception 'Employé déjà sorti' using errcode = '23514';
  end if;
  if p_date is null or p_date < e.date_embauche then
    raise exception 'Date de sortie invalide' using errcode = '23514';
  end if;
  if coalesce(length(trim(p_motif)), 0) < 3 then
    raise exception 'Motif de sortie obligatoire' using errcode = '23514';
  end if;
  if e.user_id = auth.uid() then
    raise exception 'Vous ne pouvez pas enregistrer votre propre sortie' using errcode = '42501';
  end if;

  update public.employes set statut = 'sorti', date_sortie = p_date, motif_sortie = trim(p_motif) where id = e.id;
  update public.contrats_travail set statut = 'termine', date_fin = coalesce(least(date_fin, p_date), p_date)
   where employe_id = e.id and statut = 'actif';
  if e.user_id is not null then
    delete from public.user_roles where organization_id = e.organization_id and user_id = e.user_id;
    update public.profiles set desactive_le = coalesce(desactive_le, now()) where id = e.user_id;
  end if;
  return e.user_id;
end;
$$;
revoke execute on function public.enregistrer_sortie_employe(uuid, date, text) from public, anon;
grant execute on function public.enregistrer_sortie_employe(uuid, date, text) to authenticated;

-- 10. Fichiers RH : bucket privé, accès uniquement côté serveur après contrôle de permission
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rh', 'rh', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
