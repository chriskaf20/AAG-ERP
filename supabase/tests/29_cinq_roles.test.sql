begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(43);

-- Un compte isolé par combinaison. Les droits départementaux portent sur SUP.
create temporary table cas as
select masque, gen_random_uuid() as membre,
  array(select role from unnest(array['super_admin','gerant','responsable_departement','daf','client']::public.app_role[])
    with ordinality r(role,position) where (masque & (1 << (position::int-1))) <> 0 order by position) as roles
from generate_series(1,31) masque;
grant select on cas to authenticated;
insert into auth.users(id,email)
select membre,'recette.combinaison.'||masque||'@atlasafricagroup.com' from cas;
update public.profiles set doit_changer_mot_de_passe=false where id in (select membre from cas);
insert into public.user_roles(organization_id,user_id,role,department_id)
select 'a0000000-0000-4000-8000-000000000001',membre,r,
  case when r='responsable_departement' then 'd0000000-0000-4000-8000-00000000000b'::uuid end
from cas cross join lateral unnest(roles) r;

create function pg_temp.org() returns uuid language sql as $$select 'a0000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.ouvrir(masque_cible integer) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',membre,'role','authenticated','aal','aal2')::text,true)
 from cas where masque=masque_cible
$$;
create function pg_temp.verifier_cumul(masque_cible integer) returns boolean language plpgsql as $$
declare permis public.app_permission; attendu boolean; selection public.app_role[];
begin
 perform pg_temp.ouvrir(masque_cible);
 select roles into selection from cas where masque=masque_cible;
 foreach permis in array enum_range(null::public.app_permission) loop
   select exists(select from public.role_permissions where organization_id=pg_temp.org()
      and role=any(selection) and permission=permis) into attendu;
   if atlas_regles.has_permission(pg_temp.org(),permis) is distinct from attendu then return false; end if;
 end loop;
 return atlas_regles.has_role(pg_temp.org(),array['client']::public.app_role[]) = ('client'=any(selection));
end;
$$;
insert into public.clients(id,organization_id,raison_sociale)
values ('ef120000-0000-4000-8000-000000000001',pg_temp.org(),'Client de démonstration sans dossier SUP');
set local role authenticated;
select ok(pg_temp.verifier_cumul(masque),'Union et accès portail pour '||array_to_string(roles,' + ')) from cas order by masque;
select pg_temp.ouvrir(28); -- Opérations SUP, Finance et RH, Client
select ok(atlas_regles.dossier_perm('f0000000-0000-4000-8000-000000000001'),'Finance lit un dossier AFF');
select ok(not atlas_regles.dossier_perm('f0000000-0000-4000-8000-000000000001','devis.write'),'Finance ne propage pas l’écriture Opérations à AFF');
select ok(atlas_regles.dossier_perm('f0000000-0000-4000-8000-000000000002','devis.write'),'Opérations écrit les devis SUP');
select ok(atlas_regles.can_see_client('ef120000-0000-4000-8000-000000000001'),'Finance peut consulter le client');
select ok(not exists(select from public.clients_ouvrables(pg_temp.org()) where id='ef120000-0000-4000-8000-000000000001'),'Le client hors périmètre est absent du formulaire');
select throws_ok($$insert into public.dossiers(organization_id,canal,client_id,service,besoin,department_id)
 values(pg_temp.org(),'email','ef120000-0000-4000-8000-000000000001','Test','Test','d0000000-0000-4000-8000-00000000000b')$$,
 '42501',null,'La lecture Finance ne permet pas de rattacher un client hors périmètre');
select ok(atlas_regles.achat_autorise(pg_temp.org(),'d0000000-0000-4000-8000-00000000000b','achats.write'),'Opérations prépare un achat SUP');
select ok(not atlas_regles.achat_autorise(pg_temp.org(),'d0000000-0000-4000-8000-00000000000a','achats.write'),'Aucune écriture achat AFF');
select ok(atlas_regles.has_permission(pg_temp.org(),'rh.write') and not atlas_regles.has_permission(pg_temp.org(),'admin.users'),'Finance et RH gère le personnel sans administrer les comptes');
select ok(not exists(select from public.portail_dossiers(pg_temp.org())),'Le rôle Client non rattaché ne montre aucun dossier au portail');
reset role;
select throws_ok($$insert into public.user_roles(organization_id,user_id,role) select pg_temp.org(),membre,'acheteur' from cas where masque=16$$,'23514',null,'Ancien rôle non attribuable');
select throws_ok($$insert into public.user_roles(organization_id,user_id,role) select pg_temp.org(),membre,'responsable_departement' from cas where masque=16$$,'23514',null,'Le rôle Opérations exige un département');
select * from finish();
rollback;
