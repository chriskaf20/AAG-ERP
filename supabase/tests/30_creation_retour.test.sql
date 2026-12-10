-- Création de client et de dossier avec retour de la ligne, comme dans les écrans (nécessite seed.sql)
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);
set local role authenticated;

-- Opérations AFF (…07)
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000007","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$insert into public.clients(id, organization_id, type, raison_sociale)
  values ('ef300000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'entreprise', 'Client créé par Opérations')
  returning id$$, 'Opérations : création de client avec retour');
select lives_ok($$insert into public.dossiers(id, organization_id, canal, client_id, service, besoin, department_id, responsable_id)
  values ('ef300000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'email',
    'ef300000-0000-4000-8000-000000000001', 'Test', 'Test', 'd0000000-0000-4000-8000-00000000000a',
    '10000000-0000-4000-8000-000000000007') returning numero$$, 'Opérations : création de dossier avec retour');

-- Opérations SUP ne voit toujours ni le client ni le dossier AFF
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from public.clients where id = 'ef300000-0000-4000-8000-000000000001'), 0, 'SUP : client AFF invisible');
select is((select count(*)::int from public.dossiers where id = 'ef300000-0000-4000-8000-000000000002'), 0, 'SUP : dossier AFF invisible');

-- Administrateur (…01)
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$insert into public.clients(id, organization_id, type, raison_sociale)
  values ('ef300000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'entreprise', 'Client créé par l''administrateur')
  returning id$$, 'Administrateur : création de client avec retour');
select lives_ok($$insert into public.dossiers(id, organization_id, canal, client_id, service, besoin, department_id)
  values ('ef300000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'visite',
    'ef300000-0000-4000-8000-000000000003', 'Test', 'Test', 'd0000000-0000-4000-8000-00000000000b') returning numero$$,
  'Administrateur : création de dossier avec retour');

select * from finish();
rollback;
