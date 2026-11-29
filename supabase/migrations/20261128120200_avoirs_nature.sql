-- Avoirs : nature obligatoire.
--   geste_commercial : réduction accordée au client, non refacturée ;
--   correction       : rectifie un montant facturé, qui revient dans le reste à facturer.

create type public.avoir_nature as enum ('geste_commercial', 'correction');

alter table public.avoirs add column nature public.avoir_nature;
alter table public.avoirs disable trigger avoirs_guard;
update public.avoirs set nature = 'correction' where nature is null;
alter table public.avoirs enable trigger avoirs_guard;
alter table public.avoirs alter column nature set not null;

-- Avoirs de correction d'une facture
create function public.avoirs_correction(p_facture uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(montant_ttc), 0) from public.avoirs where facture_id = p_facture and nature = 'correction';
$$;
revoke execute on function public.avoirs_correction(uuid) from public, anon, authenticated;

-- contrat = TTC du devis de référence + avenants signés ;
-- facturé = factures émises (y compris annulées) moins leurs avoirs de correction.
create or replace function public.montant_restant_a_facturer(p_dossier uuid)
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
    select sum(f.total_ttc - public.avoirs_correction(f.id))
      from public.factures f
     where f.dossier_id = p_dossier and f.devise = d.devise and f.statut <> 'brouillon'), 0);
  return round(v_contrat - v_facture, 2);
end;
$$;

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

  for r in select fx.numero, fx.total_ttc - public.avoirs_correction(fx.id) as net,
                  public.avoirs_correction(fx.id) > 0 as corrigee
             from public.factures fx
            where fx.dossier_id = p_dossier and fx.devise = d.devise and fx.statut <> 'brouillon'
              and fx.total_ttc - public.avoirs_correction(fx.id) <> 0
            order by fx.numero loop
    v_ordre := v_ordre + 1;
    insert into public.facture_lignes (organization_id, facture_id, ordre, description, quantite, prix_unitaire)
    values (d.organization_id, v_id, v_ordre,
            'Déduction facture ' || r.numero || case when r.corrigee then ' (nette des avoirs de correction)' else '' end,
            1,
            -round(r.net / v_k, 2));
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

drop function public.emettre_avoir(uuid, numeric, text);

create function public.emettre_avoir(p_facture uuid, p_montant numeric, p_motif text, p_nature public.avoir_nature)
returns public.avoirs
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.factures;
  a public.avoirs;
begin
  select * into f from public.factures where id = p_facture for update;
  if not found or not public.is_finance(f.organization_id) then
    raise exception 'Avoir réservé au DAF, au gérant ou à l''administrateur' using errcode = 'insufficient_privilege';
  end if;
  if p_nature is null then
    raise exception 'Nature de l''avoir obligatoire : geste commercial ou correction' using errcode = 'check_violation';
  end if;
  if f.statut in ('brouillon', 'annulee') then
    raise exception 'Avoir impossible sur une facture %', f.statut using errcode = 'check_violation';
  end if;
  if p_montant is null or p_montant <= 0 or p_montant > f.solde_du then
    raise exception 'Montant de l''avoir invalide (solde dû : %)', f.solde_du using errcode = 'check_violation';
  end if;
  if nullif(trim(p_motif), '') is null then
    raise exception 'Motif obligatoire' using errcode = 'check_violation';
  end if;
  insert into public.avoirs (organization_id, facture_id, dossier_id, numero, montant_ttc, motif, nature)
  values (f.organization_id, f.id, f.dossier_id, public.prochain_numero(f.organization_id, 'AV'),
          p_montant, trim(p_motif), p_nature)
  returning * into a;
  return a;
end;
$$;

revoke execute on function public.emettre_avoir(uuid, numeric, text, public.avoir_nature) from public, anon;
grant execute on function public.emettre_avoir(uuid, numeric, text, public.avoir_nature) to authenticated;
