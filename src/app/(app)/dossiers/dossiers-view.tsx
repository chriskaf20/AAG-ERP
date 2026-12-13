"use client"

import * as React from "react"
import Link from "next/link"
import { useListe } from "@/hooks/use-liste"
import type { EtatListe } from "@/lib/listes"
import { useTranslations } from "next-intl"
import { KanbanSquareIcon, ListIcon, SearchIcon } from "lucide-react"

import { colonnes, DataTable } from "@/components/data-table"
import { StatutBadge } from "@/components/statut-badge"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { formatDate, formatMontant } from "@/lib/format"
import { STATUTS, type DossierStatut } from "@/lib/permissions"
import { Kanban } from "./kanban"

export type DossierLigne = {
  id: string
  numero: string
  statut: DossierStatut
  service: string
  date_reception: string
  delai_souhaite: string | null
  budget_indicatif: number | null
  budget_devise: "USD" | "CDF"
  department_id: string
  departement: string
  responsable_id: string | null
  responsable: string
  client: string
}

const col = colonnes<DossierLigne>()

export function DossiersView({
  dossiers,
  departements,
  responsables,
  liste,
}: {
  dossiers: DossierLigne[]
  departements: { id: string; code: string; nom: string }[]
  responsables: { id: string; nom: string }[]
  liste: EtatListe
}) {
  const t = useTranslations()
  const { recherche, setRecherche, filtre, maj, serveur } = useListe(liste)
  const vue = filtre("vue") === "kanban" ? "kanban" : "liste"

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor("numero", {
          header: "Numéro",
          cell: ({ row }) => (
            <Link
              href={`/dossiers/${row.original.id}`}
              className="font-medium whitespace-nowrap text-primary hover:underline dark:text-foreground"
            >
              {row.original.numero}
            </Link>
          ),
        }),
        col.accessor("client", {
          header: "Client",
          cell: ({ row }) => (
            <div className="max-w-56">
              <p className="truncate">{row.original.client}</p>
              <p className="truncate text-xs text-muted-foreground">{row.original.service}</p>
            </div>
          ),
        }),
        col.accessor("statut", {
          header: "Statut",
          cell: ({ getValue }) => <StatutBadge statut={getValue()} />,
          sortFn: (a, b) => STATUTS.indexOf(a.original.statut) - STATUTS.indexOf(b.original.statut),
        }),
        col.accessor("departement", { header: "Dépt." }),
        col.accessor("responsable", {
          header: "Responsables",
          cell: ({ getValue }) => <span className="block max-w-64 whitespace-normal">{getValue()}</span>,
        }),
        col.accessor("date_reception", {
          header: "Reçu le",
          cell: ({ getValue }) => <span className="whitespace-nowrap">{formatDate(getValue())}</span>,
        }),
        col.accessor("budget_indicatif", {
          header: "Budget",
          cell: ({ row }) => (
            <span className="whitespace-nowrap tabular-nums">
              {formatMontant(row.original.budget_indicatif, row.original.budget_devise)}
            </span>
          ),
        }),
      ]),
    []
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            placeholder="Numéro, client, service…"
            aria-label="Rechercher un dossier"
            className="pl-8"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {vue === "liste" && (
            <NativeSelect
              aria-label="Filtrer par statut"
              value={filtre("statut")}
              onChange={(e) => maj({ statut: e.target.value })}
              className="w-full sm:w-44"
            >
              <NativeSelectOption value="">Tous les statuts</NativeSelectOption>
              <NativeSelectOption value="actifs">Dossiers actifs</NativeSelectOption>
              <NativeSelectOption value="a_verifier">Vérification et compléments</NativeSelectOption>
              {STATUTS.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {t(`statuts.${s}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <NativeSelect
            aria-label="Filtrer par département"
            value={filtre("departement")}
            onChange={(e) => maj({ departement: e.target.value })}
            className="w-full sm:w-40"
          >
            <NativeSelectOption value="">Tous départements</NativeSelectOption>
            {departements.map((d) => (
              <NativeSelectOption key={d.id} value={d.id}>
                {d.code} — {d.nom}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Filtrer par responsable"
            value={filtre("responsable")}
            onChange={(e) => maj({ responsable: e.target.value })}
            className="w-full sm:w-44"
          >
            <NativeSelectOption value="">Tous responsables</NativeSelectOption>
            <NativeSelectOption value="moi">Mes dossiers</NativeSelectOption>
            {responsables.map(({ id, nom }) => (
              <NativeSelectOption key={id} value={id}>
                {nom}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <ToggleGroup
            value={[vue]}
            onValueChange={(v) => {
              const vue = v[0]
              if (vue) maj({ vue })
            }}
            variant="outline"
            aria-label="Affichage"
          >
            <ToggleGroupItem value="liste" aria-label={t("common.liste")}>
              <ListIcon />
            </ToggleGroupItem>
            <ToggleGroupItem value="kanban" aria-label={t("common.kanban")}>
              <KanbanSquareIcon />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {vue === "liste" ? (
        <DataTable serveur={serveur} data={dossiers} columns={columns} getRowId={(d) => d.id} vide="Aucun dossier." />
      ) : (
        <Kanban dossiers={dossiers} />
      )}
    </div>
  )
}
