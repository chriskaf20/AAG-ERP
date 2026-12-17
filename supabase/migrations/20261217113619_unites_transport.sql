-- Unités pour le transport (tonne, voyage, km) et le temps passé (heure), plus l'unité simple.
-- Fichier séparé : une valeur d'enum ajoutée n'est utilisable qu'après la validation de sa transaction.
alter type public.unite_service add value if not exists 'tonne';
alter type public.unite_service add value if not exists 'voyage';
alter type public.unite_service add value if not exists 'km';
alter type public.unite_service add value if not exists 'heure';
alter type public.unite_service add value if not exists 'unite';
