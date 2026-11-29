-- Corrections de la revue e26a553 : devis de référence, acompte unique et droits de facturation,
-- solde recalculé à l'émission, clôture rapprochée du contrat, acompte à 0 % refusé.
-- Dossier 009 (DIG, pilote = directeur des opérations …05) ; DAF …06 ; gérant …02 ; dossier 005 (SUP).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(24);

create temp table _ctx (cle text primary key, val text);
grant all on _ctx to public;
create function pg_temp.en(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
create function pg_temp.id(p_cle text) returns uuid language sql as $$ select val::uuid from _ctx where cle = p_cle $$;

-- ---------------------------------------------------------------------------
-- Préparation (sans utilisateur) : deux devis signés sur le dossier 009, une DAF d'une autre organisation
-- ---------------------------------------------------------------------------
update public.dossiers set responsable_id = '10000000-0000-4000-8000-000000000009'
 where id = 'f0000000-0000-4000-8000-000000000005';
select set_config('atlas.changement_statut', 'on', true);
update public.dossiers set statut = 'devis_envoye' where id = 'f0000000-0000-4000-8000-000000000009';
update public.dossiers set statut = 'accepte' where id = 'f0000000-0000-4000-8000-000000000005';
select set_config('atlas.changement_statut', 'off', true);

insert into public.devis (id, organization_id, dossier_id, objet, acompte_pct) values
  ('dd000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000009', 'Travaux et étude', 30),
  ('dd000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000009', 'Option écartée', 30),
  ('dd000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000005', 'Fournitures', 30);
insert into public.devis_lignes (organization_id, devis_id, description, prix_unitaire) values
  ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000000a1', 'Travaux et étude', 6250),
  ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000000b1', 'Option', 1000),
  ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000000c1', 'Fournitures', 1000);
select set_config('atlas.finance_systeme', 'on', true);
update public.devis set statut = 'signe', signe_le = clock_timestamp()
 where id in ('dd000000-0000-4000-8000-0000000000a1', 'dd000000-0000-4000-8000-0000000000b1',
              'dd000000-0000-4000-8000-0000000000c1');
select set_config('atlas.finance_systeme', 'off', true);

insert into public.organizations (id, nom) values ('a0000000-0000-4000-8000-000000000002', 'Autre PME');
delete from public.user_roles where user_id = '10000000-0000-4000-8000-000000000012';
insert into public.user_roles (organization_id, user_id, role)
values ('a0000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000012', 'daf');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Droits et unicité de l'acompte
-- ---------------------------------------------------------------------------
select pg_temp.en('10000000-0000-4000-8000-000000000005');
select throws_ok($$select public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000a1', 'acompte')$$,
                 '42501', null, 'pilote sans factures.write : création manuelle d''acompte refusée');
select pg_temp.en('10000000-0000-4000-8000-000000000012');
select throws_ok($$select public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000a1', 'acompte')$$,
                 '42501', null, 'DAF d''une autre organisation : création refusée');

select pg_temp.en('10000000-0000-4000-8000-000000000006');
insert into _ctx select 'acompte_b', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000b1', 'acompte')::text;
select ok(pg_temp.id('acompte_b') is not null, 'DAF : acompte brouillon créé');
select throws_ok($$select public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000b1', 'acompte')$$,
                 '23514', null, 'second acompte sur le même devis refusé');
select throws_ok($$insert into public.factures (organization_id, dossier_id, devis_id, type)
                   values ('a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000009',
                           'dd000000-0000-4000-8000-0000000000b1', 'acompte')$$,
                 '23505', null, 'base : un seul acompte actif par devis, même par insertion directe');
delete from public.factures where id = pg_temp.id('acompte_b');

-- Acompte du devis A : 2 175, avoir de 500, normalisé, encaissé
insert into _ctx select 'acompte_a', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000a1', 'acompte')::text;
select public.emettre_facture(pg_temp.id('acompte_a'));
select public.emettre_avoir(pg_temp.id('acompte_a'), 500, 'Réduction de l''acompte', 'correction');
select public.normaliser_facture(pg_temp.id('acompte_a'), 'FN-REF-01', 'DEF-REF-01');
insert into public.paiements (organization_id, facture_id, montant, mode, reference)
values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('acompte_a'), 1675, 'banque', 'VIR-REF-01');

