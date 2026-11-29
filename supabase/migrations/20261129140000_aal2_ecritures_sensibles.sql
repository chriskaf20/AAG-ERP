-- Double authentification exigée en base pour les écritures sensibles des rôles gérant, DAF et
-- administrateur système : factures, lignes, paiements, avoirs, normalisation DGI, paramètres,
-- rôles et permissions, validations du gérant (devis, bons de commande, vérification F-02).
-- Deux verrous : politiques RLS restrictives (écritures directes) et trigger BEFORE (y compris les
-- écritures faites par les fonctions SECURITY DEFINER). Les appels sans utilisateur (cron, serveur
-- en service_role, signature client par lien) ne sont pas concernés.

create function public.aal_suffisant()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is null
      or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from public.user_roles
                      where user_id = auth.uid() and role in ('gerant', 'daf', 'admin_systeme'));
$$;
revoke execute on function public.aal_suffisant() from public, anon;
grant execute on function public.aal_suffisant() to authenticated, service_role;

create function public.exiger_aal2()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.aal_suffisant() then
    raise exception 'Double authentification requise pour cette opération (%).', tg_table_name
      using errcode = '42501', hint = 'Reconnectez-vous et saisissez le code de votre application d''authentification.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function public.exiger_aal2() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'factures', 'facture_lignes', 'paiements', 'avoirs', 'def_transmissions',
    'organizations', 'user_roles', 'role_permissions', 'devis', 'bons_commande', 'verifications']
  loop
    execute format('create trigger exiger_aal2 before insert or update or delete on public.%I
                    for each row execute function public.exiger_aal2()', t);
    execute format('create policy aal2_insertion on public.%I as restrictive for insert to authenticated
                    with check (public.aal_suffisant())', t);
    execute format('create policy aal2_modification on public.%I as restrictive for update to authenticated
                    using (public.aal_suffisant()) with check (public.aal_suffisant())', t);
    execute format('create policy aal2_suppression on public.%I as restrictive for delete to authenticated
                    using (public.aal_suffisant())', t);
  end loop;
end $$;
