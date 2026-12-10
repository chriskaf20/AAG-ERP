import { NextResponse, type NextRequest } from "next/server"

import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

/**
 * Téléchargement de l'archive hebdomadaire (lien de l'email) : administrateur connecté en 2FA uniquement.
 * Le téléchargement est enregistré, puis redirection vers une URL signée valable 60 secondes.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/sauvegardes/[jour]">) {
  const { jour } = await params
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return new NextResponse("Sauvegarde introuvable", { status: 404 })
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) {
    return NextResponse.redirect(new URL(`/connexion?suivant=${encodeURIComponent(`/sauvegardes/${jour}`)}`, request.url))
  }
  if (claims.claims.aal !== "aal2") return NextResponse.redirect(new URL("/auth/double-authentification", request.url))

  const { data: chemin, error } = await supabase.rpc("telecharger_sauvegarde", { p_jour: jour })
  if (error || !chemin) {
    return new NextResponse(error?.code === "42501" ? "Réservé à l’administrateur" : "Sauvegarde introuvable ou supprimée", {
      status: error?.code === "42501" ? 403 : 404,
    })
  }
  const { data } = await createAdminClient().storage.from("sauvegardes").createSignedUrl(chemin, 60, { download: true })
  if (!data) return new NextResponse("Archive indisponible", { status: 404 })
  return NextResponse.redirect(data.signedUrl)
}
