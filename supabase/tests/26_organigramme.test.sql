begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(20);

create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.membre(n int) returns uuid language sql as $$select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.acteur(n int) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.membre(n),'role','authenticated','aal','aal2')::text,true);
$$;
create function pg_temp.aff(n int) returns text language sql as $$
  select array_to_string(fonctions,',') from public.fonctions_membres where organization_id=pg_temp.org() and user_id=pg_temp.membre(n);
$$;
create temp table _ctx(cle text primary key,id uuid);
grant all on _ctx to authenticated;
set local role authenticated;
select pg_temp.acteur(2);
select lives_ok($$select public.definir_fonctions_membre(pg_temp.org(),pg_temp.membre(11),'{chauffeur,acheteur,chauffeur}')$$,'admin attribue deux fonctions');
select is(pg_temp.aff(11),'acheteur,chauffeur','cumul avec déduplication');
select is((select array_agg(role::text) from public.user_roles where user_id=pg_temp.membre(11)),array['agent_terrain'],'les fonctions laissent le rôle terrain en place');
select throws_ok($$select public.definir_fonctions_membre('a0000000-0000-4000-8000-000000000099',pg_temp.membre(11),'{gerant}')$$,'42501',null,'autre organisation refusée');
select pg_temp.acteur(11);
select ok(not public.has_permission(pg_temp.org(),'achats.write'),'la fonction acheteur ne donne aucun droit achats');
select is(pg_temp.aff(11),'acheteur,chauffeur','lecture de ses fonctions');
select throws_ok($$select public.definir_fonctions_membre(pg_temp.org(),pg_temp.membre(11),'{gerant}')$$,'42501',null,'agent sans droit de modifier ses fonctions');

select pg_temp.acteur(10);
with e as (
  insert into public.employes(organization_id,nom,prenom,poste,date_embauche,fonctions)
  values(pg_temp.org(),'Test','Mobilité','Poste historique',current_date,'{coordinateur_logistique}')
  returning id
) insert into _ctx select 'employe',id from e;
select is((select fonctions::text from public.employes where id=(select id from _ctx where cle='employe')),'{coordinateur_logistique}','fiche RH sans compte');
select lives_ok($$update public.employes set user_id=pg_temp.membre(11) where id=(select id from _ctx where cle='employe')$$,'liaison compte et employé');
select is(pg_temp.aff(11),'acheteur,coordinateur_logistique,chauffeur','liaison conserve les fonctions des deux fiches');
select ok((select fonctions is null and poste='Poste historique' from public.employes where id=(select id from _ctx where cle='employe')),'source commune pour la fiche liée et poste historique préservé');
update public.employes set fonctions='{videaste,chauffeur}' where id=(select id from _ctx where cle='employe');
select is(pg_temp.aff(11),'chauffeur,videaste','édition RH visible sur le compte, y compris le cumul interdépartements');

select pg_temp.acteur(2);
select public.definir_fonctions_membre(pg_temp.org(),pg_temp.membre(11),'{pilote_drone}');
select pg_temp.acteur(10);
select is(pg_temp.aff(11),'pilote_drone','édition admin disponible en RH');
update public.employes set user_id=null where id=(select id from _ctx where cle='employe');
select is((select fonctions::text from public.employes where id=(select id from _ctx where cle='employe')),'{pilote_drone}','détachement conserve la fiche RH');
select is(pg_temp.aff(11),null::text,'RH sans accès au compte sans fiche liée');
select pg_temp.acteur(2);
select throws_ok($$select public.preparer_invitation_fonctions(pg_temp.org(),'ext-org@example.test','Conseil',null,'client',null,'{expert_comptable}')$$,'23514',null,'portail client isolé des fonctions internes');
insert into _ctx select 'invitation',public.preparer_invitation_fonctions(pg_temp.org(),'org-inv@atlasafricagroup.com','Invitation Mobilité',null,'agent_terrain',null,'{chauffeur}');
reset role;
insert into auth.users(id,email,raw_user_meta_data)
  values(pg_temp.membre(97),'org-inv@atlasafricagroup.com',jsonb_build_object('atlas_invitation',(select id from _ctx where cle='invitation'),'fonctions','gerant'));
update auth.users set invited_at=now() where id=pg_temp.membre(97);
select is(pg_temp.aff(97),'chauffeur','invitation reprend la fonction autorisée');
select is((select role::text from public.user_roles where user_id=pg_temp.membre(97)),'agent_terrain','invitation conserve le seul rôle explicitement attribué');
set local role authenticated;
select pg_temp.acteur(2);
select throws_ok($$select public.preparer_invitation_fonctions(pg_temp.org(),'org-inv@atlasafricagroup.com','Invitation Mobilité',null,'agent_terrain',null,'{acheteur}')$$,'23514',null,'une relance ne réécrit pas les fonctions déjà rattachées');
select public.definir_fonctions_membre(pg_temp.org(),pg_temp.membre(11),'{}');
select is(pg_temp.aff(11),'','dernière fonction retirée indépendamment des rôles');
select * from finish();
rollback;
