-- Réceptions d'achat : un même bon de livraison ne s'enregistre qu'une fois par commande
-- (saisie rejouée après perte de l'état du formulaire). Deux livraisons distinctes de même
-- quantité restent possibles avec des références différentes ou sans référence.

create function public.tg_receptions_achat_bl_unique()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reference is not null and exists (
    select 1 from public.receptions_achat r
     where r.bon_id = new.bon_id and r.id <> new.id
       and lower(trim(r.reference)) = lower(trim(new.reference))) then
    raise exception 'Le bon de livraison « % » est déjà enregistré sur cette commande. Rechargez la page pour voir la réception existante.',
      new.reference using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;

create trigger receptions_achat_bl_unique before insert or update of reference on public.receptions_achat
  for each row execute function public.tg_receptions_achat_bl_unique();

create unique index receptions_achat_bl_unique on public.receptions_achat (bon_id, lower(trim(reference)))
  where reference is not null;
