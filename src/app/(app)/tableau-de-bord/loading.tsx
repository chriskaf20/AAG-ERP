import { PageEnChargement, SqueletteBloc, SqueletteCartes, SqueletteTableau } from "@/components/squelettes"

export default function Chargement() {
  return (
    <PageEnChargement actions>
      <SqueletteCartes nombre={5} />
      <SqueletteBloc hauteur="h-48" />
      <SqueletteBloc hauteur="h-40" />
      <SqueletteTableau lignes={5} filtres={false} />
    </PageEnChargement>
  )
}
