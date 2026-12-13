"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react"
import type { EtatListe } from "@/lib/listes"

export function useListe(liste: EtatListe) {
  const router = useRouter()
  const chemin = usePathname()
  const params = useSearchParams()
  const [enCours, demarrer] = useTransition()
  const [filtres, afficher] = useOptimistic(params.toString())
  const [recherche, saisir] = useState(liste.q)
  const [precedente, memoriser] = useState(liste.q)
  const [enSaisie, marquerSaisie] = useState(false)
  const attente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(attente.current), [])

  if (precedente !== liste.q) {
    memoriser(liste.q)
    if (!enCours && !enSaisie) saisir(liste.q)
  }

  function maj(changements: Record<string, string>) {
    clearTimeout(attente.current)
    attente.current = undefined
    marquerSaisie(false)
    const prochains = new URLSearchParams(filtres)
    const valeurs = { q: recherche.trim(), page: "", ...changements }
    for (const [cle, valeur] of Object.entries(valeurs)) {
      if (valeur) prochains.set(cle, valeur)
      else prochains.delete(cle)
    }
    demarrer(() => {
      afficher(prochains.toString())
      router.replace(chemin + (prochains.size ? "?" + prochains : ""), { scroll: false })
    })
  }

  function setRecherche(valeur: string) {
    saisir(valeur)
    marquerSaisie(true)
    clearTimeout(attente.current)
    attente.current = setTimeout(() => maj({ q: valeur.trim() }), 300)
  }

  const actifs = new URLSearchParams(filtres)
  return {
    recherche, setRecherche, maj, filtre: (nom: string) => actifs.get(nom) ?? "",
    serveur: { ...liste, enCours, maj },
  }
}
