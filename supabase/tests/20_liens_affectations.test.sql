-- Liens de signature (devis, F-04, PV de réception) et visibilité d'un agent affecté à une mission
-- sans inscription dans dossier_affectations. Dossier 009 (DIG, pilote …05) ; dossier 002 (SUP) ;
-- agent …11 (affecté par le seed aux dossiers 003 et 006) ; gérant …02.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(22);

create temp table _ctx (cle text primary key, val text);
grant all on _ctx to public;
create function pg_temp.en(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
create function pg_temp.v(p_cle text) returns text language sql as $$ select val from _ctx where cle = p_cle $$;
create function pg_temp.statut(p_dossier uuid, p_statut public.dossier_statut) returns void language sql as $$
  select set_config('atlas.changement_statut', 'on', true);
  update public.dossiers set statut = p_statut, statut_change_le = clock_timestamp() where id = p_dossier;
  select set_config('atlas.changement_statut', 'off', true);
$$;

select pg_temp.statut('f0000000-0000-4000-8000-000000000009', 'accepte');
select pg_temp.statut('f0000000-0000-4000-8000-000000000002', 'en_lancement');
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Lien de devis (dossier devis_envoye)
-- ---------------------------------------------------------------------------
select pg_temp.en('10000000-0000-4000-8000-000000000002');
insert into public.devis (id, organization_id, dossier_id, objet)
values ('dd000000-0000-4000-8000-000000000201', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'Devis à signer par lien');
insert into public.devis_lignes (organization_id, devis_id, description, prix_unitaire)
values ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-000000000201', 'Prestation', 1000);
insert into _ctx select 'devis', public.envoyer_devis('dd000000-0000-4000-8000-000000000201') ->> 'token';
select pg_temp.en('10000000-0000-4000-8000-000000000005');
select public.change_dossier_status('f0000000-0000-4000-8000-000000000009', 'devis_envoye');

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((public.lien_signature_info(pg_temp.v('devis')) ->> 'valide')::boolean, true,
          'lien de devis valide sur un dossier devis_envoye');
select lives_ok($$select public.signer_par_lien(pg_temp.v('devis'), 'Client Test', 'data:image/png;base64,iVBORw0KGgo=', null, 'pgtap')$$,
                'devis signé par lien');
select is((select statut::text from public.devis where id = 'dd000000-0000-4000-8000-000000000201'), 'signe', 'devis au statut signé');

-- ---------------------------------------------------------------------------
-- Lien de PV de lancement F-04 (dossier devis_envoye, non livré)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.en('10000000-0000-4000-8000-000000000005');
insert into public.pv_lancement (id, organization_id, dossier_id, devis_id, perimetre_confirme, planning_confirme,
  interlocuteurs_confirmes, livrables_confirmes, acces_site_confirme, acompte_confirme)
values ('ee000000-0000-4000-8000-000000000201', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'dd000000-0000-4000-8000-000000000201', true, true, true, true, true, true);
insert into _ctx select 'f04', public.creer_lien_pv('ee000000-0000-4000-8000-000000000201');

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((public.lien_signature_info(pg_temp.v('f04')) ->> 'valide')::boolean, true,
          'lien F-04 valide sans condition de dossier livré');
select lives_ok($$select public.signer_par_lien(pg_temp.v('f04'), 'Client Test', 'data:image/png;base64,iVBORw0KGgo=', null, 'pgtap')$$,
                'F-04 signé par lien');
select ok((select signature_client_id is not null from public.pv_lancement where id = 'ee000000-0000-4000-8000-000000000201'),
          'signature client enregistrée sur le F-04');

-- ---------------------------------------------------------------------------
-- Lien de PV de réception : valable uniquement sur un dossier livré
-- ---------------------------------------------------------------------------
reset role;
select pg_temp.statut('f0000000-0000-4000-8000-000000000009', 'livre');
set local role authenticated;
select pg_temp.en('10000000-0000-4000-8000-000000000005');
insert into public.pv_reception (id, organization_id, dossier_id, type, decision, satisfaction)
values ('ee000000-0000-4000-8000-000000000202', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'F06', 'sans_reserve', 5);
insert into public.pv_reception_lignes (organization_id, pv_id, libelle, resultat)
values ('a0000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-000000000202', 'Prestation livrée', 'realise');
select public.signer_pv_reception('ee000000-0000-4000-8000-000000000202', 'atlas', 'Atlas', 'data:image/png;base64,iVBORw0KGgo=');
insert into _ctx select 'pvr', public.creer_lien_pv_reception('ee000000-0000-4000-8000-000000000202');

reset role;
select pg_temp.statut('f0000000-0000-4000-8000-000000000009', 'en_cours');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((public.lien_signature_info(pg_temp.v('pvr')) ->> 'valide')::boolean, false,
          'lien de PV de réception refusé quand le dossier n''est plus livré');
select throws_ok($$select public.signer_par_lien(pg_temp.v('pvr'), 'Client Test', 'data:image/png;base64,iVBORw0KGgo=', null, 'pgtap')$$,
                 '23514', null, 'signature du PV de réception impossible hors dossier livré');

reset role;
select pg_temp.statut('f0000000-0000-4000-8000-000000000009', 'livre');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((public.lien_signature_info(pg_temp.v('pvr')) ->> 'valide')::boolean, true,
          'lien de PV de réception valide sur un dossier livré');
select lives_ok($$select public.signer_par_lien(pg_temp.v('pvr'), 'Client Test', 'data:image/png;base64,iVBORw0KGgo=', null, 'pgtap')$$,
                'PV de réception signé par lien');
select ok((select signe_le is not null from public.pv_reception where id = 'ee000000-0000-4000-8000-000000000202'),
          'PV de réception signé par les deux parties');

-- ---------------------------------------------------------------------------
-- Agent affecté à une mission du dossier 002, sans inscription au dossier
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.en('10000000-0000-4000-8000-000000000002');
insert into public.missions (id, organization_id, dossier_id, type, titre, lieu, debut) values
  ('ab000000-0000-4000-8000-000000000201', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000002', 'terrain', 'Livraison sur site', 'Likasi', now()),
  ('ab000000-0000-4000-8000-000000000202', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000002', 'terrain', 'Mission d''un autre agent', 'Kolwezi', now());
insert into public.mission_agents (organization_id, mission_id, user_id)
values ('a0000000-0000-4000-8000-000000000001', 'ab000000-0000-4000-8000-000000000201',
        '10000000-0000-4000-8000-000000000011');

reset role;
select is((select count(*)::int from public.dossier_affectations
            where dossier_id = 'f0000000-0000-4000-8000-000000000002'
              and user_id = '10000000-0000-4000-8000-000000000011'), 0,
          'affectation à la mission : aucune inscription au dossier');
insert into _ctx select 'numero_002', numero from public.dossiers where id = 'f0000000-0000-4000-8000-000000000002';
insert into _ctx select 'adresse_002', coalesce(adresse, '') from public.clients where id = 'c0000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.en('10000000-0000-4000-8000-000000000011');

select is((select count(*)::int from public.missions where id = 'ab000000-0000-4000-8000-000000000201'), 1,
          'agent : voit sa mission');
select is((select count(*)::int from public.missions where id = 'ab000000-0000-4000-8000-000000000202'), 0,
          'agent : ne voit pas la mission où il n''est pas affecté');
select ok(exists (select 1 from jsonb_array_elements(public.mes_missions('a0000000-0000-4000-8000-000000000001')) x
                   where x ->> 'id' = 'ab000000-0000-4000-8000-000000000201'
                     and x ->> 'dossier' = pg_temp.v('numero_002')
                     and x ->> 'client' is not null),
          'mes_missions : mission avec numéro de dossier et client');
select is((select count(*)::int from jsonb_array_elements(public.mes_missions('a0000000-0000-4000-8000-000000000001')) x
             where x ->> 'id' = 'ab000000-0000-4000-8000-000000000202'
                or not exists (select 1 from public.mission_agents m
                                where m.mission_id = (x ->> 'id')::uuid and m.user_id = auth.uid())), 0,
          'mes_missions : uniquement les missions de l''agent');
select ok((select (d -> 'client' ->> 'raison_sociale') is not null and coalesce(d -> 'client' ->> 'adresse', '') = pg_temp.v('adresse_002')
                  and d -> 'dossier' ->> 'numero' = pg_temp.v('numero_002')
             from public.mission_detail('ab000000-0000-4000-8000-000000000201') d),
          'fiche mission : dossier et coordonnées du client nécessaires à l''intervention');
select is(public.mission_detail('ab000000-0000-4000-8000-000000000202'), null,
          'fiche d''une mission non affectée : rien');
select results_eq($$select numero from public.dossiers order by numero$$,
                  $$values ('AAG-2026-003'::text), ('AAG-2026-006'::text)$$,
                  'RLS dossiers : la mission n''ouvre pas l''accès au dossier 002');
select is((select count(*)::int from public.clients where id = 'c0000000-0000-4000-8000-000000000002'), 0,
          'RLS clients : la mission n''ouvre pas l''accès à la fiche client');
select is((select count(*)::int from public.devis) + (select count(*)::int from public.factures), 0,
          'agent : aucune donnée commerciale ou financière');
select ok(public.mission_redaction('ab000000-0000-4000-8000-000000000201'),
          'agent : peut rédiger le rapport de sa mission');

reset role;
select * from finish();
rollback;
