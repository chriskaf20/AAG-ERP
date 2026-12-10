begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(4);
select is((select count(*) from public.fonctions_membres),0::bigint,'aucune affectation de poste');
select ok(to_regprocedure('public.definir_fonctions_membre(uuid,uuid,public.fonction_organigramme[])') is null,'sélecteur de fonctions retiré');
select throws_ok($$update public.profiles set fonction='Ancien intitulé' where id='10000000-0000-4000-8000-000000000011'$$,
  '23514',null,'ancienne fonction de profil refusée');
select throws_ok($$insert into public.fonctions_membres(organization_id,user_id,fonctions)
  values('a0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000011','{chauffeur}')$$,
  '23514',null,'réattribution de fonction refusée');
select * from finish();
rollback;
