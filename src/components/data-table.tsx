"use client"

import * as React from "react"
import {
  columnVisibilityFeature,
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  FlexRender,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from "@tanstack/react-table"
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "lucide-react"

import { PAR_PAGE, type EtatListe } from "@/lib/listes"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

/**
 * Tableau de données générique (bloc dashboard-01 adapté, TanStack Table v9).
 * Le filtrage est fait en amont par la page (recherche, filtres) ;
 * le tableau gère le tri et la pagination.
 */
export const features = tableFeatures({
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSortingFeature,
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
})

export type Features = typeof features

export function colonnes<T extends RowData>() {
  return createColumnHelper<Features, T>()
}

export function DataTable<T extends RowData>({
  data,
  columns,
  getRowId,
  vide = "Aucun résultat.",
  taillePage = PAR_PAGE,
  serveur,
}: {
  data: T[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<Features, T, any>[]
  getRowId?: (row: T) => string
  vide?: string
  taillePage?: number
  serveur?: EtatListe & { enCours: boolean; maj: (valeurs: Record<string, string>) => void }
}) {
  const [sorting, setSorting] = React.useState<SortingState>([])
  const [pagination, setPagination] = React.useState({ pageIndex: 0, pageSize: taillePage })

  // Revenir à la première page quand les données filtrées changent
  const [dataPrecedente, setDataPrecedente] = React.useState(data)
  if (dataPrecedente !== data) {
    setDataPrecedente(data)
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }

  const triActuel = serveur ? [{ id: serveur.tri, desc: serveur.desc }] : sorting
  const pageActuelle = serveur ? { pageIndex: serveur.page - 1, pageSize: taillePage } : pagination
  const table = useTable({
    features,
    data,
    columns,
    state: { sorting: triActuel, pagination: pageActuelle },
    getRowId,
    manualPagination: !!serveur,
    manualSorting: !!serveur,
    pageCount: serveur ? Math.ceil(serveur.total / taillePage) : undefined,
    enableMultiSort: !serveur,
    onSortingChange: (changement) => {
      if (!serveur) return setSorting(changement)
      const [tri] = typeof changement === "function" ? changement(triActuel) : changement
      serveur.maj({ tri: tri?.id ?? "", sens: tri?.desc ? "desc" : "" })
    },
    onPaginationChange: (changement) => {
      if (!serveur) return setPagination(changement)
      const cible = typeof changement === "function" ? changement(pageActuelle) : changement
      serveur.maj({ page: cible.pageIndex ? String(cible.pageIndex + 1) : "" })
    },
  })

  const total = table.getPageCount()
  const nombre = serveur?.total ?? data.length
  const debut = pageActuelle.pageIndex * taillePage

  return (
    <div aria-busy={serveur?.enCours} className="flex flex-col gap-3">
      {serveur && (
        <select className="h-10 w-full rounded-md border bg-background px-3 text-sm md:hidden"
          aria-label="Trier les résultats" value={serveur.tri === "created_at" ? "" : serveur.tri + (serveur.desc ? "-desc" : "-asc")}
          onChange={(e) => {
            const [tri, sens = ""] = e.target.value.split("-")
            serveur.maj({ tri, sens })
          }}>
          <option value="">Tri par défaut</option>
          {table.getAllLeafColumns().filter((c) => c.getCanSort()).map((c) => (
            <React.Fragment key={c.id}>
              <option value={c.id + "-asc"}>{String(c.columnDef.header)} ↑</option>
              <option value={c.id + "-desc"}>{String(c.columnDef.header)} ↓</option>
            </React.Fragment>
          ))}
        </select>
      )}
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs transition-opacity" style={{ opacity: serveur?.enCours ? 0.55 : 1 }}>
        <Table>
          <TableHeader className={serveur ? "hidden bg-muted/70 md:table-header-group" : "bg-muted/70"}>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const triable = header.column.getCanSort()
                  const sens = header.column.getIsSorted()
                  return (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      aria-sort={
                        sens === "asc" ? "ascending" : sens === "desc" ? "descending" : undefined
                      }
                    >
                      {header.isPlaceholder ? null : triable ? (
                        <button
                          type="button"
                          className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          <FlexRender header={header} />
                          {sens === "asc" ? (
                            <ArrowUpIcon className="size-3.5" aria-hidden />
                          ) : sens === "desc" ? (
                            <ArrowDownIcon className="size-3.5" aria-hidden />
                          ) : (
                            <ArrowUpDownIcon className="size-3.5 opacity-40" aria-hidden />
                          )}
                        </button>
                      ) : (
                        <FlexRender header={header} />
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className={serveur ? "max-md:grid max-md:gap-1 max-md:p-3.5" : undefined}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className={serveur ? "max-md:flex max-md:items-center max-md:justify-between max-md:gap-3 max-md:whitespace-normal max-md:p-1" : undefined}>
                      {serveur && <span className="text-xs text-muted-foreground md:hidden">{String(cell.column.columnDef.header)}</span>}
                      <FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  {vide}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {total > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-0.5 text-sm">
          <span className="text-muted-foreground">
            {debut + 1}–{Math.min(debut + taillePage, nombre)} sur {nombre}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-medium tabular-nums">
              Page {table.state.pagination.pageIndex + 1} / {total}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => table.previousPage()}
              disabled={serveur?.enCours || !table.getCanPreviousPage()}
            >
              <ChevronLeftIcon />
              <span className="sr-only">Page précédente</span>
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => table.nextPage()}
              disabled={serveur?.enCours || !table.getCanNextPage()}
            >
              <ChevronRightIcon />
              <span className="sr-only">Page suivante</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
