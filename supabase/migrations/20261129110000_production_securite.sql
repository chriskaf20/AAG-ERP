-- Passage en production : logo, limitation des essais, journal des erreurs serveur, sauvegarde hebdomadaire.

-- 1. Buckets privés (accès uniquement côté serveur, après contrôle de permission) -----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('organisation', 'organisation', false, 1048576, array['image/png', 'image/jpeg']),
       ('sauvegardes', 'sauvegardes', false, 52428800, array['application/json'])
on conflict (id) do nothing;

-- 2. Limitation des essais (connexion, signature à distance) -----------------------------------
create table atlas_prive.tentatives (
  id bigint generated always as identity primary key,
  cle text not null,
  created_at timestamptz not null default now()
);
create index tentatives_cle_date on atlas_prive.tentatives (cle, created_at);
alter table atlas_prive.tentatives enable row level security;

-- Enregistre un essai et renvoie false si la clé a dépassé p_max essais sur la fenêtre.
create function public.limiter_tentative(p_cle text, p_max integer, p_fenetre_secondes integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nb integer;
begin
  if p_cle is null or length(p_cle) > 300 or p_max < 1 or p_fenetre_secondes < 1 then
    raise exception 'Paramètres de limitation invalides' using errcode = '22023';
  end if;
  delete from atlas_prive.tentatives where created_at < now() - interval '1 day';
  select count(*) into v_nb from atlas_prive.tentatives
   where cle = p_cle and created_at > now() - make_interval(secs => p_fenetre_secondes);
  if v_nb >= p_max then
    return false;
  end if;
  insert into atlas_prive.tentatives (cle) values (p_cle);
  return true;
end;
$$;

-- Efface les essais d'une clé après une connexion réussie.
create function public.effacer_tentatives(p_cle text)
returns void
language sql
security definer
set search_path = ''
as $$ delete from atlas_prive.tentatives where cle = p_cle; $$;

revoke execute on function public.limiter_tentative(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.effacer_tentatives(text) from public, anon, authenticated;
grant execute on function public.limiter_tentative(text, integer, integer) to service_role;
grant execute on function public.effacer_tentatives(text) to service_role;

-- 3. Journal des erreurs serveur (écrit par le serveur Next.js, lu par l'administration) -----------
create table atlas_prive.erreurs_serveur (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  message text not null,
  digest text,
  chemin text,
  methode text,
  contexte jsonb not null default '{}'::jsonb
);
create index erreurs_serveur_date on atlas_prive.erreurs_serveur (created_at desc);
alter table atlas_prive.erreurs_serveur enable row level security;

create function public.journaliser_erreur(p_message text, p_digest text, p_chemin text, p_methode text, p_contexte jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from atlas_prive.erreurs_serveur where created_at < now() - interval '30 days';
  insert into atlas_prive.erreurs_serveur (message, digest, chemin, methode, contexte)
  values (left(coalesce(p_message, '(sans message)'), 2000), left(p_digest, 100), left(p_chemin, 500),
          left(p_methode, 10), coalesce(p_contexte, '{}'::jsonb));
$$;
revoke execute on function public.journaliser_erreur(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.journaliser_erreur(text, text, text, text, jsonb) to service_role;

-- Lecture réservée à l'administrateur système et au gérant (toutes organisations confondues :
-- les erreurs serveur ne contiennent pas de données métier, seulement chemin et message).
create function public.erreurs_recentes(p_limite integer default 100)
returns setof atlas_prive.erreurs_serveur
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('admin_systeme', 'gerant')) then
    raise exception 'Action non autorisée pour vos rôles' using errcode = '42501';
  end if;
  return query select * from atlas_prive.erreurs_serveur
                order by created_at desc limit least(greatest(p_limite, 1), 500);
end;
$$;
revoke execute on function public.erreurs_recentes(integer) from public, anon;
grant execute on function public.erreurs_recentes(integer) to authenticated, service_role;

-- 4. Sauvegarde hebdomadaire (dimanche 03:00 Lubumbashi = 01:00 UTC) ---------------------------
-- Secret Vault à créer une fois : sauvegarde_url (URL de l'Edge Function « sauvegarde »).
-- cron_secret existe déjà (relances).
select cron.schedule(
  'sauvegarde-hebdomadaire',
  '0 1 * * 0',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sauvegarde_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $$
);
