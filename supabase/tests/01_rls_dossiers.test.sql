-- Tests RLS — Phase 1 (nécessite les données de seed.sql)
-- Exécution : supabase test db   (ou via scripts/run-db-tests)
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(17);

-- État de référence du seed (indépendant des données de scénario)
update public.dossiers set responsable_id = '10000000-0000-4000-8000-000000000009'
 where id = 'f0000000-0000-4000-8000-000000000005';
update public.dossiers set responsable_id = '10000000-0000-4000-8000-000000000007'
 where id = 'f0000000-0000-4000-8000-000000000010';

-- Lignes témoins créées par le test : un client et un dossier AFF hors du périmètre de chacun
create temp table _base (t text primary key, n bigint);
grant all on _base to public;
insert into public.clients (id, organization_id, raison_sociale)
values ('c7000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001', 'Client témoin hors périmètre');
insert into public.dossiers (id, organization_id, canal, client_id, department_id, responsable_id, service, besoin)
values ('f7000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001', 'email', 'c7000000-0000-4000-8000-0000000000a1',
        'd0000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000004', 'Témoin', 'Dossier témoin AFF');

-- ---------------------------------------------------------------------------
-- Client seul et compte mixte Opérations + Client.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}', true);
select is((select count(*) from public.dossiers),0::bigint,'Client : aucun dossier interne');
select is((select count(*) from public.clients),0::bigint,'Client : aucun accès au fichier clients');
select is((select count(*) from public.dossier_status_history),0::bigint,'Client : historique interne fermé');
select is((select count(*) from public.factures),0::bigint,'Client : aucune facture interne');
select is((select count(*) from public.audit_log),0::bigint,'Client : journal fermé');
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}', true);
select ok(atlas_regles.has_role('a0000000-0000-4000-8000-000000000001',array['client']::public.app_role[]),'le compte mixte conserve le portail');
select ok(exists(select from public.dossiers where department_id='d0000000-0000-4000-8000-00000000000b'),'le compte mixte lit son département');
select is((select count(*) from public.dossiers where department_id<>'d0000000-0000-4000-8000-00000000000b'),0::bigint,'le rôle Client ne donne aucun autre département');
select ok(not atlas_regles.has_permission('a0000000-0000-4000-8000-000000000001','admin.users'),'les rôles cumulés ne donnent pas les comptes');
select ok(not atlas_regles.has_permission('a0000000-0000-4000-8000-000000000001','paiements.write'),'les rôles cumulés ne donnent pas la finance');
select is((select count(*) from public.clients where id='c7000000-0000-4000-8000-0000000000a1'),0::bigint,'le client du département AFF est hors périmètre SUP');

-- Département, direction, client
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal2"}', true);
select is(
  (select count(*)::int from public.dossiers
    where id = 'f7000000-0000-4000-8000-0000000000a1' or department_id <> 'd0000000-0000-4000-8000-00000000000b'),
  0,
  'acheteur (SUP) : uniquement les dossiers de son département (témoin AFF invisible)'
);

select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
reset role;
insert into _base select 'dossiers', count(*) from public.dossiers;
set local role authenticated;
select is((select count(*) from public.dossiers), (select n from _base where t = 'dossiers'),
          'gérant : voit tous les dossiers, témoin compris');
select ok((select count(*) from public.audit_log) > 0, 'gérant : lit le journal d''audit');

select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}', true);
select is(
  (select count(*)::int from public.dossiers) + (select count(*)::int from public.clients),
  0,
  'client (portail) : aucun dossier ni client visible en phase 1'
);

-- ---------------------------------------------------------------------------
-- Isolation entre organisations
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', true);
insert into public.organizations (id, nom, prefixe_dossier) values ('a0000000-0000-4000-8000-000000000002', 'Autre PME', 'APM');
insert into public.departments (id, organization_id, code, nom)
  values ('d0000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-000000000002', 'AFF', 'Affaires');
insert into public.clients (id, organization_id, raison_sociale)
  values ('c0000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-000000000002', 'Client autre PME');
insert into public.dossiers (organization_id, canal, client_id, service, besoin, department_id)
  values ('a0000000-0000-4000-8000-000000000002', 'email', 'c0000000-0000-4000-8000-0000000000aa',
          'Service', 'Besoin', 'd0000000-0000-4000-8000-0000000000aa');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is(
  (select count(*)::int from public.dossiers where organization_id = 'a0000000-0000-4000-8000-000000000002')
  + (select count(*)::int from public.clients where organization_id = 'a0000000-0000-4000-8000-000000000002'),
  0,
  'gérant Atlas : ne voit rien d''une autre organisation'
);

-- ---------------------------------------------------------------------------
-- Anonyme
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select throws_ok($$select * from public.dossiers$$, '42501', null, 'anonyme : accès refusé');

reset role;
select * from finish();
rollback;
