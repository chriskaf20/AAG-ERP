import type { Instrumentation } from "next"

/** Journalise chaque erreur serveur (pages, actions, routes) dans atlas_prive.erreurs_serveur. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin")
    const e = err as Error & { digest?: string }
    // Ni paramètres ni jetons de signature dans le journal
    const chemin = request.path.split("?")[0].replace(/[0-9a-f]{64}/g, "…")
    await createAdminClient().rpc("journaliser_erreur", {
      p_message: `${e.name ?? "Error"}: ${e.message ?? String(err)}`,
      p_digest: e.digest ?? "",
      p_chemin: chemin,
      p_methode: request.method,
      p_contexte: { routerKind: context.routerKind, routePath: context.routePath, routeType: context.routeType },
    })
  } catch {
    // le journal d'erreurs ne doit jamais provoquer d'erreur
  }
}
