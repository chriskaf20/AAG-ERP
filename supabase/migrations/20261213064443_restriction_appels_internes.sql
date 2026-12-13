-- Ces traitements restent utilisables par les fonctions propriétaires. Les deux
-- anciens chemins d'administration sont remplacés par preparer_compte_atlas.
revoke execute on function
  public.can_see_finance(uuid),
  public.devis_totaux(public.devis),
  public.domaine_test_tolere(),
  public.est_gerant(),
  public.facture_totaux(public.factures),
  public.has_dept_role(uuid, uuid, public.app_role[]),
  public.has_role_global(public.app_role),
  public.is_direction(uuid),
  public.preparer_creation_compte(uuid, text, text, public.app_role[], uuid, public.fonction_organigramme[]),
  public.preparer_invitation(uuid, text, text, text, public.app_role, uuid),
  public.role_a(uuid, public.app_role, public.app_permission),
  public.role_effectif(public.app_role)
from public, anon, authenticated;
