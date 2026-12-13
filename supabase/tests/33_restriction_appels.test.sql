begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(4);
select is((select count(*) from pg_proc p where p.pronamespace='public'::regnamespace
  and p.proname in ('can_see_finance','devis_totaux','domaine_test_tolere','est_gerant','facture_totaux','has_dept_role','has_role_global','is_direction','preparer_creation_compte','preparer_invitation','role_a','role_effectif')
  and not has_function_privilege('authenticated',p.oid,'execute')
  and not has_function_privilege('anon',p.oid,'execute')),12::bigint,'Douze retraits, sans suppression de fonction');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000016","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select public.preparer_creation_compte(null,null,null,null,null,null)$$,'42501',null,'Ancienne création inaccessible même à l’administrateur');
select throws_ok($$select public.preparer_invitation(null,null,null,null,null,null)$$,'42501',null,'Ancienne invitation inaccessible');
select ok(has_function_privilege('authenticated','public.preparer_compte_atlas(uuid,text,text,public.app_role[],uuid[])','execute'),'Parcours multi-départements conservé');
select * from finish();
rollback;
