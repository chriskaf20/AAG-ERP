-- Sauvegarde hors site : registre des archives hebdomadaires et de leur téléchargement par un gérant.
-- Le lien de l'email pointe vers l'ERP (/sauvegardes/AAAA-MM-JJ) : connexion + 2FA exigées,
-- téléchargement enregistré, puis redirection vers une URL signée de courte durée.

create table atlas_prive.sauvegardes (
  jour date primary key,
  chemin text not null,
  taille bigint not null,
  created_at timestamptz not null default now(),
  telecharge_le timestamptz,
  telecharge_par uuid references auth.users (id) on delete set null
);
alter table atlas_prive.sauvegardes enable row level security;

-- Appelée par la fonction de sauvegarde (service_role)
create function public.enregistrer_sauvegarde(p_jour date, p_chemin text, p_taille bigint)
returns void language sql security definer set search_path = '' as $$
  insert into atlas_prive.sauvegardes (jour, chemin, taille) values (p_jour, p_chemin, p_taille)
  on conflict (jour) do update set chemin = excluded.chemin, taille = excluded.taille, created_at = now();
$$;
revoke execute on function public.enregistrer_sauvegarde(date, text, bigint) from public, anon, authenticated;
grant execute on function public.enregistrer_sauvegarde(date, text, bigint) to service_role;

create function public.est_gerant()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'gerant');
$$;
revoke execute on function public.est_gerant() from public, anon;
grant execute on function public.est_gerant() to authenticated;

-- Gérant en aal2 : enregistre le téléchargement et renvoie le chemin de l'archive
create function public.telecharger_sauvegarde(p_jour date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_chemin text;
begin
  if not public.est_gerant() then
    raise exception 'Réservé au gérant' using errcode = '42501';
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
$$;
revoke execute on function public.telecharger_sauvegarde(date) from public, anon;
grant execute on function public.telecharger_sauvegarde(date) to authenticated;

-- État pour l'accueil du gérant
create function public.etat_sauvegardes()
returns table (derniere_archive date, dernier_telechargement timestamptz, jours_sans_telechargement integer)
language sql stable security definer set search_path = '' as $$
  select (select max(jour) from atlas_prive.sauvegardes),
         (select max(telecharge_le) from atlas_prive.sauvegardes),
         (current_date - coalesce((select max(telecharge_le) from atlas_prive.sauvegardes)::date,
                                  (select min(jour) from atlas_prive.sauvegardes)))::integer
   where public.est_gerant();
$$;
revoke execute on function public.etat_sauvegardes() from public, anon;
grant execute on function public.etat_sauvegardes() to authenticated;

-- Archive déjà produite par la première exécution
insert into atlas_prive.sauvegardes (jour, chemin, taille)
select (regexp_match(name, '^(\d{4}-\d{2}-\d{2})/'))[1]::date, name, coalesce((metadata ->> 'size')::bigint, 0)
  from storage.objects
 where bucket_id = 'sauvegardes' and name ~ '^\d{4}-\d{2}-\d{2}/atlas-\d{4}-\d{2}-\d{2}\.json\.gz$'
on conflict (jour) do nothing;
