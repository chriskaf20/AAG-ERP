-- Compte propriétaire : rôle super_admin (toutes les permissions, 2FA obligatoire).
alter type public.app_role add value if not exists 'super_admin';
