"use client"

import * as React from "react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type PointMensuel = { mois: string; facture: number; encaisse: number; signe: number }

const SERIES = {
  facture: { libelle: "Facturé (HT)", couleur: "var(--viz-3)", court: "Facturé" },
  encaisse: { libelle: "Encaissé", couleur: "var(--viz-2)", court: "Encaissé" },
  signe: { libelle: "Signé (HT)", couleur: "var(--viz-1)", court: "Signé" },
} as const
type Serie = keyof typeof SERIES

const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 })
const montant = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
const moisCourt = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" })
const moisLong = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })
const jour = (m: string) => new Date(`${m}-01T12:00:00Z`)

/** Hauteur minimale ; la courbe s'étire quand la carte voisine est plus haute. */
const HAUTEUR = 240
const MARGE = { haut: 12, droite: 12, bas: 28, gauche: 44 }

/** Graduations rondes de 0 jusqu'au-dessus du maximum (environ quatre intervalles). */
export function graduations(max: number) {
  if (!(max > 0)) return [0, 1_000]
  const brut = max / 4
  const puissance = 10 ** Math.floor(Math.log10(brut))
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * puissance).find((p) => p >= brut) ?? 10 * puissance
  const haut = Math.ceil(max / pas) * pas
  return Array.from({ length: Math.round(haut / pas) + 1 }, (_, i) => i * pas)
}

