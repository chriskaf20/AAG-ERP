import { Constants, type Enums } from "./database.types"

/** Unités de facturation, dans l'ordre de l'enum Postgres unite_service. */
export const UNITES = Constants.public.Enums.unite_service
export type Unite = Enums<"unite_service">

/** Forme abrégée imprimée sur les devis et factures PDF. */
export const UNITES_PDF: Record<Unite, string> = {
  forfait: "forfait", jour: "j", mois: "mois", m2: "m²", course: "course",
  tonne: "t", voyage: "voyage", km: "km", heure: "h", unite: "u",
}
