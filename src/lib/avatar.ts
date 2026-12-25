import sharp from "sharp"

export const PHOTO_MAX = 512 * 1024
const COTE = 256
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function cheminAvatarPersonnel(userId: string, chemin: string | null | undefined): chemin is string {
  if (!chemin || !UUID.test(userId)) return false
  const [dossier, fichier, ...reste] = chemin.split("/")
  return dossier === userId && reste.length === 0 && !!fichier?.endsWith(".jpg") && UUID.test(fichier.slice(0, -4))
}

/** Décode réellement le JPEG, borne la mémoire, puis réencode en supprimant les métadonnées. */
export async function normaliserAvatar(fichier: File): Promise<Buffer> {
  if (fichier.type !== "image/jpeg" || fichier.size === 0 || fichier.size > PHOTO_MAX) throw new Error("Photo invalide")
  const image = sharp(Buffer.from(await fichier.arrayBuffer()), { limitInputPixels: 1024 * 1024, failOn: "warning" })
  const metadata = await image.metadata()
  if (metadata.format !== "jpeg" || !metadata.width || !metadata.height || metadata.width > 1024 || metadata.height > 1024) {
    throw new Error("JPEG invalide")
  }
  const resultat = await image.autoOrient().resize(COTE, COTE, { fit: "cover" }).jpeg({ quality: 85 }).toBuffer()
  if (resultat.length > PHOTO_MAX) throw new Error("Photo trop lourde")
  return resultat
}

/** Ne jamais effacer la photo courante ou un dépôt récent potentiellement en cours. */
export function avatarsOrphelins(userId: string, actif: string | null | undefined,
  fichiers: { name: string; created_at?: string | null }[], maintenant = Date.now()) {
  return fichiers.flatMap(f => {
    const chemin = `${userId}/${f.name}`
    const cree = Date.parse(f.created_at ?? "")
    return cheminAvatarPersonnel(userId, chemin) && chemin !== actif && Number.isFinite(cree)
      && maintenant - cree > 30 * 60_000 ? [chemin] : []
  })
}
