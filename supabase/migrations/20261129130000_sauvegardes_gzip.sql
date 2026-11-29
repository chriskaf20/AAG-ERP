-- Copie hors site : archive compressée unique par sauvegarde hebdomadaire.
update storage.buckets
   set allowed_mime_types = array['application/json', 'application/gzip'], file_size_limit = 104857600
 where id = 'sauvegardes';
