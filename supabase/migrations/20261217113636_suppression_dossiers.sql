-- Le motif d’une suppression accompagne chaque ligne d’audit de la transaction.
CREATE OR REPLACE FUNCTION public.tg_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_old jsonb;
  v_new jsonb;
  v_changed text[];
  v_row jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_changed
    from jsonb_object_keys(v_new) k
    where k <> 'updated_at' and v_new -> k is distinct from v_old -> k;
    if v_changed is null then
      return new;
    end if;
  end if;

  v_row := coalesce(v_new, v_old);

  insert into public.audit_log
    (organization_id, table_name, record_id, action, old_data, new_data, changed_fields, motif, created_by)
  values (
    (v_row ->> 'organization_id')::uuid,
    tg_table_name,
    (v_row ->> 'id')::uuid,
    tg_op,
    v_old,
    v_new,
    v_changed,
    nullif(current_setting('atlas.audit_motif', true), ''),
    auth.uid()
  );

  return coalesce(new, old);
end;
$function$;

-- Une décision de vérification validée ou un devis validé ou envoyé, sans signature, disparaît
-- avec son dossier quand l’administrateur supprime le dossier entier. Sinon, rien ne change.
CREATE OR REPLACE FUNCTION public.tg_verifications_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if old.valide_le is not null
       and current_setting('atlas.suppression_dossier', true) is distinct from old.dossier_id::text then
      raise exception 'Une vérification validée ne peut pas être supprimée'
        using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.valide_le is not null then
    raise exception 'Vérification validée : document signé, non modifiable'
      using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from public.dossiers
                 where id = new.dossier_id and organization_id = new.organization_id) then
    raise exception 'Dossier invalide pour cette organisation' using errcode = 'check_violation';
  end if;

  if auth.uid() is not null and not exists (
    select 1 from public.dossiers where id = new.dossier_id and statut = 'en_verification') then
    raise exception 'La vérification n''est possible que pour un dossier « en vérification »'
      using errcode = 'check_violation';
  end if;

  -- La validation (signature) ne passe que par valider_verification()
  if new.valide_le is not null
     and coalesce(current_setting('atlas.validation_verification', true), '') <> 'on'
     and auth.uid() is not null then
    raise exception 'La validation se fait via valider_verification()'
      using errcode = 'insufficient_privilege';
  end if;

  -- Traçabilité du vérificateur
  if new.decision is not null and (tg_op = 'INSERT' or new.decision is distinct from old.decision) then
    new.verifie_par := coalesce(auth.uid(), new.verifie_par);
    new.verifie_le := case when auth.uid() is null then coalesce(new.verifie_le, now()) else now() end;
  elsif new.decision is null then
    new.verifie_par := null;
    new.verifie_le := null;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tg_devis_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_org public.organizations;
  v_prec public.devis;
  v_systeme boolean := coalesce(current_setting('atlas.finance_systeme', true), '') = 'on';
  v_modifie boolean := coalesce(current_setting('atlas.devis_lignes_modifiees', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.statut <> 'brouillon'
       and current_setting('atlas.suppression_dossier', true) is distinct from old.dossier_id::text then
      raise exception 'Seul un devis brouillon peut être supprimé' using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    select * into v_org from public.organizations where id = new.organization_id;
    if not exists (select 1 from public.dossiers d
                   where d.id = new.dossier_id and d.organization_id = new.organization_id) then
      raise exception 'Dossier invalide pour cette organisation' using errcode = 'check_violation';
    end if;
    if auth.uid() is not null then
      if not exists (select 1 from public.dossiers d where d.id = new.dossier_id
                     and d.statut in ('accepte', 'devis_envoye', 'en_lancement', 'en_cours', 'livre', 'reserves')) then
        raise exception 'Un devis ne peut être établi que pour un dossier accepté'
          using errcode = 'check_violation';
      end if;
      if not v_systeme then
        new.statut := 'brouillon';
        new.valide_par := null; new.valide_le := null;
        new.envoye_par := null; new.envoye_le := null;
        new.signe_le := null; new.signature_id := null;
      end if;
    end if;

    if new.version_precedente_id is null then
      new.numero := public.prochain_numero(new.organization_id, 'DEV', new.date_devis);
      new.version := 1;
    else
      select * into v_prec from public.devis where id = new.version_precedente_id;
      if v_prec.id is null or v_prec.dossier_id <> new.dossier_id then
        raise exception 'Version précédente invalide' using errcode = 'check_violation';
      end if;
      new.numero := v_prec.numero;
      new.version := (select max(version) + 1 from public.devis
                      where organization_id = new.organization_id and numero = v_prec.numero);
    end if;

    new.taxes := coalesce(new.taxes, v_org.parametres -> 'taxes', '[]'::jsonb);
    new.acompte_pct := coalesce(new.acompte_pct, (v_org.parametres ->> 'acompte_pct')::numeric, 0);
    new.validite_jours := coalesce((v_org.parametres ->> 'devis_validite_jours')::integer, new.validite_jours);
    new.conditions_paiement := coalesce(new.conditions_paiement, v_org.parametres ->> 'conditions_paiement');
    if new.devise = 'CDF' and new.taux_cdf = 1 then
      new.taux_cdf := coalesce((v_org.parametres ->> 'taux_cdf')::numeric, 1);
    end if;
    return public.devis_totaux(new);
  end if;

  -- UPDATE
  if new.numero is distinct from old.numero or new.version is distinct from old.version
     or new.dossier_id is distinct from old.dossier_id then
    raise exception 'Numéro, version et dossier d''un devis sont immuables' using errcode = 'check_violation';
  end if;

  if not v_systeme then
    if old.statut not in ('brouillon', 'valide') then
      raise exception 'Devis % : non modifiable (créez une nouvelle version)', old.statut
        using errcode = 'insufficient_privilege';
    end if;
    if new.statut is distinct from old.statut
       or new.valide_par is distinct from old.valide_par or new.valide_le is distinct from old.valide_le
       or new.envoye_le is distinct from old.envoye_le or new.signe_le is distinct from old.signe_le
       or new.signature_id is distinct from old.signature_id then
      raise exception 'Le statut du devis ne change que via les fonctions dédiées'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  new := public.devis_totaux(new);

  -- Toute modification de contenu annule la validation du gérant
  if not v_systeme and old.statut = 'valide' and (
       v_modifie
       or (to_jsonb(new) - array['updated_at', 'total_brut', 'total_remise', 'total_ht', 'total_taxes',
                                 'total_ttc', 'total_ttc_usd', 'depasse_seuil', 'date_validite'])
          is distinct from
          (to_jsonb(old) - array['updated_at', 'total_brut', 'total_remise', 'total_ht', 'total_taxes',
                                 'total_ttc', 'total_ttc_usd', 'depasse_seuil', 'date_validite'])
       or new.total_ttc <> old.total_ttc) then
    new.statut := 'brouillon';
    new.valide_par := null;
    new.valide_le := null;
  end if;
  return new;
end;
$function$;
-- Suppression d'un dossier par l'administrateur, avec motif et numéro retapé.
-- Refusée dès qu'il existe une pièce comptable (facture, avoir, paiement, bon de commande)
-- ou un document signé : dans ces cas, le dossier se classe sans suite.
-- Renvoie le numéro et le dossier de stockage, pour effacer ses fichiers.
create function atlas_prive.supprimer_dossier(p_dossier uuid, p_numero text, p_motif text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.dossiers;
  v_motif text := nullif(btrim(p_motif), '');
begin
  -- Le rôle super_admin n'est effectif qu'en double authentification : on le dit d'abord.
  if not atlas_regles.aal_suffisant() then
    raise exception 'Double authentification requise pour supprimer un dossier' using errcode = '42501',
      hint = 'Reconnectez-vous et saisissez le code de votre application d''authentification.';
  end if;
  select * into d from public.dossiers where id = p_dossier for update;
  if not found or auth.uid() is null or public.compte_restreint()
     or not atlas_regles.has_role(d.organization_id, array['super_admin']::public.app_role[]) then
    raise exception 'Suppression de dossier réservée à l''administrateur' using errcode = '42501';
  end if;
  if btrim(coalesce(p_numero, '')) is distinct from d.numero then
    raise exception 'Le numéro saisi ne correspond pas au dossier %', d.numero using errcode = '23514';
  end if;
  if v_motif is null or char_length(v_motif) < 5 then
    raise exception 'Motif de suppression obligatoire (5 caractères minimum)' using errcode = '23514';
  end if;
  if exists (select from public.factures where dossier_id = d.id)
     or exists (select from public.avoirs where dossier_id = d.id)
     or exists (select from public.paiements where dossier_id = d.id)
     or exists (select from public.bons_commande where dossier_id = d.id) then
    raise exception 'Le dossier % a des pièces comptables : il ne peut pas être supprimé. Classez-le sans suite.', d.numero
      using errcode = '23514';
  end if;
  if exists (select from public.signatures where dossier_id = d.id)
     or exists (select from public.documents where dossier_id = d.id and est_signe)
     or exists (select from public.contrats where dossier_id = d.id and statut <> 'brouillon') then
    raise exception 'Le dossier % contient un document signé : il ne peut pas être supprimé. Classez-le sans suite.', d.numero
      using errcode = '23514';
  end if;

  perform set_config('atlas.suppression_dossier', d.id::text, true);
  perform set_config('atlas.audit_motif', 'Suppression du dossier ' || d.numero || ' : ' || v_motif, true);
  delete from public.dossiers where id = d.id;
  perform set_config('atlas.suppression_dossier', '', true);
  perform set_config('atlas.audit_motif', '', true);

  return jsonb_build_object('numero', d.numero, 'dossier_stockage', d.organization_id::text || '/' || d.numero);
end;
$$;

create function public.supprimer_dossier(p_dossier uuid, p_numero text, p_motif text)
returns jsonb language sql security invoker set search_path = ''
begin atomic
  select atlas_prive.supprimer_dossier(p_dossier, p_numero, p_motif);
end;

revoke all on function public.supprimer_dossier(uuid, text, text),
  atlas_prive.supprimer_dossier(uuid, text, text) from public, anon, service_role;
grant execute on function public.supprimer_dossier(uuid, text, text),
  atlas_prive.supprimer_dossier(uuid, text, text) to authenticated;
