-- Reprise des corrections de phase 3 faites après l'application des migrations 030 à 035
-- (ces migrations restent dans leur version appliquée sur la base principale).
-- Non repris : change_dossier_status (en_cours accepte une mission planifiée ou en cours)
-- et initialiser_permissions_phase3 (aucune permission de mission pour admin_systeme et associe).

CREATE OR REPLACE FUNCTION public.confirmer_envoi_point(p_point uuid, p_ok boolean, p_erreur text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.points_avancement;
begin
  select * into p from public.points_avancement where id = p_point for update;
  if not found then
    raise exception 'Point d''avancement introuvable' using errcode = 'no_data_found';
  end if;
  if p.email_statut <> 'en_attente' then
    raise exception 'Aucun envoi en attente pour ce point' using errcode = 'check_violation';
  end if;
  perform set_config('atlas.execution_systeme', 'on', true);
  update public.points_avancement
     set email_statut = case when p_ok then 'envoye' else 'echec' end,
         email_le = clock_timestamp(),
         email_erreur = case when p_ok then null else left(p_erreur, 500) end
   where id = p.id;
  perform set_config('atlas.execution_systeme', 'off', true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.creer_facture_depuis_devis(p_devis uuid, p_type facture_type)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.devis;
  v_id uuid;
begin
  select * into d from public.devis where id = p_devis;
  if not found or not (public.can_edit_dossier(d.dossier_id) or public.is_finance(d.organization_id)) then
    raise exception 'Action non autorisée' using errcode = 'insufficient_privilege';
  end if;
  if d.statut <> 'signe' then
    raise exception 'La facturation exige un devis signé' using errcode = 'check_violation';
  end if;
  if p_type = 'mensuelle' then
    raise exception 'Les factures mensuelles se créent manuellement' using errcode = 'check_violation';
  end if;
  if p_type = 'acompte' and coalesce(d.acompte_pct, 0) <= 0 then
    raise exception 'Aucun acompte prévu au devis' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.factures where type = p_type and statut <> 'annulee'
      and ((p_type = 'solde' and dossier_id = d.dossier_id) or (p_type <> 'solde' and devis_id = d.id))) then
    raise exception 'Une facture % existe déjà pour ce devis', p_type using errcode = 'check_violation';
  end if;

  if p_type = 'solde' then
    v_id := public.generer_facture_solde(d.dossier_id);
    if v_id is null then
      raise exception 'Aucun solde à facturer sur ce dossier' using errcode = 'check_violation';
    end if;
    return v_id;
  end if;

  insert into public.factures (organization_id, dossier_id, devis_id, type, objet, devise, taux_cdf, taxes)
  values (d.organization_id, d.dossier_id, d.id, p_type, 'Acompte — ' || coalesce(d.objet, d.numero),
          d.devise, d.taux_cdf, d.taxes)
  returning id into v_id;
  insert into public.facture_lignes (organization_id, facture_id, ordre, description, quantite, prix_unitaire)
  values (d.organization_id, v_id, 1,
          'Acompte de ' || trim(to_char(d.acompte_pct, 'FM990.##')) || ' % sur devis ' || d.numero || ' v' || d.version,
          1, round(d.total_ht * d.acompte_pct / 100, 2));
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.creer_lien_pv_reception(p_pv uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.pv_reception;
begin
  select * into p from public.pv_reception where id = p_pv for update;
  if not found or not public.dossier_perm(p.dossier_id, 'reception.write') then
    raise exception 'Action non autorisée' using errcode = 'insufficient_privilege';
  end if;
  perform public.pv_reception_verifier(p);
  if p.signature_client_id is not null then
    raise exception 'PV déjà signé par le client' using errcode = 'check_violation';
  end if;
  if p.signature_atlas_id is null then
    raise exception 'Le PV doit être signé par Atlas avant de créer le lien client' using errcode = 'check_violation';
  end if;
  return public.creer_lien_signature('pv_reception', p.id, p.dossier_id, p.organization_id, now() + interval '15 days');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.dossier_mission_membre(p_dossier uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.missions m
    join public.mission_agents a on a.mission_id = m.id
    where m.dossier_id = p_dossier and a.user_id = auth.uid()
      and m.statut <> 'annulee'
      and public.has_permission(m.organization_id, 'missions.report'));
$function$
;

CREATE OR REPLACE FUNCTION public.enregistrer_point_avancement(p_dossier uuid, p_texte text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.dossiers;
  o public.organizations;
  v_email text;
  v_client text;
  v_statut text;
  v_id uuid;
begin
  select * into d from public.dossiers where id = p_dossier;
  if not found or not public.dossier_perm(p_dossier, 'execution.write') then
    raise exception 'Action non autorisée' using errcode = 'insufficient_privilege';
  end if;
  if d.statut not in ('en_lancement', 'en_cours', 'livre', 'reserves') then
    raise exception 'Le point d''avancement concerne un dossier en exécution' using errcode = 'check_violation';
  end if;
  select * into o from public.organizations where id = d.organization_id;
  select coalesce(nullif(trim(ct.email), ''), nullif(trim(c.email), '')), c.raison_sociale
    into v_email, v_client
    from public.clients c left join public.contacts ct on ct.id = d.contact_id
    where c.id = d.client_id;

  v_statut := case
    when not coalesce((o.parametres ->> 'points_avancement_email_actifs')::boolean, false) then 'consigne'
    when v_email is null or v_email ~* '\.test$' then 'ignore'
    when coalesce(o.parametres ->> 'points_avancement_email_mode', 'simulation') = 'simulation' then 'simule'
    else 'en_attente'
  end;

  perform set_config('atlas.execution_systeme', 'on', true);
  insert into public.points_avancement (organization_id, dossier_id, texte, email_statut, email_destinataire, email_le)
  values (d.organization_id, d.id, trim(p_texte), v_statut,
          case when v_statut in ('simule', 'en_attente') then v_email end,
          case when v_statut = 'simule' then clock_timestamp() end)
  returning id into v_id;
  perform set_config('atlas.execution_systeme', 'off', true);

  return jsonb_build_object('id', v_id, 'email_statut', v_statut, 'destinataire', v_email,
                            'dossier', d.numero, 'client', v_client, 'organisation', o.nom);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.generer_facture_solde(p_dossier uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.devis;
  f public.factures;
  r record;
  v_total numeric;
  v_deja numeric;
  v_solde numeric;
  v_k numeric;
  v_correction_ht numeric;
  v_id uuid;
  v_ordre integer := 1;
begin
  perform 1 from public.dossiers where id = p_dossier for update;
  select * into d from public.devis
   where dossier_id = p_dossier and statut = 'signe'
   order by signe_le desc nulls last limit 1;
  if not found then return null; end if;
  if exists (select 1 from public.factures
              where dossier_id = p_dossier and type = 'solde' and statut not in ('brouillon', 'annulee')) then
    return null;
  end if;
  select id into v_id from public.factures
   where dossier_id = p_dossier and type = 'solde' and statut = 'brouillon'
   order by created_at, id limit 1 for update;

  v_total := d.total_ttc + coalesce((
    select sum(a.montant_delta) from public.avenants a
    join public.contrats c on c.id = a.contrat_id
    where c.dossier_id = p_dossier and a.statut = 'signe'), 0);
  v_deja := coalesce((
    select sum(total_ttc - montant_avoirs) from public.factures
     where dossier_id = p_dossier and statut not in ('brouillon', 'annulee')), 0);
  v_solde := round(v_total - v_deja, 2);
  if v_solde <= 0 then
    delete from public.factures where id = v_id;
    return null;
  end if;

  select 1 + coalesce(sum((t ->> 'taux')::numeric), 0) / 100 into v_k
    from jsonb_array_elements(d.taxes) t;

  perform set_config('atlas.finance_systeme', 'on', true);
  if v_id is null then
    insert into public.factures (organization_id, dossier_id, devis_id, type, objet, devise, taux_cdf, taxes)
    values (d.organization_id, d.dossier_id, d.id, 'solde', 'Solde — ' || coalesce(d.objet, d.numero),
            d.devise, d.taux_cdf, d.taxes)
    returning id into v_id;
  else
    delete from public.facture_lignes where facture_id = v_id;
    update public.factures set devis_id = d.id, devise = d.devise, taux_cdf = d.taux_cdf, taxes = d.taxes, arrondi = 0
     where id = v_id;
  end if;

  insert into public.facture_lignes (organization_id, facture_id, ordre, description, quantite, prix_unitaire)
  values (d.organization_id, v_id, 1, 'Montant total du devis ' || d.numero || ' v' || d.version, 1, d.total_ht);

  for r in select a.numero, a.objet, a.montant_delta from public.avenants a
            join public.contrats c on c.id = a.contrat_id
            where c.dossier_id = p_dossier and a.statut = 'signe' and a.montant_delta <> 0
            order by a.signe_le, a.numero loop
    v_ordre := v_ordre + 1;
    insert into public.facture_lignes (organization_id, facture_id, ordre, description, quantite, prix_unitaire)
    values (d.organization_id, v_id, v_ordre, 'Avenant ' || r.numero || ' — ' || r.objet, 1,
            round(r.montant_delta / v_k, 2));
  end loop;

  for r in select numero, total_ttc, montant_avoirs from public.factures
            where dossier_id = p_dossier and statut not in ('brouillon', 'annulee')
              and total_ttc - montant_avoirs <> 0
            order by numero loop
    v_ordre := v_ordre + 1;
    insert into public.facture_lignes (organization_id, facture_id, ordre, description, quantite, prix_unitaire)
    values (d.organization_id, v_id, v_ordre,
            'Déduction facture ' || r.numero || case when r.montant_avoirs > 0 then ' (nette d''avoirs)' else '' end,
            1,
            -round((r.total_ttc - r.montant_avoirs) / v_k, 2));
  end loop;

  -- Arrondi : le TTC de la facture doit être exactement le solde calculé
  select * into f from public.factures where id = v_id;
  if abs(v_solde - f.total_ttc) > 0.05 then
    v_correction_ht := round((v_solde - f.total_ttc) / v_k, 2);
    insert into public.facture_lignes (organization_id, facture_id, ordre, description, prix_unitaire)
    values (d.organization_id, v_id, v_ordre + 1, 'Ajustement d''arrondi des lignes', v_correction_ht);
    select * into f from public.factures where id = v_id;
  end if;
  if f.total_ttc <> v_solde then
    update public.factures set arrondi = v_solde - f.total_ttc where id = v_id;
  end if;
  perform set_config('atlas.finance_systeme', 'off', true);
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.lien_signature_info(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l public.liens_signature;
  v_raison text;
begin
  select * into l from public.liens_signature
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if not found then
    return jsonb_build_object('valide', false, 'raison', 'Lien invalide');
  end if;
  v_raison := case
    when l.utilise_le is not null then 'Ce document a déjà été signé'
    when l.revoque_le is not null then 'Ce lien a été remplacé par un lien plus récent'
    when l.expire_le < now() then 'Ce lien a expiré'
  end;
  if v_raison is null and l.objet_type = 'devis' and not exists (
    select 1 from public.devis where id = l.objet_id and statut = 'envoye') then
    v_raison := 'Ce devis n''est plus disponible à la signature';
  end if;
  if v_raison is null and l.objet_type = 'pv_reception' and not exists (
    select 1 from public.pv_reception p join public.dossiers d on d.id = p.dossier_id
     where p.id = l.objet_id and p.signature_client_id is null and p.signe_le is null
       and p.refuse_le is null and d.statut = 'livre') then
    v_raison := 'Ce procès-verbal n''est plus disponible à la signature';
  end if;
  return jsonb_build_object(
    'valide', v_raison is null, 'raison', v_raison,
    'objet_type', l.objet_type, 'objet_id', l.objet_id,
    'dossier_id', l.dossier_id, 'organization_id', l.organization_id
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.mes_missions(p_org uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'type', m.type, 'titre', m.titre, 'lieu', m.lieu, 'debut', m.debut, 'fin', m.fin,
    'statut', m.statut, 'dossier_id', d.id, 'dossier', d.numero, 'client', c.raison_sociale) order by m.debut), '[]'::jsonb)
  from public.missions m
  join public.mission_agents a on a.mission_id = m.id and a.user_id = auth.uid()
  join public.dossiers d on d.id = m.dossier_id
  left join public.clients c on c.id = d.client_id
  where m.organization_id = p_org and m.statut <> 'annulee'
    and public.has_permission(p_org, 'missions.read_assigned');
$function$
;

CREATE OR REPLACE FUNCTION public.mission_detail(p_mission uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'mission', to_jsonb(m),
    'dossier', jsonb_build_object('id', d.id, 'numero', d.numero, 'statut', d.statut, 'service', d.service,
                                  'voir', public.dossier_perm(d.id)),
    'client', jsonb_build_object('raison_sociale', c.raison_sociale, 'adresse', c.adresse,
                                 'ville', c.ville, 'telephone', c.telephone),
    'agents', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'nom', p.nom_complet) order by p.nom_complet)
      from public.mission_agents a join public.profiles p on p.id = a.user_id
      where a.mission_id = m.id), '[]'::jsonb),
    'rapports', coalesce((
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'redacteur', (select nom_complet from public.profiles where id = r.redige_par),
        'valideur', (select nom_complet from public.profiles where id = r.valide_par),
        'signature', (select jsonb_build_object('nom', s.nom_signataire, 'image', s.image_png, 'signe_le', s.signe_le)
                        from public.signatures s where s.id = r.signature_client_id),
        'photos', coalesce((
          select jsonb_agg(jsonb_build_object('id', ph.id, 'chemin', ph.chemin, 'legende', ph.legende,
                                              'largeur', ph.largeur, 'hauteur', ph.hauteur) order by ph.created_at, ph.id)
          from public.rapport_photos ph where ph.rapport_id = r.id), '[]'::jsonb)) order by r.version desc)
      from public.rapports_intervention r where r.mission_id = m.id), '[]'::jsonb),
    'peut_rediger', public.mission_redaction(m.id),
    'peut_gerer', public.mission_gestion(m.id),
    'peut_valider', coalesce(d.responsable_id = auth.uid() and public.has_permission(d.organization_id, 'missions.report'), false)
  )
  from public.missions m
  join public.dossiers d on d.id = m.dossier_id
  left join public.clients c on c.id = d.client_id
  where m.id = p_mission and public.mission_visible(m.id);
