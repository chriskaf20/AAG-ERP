begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(32);
select ok((select count(*)=2 from pg_proc where oid in (
  'public.liste_dossiers(uuid,text,text,text,text)'::regprocedure,
  'public.responsables_visibles(uuid)'::regprocedure)
  and 'search_path=""'=any(proconfig)), 'Chemin fixe des listes de responsables');

create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.aff() returns uuid language sql as $$select 'd0000000-0000-4000-8000-00000000000a'::uuid$$;
create function pg_temp.sup() returns uuid language sql as $$select 'd0000000-0000-4000-8000-00000000000b'::uuid$$;
create function pg_temp.session(membre uuid) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',membre,'role','authenticated','aal','aal2')::text,true)
$$;
create function pg_temp.fiche(resp uuid) returns jsonb language sql as $$
  select jsonb_build_object('nouveau_client',true,'client_type','entreprise','client_raison_sociale','Entreprise F01',
    'contact_nom','Contact F01','date_reception',current_date,'canal','email','service','Test','besoin','Besoin de recette',
    'department_id',pg_temp.aff(),'responsable_id',resp,'budget_devise','USD','pieces_recues','[]'::jsonb,'accuse_reception_envoye',false)
$$;
create function pg_temp.demande() returns uuid language sql as $$select 'ac100000-0000-4000-8000-000000000031'::uuid$$;
create temp table equipe as select code::text code,id dept,gen_random_uuid() id
  from public.departments where organization_id=pg_temp.org();
grant select on equipe to authenticated;
insert into auth.users(id,email) select id,lower(code)||'.partage@atlasafricagroup.com' from equipe;
update public.profiles set nom_complet='Ops '||e.code,doit_changer_mot_de_passe=false
  from equipe e where profiles.id=e.id;
insert into public.user_roles(organization_id,user_id,role,department_id)
  select pg_temp.org(),id,'responsable_departement',dept from equipe;
create function pg_temp.principal() returns uuid language sql as $$select '10000000-0000-4000-8000-000000000007'::uuid$$;
create function pg_temp.autres() returns uuid[] language sql as $$
  select array_agg(id order by id) from equipe where code in ('SUP','DIG')
$$;
create function pg_temp.f01(ids uuid[]) returns uuid language sql as $$
  select public.ouvrir_dossier(pg_temp.org(),pg_temp.demande(),
    pg_temp.fiche(pg_temp.principal())||jsonb_build_object('coresponsables',ids))
$$;
set local role authenticated;
select pg_temp.session(pg_temp.principal());
select throws_ok($$select pg_temp.f01(array[pg_temp.principal()])$$,'23514',null,'Principal distinct');
select throws_ok($$select pg_temp.f01(pg_temp.autres()||pg_temp.autres())$$,'23514',null,'Pas de doublons');
select throws_ok($$select pg_temp.f01(array[gen_random_uuid()])$$,'23514',null,'Compte sans rôle refusé');
select is((select count(*) from public.clients where raison_sociale='Entreprise F01'),0::bigint,'Ouverture annulée en bloc');
select is(pg_temp.f01(pg_temp.autres()),pg_temp.demande(),'AFF ouvre avec SUP et DIG');
select is(pg_temp.f01(pg_temp.autres()),pg_temp.demande(),'Réessai idempotent');
select is((select count(*) from public.dossier_coresponsables where dossier_id=pg_temp.demande()),2::bigint,'Deux coresponsables');
select throws_ok($$insert into public.dossier_coresponsables(organization_id,dossier_id,user_id)
  values(pg_temp.org(),pg_temp.demande(),auth.uid())$$,'42501',null,'Aucune écriture directe');
select lives_ok($$select public.ouvrir_dossier(pg_temp.org(),gen_random_uuid(),pg_temp.fiche(pg_temp.principal())||
  jsonb_build_object('nouveau_client',false,'client_id',client_id,'contact_id',contact_id))
  from public.dossiers where id=pg_temp.demande()$$,'Second dossier du même client');
reset role;
set local role authenticated;
select pg_temp.session((select id from equipe where code='PEF'));
select is((select count(*) from public.dossier_coresponsables),0::bigint,'PEF ne voit pas l’équipe');
select throws_ok($$select public.definir_responsables(pg_temp.demande(),pg_temp.principal(),array[auth.uid()],'{}')$$,
  '42501',null,'Pas d’auto-attribution à distance');
select pg_temp.session((select id from equipe where code='SUP'));
select is((select count(*) from public.dossiers where department_id=pg_temp.aff()),1::bigint,'Seulement le dossier confié');
select is((select count(*) from public.liste_dossiers(pg_temp.org(),'','','',auth.uid()::text) where id=pg_temp.demande()),
  1::bigint,'Filtre sans doublon');
