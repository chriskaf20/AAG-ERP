-- Nature obligatoire des avoirs : geste commercial (non refacturé) ou correction (refacturée).
-- Dossier 009 : devis 6 250 HT / 7 250 TTC ; dossier 005 : devis 1 000 HT / 1 160 TTC ; acompte 30 %.
-- DAF …06 ; pilote du 009 …05 ; gérant …02.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(9);

create temp table _ctx (cle text primary key, val text);
grant all on _ctx to public;
create function pg_temp.en(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
create function pg_temp.id(p_cle text) returns uuid language sql as $$ select val::uuid from _ctx where cle = p_cle $$;

insert into public.devis (id, organization_id, dossier_id, objet, acompte_pct) values
  ('dd000000-0000-4000-8000-0000000002a1', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000009', 'Travaux', 30),
  ('dd000000-0000-4000-8000-0000000002c1', 'a0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000005', 'Fournitures', 30);
insert into public.devis_lignes (organization_id, devis_id, description, prix_unitaire) values
  ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000002a1', 'Travaux', 6250),
  ('a0000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-0000000002c1', 'Fournitures', 1000);
select set_config('atlas.finance_systeme', 'on', true);
update public.devis set statut = 'signe', signe_le = clock_timestamp()
 where id in ('dd000000-0000-4000-8000-0000000002a1', 'dd000000-0000-4000-8000-0000000002c1');
select set_config('atlas.finance_systeme', 'off', true);
select set_config('atlas.changement_statut', 'on', true);
update public.dossiers set statut = 'receptionne_a_facturer', devis_reference_id = 'dd000000-0000-4000-8000-0000000002a1'
 where id = 'f0000000-0000-4000-8000-000000000009';
update public.dossiers set statut = 'receptionne_a_facturer', devis_reference_id = 'dd000000-0000-4000-8000-0000000002c1'
 where id = 'f0000000-0000-4000-8000-000000000005';
select set_config('atlas.changement_statut', 'off', true);

set local role authenticated;
select pg_temp.en('10000000-0000-4000-8000-000000000006');

-- Acomptes émis et normalisés
insert into _ctx select 'acompte_a', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000002a1', 'acompte')::text;
insert into _ctx select 'acompte_c', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000002c1', 'acompte')::text;
select public.emettre_facture(pg_temp.id('acompte_a'));
select public.emettre_facture(pg_temp.id('acompte_c'));

select throws_ok($$select public.emettre_avoir(pg_temp.id('acompte_a'), 500, 'Sans nature', null)$$,
                 '23514', null, 'nature de l''avoir obligatoire');
select throws_ok($$select public.emettre_avoir(pg_temp.id('acompte_a'), 500, 'Ancien appel')$$,
                 '42883', null, 'l''ancienne signature sans nature n''existe plus');

-- 009 : correction de 500 sur l'acompte → refacturée dans le solde
select public.emettre_avoir(pg_temp.id('acompte_a'), 500, 'Erreur de base de calcul', 'correction');
-- 005 : geste commercial de 48 sur l'acompte → non refacturé
select public.emettre_avoir(pg_temp.id('acompte_c'), 48, 'Remise de fidélité', 'geste_commercial');
select is((select string_agg(nature::text, ',' order by montant_ttc) from public.avoirs
            where facture_id in (pg_temp.id('acompte_a'), pg_temp.id('acompte_c'))),
          'geste_commercial,correction', 'nature enregistrée sur chaque avoir');

select public.normaliser_facture(pg_temp.id('acompte_a'), 'FN-AV-01', 'DEF-AV-01');
select public.normaliser_facture(pg_temp.id('acompte_c'), 'FN-AV-02', 'DEF-AV-02');
insert into public.paiements (organization_id, facture_id, montant, mode, reference) values
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('acompte_a'), 1675, 'banque', 'VIR-AV-01'),
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('acompte_c'), 300, 'banque', 'VIR-AV-02');

insert into _ctx select 'solde_a', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000002a1', 'solde')::text;
insert into _ctx select 'solde_c', public.creer_facture_depuis_devis('dd000000-0000-4000-8000-0000000002c1', 'solde')::text;
select is((select total_ttc from public.factures where id = pg_temp.id('solde_a')), 5575.00::numeric(14,2),
          'acompte avec correction de 500 : 7 250 − (2 175 − 500) = 5 575');
select is((select total_ttc from public.factures where id = pg_temp.id('solde_c')), 812.00::numeric(14,2),
          'acompte avec geste de 48 : 1 160 − 348 = 812 (geste non refacturé)');

-- Soldes émis et normalisés
select public.emettre_facture(pg_temp.id('solde_a'), 5575);
select public.emettre_facture(pg_temp.id('solde_c'), 812);
select public.normaliser_facture(pg_temp.id('solde_a'), 'FN-AV-03', 'DEF-AV-03');
select public.normaliser_facture(pg_temp.id('solde_c'), 'FN-AV-04', 'DEF-AV-04');

-- 009 : geste de 100 sur le solde ; 005 : correction de 12 sur le solde
select public.emettre_avoir(pg_temp.id('solde_a'), 100, 'Retard de livraison', 'geste_commercial');
select public.emettre_avoir(pg_temp.id('solde_c'), 12, 'Ligne facturée en double', 'correction');
insert into public.paiements (organization_id, facture_id, montant, mode, reference) values
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('solde_a'), 5475, 'banque', 'VIR-AV-03'),
  ('a0000000-0000-4000-8000-000000000001', pg_temp.id('solde_c'), 800, 'banque', 'VIR-AV-04');
select is((select statut::text from public.factures where id = pg_temp.id('solde_a')), 'payee',
          'solde 009 payé (5 475 + geste de 100)');

select pg_temp.en('10000000-0000-4000-8000-000000000005');
insert into public.avis_clients (organization_id, dossier_id, note)
values ('a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000009', 5);
select lives_ok($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000009', 'cloture')$$,
                'geste commercial sur le solde : rien ne reste à facturer, clôture acceptée');

select pg_temp.en('10000000-0000-4000-8000-000000000002');
insert into public.avis_clients (organization_id, dossier_id, note)
values ('a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000005', 4);
select throws_like($$select public.change_dossier_status('f0000000-0000-4000-8000-000000000005', 'cloture')$$,
                   '%12.00 USD restent à facturer%',
                   'correction sur le solde : le montant corrigé reste à facturer, clôture refusée');
select is((select statut::text from public.dossiers where id = 'f0000000-0000-4000-8000-000000000005'),
          'receptionne_a_facturer', 'dossier 005 toujours à facturer');

reset role;
select * from finish();
rollback;
