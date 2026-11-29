-- Corrections de facturation et de clôture (revue e26a553) :
--  · devis de référence unique pour le lancement, l'acompte, le F-04 et le solde ;
--  · acompte obligatoire (> 0 %) à l'envoi d'un devis ;
--  · un seul acompte actif par devis et un seul solde actif par dossier, création manuelle
--    réservée à factures.write ;
--  · solde recalculé sous verrou à l'émission, avec confirmation du montant affiché ;
--  · clôture refusée tant qu'un montant contractuel reste à facturer.

-- ---------------------------------------------------------------------------
-- Devis de référence du dossier (fixé au lancement)
-- ---------------------------------------------------------------------------
alter table public.dossiers
  add column devis_reference_id uuid references public.devis (id) on delete restrict;
create index dossiers_devis_reference_fk_idx on public.dossiers (devis_reference_id);

create or replace function public.tg_dossiers_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.numero is distinct from old.numero or new.annee is distinct from old.annee then
    raise exception 'Le numéro de dossier est immuable' using errcode = 'check_violation';
  end if;
  if (new.statut is distinct from old.statut
      or new.statut_motif is distinct from old.statut_motif
      or new.statut_change_le is distinct from old.statut_change_le
      or new.receptionne_le is distinct from old.receptionne_le
      or new.reception_tacite is distinct from old.reception_tacite
      or new.garantie_fin is distinct from old.garantie_fin
      or new.devis_reference_id is distinct from old.devis_reference_id)
     and coalesce(current_setting('atlas.changement_statut', true), '') <> 'on' then
    raise exception 'Le statut ne peut être modifié que via change_dossier_status()'
      using errcode = 'insufficient_privilege';
  end if;
  if new.client_id is distinct from old.client_id and old.statut <> 'nouveau' then
    raise exception 'Le client ne peut plus être changé après le début de la vérification'
      using errcode = 'check_violation';
  end if;
  if new.department_id is distinct from old.department_id and not exists (
    select 1 from public.departments
    where id = new.department_id and organization_id = new.organization_id) then
    raise exception 'Département invalide pour cette organisation' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Référence : celle fixée au lancement, sinon le devis du dernier F-04 signé,
-- sinon l'unique devis signé du dossier. Null si plusieurs devis signés restent possibles.
create function public.devis_reference(p_dossier uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select devis_reference_id from public.dossiers where id = p_dossier),
    (select p.devis_id from public.pv_lancement p
      join public.devis v on v.id = p.devis_id and v.statut = 'signe'
      where p.dossier_id = p_dossier and p.signe_le is not null
      order by p.signe_le desc, p.id desc limit 1),
    (select min(v.id::text)::uuid from public.devis v
      where v.dossier_id = p_dossier and v.statut = 'signe'
      having count(*) = 1)
  );
$$;

create function public.devis_reference_exige(p_dossier uuid)
returns public.devis
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.devis;
begin
  select * into d from public.devis where id = public.devis_reference(p_dossier);
  if not found then
    if exists (select 1 from public.devis where dossier_id = p_dossier and statut = 'signe') then
      raise exception 'Plusieurs devis signés : désignez le devis de référence dans le PV de lancement F-04'
        using errcode = 'check_violation';
    end if;
    return null;
  end if;
  return d;
end;
$$;

-- ---------------------------------------------------------------------------
-- Montant contractuel restant à facturer
--   contrat  = TTC du devis de référence + avenants signés
--   facturé  = factures émises non annulées, nettes des avoirs ; l'avoir émis sur une facture
--              de solde (geste ou litige sur le décompte final) n'est pas refacturé.
-- ---------------------------------------------------------------------------
create function public.montant_restant_a_facturer(p_dossier uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.devis := public.devis_reference_exige(p_dossier);
  v_contrat numeric;
  v_facture numeric;
begin
  if d.id is null then return null; end if;
  v_contrat := d.total_ttc + coalesce((
    select sum(a.montant_delta) from public.avenants a
    join public.contrats c on c.id = a.contrat_id
    where c.dossier_id = p_dossier and c.devise = d.devise and a.statut = 'signe'), 0);
  v_facture := coalesce((
    select sum(f.total_ttc - case when f.type = 'solde' then 0 else f.montant_avoirs end)
      from public.factures f
     where f.dossier_id = p_dossier and f.devise = d.devise and f.statut not in ('brouillon', 'annulee')), 0);
  return round(v_contrat - v_facture, 2);
end;
$$;

create or replace function public.verifier_devise_solde(p_dossier uuid, p_devise public.devise)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.factures f
    where f.dossier_id = p_dossier and f.statut not in ('brouillon', 'annulee')
      and f.devise <> p_devise and f.total_ttc <> f.montant_avoirs
  ) or exists (
    select 1 from public.avenants a
    join public.contrats c on c.id = a.contrat_id
    where c.dossier_id = p_dossier and a.statut = 'signe'
      and c.devise <> p_devise and a.montant_delta <> 0
  ) or exists (
    select 1 from public.devis d
    where d.id = public.devis_reference(p_dossier) and d.devise <> p_devise
  ) then
    raise exception 'Solde bloqué : le dossier combine des montants en USD et en CDF. Aucun taux de conversion du solde n''a été validé.'
      using errcode = 'check_violation';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Génération du solde sur le devis de référence (même formule que la clôture)
