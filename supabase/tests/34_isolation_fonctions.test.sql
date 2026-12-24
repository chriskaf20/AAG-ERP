begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(15);
select is((select count(*) from pg_proc p where p.pronamespace='public'::regnamespace and p.prosecdef
  and p.proowner='postgres'::regrole and (has_function_privilege('anon',p.oid,'execute')
  or has_function_privilege('authenticated',p.oid,'execute'))
  and not exists(select from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')),
  0::bigint,'Aucun traitement Atlas privilégié exposé à une session web');
select is((select count(*) from pg_proc p where p.pronamespace='atlas_regles'::regnamespace
  and not has_function_privilege('anon',p.oid,'execute') and has_function_privilege('authenticated',p.oid,'execute')),
  37::bigint,'Les règles internes restent exécutables par les politiques (dont photo_profil_visible)');
select is((select count(*) from pg_proc p join pg_proc impl on impl.proname=p.proname and impl.proargtypes=p.proargtypes
  where p.pronamespace='public'::regnamespace and impl.pronamespace='atlas_prive'::regnamespace
    and p.proname in ('actualiser_facture_solde','alertes_rh','change_dossier_status','client_modifiable','compte_desactive','compte_restreint','consigner_accord_f03','creer_facture_depuis_devis','creer_lien_pv','creer_lien_pv_reception','decider_f03','dossiers_f03','droits_dossier','emettre_avoir','emettre_facture','employe_peut_conduire','enregistrer_bon_commande','enregistrer_f03','enregistrer_point_avancement','enregistrer_sortie_employe','envoyer_devis','erreurs_recentes','etat_sauvegardes','forcer_reinitialisation','lever_reserve','marquer_facture_remise','mes_missions','mission_detail','mot_de_passe_change','normaliser_facture','nouvelle_version_devis','nouvelle_version_rapport','portail_comptes_gerant','portail_document_fichier','portail_documents','portail_dossiers','portail_lier_compte','portail_partager_document','preparer_modification_compte','rapport_indicateurs','receptionner_achat','refuser_devis','refuser_reception','regenerer_lien_devis','remplacer_bon_commande','signer_pv','signer_pv_reception','signer_rapport','soumettre_devis','stock_choisir_emplacement_defaut','stock_mouvement','telecharger_sauvegarde','transition_bon_commande','valider_devis','valider_rapport','valider_verification')
    and not p.prosecdef and impl.prosecdef and p.prosqlbody is not null
    and pg_get_function_arguments(p.oid)=pg_get_function_arguments(impl.oid)
    and pg_get_function_result(p.oid)=pg_get_function_result(impl.oid)
    and p.provolatile=impl.provolatile and not has_function_privilege('anon',p.oid,'execute')
    and has_function_privilege('authenticated',p.oid,'execute')
    and has_function_privilege('service_role',p.oid,'execute')=has_function_privilege('service_role',impl.oid,'execute')),
  56::bigint,'Les 56 interfaces conservent arguments, valeurs par défaut, résultats et droits');
select ok(not has_schema_privilege('authenticated','atlas_prive','usage') and not has_schema_privilege('anon','atlas_prive','usage'),
  'Accès direct aux implémentations fermé');
select ok(not has_schema_privilege('authenticated','atlas_regles','create') and not has_schema_privilege('anon','atlas_regles','usage'),
  'Aucune substitution de règle par une session web');
insert into public.devis(id,organization_id,dossier_id,objet)
values ('ff000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000001','Contrôle des droits');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select atlas_prive.droits_dossier(null)$$,'42501',null,'Accès privé refusé');
select is(public.droits_dossier('f0000000-0000-4000-8000-000000000001')->>'voir','false','SUP ne voit pas AFF');
select is(public.droits_dossier('f0000000-0000-4000-8000-000000000002')->>'devis_write','true','SUP peut préparer son devis');
select ok(not public.client_modifiable('ef120000-0000-4000-8000-000000000001'),'SUP ne modifie pas le client AFF');
select is((select count(*) from public.portail_comptes_gerant('a0000000-0000-4000-8000-000000000001')),0::bigint,'Pas de liste administrative');
select throws_ok($$select public.rapport_indicateurs('a0000000-0000-4000-8000-000000000001')$$,'42501',null,'Rapport interdit à Opérations');
select throws_ok($$select public.nouvelle_version_devis('ff000000-0000-4000-8000-000000000001')$$,'42501',null,'Version hors périmètre refusée');
select throws_ok($$select public.refuser_devis('ff000000-0000-4000-8000-000000000001','Test')$$,'42501',null,'Refus hors périmètre interdit');
select throws_ok($$select public.regenerer_lien_devis('ff000000-0000-4000-8000-000000000001')$$,'42501',null,'Lien hors périmètre interdit');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000016","role":"authenticated","aal":"aal2"}',true);
select ok(public.rapport_indicateurs('a0000000-0000-4000-8000-000000000001') is not null,'Rapport disponible pour l’administrateur');
select * from finish();
rollback;
