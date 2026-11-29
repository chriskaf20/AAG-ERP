"use client"

import { useEffect, useRef, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { Champ, FormulaireOperation } from "@/components/formulaire-operation"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { formatDate, FUSEAU_HORAIRE } from "@/lib/format"
import type { BonCommande, EmplacementStock } from "@/lib/achats"
import { receptionnerCommande } from "./actions"

const dateLocale = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSEAU_HORAIRE })

/** Saisie en attente de confirmation, conservée après un rechargement (même identifiant d’opération). */
type SaisieEnAttente = { operation: string; valeurs: Record<string, string> }
const cle = (bon: string) => "atlas:reception-en-attente:" + bon
function lireAttente(bon: string): SaisieEnAttente | null {
  try { const v = localStorage.getItem(cle(bon)); return v ? JSON.parse(v) as SaisieEnAttente : null } catch { return null }
}
const abonnes = new Set<() => void>()
function abonner(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f) } }
function ecrireAttente(bon: string, v: SaisieEnAttente | null) {
  try { if (v) localStorage.setItem(cle(bon), JSON.stringify(v)); else localStorage.removeItem(cle(bon)) } catch { /* stockage indisponible */ }
  abonnes.forEach(f => f())
}

export function ReceptionsCommande({ bon, ecriture, emplacements }: { bon: BonCommande; ecriture: boolean; emplacements: EmplacementStock[] }) {
  const operation = useRef<string | null>(null)
  const zone = useRef<HTMLDivElement>(null)
  const recues = bon.receptions.map(r => r.id).join(",")
  // Saisie non confirmée (absente des réceptions connues du serveur)
  const enAttente = useSyncExternalStore(abonner, () => {
    const a = lireAttente(bon.id)
    return !!a && !recues.split(",").includes(a.operation)
  }, () => false)

  // Après rechargement : une saisie déjà enregistrée est retrouvée par son identifiant ;
  // sinon le formulaire est restauré avec le même identifiant, sans créer de doublon.
  useEffect(() => {
    const attente = lireAttente(bon.id)
    if (!attente) return
    if (recues.split(",").includes(attente.operation)) {
      ecrireAttente(bon.id, null)
      operation.current = null
      toast.success("La dernière réception saisie avait bien été enregistrée.")
      return
    }
    operation.current = attente.operation
    const champs = zone.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[name]")
    champs?.forEach(c => { if (c.name in attente.valeurs) c.value = attente.valeurs[c.name] })
  }, [bon.id, recues])
  const quantites = new Map<string, number>()
  for (const r of bon.receptions) for (const l of r.lignes) {
    quantites.set(l.ligne_id, (quantites.get(l.ligne_id) ?? 0) + Math.round(l.quantite * 1000))
  }
  const restes = bon.lignes.map(l => {
    const recu = quantites.get(l.id) ?? 0
    return { ...l, recu: recu / 1000, reste: (Math.round(l.quantite * 1000) - recu) / 1000 }
  })
  const ouverts = restes.filter(l => l.reste > 0)

  const peutReceptionner = ecriture && ["emis", "recu_partiel"].includes(bon.statut)

  return <div className="grid gap-2 rounded-md border p-3">
    <h3 className="font-medium">Réceptions</h3>
    <ul className="grid gap-1">
      {restes.map(l => <li key={l.id}>{l.description} · Reçu {l.recu}/{l.quantite} · {bon.reliquat_annule_le ? "Reliquat annulé" : "Reste"} {l.reste}</li>)}
    </ul>
    {bon.receptions.map(r => <details key={r.id}>
      <summary className="cursor-pointer">{formatDate(r.date_reception)}{r.reference && " · " + r.reference}{r.emplacement_id && " · " + (emplacements.find(e => e.id === r.emplacement_id)?.nom ?? "Emplacement")}</summary>
      <ul className="pl-4">
        {r.lignes.map(l => <li key={l.id}>{bon.lignes.find(a => a.id === l.ligne_id)?.description} · {l.quantite}</li>)}
      </ul>
      {r.observations && <p className="whitespace-pre-wrap pl-4">{r.observations}</p>}
    </details>)}
    {peutReceptionner && ouverts.length > 0 && <details open={enAttente || undefined}>
      <summary className="cursor-pointer font-medium">Consigner une réception</summary>
      <div className="pt-3" ref={zone}>
        {enAttente && <p className="pb-2 text-sm text-muted-foreground">
          Saisie non confirmée retrouvée : renvoyez-la telle quelle pour vérifier son enregistrement.{" "}
          <button type="button" className="underline" onClick={() => {
            ecrireAttente(bon.id, null); operation.current = null
          }}>Abandonner cette saisie</button>
        </p>}
        <FormulaireOperation bouton="Enregistrer les quantités reçues" enregistrer={async fd => {
        operation.current ??= crypto.randomUUID()
        const valeurs: Record<string, string> = {}
        for (const [k, v] of fd.entries()) if (typeof v === "string") valeurs[k] = v
        ecrireAttente(bon.id, { operation: operation.current, valeurs })
        const resultat = await receptionnerCommande(bon.id, operation.current, fd)
        if ("ok" in resultat && resultat.ok) { operation.current = null; ecrireAttente(bon.id, null) }
        return resultat
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ nom="Date de réception"><Input type="date" name="date_reception" defaultValue={dateLocale.format(new Date())} required /></Champ>
          <Champ nom="Référence du bon de livraison"><Input name="reference" /></Champ>
          {bon.lignes.some(l => l.article_id) && <Champ nom="Emplacement du stock"><NativeSelect name="emplacement">
            <option value="">Par défaut</option>
            {emplacements.map(e => <option key={e.id} value={e.id}>{e.nom}{e.par_defaut ? " (par défaut)" : ""}</option>)}
          </NativeSelect></Champ>}
          {ouverts.map(l => <Champ key={l.id} nom={l.description + " (reste " + l.reste + ")"}>
            <Input type="number" min={0} max={l.reste} step={0.001} name={"recu-" + l.id} />
          </Champ>)}
        </div>
        <Champ nom="Observations"><Textarea name="observations" /></Champ>
      </FormulaireOperation></div>
    </details>}
  </div>
}