-- ---------------------------------------------------------------------------
create or replace function public.generer_facture_solde(p_dossier uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.devis;
  f public.factures;
  r record;
  v_solde numeric;
  v_k numeric;
  v_correction_ht numeric;
  v_id uuid;
  v_ordre integer := 1;
begin
  perform 1 from public.dossiers where id = p_dossier for update;
  d := public.devis_reference_exige(p_dossier);
  if d.id is null then return null; end if;
  if exists (select 1 from public.factures
              where dossier_id = p_dossier and type = 'solde' and statut not in ('brouillon', 'annulee')) then
    return null;
  end if;
  perform public.verifier_devise_solde(p_dossier, d.devise);
  select id into v_id from public.factures
   where dossier_id = p_dossier and type = 'solde' and statut = 'brouillon'
   order by created_at, id limit 1 for update;

  v_solde := public.montant_restant_a_facturer(p_dossier);
  if v_solde <= 0 then
    perform set_config('atlas.finance_systeme', 'on', true);
    delete from public.factures where id = v_id;
    perform set_config('atlas.finance_systeme', 'off', true);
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
            where c.dossier_id = p_dossier and c.devise = d.devise and a.statut = 'signe' and a.montant_delta <> 0
            order by a.signe_le, a.numero loop
    v_ordre := v_ordre + 1;
    insert into public.facture_lignes (organization_id, facture_id, ordre, description, quantite, prix_unitaire)
    values (d.organization_id, v_id, v_ordre, 'Avenant ' || r.numero || ' — ' || r.objet, 1,
            round(r.montant_delta / v_k, 2));
  end loop;

  for r in select numero, total_ttc, montant_avoirs from public.factures
            where dossier_id = p_dossier and devise = d.devise and statut not in ('brouillon', 'annulee')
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
$$;

-- ---------------------------------------------------------------------------
-- Unicité : un acompte actif par devis, un solde actif par dossier
-- ---------------------------------------------------------------------------
create unique index factures_un_acompte_actif on public.factures (devis_id)
  where type = 'acompte' and statut <> 'annulee';
create unique index factures_un_solde_actif on public.factures (dossier_id)
  where type = 'solde' and statut <> 'annulee';

-- Création manuelle depuis un devis : factures.write sur le dossier, création sérialisée par devis.
-- Le solde automatique de la réception passe par generer_facture_solde (sans ce contrôle).
create or replace function public.creer_facture_depuis_devis(p_devis uuid, p_type public.facture_type)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.devis;
  v_ref uuid;
  v_id uuid;
begin
  select * into d from public.devis where id = p_devis;
  if not found or not public.dossier_perm(d.dossier_id, 'factures.write') then
    raise exception 'Facturation réservée au DAF et au gérant' using errcode = 'insufficient_privilege';
  end if;
  -- Même ordre de verrouillage que la génération et l'émission du solde
  perform 1 from public.dossiers where id = d.dossier_id for update;
  select * into d from public.devis where id = p_devis for update;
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
    v_ref := (public.devis_reference_exige(d.dossier_id)).id;
    if v_ref is distinct from d.id then
      raise exception 'Le solde se calcule sur le devis de référence du dossier, pas sur ce devis'
        using errcode = 'check_violation';
    end if;
    v_id := public.generer_facture_solde(d.dossier_id);
    if v_id is null then
      raise exception 'Aucun solde à facturer sur ce dossier' using errcode = 'check_violation';
    end if;
    return v_id;
  end if;

  if exists (select 1 from public.dossiers where id = d.dossier_id
              and devis_reference_id is not null and devis_reference_id <> d.id) then
    raise exception 'L''acompte se facture sur le devis de référence du dossier' using errcode = 'check_violation';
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
$$;

-- ---------------------------------------------------------------------------
-- Émission : solde recalculé sous verrou ; montant confirmé par l'écran
-- ---------------------------------------------------------------------------
drop function public.emettre_facture(uuid);

create function public.emettre_facture(p_facture uuid, p_montant_confirme numeric default null)
returns public.factures
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.factures;
  v_attendu numeric;
begin
  select * into f from public.factures where id = p_facture;
  if not found or not public.can_see_finance(f.dossier_id) then
    raise exception 'Facture introuvable' using errcode = 'no_data_found';
  end if;
  if not public.is_finance(f.organization_id) then
    raise exception 'Émission réservée au DAF, au gérant ou à l''administrateur' using errcode = 'insufficient_privilege';
  end if;
  -- Même ordre de verrouillage que la génération du solde.
  perform 1 from public.dossiers where id = f.dossier_id for update;
  select * into f from public.factures where id = p_facture for update;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'no_data_found';
  end if;
  if f.statut <> 'brouillon' then
    raise exception 'Facture déjà émise' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.facture_lignes where facture_id = f.id) or f.total_ttc <= 0 then
    raise exception 'Facture vide ou de montant nul' using errcode = 'check_violation';
  end if;
  if p_montant_confirme is not null and round(p_montant_confirme, 2) <> f.total_ttc then
    raise exception 'Le montant de la facture a changé depuis son affichage (% au lieu de %). Vérifiez-le avant d''émettre.',
      f.total_ttc, round(p_montant_confirme, 2)
      using errcode = 'check_violation', hint = 'montant_modifie';
  end if;
  if f.type = 'solde' then
    perform public.verifier_devise_solde(f.dossier_id, f.devise);
    if exists (
      select 1 from public.factures
       where dossier_id = f.dossier_id and id <> f.id
         and statut not in ('brouillon', 'annulee') and normalisee_le is null) then
      raise exception 'Facture de solde : les factures précédentes du dossier doivent être normalisées (e-DEF)'
        using errcode = 'check_violation';
    end if;
    v_attendu := public.montant_restant_a_facturer(f.dossier_id);
    if v_attendu is not null and v_attendu <= 0 then
      raise exception 'Solde périmé : plus rien ne reste à facturer sur ce dossier. Supprimez ce brouillon.'
        using errcode = 'check_violation', hint = 'solde_perime';
    end if;
    if v_attendu is not null and v_attendu <> f.total_ttc then
      raise exception 'Solde périmé : le brouillon porte % % alors que le montant exigible est de % %. Actualisez le brouillon et confirmez le nouveau montant.',
        f.total_ttc, f.devise, v_attendu, f.devise
        using errcode = 'check_violation', hint = 'solde_perime';
    end if;
  end if;

  perform set_config('atlas.finance_systeme', 'on', true);
  update public.factures
     set numero = public.prochain_numero(f.organization_id, 'FAC'),
         statut = 'emise',
         date_emission = current_date,
         echeance = current_date + f.delai_paiement_jours,
         emise_par = auth.uid(),
         emise_le = clock_timestamp()
   where id = f.id;
  perform set_config('atlas.finance_systeme', 'off', true);
  f := public.facture_recalculer(f.id);
  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (f.organization_id, 'factures', f.id, 'STATUT',
          jsonb_build_object('statut', f.statut, 'numero', f.numero, 'total_ttc', f.total_ttc), auth.uid());
  return f;
