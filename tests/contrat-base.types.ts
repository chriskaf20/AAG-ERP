// Contrôles de types vérifiés par tsc (non exécutés) : contrat jsonb des fonctions SQL et inférence des appels rpc.
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, ContexteUtilisateur, LienSignatureInfo } from "../src/lib/database"
import type { Database as Gen } from "../src/lib/database.types"
import type { DroitsDossier } from "../src/lib/permissions"
import type { FicheMission, MissionResume } from "../src/lib/missions"
type F = Database["public"]["Functions"]
type Compat<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
export const v1: Compat<F["droits_dossier"]["Returns"], DroitsDossier> = true
export const v2: Compat<F["mes_missions"]["Returns"], MissionResume[]> = true
export const v3: Compat<F["mission_detail"]["Returns"], FicheMission | null> = true
export const v4: Compat<F["signer_par_lien"]["Args"]["p_ip"], string | null> = true
export const v5: Compat<F["signer_par_lien"]["Args"]["p_token"], string> = true
export const v6: Compat<F["valider_devis"], Gen["public"]["Functions"]["valider_devis"]> = true
export const v7: Compat<Database["public"]["Tables"]["dossiers"]["Row"], Gen["public"]["Tables"]["dossiers"]["Row"]> = true
export const v8: Compat<F["lien_signature_info"]["Returns"], LienSignatureInfo> = true
declare const sb: SupabaseClient<Database>
export async function essai() {
  const a = await sb.rpc("droits_dossier", { p_dossier: "x" })
  const d1: DroitsDossier | null = a.data
  const b = await sb.rpc("contexte_utilisateur", { p_org: "x" })
  const d2: ContexteUtilisateur | null = b.data
  const c = await sb.rpc("mes_missions", { p_org: "x" })
  const d3: MissionResume[] | null = c.data
  const e = await sb.rpc("valider_devis", { p_devis: "x" })
  const d4: string | undefined = e.data?.numero
  const f = await sb.from("dossiers").select("id, numero, clients(raison_sociale)").limit(1)
  const d5: string | undefined = f.data?.[0]?.clients?.raison_sociale
  // @ts-expect-error : nom de fonction inconnu refusé
  await sb.rpc("fonction_inexistante", {})
  // @ts-expect-error : argument manquant refusé
  await sb.rpc("droits_dossier", {})
  return [d1, d2, d3, d4, d5]
}
