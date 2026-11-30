import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { z } from "zod"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getContexte } from "@/lib/contexte"
import { libelleFonctions } from "@/lib/organigramme"
import { formatDate, formatMontant } from "@/lib/format"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  BoutonSupprimerDocument, FormulaireContrat, FormulaireDocument, FormulaireEmploye, FormulairePersonnel,
  FormulaireSortie, TYPES_CONTRAT, TYPES_DOCUMENT,
} from "../formulaires"

export const metadata: Metadata = { title: "Fiche employé" }

/** Fiche visible par rh.read / rh.personnel, ou par l'employé lui-même (RLS). */
export default async function FicheEmploye({ params }: PageProps<"/rh/[id]">) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const ctx = await getContexte()
  const { data: e } = await ctx.supabase
    .from("employes")
    .select("*, departments(code, nom)")
    .eq("id", id)
    .eq("organization_id", ctx.organisation.id)
    .maybeSingle()
  if (!e) notFound()

  const moi = e.user_id === ctx.userId
  const sensible = ctx.permissions.includes("rh.personnel") || moi
  const gestion = ctx.permissions.includes("rh.write") && e.statut === "actif"
  const gestionSensible = gestion && ctx.permissions.includes("rh.personnel")

  const [personnel, contrats, documents, peutConduire, comptes, affectation] = await Promise.all([
    sensible ? ctx.supabase.from("employes_personnel").select("*").eq("employe_id", id).maybeSingle() : null,
    sensible ? ctx.supabase.from("contrats_travail").select("*").eq("employe_id", id).order("date_debut", { ascending: false }) : null,
    sensible ? ctx.supabase.from("employe_documents").select("*").eq("employe_id", id).order("type").order("date_expiration", { ascending: false }) : null,
    ctx.supabase.rpc("employe_peut_conduire", { p_employe: id }),
    gestion ? ctx.supabase.from("user_roles").select("user_id, profiles(nom_complet, email)").eq("organization_id", ctx.organisation.id) : null,
    e.user_id ? ctx.supabase.from("fonctions_membres").select("fonctions")
      .eq("organization_id", ctx.organisation.id).eq("user_id", e.user_id).maybeSingle() : null,
  ])
  if (affectation?.error) throw affectation.error
  const fonctions = affectation?.data?.fonctions ?? e.fonctions ?? []
  const docs = documents?.data ?? []
  const admin = docs.some((d) => d.fichier_path) ? createAdminClient() : null
  const liens = new Map<string, string>()
  for (const d of docs) {
    if (!d.fichier_path || !admin) continue
    const { data } = await admin.storage.from("rh").createSignedUrl(d.fichier_path, 600, { download: d.fichier_nom ?? true })
    if (data) liens.set(d.id, data.signedUrl)
  }
  const optionsComptes = [...new Map((comptes?.data ?? [])
    .filter((c) => c.profiles)
    .map((c) => [c.user_id, { id: c.user_id, nom: `${c.profiles!.nom_complet} (${c.profiles!.email ?? ""})` }])).values()]
  const aujourdhui = new Date().toISOString().slice(0, 10)
  const limite = new Date()
  limite.setDate(limite.getDate() + 30)
  const dans30 = limite.toISOString().slice(0, 10)

  return (
    <>
      <SiteHeader titre={`${e.prenom} ${e.nom}`} sousTitre={`${e.matricule} · ${e.poste}`} />
      <PageBody>
        <Section className="grid max-w-4xl gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Fiche
                {e.statut === "sorti"
                  ? <Badge variant="secondary">Sorti le {formatDate(e.date_sortie)}</Badge>
                  : <Badge variant="outline">Actif</Badge>}
                {peutConduire.data ? <Badge>Apte à conduire</Badge> : <Badge variant="outline">Non apte à conduire</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p>
                {[e.departments && `${e.departments.code} — ${e.departments.nom}`, e.telephone, e.email].filter(Boolean).join(" · ") || "—"}
              </p>
              <p>Embauché le {formatDate(e.date_embauche)}{e.motif_sortie ? ` · Motif de sortie : ${e.motif_sortie}` : ""}</p>
              {fonctions.length > 0 && <p>Fonctions dans l’organigramme · {libelleFonctions(fonctions, { avecDepartement: true })}</p>}
              {gestion && (
                <details>
                  <summary className="cursor-pointer">Modifier la fiche</summary>
                  <div className="pt-3"><FormulaireEmploye employe={e} departements={ctx.departementsOrg} comptes={optionsComptes} fonctions={fonctions} /></div>
                </details>
              )}
            </CardContent>
          </Card>

          {sensible && (
            <Card>
              <CardHeader><CardTitle>Données personnelles</CardTitle></CardHeader>
              <CardContent className="grid gap-3 text-sm">
                {personnel?.data ? (
                  <p>
                    {[
                      personnel.data.date_naissance && `Né(e) le ${formatDate(personnel.data.date_naissance)}`,
                      personnel.data.numero_cnss && `CNSS ${personnel.data.numero_cnss}`,
                      personnel.data.adresse, personnel.data.contact_urgence && `Urgence : ${personnel.data.contact_urgence}`,
                      personnel.data.salaire_base !== null && `Salaire de base ${formatMontant(personnel.data.salaire_base, personnel.data.devise)}`,
                    ].filter(Boolean).join(" · ")}
                  </p>
                ) : <p className="text-muted-foreground">Non renseignées.</p>}
                {gestionSensible && (
                  <details>
                    <summary className="cursor-pointer">Modifier</summary>
                    <div className="pt-3"><FormulairePersonnel employeId={id} p={personnel?.data ?? null} /></div>
                  </details>
                )}
              </CardContent>
            </Card>
          )}

          {sensible && (
            <Card>
              <CardHeader><CardTitle>Contrats de travail</CardTitle></CardHeader>
              <CardContent className="grid gap-2 text-sm">
                {!contrats?.data?.length && <p className="text-muted-foreground">Aucun contrat.</p>}
                {contrats?.data?.map((c) => (
                  <p key={c.id} className="flex flex-wrap gap-2">
                    <Badge variant="outline">{TYPES_CONTRAT[c.type]}</Badge>
                    du {formatDate(c.date_debut)}{c.date_fin ? ` au ${formatDate(c.date_fin)}` : ""}
                    {c.salaire_mensuel !== null && ` · ${formatMontant(c.salaire_mensuel, c.devise)} / mois`}
                    {c.statut === "termine" && <Badge variant="secondary">Terminé</Badge>}
                  </p>
                ))}
                {gestionSensible && (
                  <details>
                    <summary className="cursor-pointer">Nouveau contrat</summary>
                    <div className="pt-3"><FormulaireContrat employeId={id} /></div>
                  </details>
                )}
              </CardContent>
            </Card>
          )}

          {sensible && (
            <Card>
              <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
              <CardContent className="grid gap-2 text-sm">
                {!docs.length && <p className="text-muted-foreground">Aucun document.</p>}
                {docs.map((d) => (
                  <div key={d.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{TYPES_DOCUMENT[d.type]}</span>
                    {[d.numero, d.categorie && `cat. ${d.categorie}`].filter(Boolean).join(" · ")}
                    {d.date_expiration && (
                      d.date_expiration < aujourdhui
                        ? <Badge variant="destructive">expiré le {formatDate(d.date_expiration)}</Badge>
                        : d.date_expiration <= dans30
                          ? <Badge variant="outline">expire le {formatDate(d.date_expiration)}</Badge>
                          : <span className="text-muted-foreground">valable jusqu’au {formatDate(d.date_expiration)}</span>
                    )}
                    {liens.get(d.id) && <a className="underline" href={liens.get(d.id)}>Justificatif</a>}
                    {gestionSensible && <BoutonSupprimerDocument documentId={d.id} employeId={id} />}
                  </div>
                ))}
                {gestionSensible && (
                  <details>
                    <summary className="cursor-pointer">Ajouter un document</summary>
                    <div className="pt-3"><FormulaireDocument employeId={id} /></div>
                  </details>
                )}
              </CardContent>
            </Card>
          )}

          {gestion && !moi && (
            <Card>
              <CardHeader><CardTitle>Sortie de l’employé</CardTitle></CardHeader>
              <CardContent><FormulaireSortie employeId={id} aUnCompte={!!e.user_id} /></CardContent>
            </Card>
          )}
        </Section>
      </PageBody>
    </>
  )
}
