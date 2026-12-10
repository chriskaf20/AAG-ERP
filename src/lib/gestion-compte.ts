import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { messageErreur, type EtatAction } from "./actions"
import type { Database } from "./database.types"

type Client = SupabaseClient<Database>
export const motDePasseTemporaire = z.string().min(12, "12 caractères minimum").refine(
  (valeur) => new TextEncoder().encode(valeur).length <= 72, "72 octets maximum")
export const emailAtlas = z.email("Adresse email invalide").max(254).toLowerCase()
  .refine((email) => email.endsWith("@atlasafricagroup.com"), "Utilisez une adresse @atlasafricagroup.com")
export const profilCompte = z.object({
  nom_complet: z.string().trim().min(2, "Nom requis").max(150),
  email: emailAtlas,
  telephone: z.string().trim().max(50),
})
type Modification =
  | { operation: "profil"; profil: z.infer<typeof profilCompte> }
  | { operation: "mot_de_passe"; password: string }
  | { operation: "desactiver" | "reactiver" | "supprimer" }

export async function gererCompte(session: Pick<Client, "rpc">,
  auth: Pick<Client["auth"]["admin"], "getUserById" | "updateUserById" | "deleteUser">,
  org: string, cible: string, demande: Modification): Promise<NonNullable<EtatAction>> {
  const { data: id, error: refus } = await session.rpc("preparer_modification_compte", {
    p_org: org, p_user: cible, p_operation: demande.operation,
    p_profil: demande.operation === "profil" ? demande.profil : {},
  })
  if (refus || !id) return { message: messageErreur(refus) }
  let nouvelleAdresse: string | undefined
  if (demande.operation === "profil") {
    const actuel = await auth.getUserById(cible)
    if (actuel.error || actuel.data.user?.id !== cible) return { message: "Adresse de connexion indisponible. Réessayez." }
    // Réenvoyer une adresse inchangée à Auth invaliderait les liens de récupération en cours.
    if (actuel.data.user.email?.toLowerCase() !== demande.profil.email) nouvelleAdresse = demande.profil.email
  }
  const marqueur = { app_metadata: { atlas_operation: id } }
  const resultat = demande.operation === "supprimer"
    ? await auth.deleteUser(cible, true)
    : await auth.updateUserById(cible, {
        ...marqueur,
        ...(nouvelleAdresse && { email: nouvelleAdresse, email_confirm: true }),
        ...(demande.operation === "mot_de_passe" && { password: demande.password }),
        ...(demande.operation === "desactiver" && { ban_duration: "876000h" }),
        ...(demande.operation === "reactiver" && { ban_duration: "none" }),
      })
  if (resultat.error || resultat.data.user?.id !== cible) {
    if (resultat.error?.code === "email_exists") return { erreurs: { email: ["Cette adresse est déjà utilisée."] } }
    if (resultat.error?.code === "weak_password") return { erreurs: { password: ["Choisissez un mot de passe plus robuste."] } }
    return { message: "Modification non confirmée. Actualisez la fiche avant de réessayer." }
  }
  return { ok: true, message: {
    profil: "Coordonnées enregistrées", mot_de_passe: "Mot de passe temporaire enregistré. Le titulaire devra le changer à sa prochaine connexion.",
    desactiver: "Compte désactivé", reactiver: "Compte réactivé", supprimer: "Compte supprimé",
  }[demande.operation] }
}
