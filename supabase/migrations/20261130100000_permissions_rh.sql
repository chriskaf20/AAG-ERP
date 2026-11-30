-- Lot A (employés) : permissions RH. rh.personnel = données sensibles (salaire, contrats, documents).
alter type public.app_permission add value if not exists 'rh.read';
alter type public.app_permission add value if not exists 'rh.write';
alter type public.app_permission add value if not exists 'rh.personnel';
