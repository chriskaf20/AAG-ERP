-- Compte propriétaire et règles des comptes : super_admin (toutes permissions, aal2, attribution
-- réservée, jamais sans super_admin), changement de mot de passe obligatoire, domaine interne,
-- cumul du rôle client, réinitialisation forcée, hook du jeton.
-- Gérant …02, associé …03, directeur commercial …04.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(24);

create function pg_temp.en(p_sub text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

-- Comptes créés par le test (handle_new_user → changement de mot de passe obligatoire)
insert into auth.users (id, email) values
  ('20000000-0000-4000-8000-0000000000a1', 'Proprio.Test@AtlasAfricaGroup.com'),
  ('20000000-0000-4000-8000-0000000000a2', 'recette.portail@atlasafricagroup.com');
select ok((select doit_changer_mot_de_passe from public.profiles where id = '20000000-0000-4000-8000-0000000000a1'),
          'nouveau compte : changement de mot de passe obligatoire');
insert into public.user_roles (organization_id, user_id, role)
values ('a0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-0000000000a1', 'super_admin');

select is((select count(*)::int from public.role_permissions
            where organization_id = 'a0000000-0000-4000-8000-000000000001' and role = 'super_admin'),
          cardinality(enum_range(null::public.app_permission)), 'super_admin : toutes les permissions');

set local role authenticated;
-- Mot de passe à changer : aucune permission effective, même en aal2
select pg_temp.en('20000000-0000-4000-8000-0000000000a1');
select is(cardinality(atlas_regles.mes_permissions('a0000000-0000-4000-8000-000000000001')), 0,
          'mot de passe à changer : aucune permission');
reset role;
update auth.users set encrypted_password='verificateur-personnel-fictif' where id='20000000-0000-4000-8000-0000000000a1';
set local role authenticated;
select public.mot_de_passe_change();
select ok(not (select doit_changer_mot_de_passe from public.profiles where id = auth.uid()), 'mot de passe changé : drapeau levé');

-- 2FA obligatoire pour toute action du super_admin
select pg_temp.en('20000000-0000-4000-8000-0000000000a1', 'aal1');
select is(cardinality(atlas_regles.mes_permissions('a0000000-0000-4000-8000-000000000001')), 0, 'super_admin aal1 : aucune permission');
select ok(not atlas_regles.has_permission('a0000000-0000-4000-8000-000000000001', 'rh.personnel'), 'super_admin aal1 : pas d''accès RH');
select pg_temp.en('20000000-0000-4000-8000-0000000000a1');
select is(cardinality(atlas_regles.mes_permissions('a0000000-0000-4000-8000-000000000001')),
          cardinality(enum_range(null::public.app_permission)), 'super_admin aal2 : toutes les permissions');
select ok(atlas_regles.has_permission('a0000000-0000-4000-8000-000000000001', 'rh.personnel')
          and atlas_regles.has_permission('a0000000-0000-4000-8000-000000000001', 'normalisation.write'),
          'super_admin aal2 : salaires et finance');

-- Attribution réservée au super_admin, jamais sans super_admin
select pg_temp.en('10000000-0000-4000-8000-000000000002');
select throws_ok($$insert into public.user_roles (organization_id, user_id, role)
                   values ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'super_admin')$$,
                 '42501', null, 'gérant : ne peut pas attribuer super_admin');
select pg_temp.en('20000000-0000-4000-8000-0000000000a1');
select lives_ok($$insert into public.user_roles (organization_id, user_id, role)
                  values ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'super_admin')$$,
                'super_admin : attribue super_admin');
select pg_temp.en('10000000-0000-4000-8000-000000000002', 'aal1');
delete from public.user_roles where user_id = '20000000-0000-4000-8000-0000000000a1' and role = 'super_admin';
select is((select count(*)::int from public.user_roles where user_id = '20000000-0000-4000-8000-0000000000a1' and role = 'super_admin'), 1,
          'super_admin sans 2FA (aal1) : aucun retrait possible');
select pg_temp.en('20000000-0000-4000-8000-0000000000a1');
select lives_ok($$delete from public.user_roles where user_id = '10000000-0000-4000-8000-000000000002' and role = 'super_admin'$$,
                'super_admin : retire un autre super_admin');
-- Organisation créée par le test : son unique super_admin ne peut pas être retiré
reset role;
insert into public.organizations (id, nom) values ('a9000000-0000-4000-8000-000000000001', 'Organisation témoin');
insert into public.user_roles (organization_id, user_id, role)
values ('a9000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-0000000000a1', 'super_admin');
select throws_ok($$delete from public.user_roles where organization_id = 'a9000000-0000-4000-8000-000000000001'
                   and user_id = '20000000-0000-4000-8000-0000000000a1'$$,
                 '23514', null, 'dernier super_admin : retrait refusé');

-- Domaine interne et rôle client
reset role;
select throws_ok($$insert into auth.users(id,email) values(gen_random_uuid(),'externe@gmail.com')$$,
                 '23514', null, 'Auth refuse une adresse hors domaine');
select lives_ok($$insert into public.user_roles (organization_id, user_id, role)
                  values ('a0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-0000000000a2', 'client')$$,
                'rôle client accepté avec une adresse Atlas');
select lives_ok($$insert into public.user_roles (organization_id, user_id, role)
                   values ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'client')$$, 'client cumulable avec un rôle interne');
select ok(public.email_interne_valide('Chris@ATLASAFRICAGROUP.COM'), 'domaine vérifié sans tenir compte des majuscules');

-- Le propriétaire contrôle les règles historiques sur les réservations en attente.
reset role;
select pg_temp.en('10000000-0000-4000-8000-000000000002');
select throws_ok($$select public.preparer_invitation('a0000000-0000-4000-8000-000000000001', 'nouveau.sa@atlasafricagroup.com',
                   'Nouveau SA', null, 'super_admin', null)$$, '42501', null, 'gérant : invitation super_admin refusée');
select pg_temp.en('10000000-0000-4000-8000-000000000016');
select throws_ok($$select public.preparer_invitation('a0000000-0000-4000-8000-000000000001', 'agent@yahoo.fr',
                   'Agent externe', null, 'client', null)$$, '23514', null, 'invitation interne hors domaine refusée');

-- Réinitialisation forcée par un administrateur
set local role authenticated;
select lives_ok($$select public.forcer_reinitialisation('10000000-0000-4000-8000-000000000004')$$, 'gérant : force la réinitialisation');
select ok((select doit_changer_mot_de_passe from public.profiles where id = '10000000-0000-4000-8000-000000000004'),
          'réinitialisation : changement de mot de passe exigé');
select throws_ok($$select public.forcer_reinitialisation('20000000-0000-4000-8000-0000000000a1')$$, '42501', null,
                 'gérant : ne réinitialise pas un super_admin');

-- Hook du jeton et fin de la tolérance @atlas-erp.test à la mise en production
reset role;
select is(public.custom_access_token_hook('{"user_id":"10000000-0000-4000-8000-000000000004","claims":{}}'::jsonb)
            #>> '{claims,doit_changer_mot_de_passe}', 'true', 'jeton : drapeau de changement de mot de passe');
update public.organizations set parametres = parametres || '{"mise_en_production":"2026-12-07"}'
 where id = 'a0000000-0000-4000-8000-000000000001';
select ok(not public.email_interne_valide('agent@atlas-erp.test'), 'domaine de démonstration refusé');

select * from finish();
rollback;
