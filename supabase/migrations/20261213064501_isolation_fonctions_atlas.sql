-- Le schéma des règles n'est pas exposé par PostgREST. Les politiques restent
-- liées aux mêmes OID. Les traitements privilégiés de l'API vont dans atlas_prive,
-- sans USAGE direct depuis les sessions du navigateur.
create schema atlas_regles;
revoke all on schema atlas_regles from public, anon, authenticated, service_role;
grant usage on schema atlas_regles to authenticated, service_role;

do $migration$
declare
  regles constant text[] := array[
    'aal_suffisant', 'achat_autorise', 'can_edit_dossier',
    'can_see_client', 'can_see_dossier', 'can_write_clients',
    'contrat_dossier', 'devis_dossier', 'dossier_mission_membre',
    'dossier_perm', 'dossier_visible_interne', 'est_mon_employe',
    'facture_dossier', 'has_permission', 'has_role',
    'is_finance', 'is_internal', 'mes_permissions',
    'mission_gestion', 'mission_membre', 'mission_redaction',
    'mission_visible', 'peut_rediger_f03', 'peut_sur',
    'peut_valider_f03', 'portail_fichier_autorise', 'pv_reception_dossier',
    'rapport_redaction', 'rapport_visible', 'reserve_justificatif_depot',
    'storage_client_acces', 'storage_dossier_acces', 'storage_terrain_acces',
    'user_org_ids'
  ];
  api constant text[] := array[
    'actualiser_facture_solde', 'alertes_rh', 'change_dossier_status',
    'client_modifiable', 'compte_desactive', 'compte_restreint',
    'consigner_accord_f03', 'creer_facture_depuis_devis', 'creer_lien_pv',
    'creer_lien_pv_reception', 'decider_f03', 'dossiers_f03',
    'droits_dossier', 'emettre_avoir', 'emettre_facture',
    'employe_peut_conduire', 'enregistrer_bon_commande', 'enregistrer_f03',
    'enregistrer_point_avancement', 'enregistrer_sortie_employe', 'envoyer_devis',
    'erreurs_recentes', 'etat_sauvegardes', 'forcer_reinitialisation',
    'lever_reserve', 'marquer_facture_remise', 'mes_missions',
    'mission_detail', 'mot_de_passe_change', 'normaliser_facture',
    'nouvelle_version_devis', 'nouvelle_version_rapport', 'portail_comptes_gerant',
    'portail_document_fichier', 'portail_documents', 'portail_dossiers',
    'portail_lier_compte', 'portail_partager_document', 'preparer_modification_compte',
    'rapport_indicateurs', 'receptionner_achat', 'refuser_devis',
    'refuser_reception', 'regenerer_lien_devis', 'remplacer_bon_commande',
    'signer_pv', 'signer_pv_reception', 'signer_rapport',
    'soumettre_devis', 'stock_choisir_emplacement_defaut', 'stock_mouvement',
    'telecharger_sauvegarde', 'transition_bon_commande', 'valider_devis',
    'valider_rapport', 'valider_verification'
  ];
  dep record;
  f record;
  args text;
  appel text;
  expression text;
  traite integer := 0;
  motif text := '\mpublic\.(' || array_to_string(regles,'|') || ')\s*\(';
  ancien_chemin text := current_setting('search_path');
begin
  -- Ne pas élargir automatiquement les droits sur une nouvelle surcharge.
  perform set_config('search_path','pg_catalog',true);
  if has_schema_privilege('authenticated','atlas_prive','usage')
     or has_schema_privilege('anon','atlas_prive','usage') then
    raise exception 'Le schéma privé doit rester fermé';
  end if;
  if exists (
    select 1 from unnest(regles || api) as attendu(nom)
    where (select count(*) from pg_proc p
           where p.pronamespace='public'::regnamespace and p.proname=attendu.nom) <> 1
  ) then raise exception 'Signature manquante ou ambiguë'; end if;

  for f in
    select p.oid, p.proname, p.oid::regprocedure as signature
    from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=any(regles)
      and p.prosecdef and p.proowner='postgres'::regrole and not has_function_privilege('anon',p.oid,'execute')
  loop
    execute format('alter function %s set schema atlas_regles',f.signature);
    traite := traite+1;
  end loop;
  if traite<>cardinality(regles) then raise exception 'Règle inattendue'; end if;

  -- Seules les références qualifiées des fonctions Atlas sont réécrites.
  -- Les corps SQL précompilés et les politiques s'appuient déjà sur les OID.
  for dep in
    select p.oid, pg_get_functiondef(p.oid) as definition
    from pg_proc p
    where p.pronamespace in ('public'::regnamespace,'atlas_prive'::regnamespace,'atlas_regles'::regnamespace)
      and p.prokind='f' and p.proowner='postgres'::regrole and p.prosrc ~ motif
      and not exists (select from pg_depend d where d.classid='pg_proc'::regclass
                      and d.objid=p.oid and d.deptype='e')
  loop
    execute regexp_replace(dep.definition, motif, 'atlas_regles.\1(', 'g');
  end loop;

  -- Appels publics avec les droits de la session uniquement. Le corps SQL
  -- précompilé appelle une signature privée fixe, sans SQL dynamique à l'exécution.
  traite := 0;
  for f in
    select p.oid, p.proname, p.pronargs, p.proretset, p.provolatile,
      pg_get_function_arguments(p.oid) as declaration,
      pg_get_function_identity_arguments(p.oid) as identite,
      pg_get_function_result(p.oid) as resultat,
      has_function_privilege('service_role',p.oid,'execute') as serveur
    from pg_proc p
    where p.pronamespace='public'::regnamespace and p.proname=any(api)
      and p.prosecdef and p.proowner='postgres'::regrole and p.provolatile in ('s','v')
      and not p.proisstrict and p.proconfig @> array['search_path=""']
      and not has_function_privilege('anon',p.oid,'execute')
      and has_function_privilege('authenticated',p.oid,'execute')
  loop
    args := format('public.%I(%s)',f.proname,f.identite);
    execute format('alter function %s set schema atlas_prive',args);
    execute format('revoke execute on function atlas_prive.%I(%s) from public, anon',f.proname,f.identite);
    select coalesce(string_agg('$'||i,', ' order by i),'') into appel from generate_series(1,f.pronargs) as i;
    expression := format('atlas_prive.%I(%s)',f.proname,appel);
    if f.proretset then expression := '* from ' || expression; end if;
    execute format('create function public.%I(%s) returns %s language sql %s security invoker
                    set search_path = %L begin atomic select %s; end',
                   f.proname,f.declaration,f.resultat,
                   case f.provolatile when 's' then 'stable' else 'volatile' end,'',expression);
    execute format('revoke all on function %s from public, anon, authenticated, service_role',args);
    execute format('grant execute on function %s to authenticated',args);
    if f.serveur then execute format('grant execute on function %s to service_role',args); end if;
    traite := traite+1;
  end loop;
  if traite<>cardinality(api) then raise exception 'Fonction API inattendue'; end if;
  perform set_config('search_path',ancien_chemin,true);
end;
$migration$;
notify pgrst, 'reload schema';
