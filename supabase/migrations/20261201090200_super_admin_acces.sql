-- Le super_admin voit aussi le journal des erreurs serveur et gère la sauvegarde hors site.
create or replace function public.est_gerant()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('gerant', 'super_admin')
                   and public.role_effectif(role));
$$;

create or replace function public.erreurs_recentes(p_limite integer default 100)
returns setof atlas_prive.erreurs_serveur
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('admin_systeme', 'gerant', 'super_admin')
                    and public.role_effectif(role)) then
    raise exception 'Action non autorisée pour vos rôles' using errcode = '42501';
  end if;
  return query select * from atlas_prive.erreurs_serveur
                order by created_at desc limit least(greatest(p_limite, 1), 500);
end;
$$;
