-- Isoler la résolution des noms sans modifier les droits de l’appelant.
alter function public.liste_clients(uuid,text,text) set search_path = '';
alter function public.liste_dossiers(uuid,text,text,text,text) set search_path = '';
alter function public.responsables_visibles(uuid) set search_path = '';
alter function public.liste_factures(uuid,text,text) set search_path = '';
alter function public.liste_devis(uuid,text,text) set search_path = '';
