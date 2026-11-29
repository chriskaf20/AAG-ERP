/** Taille de page de l'API Supabase (max_rows du projet). */
export const TAILLE_PAGE = 1000

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>

/**
 * Lit toutes les lignes d'une requête au-delà du plafond de l'API, page par page.
 * La requête doit avoir un ordre stable (terminer par une colonne unique, ex. `id`).
 */
export async function toutesLesLignes<T>(page: (de: number, a: number) => Page<T>): Promise<{ data: T[]; error: unknown }> {
  const lignes: T[] = []
  for (let de = 0; ; de += TAILLE_PAGE) {
    const { data, error } = await page(de, de + TAILLE_PAGE - 1)
    if (error) return { data: lignes, error }
    lignes.push(...(data ?? []))
    if (!data || data.length < TAILLE_PAGE) return { data: lignes, error: null }
  }
}
