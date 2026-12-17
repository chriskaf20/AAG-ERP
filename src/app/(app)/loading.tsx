import { PageEnChargement, SqueletteCartes, SqueletteTableau } from "@/components/squelettes"

/** Chargement par défaut des pages de l'application. */
export default function Chargement() {
  return (
    <PageEnChargement>
      <SqueletteCartes />
      <SqueletteTableau />
    </PageEnChargement>
  )
}
