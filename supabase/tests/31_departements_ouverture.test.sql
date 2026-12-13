begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.aff() returns uuid language sql as $$select 'd0000000-0000-4000-8000-00000000000a'::uuid$$;
create function pg_temp.sup() returns uuid language sql as $$select 'd0000000-0000-4000-8000-00000000000b'::uuid$$;
create temp table compte(id uuid);
grant all on compte to authenticated;
create function pg_temp.session(membre uuid) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',membre,'role','authenticated','aal','aal2')::text,true)
$$;
create function pg_temp.admin() returns void language sql as $$select pg_temp.session('10000000-0000-4000-8000-000000000016')$$;
create function pg_temp.fiche(resp uuid) returns jsonb language sql as $$
  select jsonb_build_object('nouveau_client',true,'client_type','entreprise','client_raison_sociale','Entreprise F01',
    'contact_nom','Contact F01','date_reception',current_date,'canal','email','service','Test','besoin','Besoin de recette',
    'department_id',pg_temp.aff(),'responsable_id',resp,'budget_devise','USD','pieces_recues','[]'::jsonb,'accuse_reception_envoye',false)
$$;
create function pg_temp.demande() returns uuid language sql as $$select 'ac100000-0000-4000-8000-000000000031'::uuid$$;
set local role authenticated;
select pg_temp.session('10000000-0000-4000-8000-000000000007');
select throws_ok($$select public.preparer_compte_atlas(pg_temp.org(),'recette.ops@atlasafricagroup.com','Ops','{client}','{}')$$,
  '42501',null,'Le rôle Opérations ne peut pas créer de compte');
select pg_temp.admin();
select lives_ok($$select public.preparer_compte_atlas(pg_temp.org(),'recette.simple@atlasafricagroup.com','Simple','{client}','{}')$$,
  'Un rôle global ne requiert aucun département');
select throws_ok($$select public.preparer_compte_atlas(pg_temp.org(),'recette.ops@atlasafricagroup.com','Ops','{responsable_departement}','{}')$$,
  '23514',null,'Opérations exige un département');
select throws_ok($$select public.preparer_compte_atlas(pg_temp.org(),'recette.ops@atlasafricagroup.com','Ops','{responsable_departement}',array[pg_temp.aff(),gen_random_uuid()])$$,
  '23514',null,'Tous les départements sont contrôlés');
select throws_ok($$select public.preparer_compte_atlas(pg_temp.org(),'recette.ops@atlasafricagroup.com','Ops','{client}',array[pg_temp.aff()])$$,
  '23514',null,'Le portail seul ne reçoit pas de département');
insert into compte select public.preparer_compte_atlas(pg_temp.org(),'recette.ops@atlasafricagroup.com','Ops',
  '{client,responsable_departement}',array[pg_temp.aff(),pg_temp.sup(),pg_temp.aff()]);
reset role;
select set_config('request.jwt.claims','{}',true);
insert into auth.users(id,email,encrypted_password,raw_user_meta_data)
  select id,'recette.ops@atlasafricagroup.com','fixture-initiale','{"atlas_creation":true}' from compte;
select is((select count(*)::int from public.user_roles where user_id in (select id from compte)),3,'Deux départements et un seul accès client');
select ok((select doit_changer_mot_de_passe from public.profiles where id in (select id from compte)),'Rotation exigée');
update auth.users set encrypted_password='fixture-personnelle' where id in (select id from compte);
set local role authenticated;
select pg_temp.session((select id from compte));
select public.mot_de_passe_change();
select is((select count(distinct department_id)::int from public.dossiers),2,'AFF et SUP sont visibles');
select ok(atlas_regles.achat_autorise(pg_temp.org(),pg_temp.aff(),'achats.write'),'Écriture AFF');
select ok(atlas_regles.achat_autorise(pg_temp.org(),pg_temp.sup(),'achats.write'),'Écriture SUP');
select pg_temp.admin();
delete from public.user_roles where user_id in (select id from compte) and department_id=pg_temp.aff();
select pg_temp.session((select id from compte));
select ok(not exists(select from public.dossiers where department_id=pg_temp.aff()),'Retrait AFF effectif');
select ok(exists(select from public.dossiers where department_id=pg_temp.sup()),'SUP conservé');
select pg_temp.admin();
select throws_ok($$select public.ouvrir_dossier(pg_temp.org(),pg_temp.demande(),pg_temp.fiche((select id from compte)))$$,
 '23514','Choisissez un responsable actif du département ou un administrateur','Responsable SUP refusé sur AFF');
select is((select count(*)::int from public.clients where raison_sociale='Entreprise F01'),0,'Le client a été annulé');
select is((select count(*)::int from public.contacts where nom='Contact F01'),0,'Le contact a été annulé');
select pg_temp.session('10000000-0000-4000-8000-000000000007');
select is(public.ouvrir_dossier(pg_temp.org(),pg_temp.demande(),pg_temp.fiche(auth.uid())),pg_temp.demande(),'Ouverture par Opérations AFF');
select is(public.ouvrir_dossier(pg_temp.org(),pg_temp.demande(),pg_temp.fiche(auth.uid())),pg_temp.demande(),'Réessai après perte de réponse');
select is((select count(*)::int from public.clients where raison_sociale='Entreprise F01'),1,'Un seul client');
select is((select count(*)::int from public.contacts where nom='Contact F01'),1,'Un seul contact');
select lives_ok($$select public.ouvrir_dossier(pg_temp.org(),gen_random_uuid(),
   pg_temp.fiche(null) || jsonb_build_object('nouveau_client',false,'client_id',client_id,'contact_id',contact_id))
   from public.dossiers where id=pg_temp.demande()$$,'Client et contact existants sans responsable');
select is((select count(*)::int from public.dossiers where client_id=(select id from public.clients where raison_sociale='Entreprise F01')),
  2,'Les deux fiches sont rattachées au même client');
reset role;
select throws_ok($$update public.dossiers set department_id=pg_temp.sup() where id=pg_temp.demande()$$,
 '23514',null,'Changement de département incompatible refusé');
select * from finish();
rollback;
