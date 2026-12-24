"use server"

import { revalidatePath } from "next/cache"

import { getContexte } from "@/lib/contexte"

/** Marque comme lues les notifications données, ou toutes celles du compte. */
export async function marquerNotificationsLues(ids?: string[]) {
  const { supabase, userId, organisation } = await getContexte()
  let requete = supabase.from("notifications").update({ lu_le: new Date().toISOString() })
    .eq("organization_id", organisation.id).eq("user_id", userId).is("lu_le", null)
  if (ids?.length) requete = requete.in("id", ids.slice(0, 50))
  const { error } = await requete
  if (!error) revalidatePath("/", "layout")
}
