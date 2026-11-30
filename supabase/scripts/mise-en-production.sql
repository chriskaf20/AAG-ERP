-- Passage en production — À EXÉCUTER UNE SEULE FOIS, après accord écrit du gérant.
--
-- Prérequis (sinon le script s'arrête sans rien modifier) :
--   1. Sauvegarde complète faite et vérifiée (docs/EXPLOITATION.md § Sauvegarde) ;
--   2. Fichiers Storage vidés (clients, dossiers, terrain, rh) : npx tsx supabase/scripts/vider-storage.mts --confirmer ;
--   3. Au moins un dirigeant réel (@atlasafricagroup.com) gérant ou super_admin, connexion et 2FA testées.
--
-- Effet : supprime toutes les données de démo et de test, les comptes @atlas-erp.test,
-- remet les compteurs à zéro (AAG, DEV, FAC, REC, AV, BC, CTR…).
-- Conserve : structure, organisation et paramètres, départements, matrice des rôles,
-- catalogue de services, articles et emplacements de stock, fournisseurs, comptes réels
-- (dont le compte propriétaire super_admin). Fin de la tolérance des adresses @atlas-erp.test.
--
-- Exécution : SQL Editor Supabase (rôle postgres), tout le fichier d'un bloc.

begin;

-- 1. Garde-fous ---------------------------------------------------------------
do $$
declare
  v_a_vider  text[] := array[
    'audit_log','avenants','avis_clients','avoirs','bon_commande_lignes','bons_commande','clients',
    'compteurs','contacts','contrats','def_transmissions','devis','devis_lignes','documents','dossier_affectations',
    'dossier_counters','dossier_status_history','dossiers','employe_documents','employes','employes_personnel','contrats_travail','f03_versions','facture_lignes','factures',
    'incidents','liens_signature','livrables','mission_agents','missions','notifications','paiements',
    'points_avancement','portail_comptes','portail_partages','pv_lancement','pv_reception',
    'pv_reception_lignes','rapport_photos','rapports_intervention','reception_achat_lignes',
    'receptions_achat','relances','reserves','signatures','stock_mouvements','stock_quantites',
    'verifications'];
  v_garder   text[] := array[
    'organizations','departments','profiles','user_roles','role_permissions','services',
    'stock_articles','stock_emplacements','fournisseurs'];
  v_inconnues text;
  v_fichiers  bigint;
begin
  -- Toute table publique doit être classée : une table ajoutée plus tard n'est jamais oubliée.
  select string_agg(tablename, ', ') into v_inconnues
    from pg_tables
   where schemaname = 'public'
     and tablename <> all (v_a_vider) and tablename <> all (v_garder);
  if v_inconnues is not null then
    raise exception 'Tables non classées (à ajouter au script) : %', v_inconnues;
  end if;

  if not exists (
    select 1
      from public.user_roles r
      join auth.users u on u.id = r.user_id
     where r.role in ('gerant', 'super_admin')
       and u.email ilike '%@atlasafricagroup.com'
       and u.email_confirmed_at is not null
       and (u.banned_until is null or u.banned_until < now())
  ) then
    raise exception 'Aucun dirigeant réel confirmé (gérant ou super_admin @atlasafricagroup.com) : testez sa connexion avant de lancer ce script.';
  end if;

  select count(*) into v_fichiers from storage.objects where bucket_id in ('clients', 'dossiers', 'terrain', 'rh');
  if v_fichiers > 0 then
    raise exception '% fichier(s) encore dans Storage : lancez d''abord vider-storage.mts --confirmer.', v_fichiers;
  end if;
end $$;

-- 2. Données métier (triggers d'immutabilité et d'audit neutralisés pour cette transaction) --------
set local session_replication_role = replica;

truncate table
  public.audit_log, public.avenants, public.avis_clients, public.avoirs, public.bon_commande_lignes,
  public.bons_commande, public.clients, public.compteurs, public.contacts, public.contrats,
  public.def_transmissions, public.devis, public.devis_lignes, public.documents, public.dossier_affectations, public.dossier_counters,
  public.dossier_status_history, public.dossiers, public.employe_documents, public.employes,
  public.employes_personnel, public.contrats_travail, public.f03_versions, public.facture_lignes,
  public.factures, public.incidents, public.liens_signature, public.livrables, public.mission_agents,
  public.missions, public.notifications, public.paiements, public.points_avancement,
  public.portail_comptes, public.portail_partages, public.pv_lancement, public.pv_reception,
  public.pv_reception_lignes, public.rapport_photos, public.rapports_intervention,
  public.reception_achat_lignes, public.receptions_achat, public.relances, public.reserves,
  public.signatures, public.stock_mouvements, public.stock_quantites, public.verifications
  restart identity;

-- Historique des tâches planifiées (exécutions de test)
delete from cron.job_run_details;

-- 3. Comptes de test (triggers rétablis : cascades et « set null » appliqués normalement) ---------
set local session_replication_role = origin;

delete from atlas_prive.invitations_utilisateurs where email ilike '%@atlas-erp.test';
delete from auth.users where email ilike '%@atlas-erp.test';

-- Fin de la tolérance @atlas-erp.test (domaine_test_tolere() devient faux)
update public.organizations
   set parametres = parametres || jsonb_build_object('mise_en_production', to_char(current_date, 'YYYY-MM-DD'));

-- Les suppressions de comptes ci-dessus ont été tracées : on repart d'un journal vide.
set local session_replication_role = replica;
truncate table public.audit_log restart identity;
set local session_replication_role = origin;

-- 4. Contrôle final -------------------------------------------------------------
do $$
declare
  v_reste text;
begin
  select string_agg(t, ', ') into v_reste from (
    select 'dossiers' t where exists (select 1 from public.dossiers)
    union all select 'clients' where exists (select 1 from public.clients)
    union all select 'factures' where exists (select 1 from public.factures)
    union all select 'compteurs' where exists (select 1 from public.compteurs)
    union all select 'comptes de test' where exists (select 1 from auth.users where email ilike '%@atlas-erp.test')
  ) s;
  if v_reste is not null then
    raise exception 'Nettoyage incomplet : %', v_reste;
  end if;
  raise notice 'Mise en production prête : % compte(s), % service(s) au catalogue.',
    (select count(*) from auth.users), (select count(*) from public.services);
end $$;

commit;
