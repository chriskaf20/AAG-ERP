-- L'associé ne garde que le tableau de bord et les rapports : pas d'accès à l'annuaire RH.
delete from public.role_permissions where role = 'associe' and permission = 'rh.read';

create or replace function public.initialiser_permissions_rh(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.role_permissions (organization_id, role, permission)
  select p_org, r::public.app_role, 'rh.read'::public.app_permission
    from unnest(array['gerant', 'directeur_operations', 'daf', 'responsable_rh']) r
  union all
  select p_org, r::public.app_role, 'rh.write'::public.app_permission
    from unnest(array['gerant', 'responsable_rh']) r
  union all
  select p_org, r::public.app_role, 'rh.personnel'::public.app_permission
    from unnest(array['gerant', 'responsable_rh', 'daf']) r
  on conflict (organization_id, role, permission) do nothing;
$$;
revoke execute on function public.initialiser_permissions_rh(uuid) from public, anon, authenticated, service_role;
