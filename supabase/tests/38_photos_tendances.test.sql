-- Photos de profil (bucket avatars) et tendances du tableau de bord (nécessite seed.sql)
-- Responsable …04 et …05 : même organisation, sans reports.read. Gérant …02 : reports.read.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(19);

-- Une photo d'une personne étrangère à l'organisation, et un devis signé ce mois-ci
insert into storage.objects (bucket_id, name)
values ('avatars', '99999999-0000-4000-8000-000000000099/aaaaaaaa-0000-4000-8000-000000000001.jpg'),
       ('avatars', '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000001.jpg'),
       ('avatars', '10000000-0000-4000-8000-000000000004/aaaaaaaa-0000-4000-8000-000000000009.jpg'),
       ('avatars', '10000000-0000-4000-8000-000000000012/aaaaaaaa-0000-4000-8000-000000000001.jpg');
update public.profiles set photo = '10000000-0000-4000-8000-000000000012/aaaaaaaa-0000-4000-8000-000000000001.jpg'
 where id='10000000-0000-4000-8000-000000000012';
insert into public.services (id, organization_id, nom)
values ('5e380000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Service test tendances');
select set_config('atlas.finance_systeme', 'on', true);
insert into public.devis (id, organization_id, dossier_id, objet, statut, signe_le)
values ('dd380000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000003', 'Devis signé ce mois', 'signe', now());
insert into public.devis_lignes (organization_id, devis_id, service_id, description, quantite, prix_unitaire)
values ('a0000000-0000-4000-8000-000000000001', 'dd380000-0000-4000-8000-000000000001',
        '5e380000-0000-4000-8000-000000000001', 'Ligne', 2, 150);
select set_config('atlas.finance_systeme', 'off', true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);

select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('avatars', '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000003.jpg')$$,
  '42501', null, 'dépôt direct bloqué, même dans son propre dossier');
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('avatars', '10000000-0000-4000-8000-000000000005/bbbbbbbb-0000-4000-8000-000000000002.jpg')$$,
  '42501', null, 'pas de dépôt dans le dossier d''un collègue');
select lives_ok($$update public.profiles set photo = '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000001.jpg'
  where id = '10000000-0000-4000-8000-000000000004'$$, 'enregistrement du chemin de sa photo');
select throws_ok($$update public.profiles set photo = '10000000-0000-4000-8000-000000000005/bbbbbbbb-0000-4000-8000-000000000002.jpg'
  where id = '10000000-0000-4000-8000-000000000004'$$, '23514', null, 'chemin hors de son dossier refusé');
select throws_ok($$update public.profiles set photo = '10000000-0000-4000-8000-000000000004/photo.png'
  where id = '10000000-0000-4000-8000-000000000004'$$, '23514', null, 'nom de fichier libre refusé');
select is((select count(*) from public.profiles where id = '10000000-0000-4000-8000-000000000005' and photo is not null),
  0::bigint, 'pas de modification du profil d''un collègue');
select throws_ok($$select public.rapport_tendances('a0000000-0000-4000-8000-000000000001')$$,
  '42501', 'Rapports non autorisés', 'tendances réservées aux rapports');

-- Collègue de la même organisation : voit la photo, ne peut pas la retirer
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}', true);
select is((select count(*) from storage.objects where bucket_id = 'avatars'
  and name = '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000001.jpg'),
  1::bigint, 'photo visible d''un collègue');
select is((select count(*) from storage.objects where bucket_id = 'avatars' and name like '99999999-%'),
  0::bigint, 'photo d''une autre organisation invisible');
delete from storage.objects where bucket_id = 'avatars'
  and name = '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000001.jpg';

select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
select is((select count(*) from storage.objects where bucket_id = 'avatars'
  and name = '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000001.jpg'),
  1::bigint, 'un collègue ne retire pas la photo');

select is((select count(*) from storage.objects where bucket_id='avatars' and name like '%/aaaaaaaa-0000-4000-8000-000000000009.jpg'),
  0::bigint, 'un ancien fichier non référencé est invisible');
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal1"}', true);
select is((select count(*) from storage.objects where bucket_id='avatars' and name like '10000000-0000-4000-8000-000000000004/%'),
  0::bigint, 'un client du portail ne voit pas les avatars internes');
select is((select count(*) from storage.objects where bucket_id='avatars' and name like '10000000-0000-4000-8000-000000000012/%'),
  1::bigint, 'le titulaire client peut voir sa photo active');

-- Gérant : tendances
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is(jsonb_array_length(public.rapport_tendances('a0000000-0000-4000-8000-000000000001') -> 'mois'), 12,
  'douze mois de tendances');
select is(public.rapport_tendances('a0000000-0000-4000-8000-000000000001') -> 'mois' -> -1 ->> 'mois',
  to_char(now() at time zone 'Africa/Lubumbashi', 'YYYY-MM'), 'le dernier mois est le mois en cours');
select is((public.rapport_tendances('a0000000-0000-4000-8000-000000000001') -> 'mois' -> -1 ->> 'signe_ht_usd')::numeric,
  (public.rapport_tendances('a0000000-0000-4000-8000-000000000001') -> 'courant' ->> 'signe_ht_usd')::numeric,
  'le mois en cours et la période courante concordent');
select ok((public.rapport_tendances('a0000000-0000-4000-8000-000000000001') -> 'courant' ->> 'signe_ht_usd')::numeric >= 300,
  'le devis signé ce mois compte dans la période courante');
select is((select (s ->> 'ca_ht_usd')::numeric from jsonb_array_elements(
    public.rapport_tendances('a0000000-0000-4000-8000-000000000001') -> 'services') s
  where s ->> 'nom' = 'Service test tendances'), 300::numeric, 'service vendu : chiffre d''affaires des lignes');

-- Retrait direct de sa propre photo refusé (action serveur uniquement)
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
delete from storage.objects where bucket_id = 'avatars'
  and name = '10000000-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000001.jpg';
reset role;
select is((select count(*) from storage.objects where bucket_id = 'avatars' and name like '10000000-0000-4000-8000-000000000004/%'),
  2::bigint, 'le retrait direct est refusé ; action serveur requise');

select * from finish();
rollback;
