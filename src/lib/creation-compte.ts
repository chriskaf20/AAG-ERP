import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types"
import { messageErreur, type EtatAction } from "./actions"

type Client = SupabaseClient<Database>
type Demande = Database["public"]["Functions"]["preparer_creation_compte"]["Args"]

/** Le client de session réserve les droits. Seul le client Auth d’administration reçoit le mot de passe. */
export async function creerCompteAvecMotDePasse(
  session: Pick<Client, "rpc">, authAdmin: Pick<Client["auth"]["admin"], "createUser">,
  demande: Demande, password: string,
): Promise<NonNullable<EtatAction>> {
  const { data: id, error: preparation } = await session.rpc("preparer_creation_compte", demande)
  if (preparation || !id) return { message: messageErreur(preparation) }
  const { data, error } = await authAdmin.createUser({
    id, email: demande.p_email, password, email_confirm: true, user_metadata: { atlas_creation: true },
  })
  if (error || data.user?.id !== id) {
    if (error?.code === "weak_password") return { message: "Supabase a refusé le mot de passe initial configuré sur le serveur." }
    if (error?.code === "email_exists" || error?.code === "user_already_exists") return { message: "Un compte existe déjà pour cette adresse." }
    return { message: "Création non confirmée. Vérifiez la liste des utilisateurs avant de réessayer." }
  }
  return { ok: true, message: `Le compte ${demande.p_email} est prêt. Le titulaire devra remplacer son mot de passe à la première connexion.` }
}
