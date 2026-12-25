import "server-only"

import type { Contexte } from "@/lib/contexte"

/** Durée de validité des liens de photo (le bucket « avatars » est privé). */
const DUREE_LIEN = 5 * 60

/**
 * Liens signés des photos de profil, indexés par chemin.
 * La lecture passe par la session de l'utilisateur : la base n'ouvre que les photos
 * des collègues internes de la même organisation et la photo active du titulaire.
 */
export async function liensPhotos(supabase: Contexte["supabase"], chemins: (string | null | undefined)[]) {
  const uniques = [...new Set(chemins.filter((c): c is string => !!c))]
  const liens = new Map<string, string>()
  if (!uniques.length) return liens
  const { data } = await supabase.storage.from("avatars").createSignedUrls(uniques, DUREE_LIEN)
  for (const d of data ?? []) if (d.path && d.signedUrl) liens.set(d.path, d.signedUrl)
  return liens
}
