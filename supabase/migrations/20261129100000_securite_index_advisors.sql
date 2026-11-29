-- Advisors Supabase : aucune fonction security definer exécutable sans connexion ;
-- index des clés étrangères non couvertes.

do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'atlas_prive') and p.prosecdef
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    -- Fonctions de déclencheur : exécutées par les triggers, jamais appelées directement
    if (select prorettype from pg_proc where oid = f) <> 'trigger'::regtype then
      execute format('grant execute on function %s to authenticated, service_role', f);
    end if;
  end loop;
end $$;

create index if not exists stock_mouvements_created_by_fk_idx on public.stock_mouvements (created_by);
create index if not exists reception_achat_lignes_bon_ligne_fk_idx on public.reception_achat_lignes (organization_id, bon_id, ligne_id);
create index if not exists reception_achat_lignes_bon_reception_fk_idx on public.reception_achat_lignes (organization_id, bon_id, reception_id);
create index if not exists reception_achat_lignes_org_fk_idx on public.reception_achat_lignes (organization_id);
create index if not exists stock_articles_created_by_fk_idx on public.stock_articles (created_by);
create index if not exists stock_emplacements_created_by_fk_idx on public.stock_emplacements (created_by);
create index if not exists stock_quantites_created_by_fk_idx on public.stock_quantites (created_by);
create index if not exists invitations_utilisateurs_created_by_fk_idx on atlas_prive.invitations_utilisateurs (created_by);
create index if not exists invitations_utilisateurs_department_fk_idx on atlas_prive.invitations_utilisateurs (department_id);
create index if not exists invitations_utilisateurs_org_fk_idx on atlas_prive.invitations_utilisateurs (organization_id);
create index if not exists invitations_utilisateurs_user_fk_idx on atlas_prive.invitations_utilisateurs (user_id);
create index if not exists portail_comptes_created_by_fk_idx on public.portail_comptes (created_by);
create index if not exists portail_comptes_user_fk_idx on public.portail_comptes (user_id);
create index if not exists portail_partages_created_by_fk_idx on public.portail_partages (created_by);
create index if not exists portail_partages_org_document_fk_idx on public.portail_partages (organization_id, document_id);
create index if not exists f03_versions_accord_par_fk_idx on public.f03_versions (accord_par);
create index if not exists f03_versions_created_by_fk_idx on public.f03_versions (created_by);
create index if not exists f03_versions_decision_par_fk_idx on public.f03_versions (decision_par);