$function$
;

CREATE OR REPLACE FUNCTION public.mission_membre(p_mission uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.mission_agents a
    where a.mission_id = p_mission and a.user_id = auth.uid()
      and public.has_permission(a.organization_id, 'missions.read_assigned'));
$function$
;

CREATE OR REPLACE FUNCTION public.pv_reception_verifier(p pv_reception)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform 1 from public.dossiers where id = p.dossier_id and statut = 'livre' for update;
  if not found then
    raise exception 'La signature du PV exige un dossier livré' using errcode = 'check_violation';
  end if;
  if p.signe_le is not null or p.refuse_le is not null then
    raise exception 'PV de réception déjà signé ou refusé' using errcode = 'check_violation';
  end if;
  if p.decision is null then
    raise exception 'Décision de réception à renseigner' using errcode = 'check_violation';
  end if;
  if p.decision = 'refus' then
    raise exception 'Un refus ne se signe pas : enregistrez le refus motivé' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.pv_reception_lignes where pv_id = p.id) then
    raise exception 'Le PV doit comporter au moins une ligne' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.pv_reception_lignes where pv_id = p.id and resultat is null) then
    raise exception 'Tous les points du PV doivent être renseignés' using errcode = 'check_violation';
  end if;
  if p.type = 'F06' and p.satisfaction is null then
    raise exception 'Satisfaction du client (1 à 5) à renseigner' using errcode = 'check_violation';
  end if;
  if p.decision = 'sans_reserve' then
    if exists (select 1 from public.pv_reception_lignes
                where pv_id = p.id and resultat in ('non_conforme', 'non_realise')) then
      raise exception 'Réception sans réserve impossible : un point est non conforme ou non réalisé'
        using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.reserves where pv_id = p.id) then
      raise exception 'Réception sans réserve : supprimez les réserves ou changez la décision'
        using errcode = 'check_violation';
    end if;
  else
    if p.date_limite_reserves is null or p.date_limite_reserves < p.date_reception then
      raise exception 'Date limite de levée des réserves à renseigner' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.reserves where pv_id = p.id) then
      raise exception 'Réception avec réserves : décrivez au moins une réserve' using errcode = 'check_violation';
    end if;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.receptions_tacites()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_nb integer := 0;