/** Courbe lissée sans dépassement des points (interpolation monotone de Fritsch-Carlson). */
export function cheminMonotone(points: [number, number][]) {
  const n = points.length
  if (n === 0) return ""
  if (n === 1) return `M${points[0][0]},${points[0][1]}`
  const dx: number[] = []
  const pente: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1][0] - points[i][0]
    pente[i] = (points[i + 1][1] - points[i][1]) / dx[i]
  }
  const t: number[] = [pente[0]]
  for (let i = 1; i < n - 1; i++) t[i] = pente[i - 1] * pente[i] <= 0 ? 0 : (pente[i - 1] + pente[i]) / 2
  t[n - 1] = pente[n - 2]
  for (let i = 0; i < n - 1; i++) {
    if (pente[i] === 0) {
      t[i] = 0
      t[i + 1] = 0
      continue
    }
    const a = t[i] / pente[i]
    const b = t[i + 1] / pente[i]
    const h = a * a + b * b
    if (h > 9) {
      const k = 3 / Math.sqrt(h)
      t[i] = k * a * pente[i]
      t[i + 1] = k * b * pente[i]
    }
  }
  let d = `M${points[0][0]},${points[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const h = dx[i] / 3
    d += `C${x0 + h},${y0 + h * t[i]} ${x1 - h},${y1 - h * t[i + 1]} ${x1},${y1}`
  }
  return d
}

/** Chiffre d'affaires des douze derniers mois : une série à la fois, réticule et info-bulle. */
export function CourbeChiffreAffaires({ points }: { points: PointMensuel[] }) {
  const [serie, setSerie] = React.useState<Serie>("facture")
  const [actif, setActif] = React.useState<number | null>(null)
  const cadre = React.useRef<HTMLDivElement>(null)
  const [{ largeur, hauteur }, setTaille] = React.useState({ largeur: 0, hauteur: HAUTEUR })

  React.useLayoutEffect(() => {
    const el = cadre.current
    if (!el) return
    setTaille({ largeur: el.clientWidth, hauteur: Math.max(HAUTEUR, el.clientHeight) })
    const obs = new ResizeObserver(([e]) => setTaille({ largeur: e.contentRect.width, hauteur: Math.max(HAUTEUR, e.contentRect.height) }))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const n = points.length
  const valeurs = points.map((p) => p[serie])
  const ticks = graduations(Math.max(0, ...valeurs))
  const sommet = ticks[ticks.length - 1]
  const l = Math.max(0, largeur - MARGE.gauche - MARGE.droite)
  const h = hauteur - MARGE.haut - MARGE.bas
  const x = (i: number) => MARGE.gauche + (n > 1 ? (i * l) / (n - 1) : l / 2)
  const y = (v: number) => MARGE.haut + h - (v / sommet) * h
  const ligne = cheminMonotone(valeurs.map((v, i) => [x(i), y(v)]))
  const aire = n > 1 ? `${ligne}L${x(n - 1)},${MARGE.haut + h}L${x(0)},${MARGE.haut + h}Z` : ""
  const { couleur, libelle } = SERIES[serie]
  const pasEtiquettes = l < 520 ? 2 : 1
  const total = valeurs.reduce((s, v) => s + v, 0)
  const point = actif !== null ? points[actif] : null

  const survoler = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * (n - 1))
    setActif(Math.max(0, Math.min(n - 1, i)))
  }
  const clavier = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") setActif((a) => Math.min(n - 1, (a ?? -1) + 1))
    else if (e.key === "ArrowLeft") setActif((a) => Math.max(0, (a ?? n) - 1))
    else if (e.key === "Escape") setActif(null)
    else return
    e.preventDefault()
  }

  return (
    <Card className="h-full shadow-xs">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 basis-full space-y-1 sm:min-w-48 sm:flex-1 sm:basis-0">
          <CardTitle>Évolution du chiffre d’affaires</CardTitle>
        <CardDescription>
          12 derniers mois, en USD · {libelle} : <span className="font-medium text-foreground">{montant.format(total)}</span>
        </CardDescription>
        </div>
        <div className="w-fit shrink-0">
          <div role="group" aria-label="Série affichée" className="flex rounded-lg border border-border bg-muted p-0.5 text-xs font-medium">
            {(Object.keys(SERIES) as Serie[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={serie === s}
                onClick={() => setSerie(s)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  serie === s && "bg-sidebar text-sidebar-accent-foreground hover:text-sidebar-accent-foreground"
                )}
              >
                {SERIES[s].court}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {/* Le tracé est en position absolue : il suit la hauteur du cadre sans la pousser */}
        <div ref={cadre} className="relative flex-1" style={{ minHeight: HAUTEUR }}>
          {largeur > 0 && (
            <svg
              width={largeur}
              height={hauteur}
              role="img"
              aria-label={`${libelle} par mois sur douze mois ; flèches gauche et droite pour lire chaque mois`}
              tabIndex={0}
              onKeyDown={clavier}
              onBlur={() => setActif(null)}
              className="absolute inset-0 overflow-visible rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <defs>
                <linearGradient id="aire-ca" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={couleur} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={couleur} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              {ticks.map((v) => (
                <g key={v}>
                  <line x1={MARGE.gauche} x2={MARGE.gauche + l} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
                  <text x={MARGE.gauche - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                    {compact.format(v)}
                  </text>
                </g>
              ))}
              {points.map((p, i) =>
                i % pasEtiquettes === (n - 1) % pasEtiquettes ? (
                  <text key={p.mois} x={x(i)} y={hauteur - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                    {moisCourt.format(jour(p.mois))}
                  </text>
                ) : null
              )}
              <path d={aire} fill="url(#aire-ca)" />
              <path d={ligne} fill="none" stroke={couleur} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {actif === null && n > 0 && (
                <circle cx={x(n - 1)} cy={y(valeurs[n - 1])} r={4} fill={couleur} stroke="var(--card)" strokeWidth={2} />
              )}
              {actif !== null && (
                <>
                  <line x1={x(actif)} x2={x(actif)} y1={MARGE.haut} y2={MARGE.haut + h} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1} />
                  <circle cx={x(actif)} cy={y(valeurs[actif])} r={5} fill={couleur} stroke="var(--card)" strokeWidth={2} />
                </>
              )}
              <rect
                x={MARGE.gauche - 12}
                y={0}
                width={l + 24}
                height={hauteur}
                fill="transparent"
                onPointerMove={survoler}
                onPointerDown={survoler}
                onPointerLeave={() => setActif(null)}
              />
            </svg>
          )}
          {point && actif !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-1 z-10 min-w-44 rounded-lg bg-popover px-3 py-2 text-sm shadow-md ring-1 ring-foreground/10"
              style={{ left: Math.max(0, Math.min(x(actif) + 12 - (x(actif) > largeur / 2 ? 200 : 0), largeur - 184)) }}
            >
              <p className="mb-1 text-xs font-medium text-muted-foreground first-letter:uppercase">{moisLong.format(jour(point.mois))}</p>
              {(Object.keys(SERIES) as Serie[]).map((s) => (
                <p key={s} className="flex items-center gap-2">
                  <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: SERIES[s].couleur }} />
                  <span className={cn("font-semibold tabular-nums", s !== serie && "font-medium")}>{montant.format(point[s])}</span>
                  <span className="text-xs text-muted-foreground">{SERIES[s].libelle}</span>
                </p>
              ))}
            </div>
          )}
        </div>
        <div className="sr-only"><table>
          <caption>Chiffre d’affaires par mois, en USD</caption>
          <thead>
            <tr><th scope="col">Mois</th><th scope="col">Signé (HT)</th><th scope="col">Facturé (HT)</th><th scope="col">Encaissé</th></tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.mois}>
                <th scope="row">{moisLong.format(jour(p.mois))}</th>
                <td>{montant.format(p.signe)}</td>
                <td>{montant.format(p.facture)}</td>
                <td>{montant.format(p.encaisse)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </CardContent>
    </Card>
  )
}
