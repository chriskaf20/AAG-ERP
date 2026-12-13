begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.m(n int) returns uuid language sql as $$select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.session(n int,aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.m(n),'session_id',pg_temp.m(n+100),
    'role','authenticated','aal',aal)::text,true);
$$;
create function pg_temp.demande(op text,n int default 11,profil jsonb default '{}') returns uuid language sql as $$
  select public.preparer_modification_compte(pg_temp.org(),pg_temp.m(n),op,profil);
$$;
create temp table t_op(id uuid);
grant all on t_op to authenticated;
create function pg_temp.marqueur() returns jsonb language sql as $$select jsonb_build_object('atlas_operation',id) from t_op limit 1$$;
create function pg_temp.reserver(op text,profil jsonb default '{}') returns void language plpgsql as $$
begin truncate t_op; insert into t_op select pg_temp.demande(op,11,profil); end;
$$;
insert into public.user_roles(organization_id,user_id,role) values(pg_temp.org(),pg_temp.m(3),'super_admin');
set local role authenticated;
select pg_temp.session(11);
select throws_ok($$select pg_temp.demande('supprimer',3)$$,'42501',null,'agent refusé');
select pg_temp.session(1,'aal1');
select throws_ok($$select pg_temp.demande('mot_de_passe')$$,'42501',null,'session admin non renforcée refusée');
select pg_temp.session(1);
select throws_ok($$select pg_temp.demande('supprimer',1)$$,'42501',null,'suppression de soi interdite');
select pg_temp.session(2);
select throws_ok($$select pg_temp.demande('mot_de_passe',3)$$,'42501',null,'réinitialisation du propriétaire interdite à la Direction');
select pg_temp.session(1);
select throws_ok($$select public.preparer_modification_compte(gen_random_uuid(),pg_temp.m(11),'reactiver')$$,'42501',null,'autre organisation interdite');
select throws_ok($$select pg_temp.demande('profil',11,'{"email":"externe@example.org","nom_complet":"Test"}')$$,'23514',null,'domaine interne imposé');
select throws_ok($$update public.profiles set email='autre@example.org' where id=pg_temp.m(11)$$,'42501',null,'adresse uniquement via Auth');
select throws_ok($$update public.profiles set desactive_le=null where id=auth.uid()$$,'42501',null,'état d’accès protégé');
reset role;
insert into public.organizations(id,nom) values ('a2000000-1111-4000-8000-000000000001','Deuxième organisation fictive');
insert into public.user_roles(organization_id,user_id,role) values('a2000000-1111-4000-8000-000000000001',pg_temp.m(11),'client');
set local role authenticated;
select throws_ok($$select pg_temp.demande('desactiver')$$,'42501',null,'un compte partagé ne peut être désactivé globalement');
reset role;
delete from public.user_roles where organization_id='a2000000-1111-4000-8000-000000000001' and user_id=pg_temp.m(11);
set local role authenticated;
select pg_temp.reserver('profil','{"nom_complet":"Nouveau nom","email":"test-modifie@atlasafricagroup.com","telephone":"123"}');
reset role;
update auth.users set raw_app_meta_data=pg_temp.marqueur(),email='test-modifie@atlasafricagroup.com' where id=pg_temp.m(11);
set constraints all immediate;
select is((select concat_ws('|',nom_complet,email,telephone,fonction) from public.profiles where id=pg_temp.m(11)),
 'Nouveau nom|test-modifie@atlasafricagroup.com|123','Auth et profil mis à jour');
select throws_ok($$update auth.users set raw_app_meta_data=jsonb_build_object('atlas_operation',gen_random_uuid()) where id=pg_temp.m(11)$$,
 '42501',null,'autorisation inconnue rejetée dans la transaction Auth');
set constraints all deferred;
set local role authenticated;
select pg_temp.reserver('mot_de_passe');
reset role;
update public.profiles set doit_changer_mot_de_passe=true where id=pg_temp.m(11);
update auth.users set encrypted_password='verificateur-de-test-temporaire' where id=pg_temp.m(11);
update auth.users set raw_app_meta_data=pg_temp.marqueur() where id=pg_temp.m(11);
set constraints all immediate;
-- La première nouvelle session précède nécessairement la désactivation suivante.
update atlas_prive.connexions_invalidees set avant=clock_timestamp()-interval '1 second' where user_id=pg_temp.m(11);
insert into auth.sessions(id,user_id,created_at,updated_at)
  select pg_temp.m(111),user_id,avant+interval '1 microsecond',avant+interval '1 microsecond'
  from atlas_prive.connexions_invalidees where user_id=pg_temp.m(11);