begin
  for r in
    select ds.id, coalesce((o.parametres ->> 'reception_tacite_jours')::integer, 7) as jours
    from public.dossiers ds
    join public.organizations o on o.id = ds.organization_id
    where ds.statut = 'livre'
      and ds.statut_change_le <= now() - make_interval(days => coalesce((o.parametres ->> 'reception_tacite_jours')::integer, 7))
      and exists (select 1 from public.contrats c
                   where c.dossier_id = ds.id and c.statut = 'signe' and c.reception_tacite)
      and not exists (select 1 from public.pv_reception p
                       where p.dossier_id = ds.id
                         and ((p.signe_le is null and p.refuse_le is null and p.signature_client_id is not null)
                           or p.signe_le > ds.statut_change_le
                           or p.refuse_le > ds.statut_change_le))
    for update of ds skip locked
  loop
    perform public.dossier_appliquer_statut(
      r.id, 'receptionne_a_facturer',
      'Réception tacite : sans réponse du client ' || r.jours || ' jours après la livraison (clause du contrat)',
      null, true);
    v_nb := v_nb + 1;
  end loop;
  return v_nb;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.signer_par_lien(p_token text, p_nom text, p_image text, p_ip inet, p_user_agent text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l public.liens_signature;
  v_sig uuid;
  v_info jsonb := public.lien_signature_info(p_token);
  v_pv public.pv_lancement;
  v_pvr public.pv_reception;
begin
  if not (v_info ->> 'valide')::boolean then
    raise exception '%', v_info ->> 'raison' using errcode = 'check_violation';
  end if;
  if v_info ->> 'objet_type' = 'pv_reception' then
    select * into v_pvr from public.pv_reception where id = (v_info ->> 'objet_id')::uuid for update;
    perform public.pv_reception_verifier(v_pvr);
  end if;
  select * into l from public.liens_signature
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if l.revoque_le is not null or l.expire_le < now() then
    raise exception 'Lien de signature indisponible' using errcode = 'check_violation';
  end if;
  if l.utilise_le is not null then
    raise exception 'Ce document a déjà été signé' using errcode = 'check_violation';
  end if;

  insert into public.signatures (organization_id, dossier_id, objet_type, objet_id, partie,
                                 nom_signataire, image_png, ip, user_agent, lien_id)
  values (l.organization_id, l.dossier_id, l.objet_type, l.objet_id, 'client',
          trim(p_nom), p_image, p_ip, left(p_user_agent, 500), l.id)
  returning id into v_sig;

  if l.objet_type = 'devis' then
    perform set_config('atlas.finance_systeme', 'on', true);
    update public.devis set statut = 'signe', signe_le = clock_timestamp(), signature_id = v_sig
     where id = l.objet_id;
    perform set_config('atlas.finance_systeme', 'off', true);
  elsif l.objet_type = 'pv_lancement' then
    select * into v_pv from public.pv_lancement where id = l.objet_id for update;
    if v_pv.signature_client_id is not null then
      raise exception 'PV déjà signé par le client' using errcode = 'check_violation';
    end if;
    perform set_config('atlas.finance_systeme', 'on', true);
    update public.pv_lancement
       set signature_client_id = v_sig,
           signe_le = case when signature_atlas_id is not null then clock_timestamp() end
     where id = l.objet_id;
    perform set_config('atlas.finance_systeme', 'off', true);
  elsif l.objet_type = 'pv_reception' then
    if v_pvr.signature_client_id is not null then
      raise exception 'PV déjà signé par le client' using errcode = 'check_violation';
    end if;
    perform set_config('atlas.execution_systeme', 'on', true);
    update public.pv_reception
       set signature_client_id = v_sig,
           signe_le = case when signature_atlas_id is not null then clock_timestamp() end
     where id = l.objet_id;
    perform set_config('atlas.execution_systeme', 'off', true);
  else
    raise exception 'Type de document non signable par lien' using errcode = 'check_violation';
  end if;

  update public.liens_signature set utilise_le = now() where id = l.id;
  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (l.organization_id, l.objet_type::text, l.objet_id, 'VALIDATION',
          jsonb_build_object('signature_client', v_sig, 'nom', trim(p_nom), 'ip', p_ip::text), null);
  return jsonb_build_object('objet_type', l.objet_type, 'objet_id', l.objet_id,
                            'dossier_id', l.dossier_id, 'signature_id', v_sig);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.signer_rapport(p_rapport uuid, p_nom text, p_image text)
 RETURNS rapports_intervention
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.rapports_intervention;
  m public.missions;
  v_sig uuid;
begin
  select * into r from public.rapports_intervention where id = p_rapport for update;
  if not found or not public.mission_redaction(r.mission_id) then
    raise exception 'Action non autorisée' using errcode = 'insufficient_privilege';
  end if;
  select * into m from public.missions where id = r.mission_id for update;
  if m.type <> 'terrain' then
    raise exception 'Mission interne : le rapport se valide, il ne se signe pas' using errcode = 'check_violation';
  end if;
  if m.statut = 'annulee' or not exists (
    select 1 from public.mission_agents a
    join public.user_roles ur on ur.user_id = a.user_id and ur.organization_id = m.organization_id
    where a.mission_id = m.id and ur.role = 'agent_terrain'
  ) then
    raise exception 'Signature impossible : mission annulée ou aucun agent de terrain affecté' using errcode = 'check_violation';
  end if;
  if r.signe_le is not null then
    raise exception 'Rapport déjà signé' using errcode = 'check_violation';
  end if;

  insert into public.signatures (organization_id, dossier_id, objet_type, objet_id, partie,
                                 nom_signataire, image_png, user_id)
  values (r.organization_id, r.dossier_id, 'rapport_intervention', r.id, 'client', trim(p_nom), p_image, auth.uid())
  returning id into v_sig;

  perform set_config('atlas.execution_systeme', 'on', true);
  update public.rapports_intervention
     set signature_client_id = v_sig, signe_le = clock_timestamp()
   where id = r.id returning * into r;
  update public.missions set statut = 'terminee' where id = m.id;
  perform set_config('atlas.execution_systeme', 'off', true);

  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (r.organization_id, 'rapports_intervention', r.id, 'VALIDATION',
          jsonb_build_object('signature_client', v_sig, 'nom', trim(p_nom), 'mission', m.id), auth.uid());
  return r;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tg_mission_agents_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.missions;
begin
  select * into m from public.missions where id = coalesce(new.mission_id, old.mission_id);
  if tg_op = 'DELETE' then
    if m.statut = 'terminee' then
      raise exception 'Mission terminée : affectations non modifiables' using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Affectation non modifiable (retirez puis ajoutez)' using errcode = 'check_violation';
  end if;
  if m.id is null or m.organization_id <> new.organization_id then
    raise exception 'Mission invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  if m.statut not in ('planifiee', 'en_cours') then
    raise exception 'Mission % : affectation impossible', m.statut using errcode = 'check_violation';
  end if;
  if m.type = 'terrain' and not exists (
    select 1 from public.user_roles
     where user_id = new.user_id and organization_id = m.organization_id and role = 'agent_terrain') then
    raise exception 'Mission terrain : seule une personne ayant le rôle agent de terrain peut être affectée'
      using errcode = 'check_violation';
  end if;
  if m.type = 'interne' and not exists (
    select 1 from public.user_roles ur
     where ur.user_id = new.user_id and ur.organization_id = m.organization_id
       and ur.role <> 'client') then
    raise exception 'Mission interne : la personne doit être un membre interne de l''organisation'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tg_pv_reception_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_systeme boolean := coalesce(current_setting('atlas.execution_systeme', true), '') = 'on';
  v_statut public.dossier_statut;
begin
  if tg_op = 'DELETE' then
    if (old.signature_atlas_id is not null or old.signature_client_id is not null or old.refuse_le is not null)
       and exists (select 1 from public.dossiers where id = old.dossier_id) then
      raise exception 'PV de réception signé ou refusé : suppression interdite' using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    select statut into v_statut from public.dossiers
     where id = new.dossier_id and organization_id = new.organization_id for update;
    if not found then
      raise exception 'Dossier invalide pour cette organisation' using errcode = 'check_violation';
    end if;
    if v_statut <> 'livre' then
      raise exception 'Le PV de réception s''établit sur un dossier livré' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.pv_reception where dossier_id = new.dossier_id and refuse_le is null) then
      raise exception 'Un PV existe déjà pour la réception de ce dossier' using errcode = 'unique_violation';
    end if;
    new.version := coalesce((select max(version) from public.pv_reception where dossier_id = new.dossier_id), 0) + 1;
    new.signature_atlas_id := null; new.signature_client_id := null;
    new.signe_le := null; new.refuse_le := null;
    return new;
  end if;

  if old.signe_le is not null or old.refuse_le is not null then
    raise exception 'PV de réception signé ou refusé : non modifiable (établissez un nouveau PV)'
      using errcode = 'insufficient_privilege';
  end if;
  if new.dossier_id is distinct from old.dossier_id or new.type is distinct from old.type
     or new.version is distinct from old.version then
    raise exception 'Dossier, type et version d''un PV immuables' using errcode = 'check_violation';
  end if;
  if v_systeme then return new; end if;

  if new.signature_atlas_id is distinct from old.signature_atlas_id
     or new.signature_client_id is distinct from old.signature_client_id
     or new.signe_le is distinct from old.signe_le
     or new.refuse_le is distinct from old.refuse_le then
    raise exception 'Signature et refus passent par les fonctions dédiées' using errcode = 'insufficient_privilege';
  end if;
  if old.signature_atlas_id is not null or old.signature_client_id is not null then
    raise exception 'PV déjà signé par une partie : contenu non modifiable' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tg_pv_reception_lignes_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_systeme boolean := coalesce(current_setting('atlas.execution_systeme', true), '') = 'on';
  p public.pv_reception;
