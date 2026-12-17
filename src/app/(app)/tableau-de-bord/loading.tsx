import { PageEnChargement, SqueletteCartes, SqueletteTableau } from "@/components/squelettes"

export default function Chargement() {
  return (
    <PageEnChargement actions>
      <SqueletteCartes />
      <SqueletteTableau lignes={5} filtres={false} />
    </PageEnChargement>
  )
}
