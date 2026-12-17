import { PageEnChargement, SqueletteTableau } from "@/components/squelettes"

export default function Chargement() {
  return (
    <PageEnChargement actions>
      <SqueletteTableau lignes={10} />
    </PageEnChargement>
  )
}