-- ---------------------------------------------------------------------------
-- Lancement sur le devis de référence désigné par le F-04
-- ---------------------------------------------------------------------------
select pg_temp.en('10000000-0000-4000-8000-000000000005');
insert into public.pv_lancement (id, organization_id, dossier_id, devis_id, perimetre_confirme, planning_confirme,
  interlocuteurs_confirmes, livrables_confirmes, acces_site_confirme, acompte_confirme)
values ('ee000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'dd000000-0000-4000-8000-0000000000b1', true, true, true, true, true, true);
select public.signer_pv('ee000000-0000-4000-8000-0000000000f1', 'atlas', 'Atlas', 'data:image/png;base64,iVBORw0KGgo=');
select public.signer_pv('ee000000-0000-4000-8000-0000000000f1', 'client', 'Client', 'data:image/png;base64,iVBORw0KGgo=');
select throws_like($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000009', 'en_lancement')$$,
                   '%acompte du devis de référence%', 'lancement refusé : l''acompte encaissé porte sur un autre devis que le F-04');

insert into public.pv_lancement (id, organization_id, dossier_id, devis_id, perimetre_confirme, planning_confirme,
  interlocuteurs_confirmes, livrables_confirmes, acces_site_confirme, acompte_confirme)
values ('ee000000-0000-4000-8000-0000000000f2', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'dd000000-0000-4000-8000-0000000000a1', true, true, true, true, true, true);
select public.signer_pv('ee000000-0000-4000-8000-0000000000f2', 'atlas', 'Atlas', 'data:image/png;base64,iVBORw0KGgo=');
select public.signer_pv('ee000000-0000-4000-8000-0000000000f2', 'client', 'Client', 'data:image/png;base64,iVBORw0KGgo=');
select lives_ok($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000009', 'en_lancement')$$,
                'lancement : F-04, devis signé et acompte encaissé sur le même devis');
select is((select devis_reference_id from public.dossiers where id = 'f0000000-0000-4000-8000-000000000009'),
          'dd000000-0000-4000-8000-0000000000a1'::uuid, 'devis de référence fixé au lancement');

-- ---------------------------------------------------------------------------
-- Solde : 7 250 − (2 175 − 500) = 5 575, puis avenants signés (+800 / −125) → 6 250
-- ---------------------------------------------------------------------------
reset role;
select set_config('atlas.changement_statut', 'on', true);
update public.dossiers set statut = 'receptionne_a_facturer' where id = 'f0000000-0000-4000-8000-000000000009';
select set_config('atlas.changement_statut', 'off', true);
set local role authenticated;

select pg_temp.en('10000000-0000-4000-8000-000000000006');
select throws_like($$select public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000b1', 'solde')$$,
                   '%devis de référence%', 'solde demandé depuis un autre devis que la référence refusé');
insert into _ctx select 'solde', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000a1', 'solde')::text;
select is((select total_ttc from public.factures where id = pg_temp.id('solde')), 5575.00::numeric(14,2),
          'solde : 7 250 − (2 175 − 500) = 5 575');

select pg_temp.en('10000000-0000-4000-8000-000000000002');
insert into public.contrats (id, organization_id, dossier_id, devis_id, objet, statut)
values ('ee000000-0000-4000-8000-0000000000c0', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'dd000000-0000-4000-8000-0000000000a1', 'Contrat de travaux', 'signe');
insert into public.avenants (organization_id, contrat_id, objet, montant_delta, statut) values
  ('a0000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-0000000000c0', 'Travaux en plus', 800, 'signe'),
  ('a0000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-0000000000c0', 'Travaux retirés', -125, 'signe'),
  ('a0000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-0000000000c0', 'En préparation', 999, 'brouillon');

select pg_temp.en('10000000-0000-4000-8000-000000000006');
select throws_like($$select public.emettre_facture(pg_temp.id('solde'))$$,
                   'Solde périmé%', 'émission d''un solde périmé refusée (avenants signés depuis la génération)');
select throws_like($$select public.emettre_facture(pg_temp.id('solde'), 5575)$$,
                   'Solde périmé%', 'confirmer l''ancien montant ne suffit pas');
select is((public.actualiser_facture_solde(pg_temp.id('solde'))).total_ttc, 6250.00::numeric(14,2),
          'brouillon actualisé : 7 925 − 1 675 = 6 250');

-- Brouillon supprimé : la clôture voit le montant restant à facturer
delete from public.factures where id = pg_temp.id('solde');
select pg_temp.en('10000000-0000-4000-8000-000000000005');
insert into public.avis_clients (organization_id, dossier_id, note)
values ('a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000009', 4);
select throws_like($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000009', 'cloture')$$,
                   '%6250.00 USD restent à facturer%', 'clôture refusée tant qu''un montant contractuel reste à facturer');

select pg_temp.en('10000000-0000-4000-8000-000000000006');
delete from _ctx where cle = 'solde';
insert into _ctx select 'solde', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000a1', 'solde')::text;
select is((select total_ttc from public.factures where id = pg_temp.id('solde')), 6250.00::numeric(14,2),
          'nouveau brouillon de solde à 6 250');
select throws_like($$select public.emettre_facture(pg_temp.id('solde'), 6000)$$,
                   '%a changé depuis son affichage%', 'émission refusée si le montant confirmé diffère');
select lives_ok($$select public.emettre_facture(pg_temp.id('solde'), 6250)$$, 'solde émis au montant confirmé');
select public.normaliser_facture(pg_temp.id('solde'), 'FN-REF-02', 'DEF-REF-02');
insert into public.paiements (organization_id, facture_id, montant, mode, reference)
values ('a0000000-0000-4000-8000-000000000001', pg_temp.id('solde'), 6250, 'banque', 'VIR-REF-02');
select pg_temp.en('10000000-0000-4000-8000-000000000005');
select lives_ok($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000009', 'cloture')$$,
                'clôture : contrat entièrement facturé, normalisé, encaissé, avis saisi');

-- ---------------------------------------------------------------------------
-- Dossier 005 : acompte à 0 % refusé à l'envoi ; dossier couvert par une facture précédente
-- ---------------------------------------------------------------------------
select pg_temp.en('10000000-0000-4000-8000-000000000002');
insert into public.devis (id, organization_id, dossier_id, objet, acompte_pct)
values ('dd000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000005', 'Sans acompte', 0);
insert into public.devis_lignes (organization_id, devis_id, description, prix_unitaire)
values ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000000d1', 'Lot', 500);
select throws_like($$select public.envoyer_devis('dd000000-0000-4000-8000-0000000000d1')$$,
                   '%doit prévoir un acompte%', 'devis à 0 % d''acompte : envoi refusé');
delete from public.devis where id = 'dd000000-0000-4000-8000-0000000000d1';

reset role;
select set_config('atlas.changement_statut', 'on', true);
update public.dossiers set statut = 'receptionne_a_facturer', devis_reference_id = 'dd000000-0000-4000-8000-0000000000c1'
 where id = 'f0000000-0000-4000-8000-000000000005';
select set_config('atlas.changement_statut', 'off', true);
set local role authenticated;
select pg_temp.en('10000000-0000-4000-8000-000000000002');

insert into _ctx select 'solde_c', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000000c1', 'solde')::text;
select is((select total_ttc from public.factures where id = pg_temp.id('solde_c')), 1160.00::numeric(14,2),
          'solde du dossier 005 : 1 160');
insert into public.factures (id, organization_id, dossier_id, type, objet)
values ('ff000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000005', 'mensuelle', 'Facture couvrant le contrat');
insert into public.facture_lignes (organization_id, facture_id, description, prix_unitaire)
values ('a0000000-0000-4000-8000-000000000001', 'ff000000-0000-4000-8000-0000000000e1', 'Fournitures livrées', 1000);
select public.emettre_facture('ff000000-0000-4000-8000-0000000000e1');
select public.normaliser_facture('ff000000-0000-4000-8000-0000000000e1', 'FN-REF-03', 'DEF-REF-03');
select throws_like($$select public.emettre_facture(pg_temp.id('solde_c'))$$,
                   '%plus rien ne reste à facturer%', 'solde devenu nul : émission refusée');
select is(public.actualiser_facture_solde(pg_temp.id('solde_c')) is null, true,
          'actualisation d''un solde devenu nul : brouillon supprimé');
select is((select count(*)::int from public.factures
            where dossier_id = 'f0000000-0000-4000-8000-000000000005' and type = 'solde'), 0,
          'aucun solde restant sur le dossier couvert');
insert into public.paiements (organization_id, facture_id, montant, mode, reference)
values ('a0000000-0000-4000-8000-000000000001', 'ff000000-0000-4000-8000-0000000000e1', 1160, 'banque', 'VIR-REF-03');
insert into public.avis_clients (organization_id, dossier_id, note)
values ('a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000005', 5);
select lives_ok($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000005', 'cloture')$$,
                'clôture sans solde : contrat entièrement couvert par les factures précédentes');

reset role;
select * from finish();
rollback;
