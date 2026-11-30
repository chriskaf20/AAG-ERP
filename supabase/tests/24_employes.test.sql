-- Lot A (employés) : matricule, droits rh.read / rh.personnel / rh.write, accès à sa propre fiche,
-- aptitude à conduire, alertes d'expiration, sortie (rôles retirés, compte désactivé).
-- RH …10, gérant …02, associé …03, directeur des opérations …05, directeur commercial …04, DAF …06, agent …11.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(27);

create temp table _ctx (cle text primary key, val text);
grant all on _ctx to public;
create function pg_temp.en(p_num text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '10000000-0000-4000-8000-0000000000' || p_num, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
create function pg_temp.id(p_cle text) returns uuid language sql as $$ select val::uuid from _ctx where cle = p_cle $$;
create function pg_temp.employe(p_nom text, p_user uuid default null) returns uuid language sql as $$
  insert into public.employes (organization_id, nom, prenom, poste, department_id, date_embauche, user_id)
  values ('a0000000-0000-4000-8000-000000000001', p_nom, 'Jean', 'Chauffeur', 'd0000000-0000-4000-8000-00000000000c',
          date '2025-01-06', p_user)
  returning id $$;

set local role authenticated;

-- Création et matricule (responsable RH, rôle non soumis à la 2FA)
select pg_temp.en('10', 'aal1');
insert into _ctx select 'chauffeur', pg_temp.employe('Kabongo')::text;
insert into _ctx select 'agent', pg_temp.employe('Mutombo', '10000000-0000-4000-8000-000000000011')::text;
select matches((select matricule from public.employes where id = pg_temp.id('chauffeur')), '^EMP-[0-9]{4,}$', 'matricule au format EMP-0001');
select is((select substr(matricule, 5)::int from public.employes where id = pg_temp.id('agent')),
          (select substr(matricule, 5)::int + 1 from public.employes where id = pg_temp.id('chauffeur')), 'matricule suivant sans trou');
select throws_ok($$update public.employes set matricule = 'EMP-9999' where id = pg_temp.id('chauffeur')$$,
                 '42501', null, 'matricule non modifiable (colonne non accordée)');

-- Données sensibles saisies par la RH
insert into public.employes_personnel (employe_id, organization_id, salaire_base, numero_cnss)
values (pg_temp.id('chauffeur'), 'a0000000-0000-4000-8000-000000000001', 650, 'CNSS-001');
insert into public.contrats_travail (organization_id, employe_id, type, date_debut, salaire_mensuel)
values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('agent'), 'cdi', date '2025-01-06', 500);
insert into public.employe_documents (organization_id, employe_id, type, numero, categorie, date_delivrance, date_expiration) values
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('chauffeur'), 'permis_conduire', 'PC-1', 'B', current_date - 400, current_date + 20),
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('chauffeur'), 'aptitude_medicale', null, null, current_date - 30, current_date + 200),
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('agent'), 'permis_conduire', 'PC-2', 'B', current_date - 400, current_date + 300),
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('agent'), 'aptitude_medicale', null, null, current_date - 400, current_date - 5);
select throws_ok($$insert into public.employe_documents (organization_id, employe_id, type) values
                   ('a0000000-0000-4000-8000-000000000001', pg_temp.id('agent'), 'permis_conduire')$$,
                 '23514', null, 'permis sans date d''expiration refusé');

select ok(public.employe_peut_conduire(pg_temp.id('chauffeur')), 'permis et aptitude valides : peut conduire');
select ok(not public.employe_peut_conduire(pg_temp.id('agent')), 'aptitude médicale expirée : ne peut pas conduire');
select ok(not public.employe_peut_conduire(pg_temp.id('chauffeur'), current_date + 25), 'permis expiré à la date de mission');
select is((select string_agg(type || ':' || jours_restants, ',' order by date_expiration)
             from public.alertes_rh('a0000000-0000-4000-8000-000000000001')
            where employe_id in (pg_temp.id('chauffeur'), pg_temp.id('agent'))),
          'aptitude_medicale:-5,permis_conduire:20', 'alertes : aptitude expirée, permis dans 20 jours');

-- Droits de lecture
select pg_temp.en('04');
select is((select count(*) from public.employes), 0::bigint, 'directeur commercial : aucun employé visible');
select pg_temp.en('03');
select is((select count(*) from public.employes), 0::bigint, 'associé : aucun accès à l''annuaire');
select pg_temp.en('05');
select is((select count(*) from public.employes where id in (pg_temp.id('chauffeur'), pg_temp.id('agent'))), 2::bigint,
          'directeur des opérations (rh.read) : annuaire visible');
select is((select count(*) from public.employes_personnel), 0::bigint, 'directeur des opérations : pas de données sensibles');
select is((select count(*) from public.contrats_travail), 0::bigint, 'directeur des opérations : pas de contrats');
select pg_temp.en('06');
select is((select salaire_base from public.employes_personnel where employe_id = pg_temp.id('chauffeur')), 650.00::numeric(14,2),
          'DAF (rh.personnel) : salaire visible');
select throws_ok($$select pg_temp.employe('Ilunga')$$, '42501', null, 'DAF : création d''employé refusée (pas rh.write)');

-- 2FA : le gérant en aal1 ne modifie pas les données sensibles
select pg_temp.en('02', 'aal1');
select throws_ok($$insert into public.contrats_travail (organization_id, employe_id, type, date_debut)
                   values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('chauffeur'), 'cdi', current_date)$$,
                 '42501', null, 'gérant aal1 : contrat refusé');
select pg_temp.en('02');
select lives_ok($$insert into public.contrats_travail (organization_id, employe_id, type, date_debut)
                  values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('chauffeur'), 'cdi', current_date)$$,
                'gérant aal2 : contrat enregistré');

-- Accès à sa propre fiche
select pg_temp.en('11');
select is((select string_agg(id::text, ',') from public.employes), pg_temp.id('agent')::text, 'agent : uniquement sa fiche');
select is((select count(*) from public.contrats_travail), 1::bigint, 'agent : son contrat');
select is((select count(*) from public.employe_documents), 2::bigint, 'agent : ses documents uniquement');

-- Sortie
select pg_temp.en('10');
select throws_ok($$select public.enregistrer_sortie_employe(pg_temp.id('agent'), current_date, '')$$,
                 '23514', null, 'motif de sortie obligatoire');
select is(public.enregistrer_sortie_employe(pg_temp.id('agent'), current_date, 'Fin de contrat'),
          '10000000-0000-4000-8000-000000000011'::uuid, 'sortie enregistrée, compte lié renvoyé');
select is((select statut || ':' || (date_sortie = current_date) from public.employes where id = pg_temp.id('agent')), 'sorti:true',
          'fiche close à la date de sortie');
select is((select statut from public.contrats_travail where employe_id = pg_temp.id('agent')), 'termine', 'contrat terminé');
select throws_ok($$select public.enregistrer_sortie_employe(pg_temp.id('agent'), current_date, 'Encore')$$,
                 '23514', null, 'deuxième sortie refusée');
reset role;
select is((select count(*) from public.user_roles where user_id = '10000000-0000-4000-8000-000000000011'), 0::bigint,
          'rôles de l''employé sorti retirés');
select ok((select desactive_le is not null from public.profiles where id = '10000000-0000-4000-8000-000000000011'),
          'compte de l''employé sorti désactivé');

select * from finish();
rollback;
