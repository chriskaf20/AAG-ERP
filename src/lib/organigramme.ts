import type { Enums } from "@/lib/database.types"

export type Fonction = Enums<"fonction_organigramme">

export const ORGANIGRAMME: {
  groupe: string
  departement?: string
  postes: readonly [Fonction, string][]
}[] = [
  {
    groupe: "Assemblée générale des associés",
    postes: [
      ["associe", "Associé"],
    ],
  },
  {
    groupe: "Gérance – Direction générale",
    postes: [
      ["gerant", "Gérant"],
    ],
  },
  {
    groupe: "Directions rattachées à la gérance",
    postes: [
      ["direction_commerciale", "Direction commerciale et marketing"],
      ["direction_operations", "Direction des opérations"],
      ["direction_financiere", "Direction administrative et financière"],
    ],
  },
  {
    groupe: "Affaires et projets",
    departement: "AFF",
    postes: [
      ["responsable_aff", "Responsable Affaires et projets"],
      ["charge_affaires", "Chargé d’affaires"],
      ["chef_projet", "Chef de projet"],
      ["expert_associe", "Expert associé"],
    ],
  },
  {
    groupe: "Supply et logistique",
    departement: "SUP",
    postes: [
      ["responsable_sup", "Responsable Supply et logistique"],
      ["acheteur", "Acheteur"],
      ["coordinateur_logistique", "Coordinateur logistique"],
      ["responsable_transport", "Responsable transport"],
      ["chauffeur", "Chauffeur"],
    ],
  },
  {
    groupe: "People et Facilities",
    departement: "PEF",
    postes: [
      ["responsable_pef", "Responsable People et Facilities"],
      ["charge_rh", "Chargé RH"],
      ["superviseur_cleaning", "Superviseur cleaning"],
      ["agent", "Agent"],
      ["pilote_drone", "Pilote drone"],
    ],
  },
  {
    groupe: "Digital et technologies",
    departement: "DIG",
    postes: [
      ["responsable_dig", "Responsable Digital et technologies"],
      ["developpeur_web", "Développeur web"],
      ["videaste", "Vidéaste"],
      ["gestionnaire_campagnes", "Gestionnaire de campagnes"],
      ["charge_regie", "Chargé de régie"],
    ],
  },
  {
    groupe: "Conseils externes auprès de la gérance",
    postes: [
      ["expert_comptable", "Expert-comptable"],
      ["conseil_juridique", "Conseil juridique"],
    ],
  },
]

const libelles = new Map(ORGANIGRAMME.flatMap(({ postes }) => postes))
const departements = new Map(ORGANIGRAMME.flatMap(({ postes, departement }) =>
  postes.map(([id]) => [id, departement] as const)))

export function libelleFonctions(fonctions: readonly Fonction[], options: { avecDepartement?: boolean } = {}) {
  return fonctions.map((f) => {
    const departement = options.avecDepartement && departements.get(f)
    return departement ? `${libelles.get(f)} (${departement})` : libelles.get(f)
  }).join(", ")
}

export function lireFonctions(fd: FormData): Fonction[] | null {
  const fonctions = new Set<Fonction>()
  for (const valeur of fd.getAll("fonctions")) {
    if (typeof valeur !== "string" || !libelles.has(valeur as Fonction)) return null
    fonctions.add(valeur as Fonction)
  }
  return [...fonctions]
}
