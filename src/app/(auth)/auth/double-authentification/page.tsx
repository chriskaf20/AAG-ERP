import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { DoubleAuthentification } from "./double-authentification"

export const metadata: Metadata = {
  title: "Double authentification · Atlas",
  robots: { index: false, follow: false },
}

export default async function PageDoubleAuthentification() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect("/connexion")
  if (data.claims.aal === "aal2") redirect("/")
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Double authentification</h1>
      <DoubleAuthentification />
    </div>
  )
}