begin
  if tg_op = 'UPDATE' and new.pv_id is distinct from old.pv_id then
    raise exception 'PV de réception immuable' using errcode = 'check_violation';
  end if;
  select * into p from public.pv_reception where id = coalesce(new.pv_id, old.pv_id) for update;
  if p.id is null then
    return coalesce(new, old);  -- suppression en cascade
  end if;
  if public.pv_reception_fige(p.id) then
    raise exception 'PV signé ou refusé : lignes non modifiables' using errcode = 'insufficient_privilege';
  end if;
  if tg_op <> 'DELETE' and p.organization_id <> new.organization_id then
    raise exception 'PV invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  if p.type = 'F05' and not v_systeme then
    if tg_op <> 'UPDATE' then
      raise exception 'F-05 : les 9 points sont fixes (cochez « non applicable » au besoin)'
        using errcode = 'check_violation';
    end if;
    if new.code is distinct from old.code or new.libelle is distinct from old.libelle
       or new.ordre is distinct from old.ordre or new.pv_id is distinct from old.pv_id then
      raise exception 'F-05 : seuls le résultat et l''observation se modifient' using errcode = 'check_violation';
    end if;
  end if;
  if tg_op <> 'DELETE' and new.resultat is not null
     and ((p.type = 'F05' and new.resultat not in ('conforme', 'non_conforme', 'non_applicable'))
       or (p.type = 'F06' and new.resultat not in ('realise', 'non_realise'))) then
    raise exception 'Résultat invalide pour un PV %', p.type using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tg_rapport_photos_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.rapports_intervention;
