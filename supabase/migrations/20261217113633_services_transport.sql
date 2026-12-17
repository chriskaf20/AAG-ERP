-- Services de transport du département SUP. Prix de base à 0 USD : le tarif se fixe au devis
-- ou dans la page Services.
insert into public.services (organization_id, department_id, nom, description, unite, prix_base_usd)
select d.organization_id, d.id, v.nom, v.description, v.unite::public.unite_service, 0
  from public.departments d
 cross join (values
   ('Transport de marchandises à la tonne', 'Transport routier de marchandises, facturé au poids transporté', 'tonne'),
   ('Transport de marchandises au voyage', 'Transport routier facturé par rotation de camion', 'voyage'),
   ('Location de camion avec chauffeur', 'Camion et chauffeur mis à disposition, facturés à la journée', 'jour')
 ) as v(nom, description, unite)
 where d.code = 'SUP'
on conflict (organization_id, nom) do nothing;
