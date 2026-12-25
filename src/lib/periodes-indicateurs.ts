import { dateFacturation } from "./anciennete-factures"

const moisLong = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })

/** Dates civiles de Lubumbashi, avec fin du mois précédent bornée à sa longueur. */
export function comparaisonMensuelle(maintenant = new Date()) {
  const [annee, mois, jour] = dateFacturation(maintenant).split("-").map(Number)
  const precedent = new Date(Date.UTC(annee, mois - 2, 1))
  const dernierJourPrecedent = new Date(Date.UTC(annee, mois - 1, 0)).getUTCDate()
  return { jour, jourPrecedent: Math.min(jour, dernierJourPrecedent),
    mois: moisLong.format(new Date(Date.UTC(annee, mois - 1, 1))),
    moisPrecedent: moisLong.format(precedent) }
}
