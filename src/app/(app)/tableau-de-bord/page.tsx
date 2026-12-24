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
import { BandeauAccueil, type ChiffreCle } from "@/components/tableau-de-bord/bandeau-accueil"
import { BlocFinances, part } from "@/components/tableau-de-bord/bloc-finances"
import { CircuitDossiers } from "@/components/tableau-de-bord/circuit-dossiers"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { dateFacturation, trancheImpaye } from "@/lib/anciennete-factures"
import { getContexte, getOrgId, getSupabase } from "@/lib/contexte"
import { formatDate, formatDateHeure, formatDepuis, formatJour, formatMontant, formatMontantCourt } from "@/lib/format"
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

/** Lien de titre de carte vers la page complète. */
function LienCarte({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      {children} <ArrowRightIcon className="size-3.5" aria-hidden />
    </Link>
  )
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
      ton: "or",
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
      ton: "bleu",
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
      ton: "vert",
    })
  }
  if (lit) {
    cartes.push({
      libelle: t("statuts.en_verification"),
      valeur: nb("en_verification") + nb("complement_requis"),
      detail: "En vérification ou complément requis",
      icone: <SearchCheckIcon />,
      href: "/dossiers?statut=a_verifier",
      accent: true,
      ton: "orange",
    })
  }
  // « Tout est à jour » : aucun compteur de travail en attente
  const aJour = cartes.some((c) => c.accent) && cartes.every((c) => !c.accent || c.valeur === 0)
  const prenom = ctx.profil?.nom_complet?.trim().split(/\s+/)[0] ?? ""

  // Chiffres clés du bandeau : finances d'abord, puis activité des dossiers
  const chiffres: ChiffreCle[] = []
  if (ind) {
    const tauxEncaissement = part(ind.encaisse_usd, ind.encaisse_usd + ind.impayes_usd)
    chiffres.push(
      { libelle: `Signé ${ind.annee} (HT)`, valeur: formatMontantCourt(ind.ca_signe_ht_usd), detail: `${ind.devis_signes} devis signé(s)`, href: "/rapports", vide: ind.ca_signe_ht_usd === 0 },
      { libelle: "Encaissé", valeur: formatMontantCourt(ind.encaisse_usd), detail: tauxEncaissement === null ? "Aucune facture émise" : `${tauxEncaissement} % encaissé`, href: "/rapports", vide: ind.encaisse_usd === 0 },
      { libelle: "Impayés", valeur: formatMontantCourt(ind.impayes_usd), detail: echus?.montant ? `Dont ${formatMontantCourt(echus.montant)} échus` : "Reste dû sur factures émises", href: a(p, "factures.write") ? "/finance" : "/rapports", enAvant: ind.impayes_usd > 0, vide: ind.impayes_usd === 0 },
    )
  } else if (acomptes && echus) {
    chiffres.push(
      { libelle: "Acomptes à encaisser", valeur: formatMontantCourt(acomptes.montant), detail: `${acomptes.nb} facture(s)`, href: "/finance", vide: acomptes.montant === 0 },
      { libelle: "Impayés échus", valeur: formatMontantCourt(echus.montant), detail: `${echus.nb} facture(s)`, href: "/finance", enAvant: echus.montant > 0, vide: echus.montant === 0 },
    )
  }
  if (lit) {
    const actifs = liste.filter((d) => !STATUTS_TERMINAUX.includes(d.statut)).length
    const compte = (statut: DossierStatut, detail: string): ChiffreCle => ({
      libelle: t(`statuts.${statut}`), valeur: String(nb(statut)), detail, href: `/dossiers?statut=${statut}`, vide: nb(statut) === 0,
    })
    chiffres.push(
      {
        libelle: a(p, "dossiers.read_own") && !a(p, "dossiers.read_all") ? "Mes dossiers actifs" : "Dossiers actifs",
        valeur: String(actifs), detail: `${liste.length} dossier(s) visible(s)`, href: "/dossiers?statut=actifs", vide: actifs === 0,
      },
      compte("en_cours", "Prestations en cours"),
      compte("livre", "À réceptionner"),
      compte("receptionne_a_facturer", "Prêts pour la facture"),
    )
  } else if (ind) {
    chiffres.push({ libelle: `Facturé ${ind.annee} (HT)`, valeur: formatMontantCourt(ind.ca_facture_ht_usd), href: "/rapports", vide: ind.ca_facture_ht_usd === 0 })
  }

  const decisions = [
    ...(verifs ?? []).map((v) => ({
      id: v.id, href: `/dossiers/${v.dossiers.id}?onglet=verification`,
      titre: `F-02 — ${v.dossiers.numero} · ${v.dossiers.clients?.raison_sociale ?? ""}`,
      detail: `Proposition : ${v.decision ? t(`verification.decisions.${v.decision}`) : "—"}`, nature: "Décision",
    })),
    ...(devisAValider ?? []).map((d) => ({
      id: d.id, href: `/dossiers/${d.dossier_id}?onglet=devis`,
      titre: `Devis ${d.numero} v${d.version} · ${d.dossiers?.clients?.raison_sociale ?? ""}`,
      detail: formatMontant(d.total_ttc_usd, "USD"), nature: "À valider",
    })),
    ...(bonsAValider?.data ?? []).map((b) => ({
      id: b.id, href: `/achats#${b.id}`, titre: `Bon de commande · ${b.objet}`,
      detail: formatMontant(b.total_ttc, b.devise), nature: "À valider",
    })),
    ...(devisAEnvoyer ?? []).map((d) => ({
      id: d.id, href: `/dossiers/${d.dossier_id}?onglet=devis`,
      titre: `Devis ${d.numero} v${d.version} · ${d.dossiers?.clients?.raison_sociale ?? ""}`,
      detail: d.depasse_seuil && d.statut !== "valide" ? "En attente de validation du gérant" : formatMontant(d.total_ttc, d.devise),
      nature: "À envoyer",
    })),
  ]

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

  const colonneDroite = !!ind || lit || alertes.length > 0 || (notifs?.length ?? 0) > 0

  return (
    <>
      <SiteHeader titre="Tableau de bord" />
      <div className="flex flex-1 flex-col bg-muted/60 md:rounded-b-xl dark:bg-transparent">
        <PageBody>
          <BandeauAccueil
            titre={prenom ? `Bonjour ${prenom.charAt(0).toLocaleUpperCase("fr-FR")}${prenom.slice(1)}` : "Bonjour"}
            sousTitre={[formatJour(), ...ctx.roles.map((r) => t(`roles.${r}`))].join(" · ")}
            action={a(p, "dossiers.create") ? (
              <ButtonLink href="/dossiers/nouveau" className="bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90">
                <PlusIcon data-icon="inline-start" />
                Nouveau dossier
              </ButtonLink>
            ) : undefined}
            chiffres={chiffres.slice(0, 4)}
            raccourcis={raccourcis}
          />

          {sauvegarde && (
            <Section>
              <div role="status" className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-card px-4 py-2.5 text-sm ring-1 ring-foreground/10",
                enRetardSauvegarde && "bg-warning/10 ring-warning/40"
              )}>
                {enRetardSauvegarde
                  ? <TriangleAlertIcon className="size-4 shrink-0 text-warning" aria-hidden />
                  : <ArchiveIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                <p className="min-w-0 flex-[1_1_16rem]">
                  <span className="font-medium">Sauvegarde hors site : </span>
                  {sauvegarde.dernier_telechargement
                    ? `dernier téléchargement le ${formatDateHeure(sauvegarde.dernier_telechargement)}.`
                    : "l’archive n’a encore jamais été téléchargée."}
                  {(sauvegarde.jours_sans_telechargement ?? 0) > 8 && " Rangez-la dans le Drive."}
                </p>
                {sauvegarde.derniere_archive && (
                  <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/sauvegardes/${sauvegarde.derniere_archive}`}>
                    Télécharger l’archive du {formatDate(sauvegarde.derniere_archive)}
                  </a>
                )}
              </div>
            </Section>
          )}

          <Section className={cn("grid items-start gap-4 md:gap-6", colonneDroite && "@4xl/main:grid-cols-[minmax(0,1fr)_20rem] @6xl/main:grid-cols-[minmax(0,1fr)_23rem]")}>
            <div className="flex min-w-0 flex-col gap-4 md:gap-6">
              {cartes.length > 0 && (
                <section>
                  <TitreSection aside={aJour && (
                    <span className="flex items-center gap-1.5 text-success">
                      <CircleCheckIcon className="size-4" aria-hidden /> Tout est à jour
                    </span>
                  )}>
                    À traiter
                  </TitreSection>
                  <SectionCards
                    cartes={cartes}
                    className="px-0 lg:px-0 @3xl/main:grid-cols-2 @7xl/main:grid-cols-4 [&>*:last-child:nth-child(odd)]:col-span-2"
                  />
                </section>
              )}

              {decisions.length > 0 && (
                <Card className="gap-0 py-0 shadow-xs ring-accent/50">
                  <CardHeader className="border-b py-(--card-spacing)">
                    <CardTitle id="a-traiter" className="scroll-mt-24">Décisions et envois en attente</CardTitle>
                    <CardDescription>Du plus ancien au plus récent</CardDescription>
                  </CardHeader>
                  <ul className="divide-y">
                    {decisions.map((d) => (
                      <li key={`${d.nature}-${d.id}`}>
                        <Link href={d.href} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-(--card-spacing) py-2.5 transition-colors hover:bg-muted/50">
                          <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent-foreground dark:text-accent">{d.nature}</span>
                          <span className="min-w-0 truncate font-medium max-sm:order-last max-sm:basis-full sm:flex-1">{d.titre}</span>
                          <span className="text-sm text-muted-foreground tabular-nums max-sm:ml-auto">{d.detail}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {mesDossiers.length > 0 && (
                <Card className="gap-0 py-0 shadow-xs">
                  <CardHeader className="border-b py-(--card-spacing)">
                    <CardTitle>Mes dossiers et prochaines actions</CardTitle>
                  </CardHeader>
                  <ul className="divide-y">
                    {mesDossiers.map((d) => (
                      <li key={d.id}>
                        <Link href={`/dossiers/${d.id}?onglet=${onglets[d.statut] ?? "resume"}`} className="flex flex-wrap items-center gap-2 px-(--card-spacing) py-2.5 transition-colors hover:bg-muted/50">
                          <span className="font-medium">{d.numero}</span>
                          <StatutBadge statut={d.statut} />
                          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{d.clients?.raison_sociale}</span>
                          <span className="flex w-full items-center gap-1 text-sm font-medium text-primary sm:w-auto dark:text-accent">
                            {PROCHAINE_ACTION[d.statut]} <ArrowRightIcon className="size-3.5" aria-hidden />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {lit && (
                <Card className="gap-0 py-0 shadow-xs">
                  <CardHeader className="border-b py-(--card-spacing)">
                    <CardTitle>Derniers dossiers</CardTitle>
                    {liste.length > 0 && <CardAction><LienCarte href="/dossiers">Tous les dossiers</LienCarte></CardAction>}
                  </CardHeader>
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
                        {liste.slice(0, 6).map((d) => (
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
              )}

              {!lit && !ind && (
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
              )}
            </div>

            {colonneDroite && (
              <aside className="flex min-w-0 flex-col gap-4 md:gap-6">
                <BlocFinances indicateurs={ind} acomptes={acomptes} echus={echus} />
                {lit && <CircuitDossiers comptes={Object.fromEntries(parStatut)} />}

                {alertes.map((groupe) => (
                  <Card key={groupe.titre} size="sm" className="shadow-xs">
                    <CardHeader><CardTitle>{groupe.titre}</CardTitle></CardHeader>
                    <CardContent>
                      <ul className="grid gap-2.5 text-sm">
                        {groupe.elements.map((element) => (
                          <li key={element.id}>
                            <Link href={element.href} className="font-medium hover:underline underline-offset-2">{element.titre}</Link>
                            <p className="text-xs text-muted-foreground">{element.detail}</p>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                ))}

                {(notifs?.length ?? 0) > 0 && (
                  <Card size="sm" className="shadow-xs">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <BellIcon className="size-4 text-accent" aria-hidden /> Notifications
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col divide-y">
                      {notifs!.map((n) => (
                        <Link key={n.id} href={n.lien ?? "#"} className="flex flex-col py-2 first:pt-0 last:pb-0 hover:text-primary">
                          <span className="text-sm font-medium">{n.titre}</span>
                          {n.message && <span className="text-xs text-muted-foreground">{n.message}</span>}
                        </Link>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </aside>
            )}
          </Section>
        </PageBody>
      </div>
    </>
  )
}
