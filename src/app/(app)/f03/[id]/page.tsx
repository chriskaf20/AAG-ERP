import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { z } from "zod"

import { ButtonLink } from "@/components/button-link"
import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { exiger } from "@/lib/contexte"
import { LECTURE_DOSSIERS } from "@/lib/permissions"
import type { Tables } from "@/lib/database.types"
import { champsF03, estDateF03, type ContenuF03 } from "@/lib/f03"
import { formatDate, formatDateHeure, FUSEAU_HORAIRE } from "@/lib/format"

import { ConsignationAccord, DecisionDepartement, EditeurF03 } from "./formulaires"

export const metadata: Metadata = { title: "Cahier des charges F-03" }

const ETATS: Record<string, string> = {
  brouillon: "Brouillon", soumis: "Soumis pour validation", a_corriger: "Corrections demandées", valide: "Validé par le département",
}
const dateLocale = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSEAU_HORAIRE })

function VersionF03({ fiche }: { fiche: Tables<"f03_versions"> }) {
  const contenu = fiche.contenu as ContenuF03
  return <div className="grid gap-4">
    <div className="flex flex-wrap gap-2">
      <Badge variant="outline">{ETATS[fiche.etat]}</Badge>
      <Badge variant="outline">{fiche.accord_enregistre_le ? "Accord client consigné" : "Accord client à consigner"}</Badge>
    </div>
    {fiche.devis_reference && <p className="text-sm text-muted-foreground">Devis signé de référence · {fiche.devis_reference}</p>}
    {fiche.decision_le && <p className="text-sm">Décision le {formatDateHeure(fiche.decision_le)}</p>}
    {fiche.motif && <p className="whitespace-pre-wrap text-sm">{fiche.motif}</p>}
    {fiche.accord_enregistre_le && <p className="whitespace-pre-wrap text-sm">
      Accord du {formatDate(fiche.accord_date)} · {fiche.accord_reference}
    </p>}
    <dl className="grid gap-3 sm:grid-cols-2">
      {champsF03(fiche.modele).map(({ nom, libelle }) => <div key={nom} className="min-w-0 border-t pt-2 text-sm">
        <dt className="text-muted-foreground">{libelle}</dt>
        <dd className="whitespace-pre-wrap break-words">
          {estDateF03(nom) ? formatDate(contenu[nom]) : contenu[nom] || "—"}
        </dd>
      </div>)}
    </dl>
  </div>
}

export default async function FicheF03({ params }: PageProps<"/f03/[id]">) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const { supabase, organisation } = await exiger(...LECTURE_DOSSIERS)
  const [dossiers, versions] = await Promise.all([
    supabase.rpc("dossiers_f03", { p_org: organisation.id, p_dossier: id }),
    supabase.from("f03_versions").select("*").eq("organization_id", organisation.id).eq("dossier_id", id)
      .order("version", { ascending: false }),
  ])
  if (dossiers.error) throw dossiers.error
  if (versions.error) throw versions.error
  const dossier = dossiers.data?.[0]
  if (!dossier) notFound()
  const toutes = versions.data ?? []
  const derniere = toutes[0]
  const courante = derniere?.modele === dossier.modele ? derniere : undefined
  const historique = courante ? toutes.slice(1) : toutes
  const version = courante?.version ?? (derniere?.version ?? 0) + 1
  const service = dossier.modele === "WEB"
    ? (dossier.type_site_web === "refonte" ? "Refonte de site web" : "Création de site web")
    : dossier.service
  const validation = dossier.modele === "WEB" ? "DIG" : dossier.departement
  const brouillon = courante?.etat === "brouillon"
  const peutReviser = courante && (courante.etat === "a_corriger" || courante.etat === "valide")
  const attendAccord = courante && ["soumis", "valide"].includes(courante.etat) && !courante.accord_enregistre_le

  return <>
    <SiteHeader titre={`Cahier des charges F-03 · ${dossier.numero}`}
      sousTitre={`${dossier.client} · ${dossier.departement} · ${service}`}
      actions={<ButtonLink href="/f03" variant="outline" size="sm">Tous les F-03</ButtonLink>} />
    <PageBody>
      <Section>
        <Card>
          <CardHeader>
            <CardTitle>{courante ? `Version courante · v${courante.version}` : `Cahier des charges · v${version}`}</CardTitle>
            <CardDescription>{dossier.obligatoire
              ? `Avant le démarrage, le département ${validation} doit valider la version courante et l’un des responsables du dossier doit consigner l’accord du client.`
              : "Ce dossier a été ouvert avant la généralisation du F-03. Le cahier des charges est facultatif."}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            {derniere && !courante && <p className="text-sm">Le modèle a changé. Préparez une nouvelle version pour le département actuel.</p>}
            {courante && (!brouillon || !dossier.peut_rediger) && <VersionF03 fiche={courante} />}
            {!courante && !dossier.peut_rediger && <p className="text-sm text-muted-foreground">Un responsable du dossier doit préparer cette version.</p>}
            {dossier.peut_rediger && (!courante || brouillon) &&
              <EditeurF03 modele={dossier.modele} key={courante?.updated_at ?? "nouveau"} dossier={id} version={version}
                modifieLe={courante?.updated_at ?? null} contenu={(courante?.contenu ?? {}) as ContenuF03} />}
            {dossier.peut_valider && courante?.etat === "soumis" && <DecisionDepartement dossier={id} version={courante.version} />}
            {dossier.peut_rediger && attendAccord && <ConsignationAccord dossier={id} version={courante.version}
              aujourdHui={dateLocale.format(new Date())} />}
            {dossier.peut_rediger && peutReviser && <details className="rounded-md border p-3">
              <summary className="cursor-pointer font-medium">Préparer la version {courante.version + 1}</summary>
              <div className="mt-3 grid gap-3">
                <p className="text-sm text-muted-foreground">Dès son enregistrement, cette version devient courante et doit être approuvée à son tour.</p>
                <EditeurF03 modele={dossier.modele} dossier={id} version={courante.version + 1} modifieLe={null} contenu={courante.contenu as ContenuF03} />
              </div>
            </details>}
          </CardContent>
        </Card>
      </Section>
      {historique.length > 0 && <Section>
        <Card>
          <CardHeader><CardTitle>Versions précédentes</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            {historique.map(fiche => <details key={fiche.id} className="rounded-md border p-3">
              <summary className="cursor-pointer font-medium">v{fiche.version} · {fiche.modele} · {ETATS[fiche.etat]}</summary>
              <div className="mt-3"><VersionF03 fiche={fiche} /></div>
            </details>)}
          </CardContent>
        </Card>
      </Section>}
    </PageBody>
  </>
}
