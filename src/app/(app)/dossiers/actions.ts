"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"

import { messageErreur, type EtatAction } from "@/lib/actions"
import { autoriser, getContexte } from "@/lib/contexte"
import type { Enums } from "@/lib/database.types"
import { dossierSchema, POINTS, verificationSchema } from "@/lib/schemas"

const CHAMPS_F01 = [
  "date_reception",
  "canal",
  "client_id",
  "client_type",
  "client_raison_sociale",
  "client_adresse",
  "client_telephone",
  "client_email",
  "contact_id",
  "contact_nom",
  "contact_fonction",
  "contact_telephone",
  "contact_email",
  "service",
  "type_site_web",
  "besoin",
  "delai_souhaite",
  "budget_indicatif",
  "budget_devise",
  "department_id",
  "responsable_id",
  "pieces_autres",
] as const

export async function creerDossier(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const garde = await autoriser("dossiers.create")
  if (garde.refus) return garde.refus
  const parsed = dossierSchema.safeParse({
    ...Object.fromEntries(CHAMPS_F01.map((k) => [k, fd.get(k) ?? undefined])),
    nouveau_client: fd.get("nouveau_client") === "1",
    pieces_recues: fd.getAll("pieces_recues"),
    coresponsables: fd.getAll("coresponsables"),
    accuse_reception_envoye: fd.get("accuse_reception_envoye") === "on",
  })
  if (!parsed.success) {
    return {
      message: "Vérifiez les champs signalés",
      erreurs: z.flattenError(parsed.error).fieldErrors,
    }
  }
  const { supabase, organisation, departements, roles } = garde.ctx
  const fiche = parsed.data
  if (!roles.includes("super_admin") && !departements.includes(fiche.department_id)) {
    return { erreurs: { department_id: ["Ce département ne vous est pas attribué."] } }
  }
  const demande = z.uuid().safeParse(fd.get("demande_id"))
  if (!demande.success) return { message: "Rechargez la fiche avant de créer le dossier." }

  const { data: id, error } = await supabase.rpc("ouvrir_dossier", {
    p_org: organisation.id,
    p_id: demande.data,
    p_fiche: fiche,
  })
  if (error || !id) return { message: messageErreur(error) }
  revalidatePath("/clients")
  revalidatePath("/dossiers")
  redirect("/dossiers/" + id)
}

export async function changerStatut(
  dossierId: string,
  statut: Enums<"dossier_statut">,
  motif?: string | null
): Promise<EtatAction> {
  const garde = await autoriser("dossiers.verify", "dossiers.decide", "execution.write", "reception.write")
  if (garde.refus) return garde.refus
  const { supabase } = await getContexte()
  const { error } = await supabase.rpc("change_dossier_status", {
    p_dossier_id: dossierId,
    p_nouveau_statut: statut,
    p_motif: motif ?? undefined,
  })
  if (error) return { message: messageErreur(error) }
  revalidatePath("/dossiers")
  revalidatePath(`/dossiers/${dossierId}`)
  return { ok: true, message: "Statut mis à jour" }
}

export async function enregistrerVerification(
  dossierId: string,
  verificationId: string | null,
  _: EtatAction,
  fd: FormData
): Promise<EtatAction> {
  const garde = await autoriser("dossiers.verify")
  if (garde.refus) return garde.refus
  const brut: Record<string, FormDataEntryValue | null> = {}
  for (const p of POINTS) {
    brut[p] = fd.get(p)
    brut[`${p}_obs`] = fd.get(`${p}_obs`)
  }
  for (const k of ["observations", "decision", "pieces_demandees", "motif"]) brut[k] = fd.get(k)

  const parsed = verificationSchema.safeParse(brut)
  if (!parsed.success) return { erreurs: z.flattenError(parsed.error).fieldErrors }

  const { supabase, organisation } = await getContexte()
  const v = {
    ...parsed.data,
    pieces_demandees: parsed.data.decision === "complement_requis" ? parsed.data.pieces_demandees : null,
    motif: parsed.data.decision === "refuse" ? parsed.data.motif : null,
  }
  const { error } = verificationId
    ? await supabase.from("verifications").update(v).eq("id", verificationId)
    : await supabase
        .from("verifications")
        .insert({ ...v, dossier_id: dossierId, organization_id: organisation.id })
  if (error) return { message: messageErreur(error) }

  revalidatePath(`/dossiers/${dossierId}`)
  return { ok: true, message: "Fiche F-02 enregistrée" }
}

export async function validerVerification(
  dossierId: string,
  verificationId: string
): Promise<EtatAction> {
  const garde = await autoriser("dossiers.decide")
  if (garde.refus) return garde.refus
  const { supabase } = await getContexte()
  const { error } = await supabase.rpc("valider_verification", {
    p_verification_id: verificationId,
  })
  if (error) return { message: messageErreur(error) }
  revalidatePath("/dossiers")
  revalidatePath(`/dossiers/${dossierId}`)
  return { ok: true, message: "F-02 validée, décision appliquée au dossier" }
}

export async function modifierResponsables(dossierId: string, attendus: string[], fd: FormData): Promise<EtatAction> {
  const garde = await autoriser("dossiers.verify")
  if (garde.refus) return garde.refus
  const params = z.object({
    p_dossier: z.uuid(), p_principal: z.uuid(), p_autres: z.array(z.uuid()), p_attendus: z.array(z.uuid()),
  }).safeParse({
    p_dossier: dossierId, p_principal: fd.get("responsable_id"),
    p_autres: fd.getAll("coresponsables"), p_attendus: attendus,
  })
  if (!params.success) return { message: "Vérifiez le responsable principal et les coresponsables." }
  const { error } = await garde.ctx.supabase.rpc("definir_responsables", params.data)
  if (error) return { message: messageErreur(error) }
  for (const chemin of ["/dossiers", `/dossiers/${dossierId}`, "/tableau-de-bord", "/f03", `/f03/${dossierId}`]) {
    revalidatePath(chemin)
  }
  return { ok: true }
}

export async function affecter(dossierId: string, userId: string): Promise<EtatAction> {
  const garde = await autoriser("dossiers.verify")
  if (garde.refus) return garde.refus
  const { supabase, organisation } = await getContexte()
  const { error } = await supabase
    .from("dossier_affectations")
    .insert({ dossier_id: dossierId, user_id: userId, organization_id: organisation.id })
  if (error) return { message: messageErreur(error) }
  revalidatePath(`/dossiers/${dossierId}`)
  return { ok: true, message: "Affectation ajoutée" }
}

export async function retirerAffectation(dossierId: string, affectationId: string): Promise<EtatAction> {
  const garde = await autoriser("dossiers.verify")
  if (garde.refus) return garde.refus
  const { supabase } = await getContexte()
  const { error } = await supabase.from("dossier_affectations").delete().eq("id", affectationId)
  if (error) return { message: messageErreur(error) }
  revalidatePath(`/dossiers/${dossierId}`)
  return { ok: true, message: "Affectation retirée" }
}
