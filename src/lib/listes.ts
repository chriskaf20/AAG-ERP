export const PAR_PAGE = 20

type Parametres = Record<string, string | string[] | undefined>

export function parametre(params: Parametres, cle: string) {
  const valeur = params[cle]
  return typeof valeur === "string" ? valeur.trim() : ""
}

export function criteresListe(params: Parametres, colonnes: readonly string[], defaut = "created_at") {
  const page = Number(parametre(params, "page"))
  const tri = parametre(params, "tri")
  const personnalise = colonnes.includes(tri)
  return {
    q: parametre(params, "q"),
    page: Number.isSafeInteger(page) && page > 0 && page <= 100_000_000 ? page : 1,
    tri: personnalise ? tri : defaut,
    desc: personnalise ? params.sens === "desc" : defaut === "created_at",
  }
}

export type EtatListe = ReturnType<typeof criteresListe> & { total: number }

type Reponse<T> = PromiseLike<{ data: T[] | null; count: number | null; error: unknown; status: number }>

export async function chargerPage<T>(
  criteres: ReturnType<typeof criteresListe>,
  lire: (de: number, a: number) => Reponse<T>
) {
  let page = criteres.page
  const debut = (page - 1) * PAR_PAGE
  let resultat = await lire(debut, debut + PAR_PAGE - 1)
  // Une suppression ou une ancienne URL peut pointer au-delà de la dernière page.
  if (page > 1 && (resultat.status === 416 || (!resultat.error && !resultat.data?.length))) {
    page = 1
    resultat = await lire(0, PAR_PAGE - 1)
  }
  if (resultat.error || !resultat.data || resultat.count == null) {
    throw new Error("Impossible de charger la liste", { cause: resultat.error })
  }
  return { lignes: resultat.data, liste: { ...criteres, page, total: resultat.count } }
}