begin
  if tg_op = 'UPDATE' and (new.rapport_id is distinct from old.rapport_id or new.chemin is distinct from old.chemin) then
    raise exception 'Rapport et fichier d''une photo immuables' using errcode = 'check_violation';
  end if;
  select * into r from public.rapports_intervention where id = coalesce(new.rapport_id, old.rapport_id) for update;
  if r.id is null or not exists (select 1 from public.dossiers where id = r.dossier_id) then
    return coalesce(new, old);  -- suppression en cascade
  end if;
  if r.signe_le is not null or r.valide_le is not null then
    raise exception 'Rapport signé ou validé : photos non modifiables' using errcode = 'insufficient_privilege';
  end if;
  if tg_op <> 'DELETE' and r.organization_id <> new.organization_id then
    raise exception 'Rapport invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tg_rapports_intervention_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_systeme boolean := coalesce(current_setting('atlas.execution_systeme', true), '') = 'on';
  m public.missions;
begin
  if tg_op = 'DELETE' then
    if (old.signe_le is not null or old.valide_le is not null)
       and exists (select 1 from public.dossiers where id = old.dossier_id) then
      raise exception 'Rapport signé ou validé : suppression interdite' using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    select * into m from public.missions where id = new.mission_id;
    if m.id is null or m.organization_id <> new.organization_id then
      raise exception 'Mission invalide pour cette organisation' using errcode = 'check_violation';
    end if;
    if m.statut = 'annulee' then
      raise exception 'Mission annulée : rapport impossible' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.dossiers where id = m.dossier_id and statut in ('en_cours', 'reserves')) then
      raise exception 'Le dossier doit être en cours ou avec réserves pour rédiger le rapport' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.mission_agents where mission_id = m.id) then
      raise exception 'Affectez au moins une personne avant de rédiger le rapport' using errcode = 'check_violation';
    end if;
    if not v_systeme and exists (select 1 from public.rapports_intervention where mission_id = m.id) then
      raise exception 'Un rapport existe déjà pour cette mission (établissez une nouvelle version)'
        using errcode = 'check_violation';
    end if;
    new.dossier_id := m.dossier_id;
    new.version := coalesce((select max(version) from public.rapports_intervention where mission_id = m.id), 0) + 1;
    new.redige_par := coalesce(auth.uid(), new.redige_par);
    new.signature_client_id := null; new.signe_le := null;
    new.valide_par := null; new.valide_le := null;
    if m.statut = 'planifiee' then
      perform set_config('atlas.execution_systeme', 'on', true);
      update public.missions set statut = 'en_cours' where id = m.id;
      perform set_config('atlas.execution_systeme', case when v_systeme then 'on' else 'off' end, true);
    end if;
    return new;
  end if;

  if old.signe_le is not null or old.valide_le is not null then
    raise exception 'Rapport signé ou validé : non modifiable (établissez une nouvelle version)'
      using errcode = 'insufficient_privilege';
  end if;
  if new.mission_id is distinct from old.mission_id or new.dossier_id is distinct from old.dossier_id
     or new.version is distinct from old.version or new.remplace_id is distinct from old.remplace_id then
    raise exception 'Mission et version d''un rapport immuables' using errcode = 'check_violation';
  end if;
  if not v_systeme and (new.signature_client_id is distinct from old.signature_client_id
       or new.signe_le is distinct from old.signe_le
       or new.valide_par is distinct from old.valide_par
       or new.valide_le is distinct from old.valide_le) then
    raise exception 'Signature et validation passent par les fonctions dédiées'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tg_reserves_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_systeme boolean := coalesce(current_setting('atlas.execution_systeme', true), '') = 'on';
  p public.pv_reception;
