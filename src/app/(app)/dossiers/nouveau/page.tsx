import type { Metadata } from "next"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { exiger } from "@/lib/contexte"
import { membresOrganisation } from "@/lib/membres"
import { FormulaireF01 } from "./formulaire-f01"

export const metadata: Metadata = { title: "Nouveau dossier (F-01)" }

export default async function NouveauDossier() {
  const ctx = await exiger("dossiers.create")
  const { supabase, organisation } = ctx

  const [{ data: clients, error }, membres, { data: services }] = await Promise.all([
    supabase
      .rpc("clients_ouvrables", { p_org: organisation.id })
      .select("id, raison_sociale, type, adresse, telephone, email, contacts(id, nom, fonction, telephone, email)")
      .order("raison_sociale"),
    membresOrganisation(ctx, ["super_admin", "responsable_departement"]),
    supabase.from("services").select("nom, department_id").eq("organization_id", organisation.id).eq("actif", true).order("nom"),
  ])

  if (error) throw new Error("Impossible de charger les clients", { cause: error })
  const departements = ctx.departementsOrg
  const departementsAutorises = ctx.roles.includes("super_admin")
    ? departements
    : departements.filter(d => ctx.departements.includes(d.id))

  return (
    <>
      <SiteHeader titre="Nouveau dossier" sousTitre="Fiche d'ouverture F-01 — le numéro est attribué à l'enregistrement" />
      <PageBody>
        <Section className="max-w-3xl">
          <FormulaireF01
            demandeId={crypto.randomUUID()}
            clients={clients ?? []}
            departements={departementsAutorises}
            tousDepartements={departements}
            responsables={membres}
            services={services ?? []}
            userId={ctx.userId}
            devise={organisation.devise}
          />
        </Section>
      </PageBody>
    </>
  )
}
