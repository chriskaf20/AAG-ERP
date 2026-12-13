import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import {
  BellIcon,
  ClipboardCheckIcon,
  FolderOpenIcon,
  HandCoinsIcon,
  HourglassIcon,
  SearchCheckIcon,
  SendIcon,
  UserCheckIcon,
} from "lucide-react"

import { ButtonLink } from "@/components/button-link"
import { PageBody, Section } from "@/components/page-body"
import { SectionCards, type StatCarte } from "@/components/section-cards"
import { SiteHeader } from "@/components/site-header"
import { StatutBadge } from "@/components/statut-badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { dateFacturation, trancheImpaye } from "@/lib/anciennete-factures"
import { getContexte, getOrgId, getSupabase } from "@/lib/contexte"
import { formatDate, formatDateHeure, formatMontant } from "@/lib/format"
import type { Indicateurs } from "@/lib/indicateurs"
import { cartesIndicateurs } from "@/lib/indicateurs-cartes"
import { accueil } from "@/lib/navigation"
import type { MissionResume } from "@/lib/missions"
import { a, aUne, LECTURE_DOSSIERS, STATUTS, STATUTS_TERMINAUX, type DossierStatut } from "@/lib/permissions"

export const metadata: Metadata = { title: "Tableau de bord" }

const PROCHAINE_ACTION: Partial<Record<DossierStatut, string>> = {
  nouveau: "Lancer la vérification",
  en_verification: "Compléter la fiche F-02",
  complement_requis: "Relancer le client pour les pièces",
  accepte: "Établir le devis",
  devis_envoye: "Obtenir la signature, l'acompte et le PV F-04",
  en_lancement: "Démarrer les prestations",
  en_cours: "Suivre les missions",
  livre: "Préparer la réception",
  reserves: "Suivre les réserves",
  receptionne_a_facturer: "Vérifier le règlement avant clôture",
}

