import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import {
  ArchiveIcon,
  ArrowRightIcon,
  BellIcon,
  CircleCheckIcon,
  ClipboardCheckIcon,
  FolderKanbanIcon,
  FolderOpenIcon,
  IdCardIcon,
  PlusIcon,
  ReceiptTextIcon,
  SearchCheckIcon,
  SendIcon,
  TriangleAlertIcon,
  UserCheckIcon,
  UserRoundIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react"

import { ButtonLink } from "@/components/button-link"
import { PageBody, Section, TitreSection } from "@/components/page-body"
import { SectionCards, type StatCarte } from "@/components/section-cards"
import { SiteHeader } from "@/components/site-header"
import { StatutBadge } from "@/components/statut-badge"
import { BlocFinances } from "@/components/tableau-de-bord/bloc-finances"
import { CircuitDossiers } from "@/components/tableau-de-bord/circuit-dossiers"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { dateFacturation, trancheImpaye } from "@/lib/anciennete-factures"
import { getContexte, getOrgId, getSupabase } from "@/lib/contexte"
import { formatDate, formatDateHeure, formatDepuis, formatJour, formatMontant } from "@/lib/format"
import { accueil } from "@/lib/navigation"
import { a, aUne, LECTURE_DOSSIERS, STATUTS_TERMINAUX, type DossierStatut } from "@/lib/permissions"
import { cn } from "@/lib/utils"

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
  const acc = brut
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
      icone: <UserCheckIcon />,
      accent: true,
    })
  }
  if (a(p, "devis.send")) {
    cartes.push({
      libelle: "Devis à envoyer",
      href: devisAEnvoyer?.length ? "#a-traiter" : "/devis",
      valeur: devisAEnvoyer?.length ?? 0,
      detail: "Soumis par les responsables de dossier",
      icone: <SendIcon />,
      accent: true,
    })
  }
  let acomptes: { montant: number; nb: number } | undefined
  let echus: { montant: number; nb: number } | undefined
  if (a(p, "factures.write") && factures) {
    const ouvertes = factures.filter((f) => !["brouillon", "payee", "annulee"].includes(f.statut) && (f.solde_du ?? 0) > 0)
    const somme = (liste: typeof ouvertes) => ({
      montant: liste.reduce((s, f) => s + usd(f.solde_du ?? 0, f.devise, f.taux_cdf), 0),
      nb: liste.length,
    })
    const aujourdHui = dateFacturation()
    acomptes = somme(ouvertes.filter((f) => f.type === "acompte"))
    echus = somme(ouvertes.filter((f) => trancheImpaye(f.echeance, aujourdHui) !== "non_echu"))
    cartes.push({
      libelle: "Factures en brouillon",
      valeur: factures.filter((f) => f.statut === "brouillon").length,
      detail: "À vérifier avant émission",
      icone: <ClipboardCheckIcon />,
      href: "/factures?statut=brouillon",
      accent: true,
    })
  }
  if (lit) {
    const actifs = liste.filter((d) => !STATUTS_TERMINAUX.includes(d.statut))
    cartes.push(
      {
        libelle: t("statuts.en_verification"),
        valeur: nb("en_verification") + nb("complement_requis"),
        detail: "En vérification ou complément requis",
        icone: <SearchCheckIcon />,
        href: "/dossiers?statut=a_verifier",
        accent: true,
      },
      {
        libelle: a(p, "dossiers.read_own") && !a(p, "dossiers.read_all") ? "Mes dossiers actifs" : "Dossiers actifs",
        valeur: actifs.length,
        detail: `${liste.length} dossier(s) visible(s)`,
        icone: <FolderOpenIcon />,
        href: "/dossiers?statut=actifs",
      }
    )
  }
  // « Tout est à jour » : aucun compteur de travail en attente
  const aJour = cartes.some((c) => c.accent) && cartes.every((c) => !c.accent || c.valeur === 0)
  const prenom = ctx.profil?.nom_complet?.trim().split(/\s+/)[0] ?? ""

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
  const enRetardSauvegarde = !!sauvegarde && (sauvegarde.jours_sans_telechargement === null || sauvegarde.jours_sans_telechargement > 8)
  const raccourcis = [
    a(p, "admin.users") && { href: "/admin/utilisateurs", libelle: "Utilisateurs", icone: <UsersIcon /> },
    a(p, "dossiers.decide") && { href: "/dossiers?statut=a_verifier", libelle: "Examiner les dossiers", icone: <SearchCheckIcon /> },
    a(p, "execution.write") && { href: "/dossiers?responsable=moi&statut=actifs", libelle: "Mes dossiers actifs", icone: <FolderKanbanIcon /> },
    a(p, "factures.write") && { href: "/dossiers?statut=receptionne_a_facturer", libelle: "À facturer", icone: <ReceiptTextIcon /> },
    a(p, "paiements.write") && { href: "/paiements", libelle: "Paiements", icone: <WalletIcon /> },
    a(p, "rh.personnel") && { href: "/rh", libelle: "Personnel", icone: <IdCardIcon /> },
    ctx.roles.includes("client") && { href: "/portail", libelle: "Mon portail client", icone: <UserRoundIcon /> },
  ].filter((x) => !!x)

  return (
    <>
      <SiteHeader
        titre={prenom ? `Bonjour ${prenom.charAt(0).toLocaleUpperCase("fr-FR")}${prenom.slice(1)}` : "Bonjour"}
        sousTitre={[formatJour(), ...ctx.roles.map((r) => t(`roles.${r}`))].join(" · ")}
        actions={
          a(p, "dossiers.create") ? (
            <ButtonLink href="/dossiers/nouveau" size="sm">
              <PlusIcon data-icon="inline-start" />
              Nouveau dossier
            </ButtonLink>
          ) : null
        }
      />
      <PageBody>
        {sauvegarde && (
          <Section>
            <Alert className={cn("items-center", enRetardSauvegarde && "border-warning/40 bg-warning/10")}>
              {enRetardSauvegarde ? <TriangleAlertIcon className="text-warning" /> : <ArchiveIcon className="text-muted-foreground" />}
              <AlertTitle>Sauvegarde hors site</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <span>
                  {sauvegarde.dernier_telechargement
                    ? `Dernier téléchargement de l’archive : ${formatDateHeure(sauvegarde.dernier_telechargement)}.`
                    : "L’archive hebdomadaire n’a encore jamais été téléchargée."}
                  {(sauvegarde.jours_sans_telechargement ?? 0) > 8 && " Plus de 8 jours sans copie hors site : téléchargez-la et rangez-la dans le Drive."}
                </span>
                {sauvegarde.derniere_archive && (
                  <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/sauvegardes/${sauvegarde.derniere_archive}`}>
                    Télécharger l’archive du {formatDate(sauvegarde.derniere_archive)}
                  </a>
                )}
              </AlertDescription>
            </Alert>
          </Section>
        )}

        {raccourcis.length > 0 && (
          <Section>
            <nav aria-label="Raccourcis" className="flex flex-wrap gap-2">
              {raccourcis.map((r) => (
                <ButtonLink key={r.href} href={r.href} variant="outline" size="sm" className="bg-card shadow-xs [&_svg]:text-primary dark:[&_svg]:text-accent">
                  {r.icone}
                  {r.libelle}
                </ButtonLink>
              ))}
            </nav>
          </Section>
        )}

        {cartes.length > 0 && (
          <section>
            <div className="px-4 lg:px-6">
              <TitreSection aside={aJour && (
                <span className="flex items-center gap-1.5 text-success">
                  <CircleCheckIcon className="size-4" aria-hidden /> Tout est à jour
                </span>
              )}>
                À traiter
              </TitreSection>
            </div>
            <SectionCards cartes={cartes} />
          </section>
        )}

        {((verifs?.length ?? 0) > 0 || (devisAValider?.length ?? 0) > 0 || (devisAEnvoyer?.length ?? 0) > 0) && (
          <Section>
            <Card className="shadow-xs ring-accent/50">
              <CardHeader>
                <CardTitle id="a-traiter" className="scroll-mt-24">Décisions et envois en attente</CardTitle>
                <CardDescription>Ce qui vous revient, du plus ancien au plus récent</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col divide-y">
                {(verifs ?? []).map((v) => (
                  <Link key={v.id} href={`/dossiers/${v.dossiers.id}?onglet=verification`} className="flex flex-wrap justify-between gap-2 py-2.5 hover:text-primary">
                    <span className="font-medium">F-02 — {v.dossiers.numero} · {v.dossiers.clients?.raison_sociale}</span>
                    <span className="text-sm text-muted-foreground">Proposition : {v.decision ? t(`verification.decisions.${v.decision}`) : "—"}</span>
                  </Link>
                ))}
                {(devisAValider ?? []).map((d) => (
                  <Link key={d.id} href={`/dossiers/${d.dossier_id}?onglet=devis`} className="flex flex-wrap justify-between gap-2 py-2.5 hover:text-primary">
                    <span className="font-medium">Valider le devis {d.numero} v{d.version} · {d.dossiers?.clients?.raison_sociale}</span>
                    <span className="text-sm tabular-nums">{formatMontant(d.total_ttc_usd, "USD")}</span>
                  </Link>
                ))}
                {(devisAEnvoyer ?? []).map((d) => (
                  <Link key={d.id} href={`/dossiers/${d.dossier_id}?onglet=devis`} className="flex flex-wrap justify-between gap-2 py-2.5 hover:text-primary">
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

        {(ind || acomptes || echus) && (
          <Section>
            <TitreSection aside={
              <Link href={ind ? "/rapports" : "/finance"} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                {ind ? "Rapports" : "Finance"} <ArrowRightIcon className="size-3.5" aria-hidden />
              </Link>
            }>
              Finances {ind?.annee ?? new Date().getFullYear()}
            </TitreSection>
            <BlocFinances indicateurs={ind} acomptes={acomptes} echus={echus} />
          </Section>
        )}

        {!!bonsAValider?.data?.length && <Section><Card className="shadow-xs">
          <CardHeader><CardTitle>Bons de commande à valider</CardTitle></CardHeader>
          <CardContent><ul className="grid gap-2 text-sm">
            {bonsAValider.data.map(bon => <li key={bon.id}>
              <Link className="font-medium underline" href={"/achats#" + bon.id}>{bon.objet}</Link>
              {" · " + formatMontant(bon.total_ttc, bon.devise)}
            </li>)}
          </ul></CardContent>
        </Card></Section>}

        {alertes.length > 0 && <Section className="grid gap-4 lg:grid-cols-3">
          {alertes.map(groupe => <Card key={groupe.titre} className="shadow-xs">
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
            <Card className="shadow-xs">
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

        {mesDossiers.length > 0 && (
          <Section>
            <TitreSection>Mes dossiers et prochaines actions</TitreSection>
            <Card className="py-1 shadow-xs">
              <CardContent className="flex flex-col divide-y">
                {mesDossiers.map((d) => (
                  <Link key={d.id} href={`/dossiers/${d.id}?onglet=${onglets[d.statut] ?? "resume"}`} className="flex flex-wrap items-center gap-2 py-3 hover:text-primary">
                    <span className="font-medium">{d.numero}</span>
                    <StatutBadge statut={d.statut} />
                    <span className="flex-1 truncate text-sm text-muted-foreground">{d.clients?.raison_sociale}</span>
                    <span className="flex w-full items-center gap-1 text-sm font-medium text-primary sm:w-auto dark:text-accent">
                      {PROCHAINE_ACTION[d.statut]} <ArrowRightIcon className="size-3.5" aria-hidden />
                    </span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </Section>
        )}

        {lit && (
          <Section>
            <TitreSection>Circuit des dossiers</TitreSection>
            <CircuitDossiers comptes={Object.fromEntries(parStatut)} />
          </Section>
        )}

        {lit && (
          <Section>
            <TitreSection aside={liste.length > 0 && (
              <Link href="/dossiers" className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                Tous les dossiers <ArrowRightIcon className="size-3.5" aria-hidden />
              </Link>
            )}>
              Derniers dossiers
            </TitreSection>
            <Card className="py-0 shadow-xs">
              {liste.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Aucun dossier pour l’instant.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4">Dossier</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead className="hidden sm:table-cell">Reçu</TableHead>
                      <TableHead className="hidden pr-4 text-right sm:table-cell">Statut</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {liste.slice(0, 8).map((d) => (
                      <TableRow key={d.id} className="relative">
                        <TableCell className="pl-4">
                          {/* Le lien couvre toute la ligne */}
                          <Link href={`/dossiers/${d.id}`} className="font-medium text-primary after:absolute after:inset-0 hover:underline dark:text-foreground">
                            {d.numero}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-56 max-sm:pr-4">
                          <span className="block truncate">{d.clients?.raison_sociale}</span>
                          <span className="block truncate text-xs text-muted-foreground">{d.service}</span>
                          <StatutBadge statut={d.statut} className="mt-1 sm:hidden" />
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground sm:table-cell" title={formatDate(d.date_reception)}>
                          {formatDepuis(d.date_reception)}
                        </TableCell>
                        <TableCell className="hidden pr-4 text-right sm:table-cell">
                          <StatutBadge statut={d.statut} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </Section>
        )}

        {!lit && !ind && (
          <Section>
            <Card className="shadow-xs">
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
