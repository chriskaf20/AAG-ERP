begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(53);
create function pg_temp.org() returns uuid language sql as $$ select 'a0000000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.session_f03(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','role','authenticated')::text,true);
$$;
create temp table cas as
select dep.code::text code,dep.id dept,gen_random_uuid() dossier,gen_random_uuid() valideur,
  (select jsonb_object_agg(n,case when n='date_livraison' then '2027-01-31' else 'Recette' end) from unnest(x.champs) n) contenu
from public.departments dep join (values
  ('AFF', array['objectif','interlocuteur_client','exclusions','contenus','date_livraison','criteres_reception','contexte','parties_prenantes','livrables','jalons','contraintes']),
  ('SUP', array['objectif','interlocuteur_client','exclusions','contenus','date_livraison','criteres_reception','articles','quantites','qualite','livraison','transport']),
  ('PEF', array['objectif','interlocuteur_client','exclusions','contenus','date_livraison','criteres_reception','missions','effectifs','horaires','equipements','niveau_service']),
  ('DIG', array['objectif','interlocuteur_client','exclusions','contenus','date_livraison','criteres_reception','utilisateurs','fonctionnalites','integrations','securite','deploiement'])
) x(code,champs) on x.code=dep.code::text where dep.organization_id=pg_temp.org();
grant select on cas to authenticated;
create function pg_temp.redacteur() returns uuid language sql as $$select 'f0300000-3500-4000-8000-000000000005'::uuid$$;
insert into auth.users(id,email) select valideur,lower(code)||'.validation@atlasafricagroup.com' from cas
union all select pg_temp.redacteur(),'redaction.multiple@atlasafricagroup.com';
update public.profiles set doit_changer_mot_de_passe=false where id=pg_temp.redacteur() or id in(select valideur from cas);
insert into public.user_roles(organization_id,role,department_id,user_id)
select pg_temp.org(),'responsable_departement',dept,acteur
from cas cross join lateral unnest(array[valideur,pg_temp.redacteur()]) acteur;
insert into public.dossiers (id,organization_id,canal,client_id,service,besoin,department_id,responsable_id,statut)
select dossier,pg_temp.org(),'email','c0000000-0000-4000-8000-000000000001','Prestation '||code,'Essai',dept,pg_temp.redacteur(),'en_lancement' from cas;
insert into public.missions(id,organization_id,dossier_id,type,titre,debut)
select dossier,pg_temp.org(),dossier,'interne','Exécution',now() from cas;
insert into public.mission_agents(organization_id,mission_id,user_id)
select pg_temp.org(),dossier,pg_temp.redacteur() from cas;

create function pg_temp.scenario(c cas) returns setof text language plpgsql as $$
declare
  debut text := format('select public.change_dossier_status(%L,''en_cours'')',c.dossier);
  decision text := format('select public.decider_f03(pg_temp.org(),%L,1,true)',c.dossier);
  soumission text := format('select public.enregistrer_f03(pg_temp.org(),%L,1,%L::jsonb,true)',c.dossier,c.contenu);
begin
  perform pg_temp.session_f03(pg_temp.redacteur());
  return next is((select modele from public.dossiers_f03(pg_temp.org(),c.dossier)),c.code,c.code||' · modèle métier');
  return next ok((select obligatoire and peut_rediger from public.dossiers_f03(pg_temp.org(),c.dossier)),c.code||' · F-03 requis et rédacteur multi-département');
  return next throws_ok(debut,'23514',null,c.code||' · démarrage refusé sans fiche');
  return next throws_ok(format('select public.enregistrer_f03(pg_temp.org(),%L,1,%L::jsonb,true)',c.dossier,c.contenu-'objectif'),'23514',null,c.code||' · contenu incomplet');
  return next lives_ok(soumission,c.code||' · soumission complète');
  perform pg_temp.session_f03((select valideur from cas where code<>c.code order by code limit 1));
  return next is((select count(*) from public.dossiers_f03(pg_temp.org(),c.dossier)),0::bigint,c.code||' · liste hors périmètre');
  return next is((select count(*) from public.f03_versions where dossier_id=c.dossier),0::bigint,c.code||' · versions privées');
  return next throws_ok(decision,'42501',null,c.code||' · validation hors département refusée');
  perform pg_temp.session_f03(c.valideur);
  return next lives_ok(decision,c.code||' · validation dans le département');
  perform pg_temp.session_f03(pg_temp.redacteur());
  return next throws_ok(debut,'23514',null,c.code||' · accord encore nécessaire');
  return next lives_ok(format('select public.consigner_accord_f03(pg_temp.org(),%L,1,current_date,''Accord écrit'')',c.dossier),c.code||' · accord');
  return next lives_ok(debut,c.code||' · démarrage autorisé');
end;
$$;
set local role authenticated;
select pg_temp.scenario(c) from cas c;
reset role;
select set_config('request.jwt.claims','{}',true);
select throws_ok($$update public.dossiers set f03_departement=false where id=(select dossier from cas where code='AFF')$$,
  '23514',null,'Le régime de démarrage ne peut pas être rétrogradé');
update public.dossiers set department_id=(select dept from cas where code='SUP') where id=(select dossier from cas where code='AFF');
set local role authenticated;
select pg_temp.session_f03(pg_temp.redacteur());
select is((select modele from public.dossiers_f03(pg_temp.org(),(select dossier from cas where code='AFF'))),'SUP','Modèle du département de destination');
select ok((select etat is null and not accord from public.dossiers_f03(pg_temp.org(),(select dossier from cas where code='AFF'))),'Validation et accord AFF non réutilisables');
select lives_ok($$select public.enregistrer_f03(pg_temp.org(),(select dossier from cas where code='AFF'),2,
  (select contenu from cas where code='SUP'),true)$$,'Nouvelle version SUP');
select is((select string_agg(modele,',' order by version) from public.f03_versions where dossier_id=(select dossier from cas where code='AFF')),
  'AFF,SUP','L’historique conserve le premier modèle');
select * from finish();
rollback;
