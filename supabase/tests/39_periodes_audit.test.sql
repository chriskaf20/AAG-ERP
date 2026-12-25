-- Bornes civiles sur une année future fixe, données isolées de la recette.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(5);
select set_config('atlas.finance_systeme','on',true);
insert into public.devis(id, organization_id, dossier_id, objet, statut, signe_le, devise, taux_cdf)
values
('dd390000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000003','Avant minuit','signe','2034-12-31 21:59:59+00','USD',1),
('dd390000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000003','Après minuit','signe','2034-12-31 22:00:00+00','CDF',2500),
('dd390000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000003','Jour suivant','signe','2035-01-01 22:00:00+00','USD',1);
insert into public.devis_lignes(organization_id,devis_id,description,quantite,prix_unitaire) values
('a0000000-0000-4000-8000-000000000001','dd390000-0000-4000-8000-000000000001','USD avant minuit',1,50),
('a0000000-0000-4000-8000-000000000001','dd390000-0000-4000-8000-000000000002','CDF après minuit',1,250000),
('a0000000-0000-4000-8000-000000000001','dd390000-0000-4000-8000-000000000003','USD jour suivant',1,75);
select set_config('atlas.finance_systeme','off',true);
select is((atlas_prive.montants_periode('a0000000-0000-4000-8000-000000000001','2034-12-01','2034-12-31')->>'signe_ht_usd')::numeric,50::numeric,'signé juste avant minuit à Lubumbashi : décembre');
select is((atlas_prive.montants_periode('a0000000-0000-4000-8000-000000000001','2035-01-01','2035-01-01')->>'signe_ht_usd')::numeric,100::numeric,'signature à minuit local : janvier, montant CDF converti');
select is((atlas_prive.montants_periode('a0000000-0000-4000-8000-000000000001','2035-01-02','2035-01-02')->>'signe_ht_usd')::numeric,75::numeric,'borne haute exclusive : jour suivant distinct');
select is((atlas_prive.montants_periode('a0000000-0000-4000-8000-000000000001','2035-01-01','2035-01-31')->>'signe_ht_usd')::numeric,175::numeric,'total mensuel de janvier');
select ok(not has_function_privilege('authenticated','atlas_prive.montants_periode(uuid,date,date)','execute'),'fonction agrégée interne non appelable par un utilisateur');
select * from finish();
rollback;
