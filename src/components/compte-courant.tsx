"use client"

import * as React from "react"

import type { CompteAffiche } from "@/components/nav-user"

export type NotificationEntete = {
  id: string
  titre: string
  message: string | null
  lien: string | null
  lue: boolean
  date: string
}

/** Données du compte connecté, chargées une fois par le layout pour la barre du haut. */
export type CompteCourant = {
  utilisateur: CompteAffiche
  /** La recherche de la barre du haut ouvre la liste des dossiers : seulement si elle est lisible. */
  recherche: boolean
  notifications: NotificationEntete[]
  nonLues: number
}

const Contexte = React.createContext<CompteCourant | null>(null)

export function CompteCourantProvider({ valeur, children }: { valeur: CompteCourant; children: React.ReactNode }) {
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>
}

/** Compte connecté ; null hors de l'application (pages publiques, aperçus). */
export function useCompteCourant() {
  return React.useContext(Contexte)
}
