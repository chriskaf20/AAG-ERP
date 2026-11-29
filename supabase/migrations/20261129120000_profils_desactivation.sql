-- Désactivation d'un employé parti : date tracée dans le profil (audit_log via le trigger profiles.audit).
-- Le compte Auth est bloqué en parallèle (ban) par l'application ; les rôles sont conservés pour l'historique.
alter table public.profiles add column desactive_le timestamptz;
comment on column public.profiles.desactive_le is 'Compte désactivé (employé parti) : connexion bloquée, historique conservé.';