begin
  if tg_op = 'UPDATE' and new.pv_id is distinct from old.pv_id then
    raise exception 'PV de réception immuable' using errcode = 'check_violation';
  end if;
  select * into p from public.pv_reception where id = coalesce(new.pv_id, old.pv_id) for update;
  if p.id is null then
    return coalesce(new, old);  -- suppression en cascade
  end if;
  if tg_op = 'UPDATE' and v_systeme then
    return new;  -- levée par lever_reserve()
  end if;
  if public.pv_reception_fige(p.id) then
    raise exception 'PV signé ou refusé : réserves non modifiables (levez-les une à une)'
      using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if p.organization_id <> new.organization_id then
    raise exception 'PV invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  new.dossier_id := p.dossier_id;
  new.date_limite := coalesce(new.date_limite, p.date_limite_reserves);
  new.statut := 'ouverte'; new.levee_le := null; new.levee_par := null; new.commentaire_levee := null;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.valider_rapport(p_rapport uuid)
 RETURNS rapports_intervention
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.rapports_intervention;
  m public.missions;
begin
  select * into r from public.rapports_intervention where id = p_rapport for update;
  if not found or not exists (
    select 1 from public.dossiers d where d.id = r.dossier_id and d.responsable_id = auth.uid()
      and public.has_permission(d.organization_id, 'missions.report')
  ) then
    raise exception 'Validation réservée au responsable du dossier' using errcode = 'insufficient_privilege';
  end if;
  select * into m from public.missions where id = r.mission_id for update;
  if m.type <> 'interne' then
    raise exception 'Mission terrain : le rapport doit être signé par le client' using errcode = 'check_violation';
  end if;
  if m.statut = 'annulee' or not exists (select 1 from public.mission_agents where mission_id = m.id) then
    raise exception 'Validation impossible : mission annulée ou sans affectation' using errcode = 'check_violation';
  end if;
  if r.valide_le is not null then
    raise exception 'Rapport déjà validé' using errcode = 'check_violation';
  end if;

  perform set_config('atlas.execution_systeme', 'on', true);
  update public.rapports_intervention
     set valide_par = auth.uid(), valide_le = clock_timestamp()
   where id = r.id returning * into r;
  update public.missions set statut = 'terminee' where id = m.id;
  perform set_config('atlas.execution_systeme', 'off', true);

  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (r.organization_id, 'rapports_intervention', r.id, 'VALIDATION',
          jsonb_build_object('valide_par', auth.uid(), 'mission', m.id), auth.uid());
  return r;
