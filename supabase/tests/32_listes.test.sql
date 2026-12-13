begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(19);
create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
insert into public.clients(organization_id,raison_sociale)
  select pg_temp.org(),'Recette pages ' || lpad(n::text,4,'0') from generate_series(1,1001) n;
insert into public.dossier_counters(organization_id,annee,dernier) values(pg_temp.org(),2097,998);
insert into public.dossiers(organization_id,client_id,department_id,canal,service,besoin,date_reception)
select pg_temp.org(),c.id,'d0000000-0000-4000-8000-00000000000a','email','Service 50%','Contrôle pagination','2097-01-01'
from public.clients c where c.raison_sociale in ('Recette pages 1000','Recette pages 1001') order by c.raison_sociale;
insert into public.factures (organization_id, dossier_id, type)
  select pg_temp.org(), d.id, 'mensuelle' from public.dossiers d where d.numero='AAG-2097-1000';
insert into public.devis (organization_id, dossier_id, objet)
  select pg_temp.org(), d.id, 'Devis de recette' from public.dossiers d where d.numero='AAG-2097-1000';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000016","role":"authenticated","aal":"aal2"}',true);
select is((select count(*)::int from public.liste_clients(pg_temp.org(),'recette pages','')),1001,'Décompte global après filtrage');
select is((select raison_sociale from public.liste_clients(pg_temp.org(),'Recette pages','') order by raison_sociale,id limit 20 offset 1000),
  'Recette pages 1001','Page 51 accessible');
select is((select nb_dossiers from public.liste_clients(pg_temp.org(),'pages 1001','entreprise')),1::bigint,'Recherche au-delà du premier lot');
select is((select count(*)::int from public.liste_clients(pg_temp.org(),'pages 1001','particulier')),0,'Filtre de type');
select is((select count(*)::int from public.liste_dossiers(pg_temp.org(),'50%','','','')),2,'Pourcentage littéral');
select is((select numero from public.liste_dossiers(pg_temp.org(),'pages 1001','actifs','','')), 'AAG-2097-1000','Numéro complet après 999');
select is((select count(*) from public.liste_dossiers(pg_temp.org(),'pages 1001','a_verifier','','')),0::bigint,'Filtre de vérification');
select is((select count(*) from public.liste_factures(pg_temp.org(),'','')),(select count(*) from public.factures where organization_id=pg_temp.org()),'Toutes les factures visibles');
select is((select count(*) from public.liste_devis(pg_temp.org(),'','')),(select count(*) from public.devis where organization_id=pg_temp.org() and statut <> 'remplace'),'Versions actives des devis');
select ok(exists(select from public.responsables_visibles(pg_temp.org())),'Responsables disponibles');
select is((select count(*) from public.liste_factures(pg_temp.org(),'pages 1001','brouillon')),1::bigint,'Facture filtrée par client');
select is((select count(*) from public.liste_devis(pg_temp.org(),'AAG-2097-1000','')),1::bigint,'Devis filtré par dossier');
select ok(not has_function_privilege('anon','public.liste_clients(uuid,text,text)','execute'),'Liste refusée sans connexion');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal2"}',true);
select is((select count(*)::int from public.liste_dossiers(pg_temp.org(),'pages 1001','','','')),0,'SUP ne voit pas le dossier AFF');
select is((select count(*)::int from public.liste_clients(pg_temp.org(),'pages 1001','')),0,'SUP ne voit pas le client AFF');
select is((select count(*) from public.liste_devis(pg_temp.org(),'pages 1001','')),0::bigint,'SUP ne voit pas le devis AFF');
select is((select count(*) from public.liste_factures(pg_temp.org(),'pages 1001','')),0::bigint,'SUP ne voit pas la facture AFF');
select ok(not has_function_privilege('anon','public.tg_user_roles_regles()','execute'),'Déclencheur inaccessible en anonyme');
select ok(not has_function_privilege('authenticated','public.tg_employes_matricule()','execute'),'Déclencheur inaccessible en RPC');
select * from finish();
rollback;