select ok((select responsable like '%Ops SUP%' and responsable like '%Ops DIG%' from public.liste_dossiers(pg_temp.org(),'','','','')
  where id=pg_temp.demande()),'Noms visibles');
select ok(exists(select from public.responsables_visibles(pg_temp.org()) where id=auth.uid()),'Filtre par coresponsable');
select ok(exists(select from jsonb_array_elements(public.donnees_accueil(pg_temp.org())->'dossiers') j
  where j->>'id'=pg_temp.demande()::text and (j->>'coresponsable')::boolean),'Tableau de bord');
select ok((public.droits_dossier(pg_temp.demande())->>'verify')::boolean,'Suivi du dossier');
select lives_ok($$update public.dossiers set besoin='Nouvelle précision' where id=pg_temp.demande()$$,'Modification autorisée');
select is((select besoin from public.dossiers where id=pg_temp.demande()),'Nouvelle précision','Modification effective');
select ok((select peut_rediger and not peut_valider from public.dossiers_f03(pg_temp.org(),pg_temp.demande())),'Rédaction sans validation AFF');
select lives_ok($$select public.enregistrer_f03(pg_temp.org(),pg_temp.demande(),1,'{"objectif":"Projet"}',false)$$,'F-03 par SUP');
reset role;
create function pg_temp.lance() returns uuid language sql as $$select 'ac100000-0000-4000-8000-000000000036'::uuid$$;
select set_config('request.jwt.claims','{}',true);
insert into public.dossiers(id,organization_id,canal,client_id,service,besoin,department_id,responsable_id,statut)
select pg_temp.lance(),organization_id,canal,client_id,service,besoin,department_id,responsable_id,'en_cours'
from public.dossiers where id=pg_temp.demande();
insert into public.dossier_coresponsables(organization_id,dossier_id,user_id)
values(pg_temp.org(),pg_temp.lance(),(select id from equipe where code='SUP'));
select pg_temp.session((select id from equipe where code='SUP'));
insert into public.missions(id,organization_id,dossier_id,type,titre,debut)
  values(pg_temp.demande(),pg_temp.org(),pg_temp.lance(),'interne','Démonstration',now());
insert into public.mission_agents(organization_id,mission_id,user_id)
  values(pg_temp.org(),pg_temp.demande(),pg_temp.principal());
insert into public.rapports_intervention(id,organization_id,mission_id,dossier_id,travaux,redige_par)
  values(pg_temp.demande(),pg_temp.org(),pg_temp.demande(),pg_temp.lance(),'Compte rendu',pg_temp.principal());
set local role authenticated;
select ok((public.mission_detail(pg_temp.demande())->>'peut_valider')::boolean,'Mission interne');
select lives_ok($$select public.valider_rapport(pg_temp.demande())$$,'Rapport validé par SUP');
select pg_temp.session((select id from equipe where code='DIG'));
select ok(exists(select from public.f03_versions where dossier_id=pg_temp.demande()),'Brouillon partagé avec DIG');
select pg_temp.session(pg_temp.principal());
select throws_ok($$select public.definir_responsables(pg_temp.demande(),pg_temp.principal(),'{}',array[auth.uid()])$$,
  '23514',null,'Conflit de modification détecté');
select lives_ok($$select public.definir_responsables(pg_temp.demande(),pg_temp.principal(),'{}',array[auth.uid()]||pg_temp.autres())$$,
  'Retrait des deux coresponsables');
select pg_temp.session((select id from equipe where code='SUP'));
select is((select count(*) from public.dossiers where id=pg_temp.demande()),0::bigint,'Retrait immédiat du dossier');
select is((select count(*) from public.dossiers_f03(pg_temp.org(),pg_temp.demande())),0::bigint,'Retrait du F-03');
reset role;
select is((select count(*) from public.audit_log where table_name='dossier_coresponsables'
  and coalesce(new_data,old_data)->>'dossier_id'=pg_temp.demande()::text),4::bigint,'Affectations auditées');
delete from public.user_roles where user_id=(select id from equipe where code='SUP');
insert into public.user_roles(organization_id,user_id,role) values(pg_temp.org(),auth.uid(),'client');
set local role authenticated;
select ok(not atlas_regles.peut_rediger_f03(pg_temp.org(),pg_temp.lance()),'Rôle Opérations retiré');
select is((select count(*) from public.dossiers where id=pg_temp.lance()),0::bigint,'Le rôle Client ne suffit pas');
select * from finish();
rollback;