end;
$function$
;

-- Incidents : signalement et lecture limités aux missions de la personne affectée
drop policy incidents_insert on public.incidents;
create policy incidents_insert on public.incidents for insert to authenticated
  with check (public.dossier_perm(dossier_id, 'execution.write')
              or (public.mission_membre(mission_id) and public.dossier_mission_membre(dossier_id)));
drop policy incidents_select on public.incidents;
create policy incidents_select on public.incidents for select to authenticated
  using (public.dossier_visible_interne(dossier_id) or public.mission_membre(mission_id));

-- Photos de terrain non rattachées à un rapport : suppression par le rédacteur
create policy "terrain_nettoyage" on storage.objects for delete to authenticated
  using (bucket_id = 'terrain' and public.storage_terrain_acces(name, true)
         and not exists (select 1 from public.rapport_photos p where p.chemin = objects.name));

create trigger audit after insert or update or delete on public.pv_reception_lignes
  for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.rapport_photos
  for each row execute function public.tg_audit();

-- Confirmation d'envoi e-mail : serveur uniquement ; état figé : appel interne uniquement
revoke execute on function public.confirmer_envoi_point(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.confirmer_envoi_point(uuid, boolean, text) to service_role;
revoke execute on function public.pv_reception_fige(uuid) from public, anon, authenticated;