end;
$$;

-- Recalcul d'un brouillon de solde périmé ; renvoie null s'il ne reste rien à facturer
-- (le brouillon est alors supprimé).
create function public.actualiser_facture_solde(p_facture uuid)
returns public.factures
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.factures;
  v_id uuid;
begin
  select * into f from public.factures where id = p_facture;
  if not found or not public.dossier_perm(f.dossier_id, 'factures.write') then
    raise exception 'Facturation réservée au DAF et au gérant' using errcode = 'insufficient_privilege';
  end if;
  if f.type <> 'solde' or f.statut <> 'brouillon' then
    raise exception 'Seul un brouillon de solde peut être actualisé' using errcode = 'check_violation';
  end if;
  v_id := public.generer_facture_solde(f.dossier_id);
  if v_id is null then return null; end if;
  select * into f from public.factures where id = v_id;
  insert into public.audit_log (organization_id, table_name, record_id, action, new_data, created_by)
  values (f.organization_id, 'factures', f.id, 'UPDATE',
          jsonb_build_object('solde_actualise', f.total_ttc), auth.uid());
  return f;
end;
$$;

-- ---------------------------------------------------------------------------
-- Acompte obligatoire à l'envoi du devis
-- ---------------------------------------------------------------------------
create function public.tg_devis_acompte_obligatoire()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.statut = 'envoye' and old.statut is distinct from 'envoye' and coalesce(new.acompte_pct, 0) <= 0 then
    raise exception 'Envoi impossible : le devis doit prévoir un acompte (supérieur à 0 %%)'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger devis_acompte_obligatoire before update of statut on public.devis
  for each row execute function public.tg_devis_acompte_obligatoire();

-- ---------------------------------------------------------------------------
-- Statuts : lancement sur le devis de référence, clôture rapprochée du contrat
-- ---------------------------------------------------------------------------
create or replace function public.dossier_appliquer_statut(
  p_dossier uuid,
  p_statut public.dossier_statut,
  p_motif text,
  p_uid uuid,
  p_tacite boolean default false
)
returns public.dossiers
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.dossiers;
  v_ancien public.dossier_statut;
  v_garantie integer;
  v_reception boolean := p_statut = 'receptionne_a_facturer';
  v_ref public.devis;
  v_reste numeric;
