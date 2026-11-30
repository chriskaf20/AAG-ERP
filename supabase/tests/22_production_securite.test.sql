-- Passage en production : limitation des essais, journal des erreurs serveur (droits et lecture).
-- Gérant …02 ; agent terrain …08 (voir seed).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(17);

-- Droits d'exécution : réservés au serveur (service_role)
select ok(not has_function_privilege('anon', 'public.limiter_tentative(text, integer, integer)', 'execute'),
          'anon ne peut pas appeler limiter_tentative');
select ok(not has_function_privilege('authenticated', 'public.limiter_tentative(text, integer, integer)', 'execute'),
          'un utilisateur connecté ne peut pas appeler limiter_tentative');
select ok(not has_function_privilege('authenticated', 'public.journaliser_erreur(text, text, text, text, jsonb)', 'execute'),
          'un utilisateur connecté ne peut pas écrire dans le journal des erreurs');
select ok(has_function_privilege('service_role', 'public.journaliser_erreur(text, text, text, text, jsonb)', 'execute'),
          'le serveur journalise les erreurs');

-- Limitation : 3 essais sur la fenêtre, le quatrième est refusé ; une autre clé reste libre
select is(array[public.limiter_tentative('test:a', 3, 900), public.limiter_tentative('test:a', 3, 900),
                public.limiter_tentative('test:a', 3, 900)], array[true, true, true], 'trois essais acceptés');
select is(public.limiter_tentative('test:a', 3, 900), false, 'quatrième essai refusé');
select is(public.limiter_tentative('test:b', 3, 900), true, 'une autre clé n''est pas bloquée');
select public.effacer_tentatives('test:a');
select is(public.limiter_tentative('test:a', 3, 900), true, 'essais effacés après une connexion réussie');

-- Journal des erreurs : lecture par le gérant, refus pour un agent
select public.journaliser_erreur('Error: test', 'abc123', '/dossiers', 'GET', '{}');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000008","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from public.erreurs_recentes(10)$$, '42501', null, 'un agent ne lit pas les erreurs serveur');
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select message from public.erreurs_recentes(10) limit 1), 'Error: test', 'le gérant lit les erreurs récentes');
select throws_ok($$select * from atlas_prive.erreurs_serveur$$, '42501', null, 'table du journal inaccessible directement');
reset role;

-- Sauvegarde hors site : téléchargement réservé au gérant en 2FA, date enregistrée
select public.enregistrer_sauvegarde(date '2026-11-01', '2026-11-01/atlas-2026-11-01.json.gz', 1000);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000006","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select public.telecharger_sauvegarde(date '2026-11-01')$$, '42501', null, 'DAF : téléchargement refusé');
select is((select count(*) from public.etat_sauvegardes()), 0::bigint, 'DAF : état des sauvegardes non visible');
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.telecharger_sauvegarde(date '2026-11-01')$$, '42501', null, 'gérant aal1 : téléchargement refusé');
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
select ok((select jours_sans_telechargement > 8 from public.etat_sauvegardes()), 'archive jamais téléchargée depuis plus de 8 jours : alerte');
select is(public.telecharger_sauvegarde(date '2026-11-01'), '2026-11-01/atlas-2026-11-01.json.gz', 'gérant aal2 : chemin de l''archive');
select is((select jours_sans_telechargement from public.etat_sauvegardes()), 0, 'téléchargement enregistré : plus d''alerte');
reset role;

select * from finish();
rollback;
