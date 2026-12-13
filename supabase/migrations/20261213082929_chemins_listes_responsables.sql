-- Rétablir le chemin fixe après la mise à jour des deux fonctions de lecture.
alter function public.liste_dossiers(uuid,text,text,text,text) set search_path = '';
alter function public.responsables_visibles(uuid) set search_path = '';
