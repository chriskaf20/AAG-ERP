-- Fonctions descriptives par organisation. Aucun changement dans user_roles ou role_permissions.
create type public.fonction_organigramme as enum (
  'associe',
  'gerant',
  'direction_commerciale', 'direction_operations', 'direction_financiere',
  'responsable_aff', 'charge_affaires', 'chef_projet', 'expert_associe',
  'responsable_sup', 'acheteur', 'coordinateur_logistique', 'responsable_transport', 'chauffeur',
  'responsable_pef', 'charge_rh', 'superviseur_cleaning', 'agent', 'pilote_drone',
  'responsable_dig', 'developpeur_web', 'videaste', 'gestionnaire_campagnes', 'charge_regie',
  'expert_comptable', 'conseil_juridique'
);

create table public.fonctions_membres (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  fonctions public.fonction_organigramme[] not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users on delete set null,
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  check (array_position(fonctions, null) is null)
);
create index fonctions_membres_user_idx on public.fonctions_membres(user_id);
create trigger meta before insert or update on public.fonctions_membres
  for each row execute function public.tg_meta();
create trigger audit after insert or update or delete on public.fonctions_membres
  for each row execute function public.tg_audit();

alter table public.fonctions_membres enable row level security;
revoke all on public.fonctions_membres from public, anon, authenticated;
grant select on public.fonctions_membres to authenticated;
grant insert (organization_id,user_id,fonctions), update (fonctions) on public.fonctions_membres to authenticated;
create policy fonctions_lecture on public.fonctions_membres for select to authenticated using (
  public.has_permission(organization_id,'admin.users')
  or exists (select 1 from public.employes e where e.organization_id=fonctions_membres.organization_id and e.user_id=fonctions_membres.user_id)
  or (user_id=(select auth.uid()) and exists (select 1 from public.user_roles r
    where r.organization_id=fonctions_membres.organization_id and r.user_id=(select auth.uid()) and r.role<>'client'))
);
create policy fonctions_creation on public.fonctions_membres for insert to authenticated with check (
  public.has_permission(organization_id,'admin.users') and exists (select 1 from public.user_roles r
    where r.organization_id=fonctions_membres.organization_id and r.user_id=fonctions_membres.user_id and r.role<>'client')
);
create policy fonctions_modification on public.fonctions_membres for update to authenticated
  using (public.has_permission(organization_id,'admin.users'))
  with check (public.has_permission(organization_id,'admin.users') and exists (select 1 from public.user_roles r
    where r.organization_id=fonctions_membres.organization_id and r.user_id=fonctions_membres.user_id and r.role<>'client'));

create function public.definir_fonctions_membre(p_org uuid, p_user uuid, p_fonctions public.fonction_organigramme[])
returns void language sql security invoker set search_path='' as $$
  insert into public.fonctions_membres as m(organization_id,user_id,fonctions)
  values(p_org,p_user,array(select distinct f from unnest(p_fonctions) f order by f))
  on conflict (organization_id,user_id) do update set fonctions=excluded.fonctions
    where m.fonctions is distinct from excluded.fonctions;
$$;
revoke all on function public.definir_fonctions_membre(uuid,uuid,public.fonction_organigramme[]) from public,anon;
grant execute on function public.definir_fonctions_membre(uuid,uuid,public.fonction_organigramme[]) to authenticated;

-- Sans compte, la fiche RH porte les fonctions. Avec un compte, la source est la ligne de cette organisation.
alter table public.employes add column fonctions public.fonction_organigramme[]
  check (array_position(fonctions,null) is null);
grant update (fonctions) on public.employes to authenticated;
create function atlas_prive.employe_fonctions() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  precedent uuid;
  rattachement boolean;
  selection public.fonction_organigramme[] := new.fonctions;
begin
  if tg_op='UPDATE' then precedent := old.user_id; end if;
  rattachement := precedent is distinct from new.user_id;
  if new.user_id is null then
    if precedent is not null and selection is null then
      select m.fonctions into new.fonctions from public.fonctions_membres m
        where m.organization_id=new.organization_id and m.user_id=precedent;
    end if;
    return new;
  end if;
  if selection is null then return new; end if;
  if cardinality(selection)=0 and rattachement then
    new.fonctions := null;
    return new;
  end if;
  if not exists (select 1 from public.user_roles r where r.organization_id=new.organization_id
      and r.user_id=new.user_id and r.role<>'client') then
    raise exception 'Choisissez un compte interne de cette organisation' using errcode='23514';
  end if;
  insert into public.fonctions_membres as m(organization_id,user_id,fonctions)
    values(new.organization_id,new.user_id,array(select distinct f from unnest(selection) f order by f))
    on conflict (organization_id,user_id) do update
      set fonctions=case when rattachement then
        array(select distinct f from unnest(m.fonctions || excluded.fonctions) f order by f)
        else excluded.fonctions end;
  new.fonctions := null;
  return new;
end;
$$;
revoke all on function atlas_prive.employe_fonctions() from public,anon,authenticated;
create trigger employe_fonctions before insert or update of user_id,fonctions on public.employes
  for each row execute function atlas_prive.employe_fonctions();

alter table atlas_prive.invitations_utilisateurs add column fonctions public.fonction_organigramme[] not null default '{}';
create function public.preparer_invitation_fonctions(
  p_org uuid,p_email text,p_nom text,p_fonction text,p_role public.app_role,p_departement uuid,p_fonctions public.fonction_organigramme[]
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  demande uuid;
  selection public.fonction_organigramme[] := array(select distinct f from unnest(p_fonctions) f order by f);
  actuelle atlas_prive.invitations_utilisateurs;
begin
  if array_position(selection,null) is not null or (p_role='client' and cardinality(selection)>0) then
    raise exception 'Fonctions incompatibles avec cette invitation' using errcode='23514';
  end if;
  demande := public.preparer_invitation(p_org,p_email,p_nom,p_fonction,p_role,p_departement);
  select * into strict actuelle from atlas_prive.invitations_utilisateurs where id=demande for update;
  if actuelle.user_id is not null and actuelle.fonctions is distinct from selection then
    raise exception 'Invitation déjà envoyée. Modifiez les fonctions dans Administration → Rôles.' using errcode='23514';
  end if;
  if actuelle.user_id is null then
    update atlas_prive.invitations_utilisateurs set fonctions=selection where id=demande;
  end if;
  return demande;
end;
$$;
revoke all on function public.preparer_invitation_fonctions(uuid,text,text,text,public.app_role,uuid,public.fonction_organigramme[]) from public,anon,service_role;
grant execute on function public.preparer_invitation_fonctions(uuid,text,text,text,public.app_role,uuid,public.fonction_organigramme[]) to authenticated;

create function atlas_prive.invitation_fonctions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.fonctions_membres(organization_id,user_id,fonctions,created_by)
    values(new.organization_id,new.user_id,new.fonctions,new.created_by);
  return new;
end;
$$;
revoke all on function atlas_prive.invitation_fonctions() from public,anon,authenticated;
create trigger invitation_fonctions after update of user_id on atlas_prive.invitations_utilisateurs
  for each row when (old.user_id is null and new.user_id is not null and cardinality(new.fonctions)>0)
  execute function atlas_prive.invitation_fonctions();
