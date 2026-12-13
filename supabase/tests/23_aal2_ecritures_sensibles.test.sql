-- 2FA en base : gérant (…02), DAF (…06) et admin refusés en aal1 sur les écritures sensibles,
-- acceptés en aal2 ; un rôle non concerné (associé …03) n'est pas bloqué en aal1.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(14);

create temp table _ctx (cle text primary key, val text);
grant all on _ctx to public;
create function pg_temp.en(p_sub text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
create function pg_temp.id(p_cle text) returns uuid language sql as $$ select val::uuid from _ctx where cle = p_cle $$;

-- Devis signé de 1 000 HT sur le dossier 005, prêt à facturer
insert into public.devis (id, organization_id, dossier_id, objet, acompte_pct) values
  ('dd000000-0000-4000-8000-0000000003a1', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000005', 'Fournitures', 30);
insert into public.devis_lignes (organization_id, devis_id, description, prix_unitaire) values
  ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000003a1', 'Fournitures', 1000);
select set_config('atlas.finance_systeme', 'on', true);
update public.devis set statut = 'signe', signe_le = clock_timestamp() where id = 'dd000000-0000-4000-8000-0000000003a1';
select set_config('atlas.finance_systeme', 'off', true);

set local role authenticated;

-- DAF en aal1 : création, émission et paiement refusés (fonctions SECURITY DEFINER comprises)
select pg_temp.en('10000000-0000-4000-8000-000000000006', 'aal1');
select throws_ok($$select public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000003a1', 'acompte')$$,
                 '42501', null, 'DAF aal1 : création de facture refusée');
select ok(not atlas_regles.aal_suffisant(), 'DAF aal1 : niveau insuffisant');

-- DAF en aal2 : facture créée et émise
select pg_temp.en('10000000-0000-4000-8000-000000000006', 'aal2');
insert into _ctx select 'acompte', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000003a1', 'acompte')::text;
select ok(pg_temp.id('acompte') is not null, 'DAF aal2 : facture créée');
select lives_ok($$select public.emettre_facture(pg_temp.id('acompte'))$$, 'DAF aal2 : facture émise');

select pg_temp.en('10000000-0000-4000-8000-000000000006', 'aal1');
select throws_ok($$select public.normaliser_facture(pg_temp.id('acompte'), 'FN-AAL-1', 'DEF-AAL-1')$$,
                 '42501', null, 'DAF aal1 : normalisation refusée');
select throws_ok($$select public.emettre_avoir(pg_temp.id('acompte'), 10, 'Test', 'geste_commercial')$$,
                 '42501', null, 'DAF aal1 : avoir refusé');

select pg_temp.en('10000000-0000-4000-8000-000000000006', 'aal2');
select lives_ok($$select public.normaliser_facture(pg_temp.id('acompte'), 'FN-AAL-1', 'DEF-AAL-1')$$,
                'DAF aal2 : normalisation acceptée');

select pg_temp.en('10000000-0000-4000-8000-000000000006', 'aal1');
select throws_ok($$insert into public.paiements (organization_id, facture_id, montant, mode, reference)
                   values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('acompte'), 100, 'banque', 'VIR-AAL')$$,
                 '42501', null, 'DAF aal1 : paiement refusé');
select pg_temp.en('10000000-0000-4000-8000-000000000006', 'aal2');
select lives_ok($$insert into public.paiements (organization_id, facture_id, montant, mode, reference)
                  values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('acompte'), 100, 'banque', 'VIR-AAL')$$,
                'DAF aal2 : paiement enregistré');

-- Gérant : paramètres et rôles
select pg_temp.en('10000000-0000-4000-8000-000000000016', 'aal1');
create function pg_temp.maj_org() returns bigint language sql as $f$
  with m as (update public.organizations set telephone = '+243 000'
              where id = 'a0000000-0000-4000-8000-000000000001' returning 1)
  select count(*) from m $f$;
select is(pg_temp.maj_org(), 0::bigint, 'gérant aal1 : paramètres non modifiés (RLS)');
select throws_ok($$insert into public.user_roles (organization_id, user_id, role)
                   values ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000011', 'acheteur')$$,
                 '42501', null, 'gérant aal1 : attribution de rôle refusée');
select pg_temp.en('10000000-0000-4000-8000-000000000016', 'aal2');
select is(pg_temp.maj_org(), 1::bigint, 'gérant aal2 : paramètres enregistrés');

-- Rôle non concerné : pas de 2FA exigée
select pg_temp.en('10000000-0000-4000-8000-000000000011', 'aal1');
select ok(atlas_regles.aal_suffisant(), 'associé aal1 : niveau suffisant (rôle non concerné)');

-- Appel sans utilisateur (cron, serveur) : non concerné
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select ok(atlas_regles.aal_suffisant(), 'appel serveur sans utilisateur : non concerné');

select * from finish();
rollback;
