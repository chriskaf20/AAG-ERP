-- Simulation minimale de l'environnement Supabase pour la base locale PGlite (npm run test:db).
-- Rôles, schémas auth et storage, fonctions auth.uid() / auth.jwt(), extensions absentes de PGlite
-- (pg_cron, pg_net, vault) remplacées par des fonctions inertes, et cale des fonctions pgTAP
-- utilisées par supabase/tests. La référence reste `supabase test db` sur une pile Supabase complète.
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create role authenticator nologin; create role supabase_auth_admin nologin; create role supabase_storage_admin nologin;
  create role dashboard_user nologin; create role supabase_admin nologin;
exception when duplicate_object then null; end $$;
grant anon, authenticated, service_role to postgres;

create schema if not exists extensions;
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists cron;
create schema if not exists net;
create schema if not exists vault;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema extensions, auth, storage to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create table auth.users (
  instance_id uuid, id uuid primary key default gen_random_uuid(), aud text, role text, email text,
  encrypted_password text, email_confirmed_at timestamptz, invited_at timestamptz,
  confirmation_token text, confirmation_sent_at timestamptz, recovery_token text, recovery_sent_at timestamptz,
  email_change_token_new text, email_change text, email_change_sent_at timestamptz, last_sign_in_at timestamptz,
  raw_app_meta_data jsonb default '{}'::jsonb, raw_user_meta_data jsonb default '{}'::jsonb, is_super_admin boolean,
  created_at timestamptz default now(), updated_at timestamptz default now(), phone text, phone_confirmed_at timestamptz,
  phone_change text default '', phone_change_token text default '', phone_change_sent_at timestamptz,
  email_change_token_current text default '', email_change_confirm_status smallint default 0, banned_until timestamptz,
  reauthentication_token text default '', reauthentication_sent_at timestamptz, is_sso_user boolean default false,
  deleted_at timestamptz, is_anonymous boolean default false
);
create table auth.identities (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade,
  provider_id text, identity_data jsonb, provider text, last_sign_in_at timestamptz,
  created_at timestamptz, updated_at timestamptz, email text
);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade,
  created_at timestamptz default now(), updated_at timestamptz, aal text, not_after timestamptz
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role' $$;
create function auth.email() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email' $$;
grant select on auth.users to authenticated, service_role;

create table storage.buckets (
  id text primary key, name text, owner uuid, public boolean default false, file_size_limit bigint,
  allowed_mime_types text[], avif_autodetection boolean default false, created_at timestamptz default now(),
  updated_at timestamptz default now(), owner_id text, type text
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text,
  owner uuid, owner_id text, metadata jsonb, user_metadata jsonb, version text,
  created_at timestamptz default now(), updated_at timestamptz default now(), last_accessed_at timestamptz default now()
);
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[]; begin _parts := string_to_array(name, '/'); return _parts[1:array_length(_parts, 1) - 1]; end $$;
create function storage.filename(name text) returns text language plpgsql immutable as $$
declare _parts text[]; begin _parts := string_to_array(name, '/'); return _parts[array_length(_parts, 1)]; end $$;
create function storage.extension(name text) returns text language sql immutable as $$
  select reverse(split_part(reverse(name), '.', 1)) $$;
create function storage.allow_only_operation(op text) returns boolean language sql stable as $$ select coalesce(current_setting('storage.operation', true), '') = op $$;