set local role authenticated;
select pg_temp.session(11);
select ok(public.compte_restreint(),'mot de passe temporaire à remplacer');
select throws_ok($$select public.mot_de_passe_change()$$,'23514',null,'le reset admin ne compte pas pour une rotation personnelle');
reset role;
update auth.users set encrypted_password='verificateur-de-test-personnel' where id=pg_temp.m(11);
set local role authenticated;
select lives_ok($$select public.mot_de_passe_change()$$,'rotation personnelle acceptée');
select pg_temp.session(1);
select pg_temp.reserver('desactiver');
reset role;
update auth.users set banned_until=now()+interval '1 year',raw_app_meta_data=pg_temp.marqueur() where id=pg_temp.m(11);
set local role authenticated;
select pg_temp.session(11);
select ok(public.compte_desactive() and not atlas_regles.has_permission(pg_temp.org(),'missions.report'),'permissions coupées pour la session existante');
select is((select count(*) from public.user_roles),0::bigint,'visibilité des données coupée pour la session existante');
select pg_temp.session(1);
select pg_temp.reserver('reactiver');
reset role;
update auth.users set banned_until=null,raw_app_meta_data=pg_temp.marqueur() where id=pg_temp.m(11);
select ok((select desactive_le is null from public.profiles where id=pg_temp.m(11)),'réactivation confirmée');
set local role authenticated;
select pg_temp.session(11);
select ok(not atlas_regles.has_permission(pg_temp.org(),'missions.report'),'la réactivation ne rouvre pas une ancienne session');
reset role;
insert into auth.sessions(id,user_id,created_at,updated_at)
  select pg_temp.m(112),user_id,avant+interval '1 microsecond',avant+interval '1 microsecond'
  from atlas_prive.connexions_invalidees where user_id=pg_temp.m(11);
set local role authenticated;
select set_config('request.jwt.claims',(auth.jwt()||jsonb_build_object('session_id',pg_temp.m(112)))::text,true);
select ok(atlas_regles.has_permission(pg_temp.org(),'missions.report'),'rôle restauré avec une nouvelle connexion');
select pg_temp.session(1);
select lives_ok($$update public.user_roles set role='client', department_id=null where organization_id=pg_temp.org() and user_id=pg_temp.m(11)$$,'remplacement du seul rôle sur place');
select is((select role::text from public.user_roles where user_id=pg_temp.m(11)),'client','nouveau rôle enregistré');
select pg_temp.reserver('supprimer');
reset role;
select set_config('request.jwt.claims','{}',true);
update auth.users set deleted_at=now(),email='adresse-anonymisee',encrypted_password=null where id=pg_temp.m(11);
select is((select count(*) from public.user_roles where user_id=pg_temp.m(11)),0::bigint,'suppression de tous les rôles');
select is((select count(*) from public.fonctions_membres where user_id=pg_temp.m(11)),0::bigint,'retrait des fonctions');
select is((select nom_complet from public.profiles where id=pg_temp.m(11)),'Nouveau nom','auteur historique conservé');
select ok(exists(select from public.audit_log where table_name='comptes' and motif='supprimer' and created_by=pg_temp.m(1) and record_id=pg_temp.m(11)),'suppression attribuée à son auteur');
select throws_ok($$insert into public.user_roles(user_id,organization_id,role) values(pg_temp.m(11),pg_temp.org(),'client')$$,
  '23514',null,'un compte supprimé ne peut plus recevoir de rôle');

insert into auth.users(id,email) values(pg_temp.m(98),'recette.portail-gestion@atlasafricagroup.com');
insert into public.user_roles(organization_id,user_id,role) values(pg_temp.org(),pg_temp.m(98),'client');
insert into public.portail_comptes(organization_id,client_id,user_id)
  select pg_temp.org(),id,pg_temp.m(98) from public.clients where organization_id=pg_temp.org() order by id limit 1;
select is((select count(*) from public.portail_comptes where user_id=pg_temp.m(98)),1::bigint,'accès portail présent avant suppression');
set local role authenticated;
select pg_temp.session(1);
select pg_temp.demande('supprimer',98);
reset role;
select set_config('request.jwt.claims','{}',true);
update auth.users set deleted_at=now() where id=pg_temp.m(98);
select is((select count(*) from public.portail_comptes where user_id=pg_temp.m(98)),0::bigint,'accès portail retiré dans la transaction de suppression');
select * from finish();
rollback;