/** Accueil : blocs affichés selon l'union des permissions de l'utilisateur. */
export default async function TableauDeBord() {
  const [supabase, orgId] = await Promise.all([getSupabase(), getOrgId()])
  const [ctx, t, { data: brut, error: erreurAccueil }] = await Promise.all([
    getContexte(),
    getTranslations(),
    supabase.rpc("donnees_accueil", { p_org: orgId }),
  ])
  const p = ctx.permissions
  if (!p.length && ctx.roles.includes("client")) redirect("/portail")
  if (accueil(p) !== "/tableau-de-bord") redirect(accueil(p))

  if (erreurAccueil || !brut) throw new Error("Tableau de bord indisponible", { cause: erreurAccueil })

  const [bonsAValider, archive] = await Promise.all([
    a(p, "achats.validate") ? supabase.from("bons_commande")
      .select("id, objet, devise, total_ttc").eq("organization_id", orgId).eq("statut", "a_valider").order("created_at") : null,
    ctx.roles.includes("super_admin") ? supabase.rpc("etat_sauvegardes") : null,
  ])
  if (bonsAValider?.error || archive?.error) throw bonsAValider?.error ?? archive?.error
  const sauvegarde = archive?.data?.[0] ?? null
  const lit = aUne(p, ...LECTURE_DOSSIERS)
  type Cli = { raison_sociale: string } | null
  const acc = (brut ?? {}) as unknown as {
    dossiers: { id: string; numero: string; statut: DossierStatut; service: string; date_reception: string; responsable_id: string | null; coresponsable: boolean; clients: Cli }[] | null
    verifs: { id: string; decision: "accepte" | "complement_requis" | "refuse"; dossiers: { id: string; numero: string; clients: Cli } }[] | null
    devis_a_valider: { id: string; numero: string; version: number; total_ttc_usd: number; dossier_id: string; dossiers: { numero: string; clients: Cli } }[] | null
    devis_a_envoyer: { id: string; numero: string; version: number; statut: string; depasse_seuil: boolean; total_ttc: number; devise: string; dossier_id: string; dossiers: { numero: string; clients: Cli } }[] | null
    factures: { id: string; type: string; statut: string; solde_du: number | null; devise: string; taux_cdf: number; echeance: string | null }[] | null
    notifications: { id: string; titre: string; message: string | null; lien: string | null }[]
    indicateurs: Indicateurs | null
    missions_jour: MissionResume[] | null
    reserves_echeance: { id: string; description: string; date_limite: string; dossier_id: string; numero: string }[] | null
    points_retard: { id: string; numero: string; client: string | null; dernier_point: string | null; depuis: string }[] | null
  }
  const dossiers = acc.dossiers
  const verifs = acc.verifs
  const devisAValider = acc.devis_a_valider
  const devisAEnvoyer = acc.devis_a_envoyer
  const factures = acc.factures
  const notifs = acc.notifications
  const ind = acc.indicateurs

  const alertes = [
    { titre: "Missions du jour", elements: (acc.missions_jour ?? []).map(m => ({
      id: m.id, titre: m.titre, detail: formatDateHeure(m.debut), href: "/missions/" + m.id,
    })) },
    { titre: "Réserves à échéance", elements: (acc.reserves_echeance ?? []).map(r => ({
      id: r.id, titre: r.numero + " · " + r.description, detail: "Échéance le " + formatDate(r.date_limite),
      href: "/dossiers/" + r.dossier_id + "?onglet=reception",
    })) },
    { titre: "Points d’avancement en retard", elements: (acc.points_retard ?? []).map(d => ({
      id: d.id, titre: [d.numero, d.client].filter(Boolean).join(" · "),
      detail: d.dernier_point ? "Dernier point le " + formatDate(d.dernier_point) : "En cours depuis le " + formatDate(d.depuis),
      href: "/dossiers/" + d.id + "?onglet=execution",
    })) },
  ].filter(groupe => groupe.elements.length > 0)

  const liste = dossiers ?? []
  const parStatut = new Map<DossierStatut, number>()
  const nb = (s: DossierStatut) => parStatut.get(s) ?? 0
  for (const dossier of liste) parStatut.set(dossier.statut, nb(dossier.statut) + 1)
  const usd = (m: number, devise: string, taux: number) => (devise === "CDF" ? m / taux : m)
  const cartes: StatCarte[] = []

  if (a(p, "dossiers.decide") || a(p, "devis.validate")) {
    cartes.push({
      libelle: "Validations en attente",
      href: verifs?.length || devisAValider?.length ? "#a-traiter" : undefined,
      valeur: (verifs?.length ?? 0) + (devisAValider?.length ?? 0),
      detail: `${verifs?.length ?? 0} fiche(s) F-02, ${devisAValider?.length ?? 0} devis au-dessus du seuil`,
      icone: <UserCheckIcon className="size-5" />,
      accent: true,
    })
  }
  if (a(p, "devis.send")) {
    cartes.push({
      libelle: "Devis à envoyer",
      href: devisAEnvoyer?.length ? "#a-traiter" : "/devis",
      valeur: devisAEnvoyer?.length ?? 0,
      detail: "Soumis par les responsables de dossier",
      icone: <SendIcon className="size-5" />,
      accent: true,
    })
  }
  if (a(p, "factures.write") && factures) {
    const ouvertes = factures.filter((f) => !["brouillon", "payee", "annulee"].includes(f.statut) && (f.solde_du ?? 0) > 0)
    const acomptes = ouvertes.filter((f) => f.type === "acompte")
    const aujourdHui = dateFacturation()
    const echus = ouvertes.filter((f) => trancheImpaye(f.echeance, aujourdHui) !== "non_echu")
    cartes.push(
      {
        libelle: "Acomptes à encaisser",
        valeur: formatMontant(acomptes.reduce((s, f) => s + usd(f.solde_du ?? 0, f.devise, f.taux_cdf), 0), "USD"),
        detail: `${acomptes.length} facture(s)`,
        icone: <HandCoinsIcon className="size-5" />,
        href: "/finance",
      },
      {
        libelle: "Factures en brouillon",
        valeur: factures.filter((f) => f.statut === "brouillon").length,
        detail: "À vérifier avant émission",
        icone: <ClipboardCheckIcon className="size-5" />,
        href: "/factures?statut=brouillon",
      },
      {
        libelle: "Impayés échus",
        valeur: formatMontant(echus.reduce((s, f) => s + usd(f.solde_du ?? 0, f.devise, f.taux_cdf), 0), "USD"),
        detail: `${echus.length} facture(s)`,
        icone: <HourglassIcon className="size-5" />,
        href: "/finance",
      }
    )
  }
  if (lit) {
    const actifs = liste.filter((d) => !STATUTS_TERMINAUX.includes(d.statut))
    cartes.push(
      {
        libelle: a(p, "dossiers.read_own") && !a(p, "dossiers.read_all") ? "Mes dossiers actifs" : "Dossiers actifs",
        valeur: actifs.length,
        detail: `${liste.length} visible(s)`,
        icone: <FolderOpenIcon className="size-5" />,
        href: "/dossiers?statut=actifs",
      },
      {
        libelle: t("statuts.en_verification"),
        valeur: nb("en_verification") + nb("complement_requis"),
        detail: "En vérification ou complément requis",
        icone: <SearchCheckIcon className="size-5" />,
        href: "/dossiers?statut=a_verifier",
      }
    )
  }

  const onglets: Partial<Record<DossierStatut, string>> = {
    en_verification: "verification",
    complement_requis: "client",
    accepte: "devis",
    devis_envoye: "devis",
    en_cours: "execution",
    livre: "reception",
    reserves: "reception",
  }
  const mesDossiers = a(p, "dossiers.verify")
    ? liste.filter((d) => (d.responsable_id === ctx.userId || d.coresponsable) && PROCHAINE_ACTION[d.statut])
    : []
  const repartition = STATUTS.filter((s) => nb(s) > 0)
  const max = Math.max(1, ...repartition.map(nb))

  return (
    <>
      <SiteHeader
        titre={`Bonjour ${ctx.profil?.nom_complet?.split(" ")[0] ?? ""}`.trim()}
        sousTitre={ctx.roles.map((r) => t(`roles.${r}`)).join(" · ")}
        actions={
          a(p, "dossiers.create") ? (
            <ButtonLink href="/dossiers/nouveau" size="sm">
              Nouveau dossier
            </ButtonLink>
          ) : null
        }
      />
      <PageBody>
        <Section className="flex flex-wrap gap-2">
          {a(p, "admin.users") && <ButtonLink href="/admin/utilisateurs" variant="outline" size="sm">Gérer les utilisateurs</ButtonLink>}
          {a(p, "dossiers.decide") && <ButtonLink href="/dossiers?statut=a_verifier" variant="outline" size="sm">Examiner les dossiers</ButtonLink>}
          {a(p, "execution.write") && <ButtonLink href="/dossiers?responsable=moi&statut=actifs" variant="outline" size="sm">Mes dossiers actifs</ButtonLink>}
          {a(p, "factures.write") && <ButtonLink href="/dossiers?statut=receptionne_a_facturer" variant="outline" size="sm">Dossiers à facturer</ButtonLink>}
          {a(p, "paiements.write") && <ButtonLink href="/paiements" variant="outline" size="sm">Paiements</ButtonLink>}
          {a(p, "rh.personnel") && <ButtonLink href="/rh" variant="outline" size="sm">Personnel</ButtonLink>}
          {ctx.roles.includes("client") && <ButtonLink href="/portail" variant="outline" size="sm">Mon portail client</ButtonLink>}
        </Section>
        {sauvegarde && (
          <Section>
            <Card className={sauvegarde.jours_sans_telechargement === null || sauvegarde.jours_sans_telechargement > 8 ? "border-destructive/50" : undefined}>
              <CardHeader>
                <CardTitle>Sauvegarde hors site</CardTitle>
                <CardDescription>
                  {sauvegarde.dernier_telechargement
                    ? `Dernier téléchargement de l’archive : ${formatDateHeure(sauvegarde.dernier_telechargement)}`
                    : "L’archive hebdomadaire n’a encore jamais été téléchargée."}
                  {(sauvegarde.jours_sans_telechargement ?? 0) > 8 && " Plus de 8 jours sans copie hors site : téléchargez-la et rangez-la dans le Drive."}
                </CardDescription>
              </CardHeader>
              {sauvegarde.derniere_archive && (
                <CardContent className="text-sm">
                  <a className="underline" href={`/sauvegardes/${sauvegarde.derniere_archive}`}>
                    Télécharger l’archive du {formatDate(sauvegarde.derniere_archive)}
                  </a>
                </CardContent>
              )}
            </Card>
          </Section>
        )}
        {cartes.length > 0 && <SectionCards cartes={cartes.slice(0, 8)} />}
        {ind && <SectionCards cartes={cartesIndicateurs(ind)} />}

        {!!bonsAValider?.data?.length && <Section><Card>
          <CardHeader><CardTitle>Bons de commande à valider</CardTitle></CardHeader>
          <CardContent><ul className="grid gap-2 text-sm">
            {bonsAValider.data.map(bon => <li key={bon.id}>
              <Link className="font-medium underline" href={"/achats#" + bon.id}>{bon.objet}</Link>
              {" · " + formatMontant(bon.total_ttc, bon.devise)}
            </li>)}
          </ul></CardContent>
        </Card></Section>}

        {alertes.length > 0 && <Section className="grid gap-4 lg:grid-cols-3">
          {alertes.map(groupe => <Card key={groupe.titre}>
            <CardHeader><CardTitle>{groupe.titre}</CardTitle></CardHeader>
            <CardContent><ul className="grid gap-3 text-sm">
              {groupe.elements.map(element => <li key={element.id}>
                <Link href={element.href} className="font-medium underline underline-offset-2">{element.titre}</Link>
                <p className="text-muted-foreground">{element.detail}</p>
              </li>)}
            </ul></CardContent>
          </Card>)}
        </Section>}

        {(notifs?.length ?? 0) > 0 && (
          <Section>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BellIcon className="size-4" aria-hidden /> Notifications
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col divide-y">
                {notifs!.map((n) => (
                  <Link key={n.id} href={n.lien ?? "#"} className="flex flex-col py-2 hover:text-primary">
                    <span className="font-medium">{n.titre}</span>
                    {n.message && <span className="text-sm text-muted-foreground">{n.message}</span>}
                  </Link>
                ))}
              </CardContent>
            </Card>
          </Section>
        )}

        {((verifs?.length ?? 0) > 0 || (devisAValider?.length ?? 0) > 0 || (devisAEnvoyer?.length ?? 0) > 0) && (
          <Section>
            <Card className="border-accent/60">
              <CardHeader>
                <CardTitle id="a-traiter" className="scroll-mt-24">À traiter</CardTitle>
                <CardDescription>Décisions et envois qui vous reviennent</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col divide-y">
                {(verifs ?? []).map((v) => (
                  <Link key={v.id} href={`/dossiers/${v.dossiers.id}?onglet=verification`} className="flex flex-wrap justify-between gap-2 py-2 hover:text-primary">
                    <span className="font-medium">F-02 — {v.dossiers.numero} · {v.dossiers.clients?.raison_sociale}</span>
                    <span className="text-sm text-muted-foreground">Proposition : {v.decision ? t(`verification.decisions.${v.decision}`) : "—"}</span>
                  </Link>
                ))}
                {(devisAValider ?? []).map((d) => (
                  <Link key={d.id} href={`/dossiers/${d.dossier_id}?onglet=devis`} className="flex flex-wrap justify-between gap-2 py-2 hover:text-primary">
                    <span className="font-medium">Valider le devis {d.numero} v{d.version} · {d.dossiers?.clients?.raison_sociale}</span>
                    <span className="text-sm tabular-nums">{formatMontant(d.total_ttc_usd, "USD")}</span>
                  </Link>
                ))}
                {(devisAEnvoyer ?? []).map((d) => (
                  <Link key={d.id} href={`/dossiers/${d.dossier_id}?onglet=devis`} className="flex flex-wrap justify-between gap-2 py-2 hover:text-primary">
                    <span className="font-medium">Envoyer le devis {d.numero} v{d.version} · {d.dossiers?.clients?.raison_sociale}</span>
                    <span className="text-sm text-muted-foreground">
                      {d.depasse_seuil && d.statut !== "valide" ? "En attente de validation du gérant" : formatMontant(d.total_ttc, d.devise)}
                    </span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </Section>
        )}

        {mesDossiers.length > 0 && (
          <Section>
            <Card>
              <CardHeader>
                <CardTitle>Mes dossiers et prochaines actions</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col divide-y">
                {mesDossiers.map((d) => (
                  <Link key={d.id} href={`/dossiers/${d.id}?onglet=${onglets[d.statut] ?? "resume"}`} className="flex flex-wrap items-center gap-2 py-3 hover:text-primary">
                    <span className="font-medium">{d.numero}</span>
                    <StatutBadge statut={d.statut} />
                    <span className="flex-1 truncate text-sm text-muted-foreground">{d.clients?.raison_sociale}</span>
                    <span className="w-full text-sm font-medium text-primary sm:w-auto">{PROCHAINE_ACTION[d.statut]} →</span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </Section>
        )}

        {lit && (
          <Section className="grid gap-4 @4xl/main:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Répartition par statut</CardTitle>
                <CardDescription>Dossiers visibles selon vos rôles</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {repartition.length === 0 && <p className="text-sm text-muted-foreground">Aucun dossier.</p>}
                {repartition.map((s) => (
                  <Link key={s} href={`/dossiers?statut=${s}`} className="group flex flex-col gap-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="group-hover:text-primary">{t(`statuts.${s}`)}</span>
                      <span className="font-medium tabular-nums">{nb(s)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted" aria-hidden>
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${(nb(s) / max) * 100}%` }} />
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
            <Card className="@4xl/main:col-span-2">
              <CardHeader>
                <CardTitle>Derniers dossiers</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Numéro</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead className="hidden sm:table-cell">Reçu le</TableHead>
                      <TableHead>Statut</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {liste.slice(0, 8).map((d) => (
                      <TableRow key={d.id}>
                        <TableCell>
                          <Link href={`/dossiers/${d.id}`} className="font-medium text-primary hover:underline dark:text-foreground">
                            {d.numero}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-48 truncate">{d.clients?.raison_sociale}</TableCell>
                        <TableCell className="hidden sm:table-cell">{formatDate(d.date_reception)}</TableCell>
                        <TableCell>
                          <StatutBadge statut={d.statut} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </Section>
        )}

        {!lit && !ind && (
          <Section>
            <Card>
              <CardHeader>
                <CardTitle>Administration</CardTitle>
                <CardDescription>Votre rôle ne donne pas accès aux données métier.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {a(p, "admin.users") && <ButtonLink href="/admin/utilisateurs" variant="outline">Utilisateurs</ButtonLink>}
                {a(p, "admin.settings") && <ButtonLink href="/admin/parametres" variant="outline">Paramètres</ButtonLink>}
                {a(p, "audit.read") && <ButtonLink href="/admin/audit" variant="outline">Journal d&apos;audit</ButtonLink>}
              </CardContent>
            </Card>
          </Section>
        )}
      </PageBody>
    </>
  )
}
