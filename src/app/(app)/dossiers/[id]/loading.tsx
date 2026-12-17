import { PageEnChargement, SqueletteFormulaire, SqueletteOnglets } from "@/components/squelettes"

export default function Chargement() {
  return (
    <PageEnChargement actions>
      <SqueletteOnglets nombre={9} />
      <SqueletteFormulaire champs={8} />
    </PageEnChargement>
  )
}
