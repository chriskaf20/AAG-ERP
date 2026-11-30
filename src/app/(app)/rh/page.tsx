import type { Metadata } from "next"
import Link from "next/link"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { exiger } from "@/lib/contexte"
import { formatDate } from "@/lib/format"
import { FormulaireEmploye } from "./formulaires"

export const metadata: Metadata = { title: "Employés" }

const LIBELLE_DOC: Record<string, string> = { permis_conduire: "Permis de conduire", aptitude_medicale: "Aptitude médicale" }

export default async function PageEmployes() {
  const ctx = await exiger("rh.read", "rh.personnel")
  const org = ctx.organisation.id
  const [{ data: employes, error }, { data: alertes }, { data: comptes }] = await Promise.all([
    ctx.supabase
      .from("employes")
      .select("id, matricule, nom, prenom, poste, statut, date_sortie, departments(code), user_id")
      .eq("organization_id", org)
      .order("statut")
      .order("matricule"),
    ctx.supabase.rpc("alertes_rh", { p_org: org, p_jours: 30 }),
    ctx.supabase.from("user_roles").select("user_id, profiles(nom_complet, email)").eq("organization_id", org),
  ])
  if (error) throw error
  const gestion = ctx.permissions.includes("rh.write")
  const lies = new Set((employes ?? []).map((e) => e.user_id).filter(Boolean))
  const comptesLibres = [...new Map((comptes ?? [])
    .filter((c) => c.profiles && !lies.has(c.user_id))
    .map((c) => [c.user_id, { id: c.user_id, nom: `${c.profiles!.nom_complet} (${c.profiles!.email ?? ""})` }])).values()]

  return (
    <>
      <SiteHeader titre="Employés" sousTitre={`${(employes ?? []).filter((e) => e.statut === "actif").length} actifs`} />
      <PageBody>
        <Section className="grid gap-4">
          {!!alertes?.length && (
            <Card className="border-destructive/40">
              <CardHeader><CardTitle>Documents à renouveler (30 jours)</CardTitle></CardHeader>
              <CardContent className="grid gap-1 text-sm">
                {alertes.map((a) => (
                  <Link key={`${a.employe_id}-${a.type}`} href={`/rh/${a.employe_id}`} className="flex flex-wrap gap-2 hover:underline">
                    <span className="font-mono">{a.matricule}</span> {a.nom} — {LIBELLE_DOC[a.type] ?? a.type} :
                    {a.jours_restants < 0
                      ? <Badge variant="destructive">expiré le {formatDate(a.date_expiration)}</Badge>
                      : <Badge variant="outline">expire le {formatDate(a.date_expiration)} ({a.jours_restants} j)</Badge>}
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
          {gestion && (
            <Card>
              <CardContent>
                <details>
                  <summary className="cursor-pointer font-medium">Nouvel employé</summary>
                  <div className="pt-3">
                    <FormulaireEmploye departements={ctx.departementsOrg} comptes={comptesLibres} />
                  </div>
                </details>
              </CardContent>
            </Card>
          )}
          {!employes?.length ? (
            <p className="text-sm text-muted-foreground">Aucun employé enregistré.</p>
          ) : (
            <div className="grid gap-2">
              {employes.map((e) => (
                <Link key={e.id} href={`/rh/${e.id}`} className="rounded-lg border p-3 hover:bg-muted">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm">{e.matricule}</span>
                    <span className="font-medium">{e.prenom} {e.nom}</span>
                    {e.departments?.code && <Badge variant="outline">{e.departments.code}</Badge>}
                    {e.statut === "sorti" && <Badge variant="secondary">Sorti le {formatDate(e.date_sortie)}</Badge>}
                    {!e.user_id && <Badge variant="outline">Sans compte</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">{e.poste}</p>
                </Link>
              ))}
            </div>
          )}
        </Section>
      </PageBody>
    </>
  )
}