create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.schedule(b text, c text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(a text) returns boolean language sql as $$ select true $$;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as $$ select 1::bigint $$;
create table vault.decrypted_secrets (name text, decrypted_secret text);

-- Cale pgTAP (fonctions utilisées par supabase/tests)
create function extensions._tap(p_ok boolean, p_descr text, p_diag text default null) returns text
language plpgsql as $$
declare n integer := coalesce(nullif(current_setting('tap.n', true), ''), '0')::integer + 1;
begin
  perform set_config('tap.n', n::text, false);
  if not coalesce(p_ok, false) then
    perform set_config('tap.echecs', coalesce(current_setting('tap.echecs', true), '') || n || ',', false);
  end if;
  return case when coalesce(p_ok, false) then 'ok ' else 'not ok ' end || n || ' - ' || coalesce(p_descr, '')
    || case when not coalesce(p_ok, false) and p_diag is not null then E'\n#   ' || p_diag else '' end;
end $$;
create function extensions.plan(integer) returns text language plpgsql as $$
begin perform set_config('tap.n', '0', false); perform set_config('tap.echecs', '', false);
  perform set_config('tap.plan', $1::text, false); return '1..' || $1; end $$;
create function extensions.no_plan() returns setof boolean language plpgsql as $$
begin perform set_config('tap.n', '0', false); perform set_config('tap.plan', '', false); return; end $$;
create function extensions.finish() returns setof text language plpgsql as $$
begin
  if current_setting('tap.plan', true) <> '' and current_setting('tap.plan', true) <> current_setting('tap.n', true) then
    return next 'not ok - plan ' || current_setting('tap.plan', true) || ' / exécutés ' || current_setting('tap.n', true);
  end if;
end $$;
create function extensions.ok(boolean, text default null) returns text language sql as $$ select extensions._tap($1, $2) $$;
create function extensions.is(anyelement, anyelement, text default null) returns text language sql as $$
  select extensions._tap($1 is not distinct from $2, $3, 'reçu : ' || coalesce($1::text, 'NULL') || ' / attendu : ' || coalesce($2::text, 'NULL')) $$;
create function extensions.matches(anyelement, text, text default null) returns text language sql as $$
  select extensions._tap($1::text ~ $2, $3, 'reçu : ' || coalesce($1::text, 'NULL')) $$;
create function extensions.throws_ok(p_sql text, p_code text, p_msg text, p_descr text) returns text language plpgsql as $$
declare v_code text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_msg = message_text;
    return extensions._tap((p_code is null or p_code = v_code) and (p_msg is null or p_msg = v_msg), p_descr,
      'erreur : ' || v_code || ' ' || v_msg || ' / attendu : ' || coalesce(p_code, '*') || ' ' || coalesce(p_msg, '*'));
  end;
  return extensions._tap(false, p_descr, 'aucune erreur levée');
end $$;
create function extensions.throws_ok(text, text, text) returns text language sql as $$
  select case when octet_length($2) = 5 then extensions.throws_ok($1, $2, null, $3)
              else extensions.throws_ok($1, null, $2, $3) end $$;
create function extensions.throws_ok(text, text) returns text language sql as $$
  select case when octet_length($2) = 5 then extensions.throws_ok($1, $2, null, null)
              else extensions.throws_ok($1, null, $2, null) end $$;
create function extensions.throws_ok(text) returns text language sql as $$ select extensions.throws_ok($1, null, null, null) $$;
create function extensions.throws_like(p_sql text, p_like text, p_descr text default null) returns text language plpgsql as $$
declare v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_msg = message_text;
    return extensions._tap(v_msg like p_like, p_descr, 'erreur : ' || v_msg);
  end;
  return extensions._tap(false, p_descr, 'aucune erreur levée');
end $$;
create function extensions.lives_ok(p_sql text, p_descr text default null) returns text language plpgsql as $$
declare v_code text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_msg = message_text;
    return extensions._tap(false, p_descr, 'erreur : ' || v_code || ' ' || v_msg);
  end;
  return extensions._tap(true, p_descr);
end $$;
create function extensions.results_eq(p_a text, p_b text, p_descr text default null) returns text language plpgsql as $$
declare a text[]; b text[];
begin
  execute 'with t as (' || p_a || ') select coalesce(array_agg(t::text), ''{}'') from t' into a;
  execute 'with t as (' || p_b || ') select coalesce(array_agg(t::text), ''{}'') from t' into b;
  return extensions._tap(a = b, p_descr, 'reçu : ' || a::text || ' / attendu : ' || b::text);
end $$;
grant usage on schema extensions to public;
