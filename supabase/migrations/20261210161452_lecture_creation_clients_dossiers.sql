-- Création avec retour de la ligne (insert … returning, utilisé par les écrans) :
-- can_see_client(id) et dossier_perm(id) relisent la table et ne voient pas encore
-- la ligne en cours d'insertion. Le même contrôle est fait à partir des colonnes de la ligne,
-- sans élargir la visibilité.
alter policy clients_select on public.clients using (
  public.can_see_client(id)
  or (public.has_permission(organization_id, 'clients.read')
      and (public.has_permission(organization_id, 'dossiers.read_all') or created_by = (select auth.uid())))
);

alter policy dossiers_select on public.dossiers using (
  public.peut_sur(organization_id, department_id, responsable_id, null)
  or public.dossier_perm(id)
);
