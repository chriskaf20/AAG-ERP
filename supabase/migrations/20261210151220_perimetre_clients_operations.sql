-- Même périmètre pour le sélecteur F-01 et pour un rattachement effectué par API.
create function public.clients_ouvrables(p_org uuid) returns setof public.clients
language sql stable security invoker set search_path='' as $$
  select c.* from public.clients c where c.organization_id=p_org
    and public.has_permission(p_org,'dossiers.create') and public.client_modifiable(c.id);
$$;
revoke all on function public.clients_ouvrables(uuid) from public,anon;
grant execute on function public.clients_ouvrables(uuid) to authenticated;

create function atlas_prive.verifier_client_dossier() returns trigger
language plpgsql set search_path='' as $$
begin
  if auth.uid() is not null and (tg_op='INSERT' or old.client_id is distinct from new.client_id)
      and not public.client_modifiable(new.client_id) then
    raise exception 'Ce client est hors de votre périmètre Opérations' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function atlas_prive.verifier_client_dossier() from public,anon,authenticated,service_role;
create trigger verifier_client_dossier before insert or update of client_id on public.dossiers
for each row execute function atlas_prive.verifier_client_dossier();