begin
  select * into d from public.dossiers where id = p_dossier for update;
  v_ancien := d.statut;
  select coalesce((parametres ->> 'garantie_jours')::integer, 0) into v_garantie
    from public.organizations where id = d.organization_id;

  if p_statut = 'en_lancement' then
    select v.* into v_ref from public.pv_lancement p
      join public.devis v on v.id = p.devis_id
     where p.dossier_id = d.id and p.signe_le is not null
     order by p.signe_le desc, p.id desc limit 1;
    if v_ref.id is null then
      raise exception 'Lancement impossible : le PV de lancement F-04 signé doit désigner le devis de référence'
        using errcode = 'check_violation';
    end if;
    if v_ref.statut <> 'signe' then
      raise exception 'Lancement impossible : le devis de référence du F-04 n''est pas signé' using errcode = 'check_violation';
    end if;
    if coalesce(v_ref.acompte_pct, 0) <= 0 then
      raise exception 'Lancement impossible : le devis de référence ne prévoit pas d''acompte. Établissez une nouvelle version avec acompte.'
        using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.factures
                    where devis_id = v_ref.id and type = 'acompte' and statut = 'payee') then
      raise exception 'Lancement impossible : l''acompte du devis de référence % n''est pas encaissé', v_ref.numero
        using errcode = 'check_violation';
    end if;
  end if;

  if p_statut = 'cloture' then
    v_ref := public.devis_reference_exige(d.id);
    if v_ref.id is null then
      raise exception 'Clôture impossible : aucun devis signé ne sert de référence au dossier' using errcode = 'check_violation';
    end if;
    perform public.verifier_devise_solde(d.id, v_ref.devise);
    v_reste := public.montant_restant_a_facturer(d.id);
    if v_reste > 0 then
      raise exception 'Clôture impossible : % % restent à facturer au titre du devis et des avenants signés',
        v_reste, v_ref.devise using errcode = 'check_violation';
    end if;
  end if;

  perform set_config('atlas.changement_statut', 'on', true);
  update public.dossiers
     set statut = p_statut,
         statut_motif = p_motif,
         statut_change_le = clock_timestamp(),
         receptionne_le = case when v_reception then clock_timestamp() else receptionne_le end,
         reception_tacite = case when v_reception then p_tacite else reception_tacite end,
         garantie_fin = case when v_reception then current_date + v_garantie else garantie_fin end,
         devis_reference_id = case when p_statut = 'en_lancement' then v_ref.id else devis_reference_id end
   where id = d.id
  returning * into d;
  perform set_config('atlas.changement_statut', 'off', true);

  insert into public.dossier_status_history
    (organization_id, dossier_id, ancien_statut, nouveau_statut, motif, created_by)
  values (d.organization_id, d.id, v_ancien, p_statut, p_motif, p_uid);

  insert into public.audit_log
    (organization_id, table_name, record_id, action, old_data, new_data, motif, created_by)
  values (d.organization_id, 'dossiers', d.id, 'STATUT',
          jsonb_build_object('statut', v_ancien),
          jsonb_build_object('statut', p_statut, 'reception_tacite', v_reception and p_tacite,
                             'devis_reference', d.devis_reference_id),
          p_motif, p_uid);

  if v_reception then
    perform public.generer_facture_solde(d.id);
  end if;
  return d;
end;
$$;

-- Dossiers déjà lancés : référence reprise quand elle est déterminable sans ambiguïté
select set_config('atlas.changement_statut', 'on', true);
update public.dossiers d set devis_reference_id = public.devis_reference(d.id)
 where d.devis_reference_id is null
   and d.statut in ('en_lancement', 'en_cours', 'livre', 'reserves', 'receptionne_a_facturer', 'cloture')
   and public.devis_reference(d.id) is not null;
select set_config('atlas.changement_statut', 'off', true);

-- ---------------------------------------------------------------------------
-- Droits d'exécution
-- ---------------------------------------------------------------------------
revoke execute on function public.emettre_facture(uuid, numeric) from public, anon;
grant execute on function public.emettre_facture(uuid, numeric) to authenticated;
revoke execute on function public.actualiser_facture_solde(uuid) from public, anon;
grant execute on function public.actualiser_facture_solde(uuid) to authenticated;
-- Calculs internes (security definer, sans contrôle de visibilité) : non exposés
revoke execute on function public.devis_reference(uuid) from public, anon, authenticated;
revoke execute on function public.montant_restant_a_facturer(uuid) from public, anon, authenticated;
revoke execute on function public.devis_reference_exige(uuid) from public, anon, authenticated;
