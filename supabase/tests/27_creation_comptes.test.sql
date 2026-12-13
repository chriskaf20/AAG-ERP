begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(26);
create temp table _creation(cle text primary key,id uuid);
grant all on _creation to authenticated;
create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.acteur(n int,aal text default 'aal2') returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('role','authenticated','aal',aal,
  'sub','10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::text,true);
$$;
create function pg_temp.preparer(mail text,roles public.app_role[],dept uuid default null)
returns uuid language sql as $$select public.preparer_compte_atlas(pg_temp.org(),mail,'Compte de test',roles,array_remove(array[dept],null))$$;
create function pg_temp.id(c text) returns uuid language sql as $$select id from _creation where cle=c$$;

set local role authenticated;
select pg_temp.acteur(11);
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{client}')$$,'42501',null,'administration requise');
select pg_temp.acteur(2,'aal1');
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{client}')$$,'42501',null,'2FA requise pour le gérant');
select pg_temp.acteur(2);
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{responsable_departement,super_admin}')$$,'42501',null,'rôle supplémentaire protégé');
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{client,admin_systeme}')$$,'42501',null,'administrateur système réservé');
select pg_temp.acteur(16);
select throws_ok($$select pg_temp.preparer('manuel@example.com','{client}')$$,'23514',null,'domaine interne requis');
select throws_ok($$select pg_temp.preparer('manuel@example.com','{client,gerant}')$$,'23514',null,'le domaine reste obligatoire avec deux rôles');
select throws_ok($$select pg_temp.preparer('client@atlasafricagroup.com','{client}','d0000000-0000-4000-8000-00000000000b')$$,'23514',null,'un compte client seul ne reçoit pas de département interne');
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{responsable_departement}')$$,'23514',null,'département requis même pour un rôle supplémentaire');
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{responsable_departement}','d0000000-0000-4000-8000-000000009999')$$,'23514',null,'département hors périmètre refusé');
insert into _creation values ('agent',pg_temp.preparer('Manuel@atlasafricagroup.com','{client,responsable_departement}',
  'd0000000-0000-4000-8000-00000000000b'));
insert into _creation values ('client',pg_temp.preparer('recette.client-manuel@atlasafricagroup.com','{client}'));
reset role;
select set_config('request.jwt.claims','{}',true);
select throws_ok($$insert into auth.users(id,email,encrypted_password,raw_user_meta_data)
 values(pg_temp.id('agent'),'autre@atlasafricagroup.com','verificateur-test','{"atlas_creation":true}')$$,'23514',null,'compte et demande doivent porter la même adresse');
select ok(not exists(select from public.profiles where id=pg_temp.id('agent')),'une création refusée ne laisse pas de profil');
insert into auth.users(id,email,encrypted_password,email_confirmed_at,raw_user_meta_data)
 values(pg_temp.id('agent'),'manuel@atlasafricagroup.com','verificateur-temporaire-fictif',now(),'{"atlas_creation":true}'),
 (pg_temp.id('client'),'recette.client-manuel@atlasafricagroup.com','verificateur-temporaire-fictif',now(),'{"atlas_creation":true}');
select is((select nom_complet from public.profiles where id=pg_temp.id('agent')),'Compte de test','profil créé dans la transaction Auth');
select is((select organization_id from public.profiles where id=pg_temp.id('agent')),pg_temp.org(),'organisation réservée');
select is((select count(*)::int from public.user_roles where user_id=pg_temp.id('agent')),2,'deux rôles dès la création');
select is((select department_id from public.user_roles where user_id=pg_temp.id('agent') and role='responsable_departement'),
  'd0000000-0000-4000-8000-00000000000b'::uuid,'rattachement du rôle responsable_departement');
select is((select count(*) from public.fonctions_membres where user_id=pg_temp.id('agent')),0::bigint,'compte sans fonction de poste');
select is((select role::text from public.user_roles where user_id=pg_temp.id('client')),'client','compte portail externe créé');
select ok((select invited_at is null and email_confirmed_at is not null from auth.users where id=pg_temp.id('agent')),'compte confirmé sans invitation');
set local role authenticated;
select pg_temp.acteur(16);
select throws_ok($$select pg_temp.preparer('manuel@atlasafricagroup.com','{client}')$$,'23505',null,'le rejeu ne remplace pas un compte existant');
select set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.id('agent'),'aal','aal1')::text,true);
select ok(public.compte_restreint() and cardinality(atlas_regles.mes_permissions(pg_temp.org()))=0,'première connexion restreinte');
select is((select count(*) from public.organizations),0::bigint,'aucune organisation lisible avant rotation');
select ok(not atlas_regles.is_internal(pg_temp.org()),'les lectures internes restent fermées avant rotation');
select throws_ok($$select public.mot_de_passe_change()$$,'23514',null,'le compte reste restreint avant le remplacement réel');
reset role;
-- Supabase Auth écrit le nouveau vérificateur après avoir accepté le mot de passe personnel.
update auth.users set encrypted_password='verificateur-personnel-fictif' where id=pg_temp.id('agent');
set local role authenticated;
select lives_ok($$select public.mot_de_passe_change()$$,'changement confirmé par le titulaire');
select ok(not public.compte_restreint() and atlas_regles.has_permission(pg_temp.org(),'missions.report'),'permissions du membre après changement');
select lives_ok($$select public.mot_de_passe_change()$$,'confirmation idempotente');
select * from finish();
rollback;
