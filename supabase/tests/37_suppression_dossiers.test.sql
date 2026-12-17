-- Suppression d'un dossier par l'administrateur (nécessite seed.sql)
-- Dossier 009 : accepté, vérification validée. Super administrateur = …16, gérant = …02.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(17);

-- Dossier 009 : devis envoyé sans signature, devis de référence, document non signé
insert into public.devis (id, organization_id, dossier_id, objet, statut)
values ('dd370000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000009', 'Devis envoyé non signé', 'envoye');
select set_config('atlas.finance_systeme', 'on', true);
insert into public.devis_lignes (organization_id, devis_id, description, quantite, prix_unitaire)
values ('a0000000-0000-4000-8000-000000000001', 'dd370000-0000-4000-8000-000000000001', 'Ligne', 1, 100);
select set_config('atlas.changement_statut', 'on', true);
update public.dossiers set devis_reference_id = 'dd370000-0000-4000-8000-000000000001'
 where id = 'f0000000-0000-4000-8000-000000000009';
select set_config('atlas.changement_statut', 'off', true);
select set_config('atlas.finance_systeme', 'off', true);
insert into public.documents (organization_id, dossier_id, type, bucket, chemin, nom_fichier)
select 'a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000009', min(type), 'dossiers',
       'a0000000-0000-4000-8000-000000000001/AAG-2026-009/note.pdf', 'note.pdf'
  from (select unnest(enum_range(null::public.document_type)) as type) t;
-- Dossier 005 : document signé ; dossier 004 : facture
insert into public.documents (organization_id, dossier_id, type, bucket, chemin, nom_fichier, est_signe)
select 'a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000005', min(type), 'dossiers',
       'a0000000-0000-4000-8000-000000000001/AAG-2026-005/signe.pdf', 'signe.pdf', true
  from (select unnest(enum_range(null::public.document_type)) as type) t;
insert into public.factures (organization_id, dossier_id, type)
values ('a0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000004', 'mensuelle');
-- Dossier 003 : devis envoyé, pour vérifier que la garde ordinaire reste en place
insert into public.devis (id, organization_id, dossier_id, objet, statut)
values ('dd370000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000003', 'Devis envoyé témoin', 'envoye');

set local role authenticated;

-- Direction : refusé
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select public.supprimer_dossier('f0000000-0000-4000-8000-000000000009', 'AAG-2026-009', 'Doublon de saisie')$$,
  '42501', null, 'la Direction ne supprime pas de dossier');

-- Administrateur sans double authentification : refusé
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000016","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.supprimer_dossier('f0000000-0000-4000-8000-000000000009', 'AAG-2026-009', 'Doublon de saisie')$$,
  '42501', 'Double authentification requise pour supprimer un dossier', 'double authentification exigée');

select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000016","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select public.supprimer_dossier('f0000000-0000-4000-8000-000000000009', 'AAG-2026-001', 'Doublon de saisie')$$,
  '23514', 'Le numéro saisi ne correspond pas au dossier AAG-2026-009', 'le numéro retapé doit correspondre');
select throws_ok($$select public.supprimer_dossier('f0000000-0000-4000-8000-000000000009', 'AAG-2026-009', '  ')$$,
  '23514', 'Motif de suppression obligatoire (5 caractères minimum)', 'motif obligatoire');
select throws_like($$select public.supprimer_dossier('f0000000-0000-4000-8000-000000000004', 'AAG-2026-004', 'Doublon de saisie')$$,
  '%pièces comptables%', 'facture : suppression refusée');
select throws_like($$select public.supprimer_dossier('f0000000-0000-4000-8000-000000000005', 'AAG-2026-005', 'Doublon de saisie')$$,
  '%document signé%', 'document signé : suppression refusée');
select throws_like($$delete from public.devis where id = 'dd370000-0000-4000-8000-000000000002'$$,
  'Seul un devis brouillon%', 'hors suppression du dossier, un devis envoyé reste protégé');

select is(public.supprimer_dossier('f0000000-0000-4000-8000-000000000009', ' AAG-2026-009 ', 'Doublon de saisie'),
  jsonb_build_object('numero', 'AAG-2026-009', 'dossier_stockage', 'a0000000-0000-4000-8000-000000000001/AAG-2026-009'),
  'administrateur : dossier accepté avec devis envoyé supprimé');
select is(current_setting('atlas.suppression_dossier', true), '', 'le réglage de suppression est remis à zéro');

reset role;
select is((select count(*) from public.dossiers where id = 'f0000000-0000-4000-8000-000000000009'), 0::bigint, 'dossier effacé');
select is((select count(*) from public.devis where dossier_id = 'f0000000-0000-4000-8000-000000000009'), 0::bigint, 'devis effacés');
select is((select count(*) from public.verifications where dossier_id = 'f0000000-0000-4000-8000-000000000009'), 0::bigint, 'vérification effacée');
select is((select count(*) from public.documents where dossier_id = 'f0000000-0000-4000-8000-000000000009'), 0::bigint, 'documents effacés');
select is((select motif from public.audit_log where table_name = 'dossiers' and action = 'DELETE'
             and record_id = 'f0000000-0000-4000-8000-000000000009'),
  'Suppression du dossier AAG-2026-009 : Doublon de saisie', 'audit : motif de la suppression');
select is((select created_by from public.audit_log where table_name = 'dossiers' and action = 'DELETE'
             and record_id = 'f0000000-0000-4000-8000-000000000009'),
  '10000000-0000-4000-8000-000000000016'::uuid, 'audit : auteur de la suppression');
select ok((select bool_and(motif like 'Suppression du dossier AAG-2026-009%') from public.audit_log
            where action = 'DELETE' and old_data ->> 'dossier_id' = 'f0000000-0000-4000-8000-000000000009'),
  'audit : le motif accompagne les lignes supprimées en cascade');
select is((select count(*) from public.dossiers where id in ('f0000000-0000-4000-8000-000000000004',
            'f0000000-0000-4000-8000-000000000005')), 2::bigint, 'dossiers refusés intacts');

select * from finish();
rollback;
