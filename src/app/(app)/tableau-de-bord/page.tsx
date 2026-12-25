import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import {
  ArchiveIcon,
  CalendarDaysIcon,
  ClipboardCheckIcon,
  FolderOpenIcon,
  HandCoinsIcon,
  PlusIcon,
  ReceiptTextIcon,
  SearchCheckIcon,
  SendIcon,
  TriangleAlertIcon,
  UserCheckIcon,
  WalletIcon,
} from "lucide-react"

import { ButtonLink } from "@/components/button-link"
import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { AnneauPhases } from "@/components/tableau-de-bord/anneau-phases"
import { ATraiter, DerniersDossiers, ServicesVendus, type Compteur, type Tache } from "@/components/tableau-de-bord/blocs-accueil"
import { CartesChiffres, variation, type ChiffreCle, type Evolution } from "@/components/tableau-de-bord/cartes-chiffres"
import { CourbeChiffreAffaires } from "@/components/tableau-de-bord/courbe-chiffre-affaires"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { dateFacturation, trancheImpaye } from "@/lib/anciennete-factures"
import { getContexte, getOrgId, getSupabase } from "@/lib/contexte"
import { formatDate, formatDateHeure, formatJour, formatMontant, formatMontantCourt } from "@/lib/format"
import { accueil } from "@/lib/navigation"
import { comparaisonMensuelle } from "@/lib/periodes-indicateurs"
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

const ONGLETS: Partial<Record<DossierStatut, string>> = {
  en_verification: "verification",
  complement_requis: "client",
  accepte: "devis",
  devis_envoye: "devis",
  en_cours: "execution",
  livre: "reception",
  reserves: "reception",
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

  const [bonsAValider, archive, tendances] = await Promise.all([
    a(p, "achats.validate") ? supabase.from("bons_commande")
      .select("id, objet, devise, total_ttc").eq("organization_id", orgId).eq("statut", "a_valider").order("created_at") : null,
    ctx.roles.includes("super_admin") ? supabase.rpc("etat_sauvegardes") : null,
    // Courbes : facultatives, le tableau de bord reste utilisable sans elles
    a(p, "reports.read") ? supabase.rpc("rapport_tendances", { p_org: orgId }) : null,
  ])
  if (bonsAValider?.error || archive?.error) throw bonsAValider?.error ?? archive?.error
  const tend = tendances?.data ?? null
  const sauvegarde = archive?.data?.[0] ?? null
  const lit = aUne(p, ...LECTURE_DOSSIERS)
  const acc = brut
  const ind = acc.indicateurs
  const liste = acc.dossiers ?? []
  const verifs = acc.verifs ?? []
  const devisAValider = acc.devis_a_valider ?? []
  const devisAEnvoyer = acc.devis_a_envoyer ?? []

  const parStatut = new Map<DossierStatut, number>()
  const nb = (s: DossierStatut) => parStatut.get(s) ?? 0
  for (const dossier of liste) parStatut.set(dossier.statut, nb(dossier.statut) + 1)
  const actifs = liste.filter((d) => !STATUTS_TERMINAUX.includes(d.statut)).length

  // Factures ouvertes (finance) : acomptes et impayés échus
  const usd = (m: number, devise: string, taux: number) => (devise === "CDF" ? m / taux : m)
  let acomptes: { montant: number; nb: number } | undefined
  let echus: { montant: number; nb: number } | undefined
  let brouillons = 0
  if (a(p, "factures.write") && acc.factures) {
    const ouvertes = acc.factures.filter((f) => !["brouillon", "payee", "annulee"].includes(f.statut) && (f.solde_du ?? 0) > 0)
    const somme = (l: typeof ouvertes) => ({ montant: l.reduce((s, f) => s + usd(f.solde_du ?? 0, f.devise, f.taux_cdf), 0), nb: l.length })
    const aujourdHui = dateFacturation()
    acomptes = somme(ouvertes.filter((f) => f.type === "acompte"))
    echus = somme(ouvertes.filter((f) => trancheImpaye(f.echeance, aujourdHui) !== "non_echu"))
    brouillons = acc.factures.filter((f) => f.statut === "brouillon").length
  }

  // Évolution du mois en cours face à la même période du mois précédent
  const periode = comparaisonMensuelle()
  const evolution = (cle: "signe_ht_usd" | "encaisse_usd", hausseBonne = true): Evolution | undefined => {
    if (!tend) return undefined
    const courant = tend.courant[cle]
    const precedent = tend.precedent[cle]
    return {
      pct: variation(courant, precedent),
      hausseBonne,
      texte: courant > 0 ? "Nouveau ce mois-ci" : "Aucun mouvement ce mois-ci",
      titre: `Du 1er au ${periode.jour} ${periode.mois}, comparé au 1er–${periode.jourPrecedent} ${periode.moisPrecedent} (Lubumbashi)`,
    }
  }
  const serie = (cle: "signe_ht_usd" | "encaisse_usd") => tend?.mois.map((m) => m[cle])

  const chiffres: ChiffreCle[] = []
  if (ind) {
    chiffres.push(
      { libelle: `Chiffre d’affaires signé ${ind.annee}`, valeur: formatMontantCourt(ind.ca_signe_ht_usd), icone: <HandCoinsIcon />,
        href: "/rapports", plein: true, detail: `${ind.devis_signes} devis signé(s), hors taxes`, evolution: evolution("signe_ht_usd"), serie: serie("signe_ht_usd") },
      { libelle: "Encaissé", valeur: formatMontantCourt(ind.encaisse_usd), icone: <WalletIcon />, href: "/rapports",
        vide: ind.encaisse_usd === 0, detail: "Paiements reçus cette année", evolution: evolution("encaisse_usd"), serie: serie("encaisse_usd") },
      { libelle: "Impayés", valeur: formatMontantCourt(ind.impayes_usd), icone: <ReceiptTextIcon />,
        href: a(p, "factures.write") ? "/finance" : "/rapports", vide: ind.impayes_usd === 0,
        detail: echus?.montant ? `Dont ${formatMontantCourt(echus.montant)} échus` : "Reste dû sur factures émises" },
    )
  } else if (acomptes && echus) {
    chiffres.push(
      { libelle: "Acomptes à encaisser", valeur: formatMontantCourt(acomptes.montant), icone: <WalletIcon />, href: "/finance",
        plein: true, detail: `${acomptes.nb} facture(s)` },
      { libelle: "Impayés échus", valeur: formatMontantCourt(echus.montant), icone: <ReceiptTextIcon />, href: "/finance",
        vide: echus.montant === 0, detail: `${echus.nb} facture(s)` },
    )
  }
  if (lit) {
    const compte = (statut: DossierStatut, detail: string, icone: React.ReactNode): ChiffreCle => ({
      libelle: t(`statuts.${statut}`), valeur: String(nb(statut)), icone, href: `/dossiers?statut=${statut}`, vide: nb(statut) === 0, detail,
    })
    chiffres.push(
      {
        libelle: a(p, "dossiers.read_own") && !a(p, "dossiers.read_all") ? "Mes dossiers actifs" : "Dossiers actifs",
        valeur: String(actifs), icone: <FolderOpenIcon />, href: "/dossiers?statut=actifs", plein: chiffres.length === 0,
        detail: `${liste.length} dossier(s) visible(s)`,
      },
      compte("en_cours", "Prestations en cours", <ClipboardCheckIcon />),
      compte("livre", "À réceptionner", <SendIcon />),
      compte("receptionne_a_facturer", "Prêts pour la facture", <ReceiptTextIcon />),
    )
  }

  const compteurs: Compteur[] = []
  if (a(p, "dossiers.decide") || a(p, "devis.validate")) {
    compteurs.push({ libelle: "Validations", valeur: verifs.length + devisAValider.length, icone: <UserCheckIcon /> })
  }
  if (a(p, "devis.send")) compteurs.push({ libelle: "Devis à envoyer", valeur: devisAEnvoyer.length, icone: <SendIcon />, href: "/devis" })
  if (a(p, "factures.write")) compteurs.push({ libelle: "Factures brouillon", valeur: brouillons, icone: <ClipboardCheckIcon />, href: "/factures?statut=brouillon" })
  if (lit) {
    compteurs.push({ libelle: "En vérification", valeur: nb("en_verification") + nb("complement_requis"), icone: <SearchCheckIcon />,
      href: "/dossiers?statut=a_verifier" })
  }

  const taches: Tache[] = [
    ...verifs.map((v) => ({
      cle: `f02-${v.id}`, nature: "Décision", href: `/dossiers/${v.dossiers.id}?onglet=verification`,
      titre: `F-02 — ${v.dossiers.numero} · ${v.dossiers.clients?.raison_sociale ?? ""}`,
      detail: `Proposition : ${v.decision ? t(`verification.decisions.${v.decision}`) : "—"}`,
    })),
    ...devisAValider.map((d) => ({
      cle: `valider-${d.id}`, nature: "À valider", href: `/dossiers/${d.dossier_id}?onglet=devis`,
      titre: `Devis ${d.numero} v${d.version} · ${d.dossiers?.clients?.raison_sociale ?? ""}`, detail: formatMontant(d.total_ttc_usd, "USD"),
    })),
    ...(bonsAValider?.data ?? []).map((b) => ({
      cle: `bc-${b.id}`, nature: "À valider", href: `/achats#${b.id}`, titre: `Bon de commande · ${b.objet}`, detail: formatMontant(b.total_ttc, b.devise),
    })),
    ...devisAEnvoyer.map((d) => ({
      cle: `envoyer-${d.id}`, nature: "À envoyer", href: `/dossiers/${d.dossier_id}?onglet=devis`,
      titre: `Devis ${d.numero} v${d.version} · ${d.dossiers?.clients?.raison_sociale ?? ""}`,
      detail: d.depasse_seuil && d.statut !== "valide" ? "En attente de validation du gérant" : formatMontant(d.total_ttc, d.devise),
    })),
    ...(acc.missions_jour ?? []).map((m) => ({
      cle: `mission-${m.id}`, nature: "Mission", href: `/missions/${m.id}`, titre: m.titre, detail: formatDateHeure(m.debut),
    })),
    ...(acc.reserves_echeance ?? []).map((r) => ({
      cle: `reserve-${r.id}`, nature: "Réserve", href: `/dossiers/${r.dossier_id}?onglet=reception`,
      titre: `${r.numero} · ${r.description}`, detail: `Échéance le ${formatDate(r.date_limite)}`,
    })),
    ...(acc.points_retard ?? []).map((d) => ({
      cle: `retard-${d.id}`, nature: "Retard", href: `/dossiers/${d.id}?onglet=execution`,
      titre: [d.numero, d.client].filter(Boolean).join(" · "),
      detail: d.dernier_point ? `Dernier point le ${formatDate(d.dernier_point)}` : `En cours depuis le ${formatDate(d.depuis)}`,
    })),
    ...(a(p, "dossiers.verify")
      ? liste.filter((d) => (d.responsable_id === ctx.userId || d.coresponsable) && PROCHAINE_ACTION[d.statut]).map((d) => ({
          cle: `mien-${d.id}`, nature: "Mon dossier", href: `/dossiers/${d.id}?onglet=${ONGLETS[d.statut] ?? "resume"}`,
          titre: `${d.numero} · ${d.clients?.raison_sociale ?? ""}`, detail: PROCHAINE_ACTION[d.statut],
        }))
      : []),
  ]

  const prenom = ctx.profil?.nom_complet?.trim().split(/\s+/)[0] ?? ""
  const enRetardSauvegarde = !!sauvegarde && (sauvegarde.jours_sans_telechargement === null || sauvegarde.jours_sans_telechargement > 8)
  const recents = liste.slice(0, 5).map((d) => ({
    id: d.id, numero: d.numero, client: d.clients?.raison_sociale ?? null, service: d.service, statut: d.statut, recu: d.date_reception,
  }))

  const blocATraiter = compteurs.length > 0 || taches.length > 0 ? <ATraiter compteurs={compteurs} taches={taches} /> : null
  const blocDerniers = lit ? <DerniersDossiers dossiers={recents} /> : null
  const blocAnneau = lit ? <AnneauPhases comptes={Object.fromEntries(parStatut)} /> : null
  const blocServices = tend && ind ? <ServicesVendus annee={ind.annee} services={tend.services} total={tend.services_total_ht_usd} /> : null
  // Avec la courbe : la ligne 2 réunit courbe et anneau ; sinon, l'anneau rejoint la ligne du bas
  const ligneBas = [blocATraiter, blocDerniers, tend ? blocServices : blocAnneau].filter(Boolean)

  return (
    <>
      <SiteHeader titre="Tableau de bord" />
      <div className="flex flex-1 flex-col bg-background md:rounded-b-2xl">
        <PageBody>
          <Section>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <p className="atlas-eyebrow flex items-center gap-2"><span className="size-1.5 rounded-full bg-accent" aria-hidden /> Vue d’ensemble</p>
                <h2 className="text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-[2.2rem]">{prenom ? `Bonjour ${prenom.charAt(0).toLocaleUpperCase("fr-FR")}${prenom.slice(1)}` : "Bonjour"}</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">Voici l’activité de {ctx.organisation.nom}, en un coup d’œil.</p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <span className="flex h-10 min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground"><CalendarDaysIcon className="size-4 shrink-0 text-primary dark:text-accent" aria-hidden />{formatJour()}</span>
                {a(p, "dossiers.create") && <ButtonLink href="/dossiers/nouveau" className="h-10 grow bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90 sm:grow-0"><PlusIcon data-icon="inline-start" className="text-sidebar-primary" /> Nouveau dossier</ButtonLink>}
              </div>
            </div>
          </Section>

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
                  <span className="font-medium">Archive hebdomadaire (JSON) : </span>
                  {sauvegarde.dernier_telechargement
                    ? `dernier téléchargement le ${formatDateHeure(sauvegarde.dernier_telechargement)}.`
                    : "l’archive n’a encore jamais été téléchargée."}
                  {(sauvegarde.jours_sans_telechargement ?? 0) > 8 && " Vérifiez la copie chiffrée hors site avec les pièces."}
                </p>
                {sauvegarde.derniere_archive && (
                  <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/sauvegardes/${sauvegarde.derniere_archive}`}>
                    Télécharger le JSON du {formatDate(sauvegarde.derniere_archive)}
                  </a>
                )}
              </div>
            </Section>
          )}

          {chiffres.length > 0 && (
            <Section>
              <CartesChiffres chiffres={chiffres.slice(0, 4)} />
            </Section>
          )}

          {tend && (
            <Section className="grid items-stretch gap-4 @5xl/main:grid-cols-3">
              <div className="min-w-0 @5xl/main:col-span-2">
                <CourbeChiffreAffaires
                  points={tend.mois.map((m) => ({ mois: m.mois, facture: m.facture_ht_usd, encaisse: m.encaisse_usd, signe: m.signe_ht_usd }))}
                />
              </div>
              {blocAnneau ?? blocServices}
            </Section>
          )}

          {chiffres.length > 4 && (
            <Section className="space-y-3">
              <div className="atlas-eyebrow">Suivi opérationnel</div>
              <CartesChiffres chiffres={chiffres.slice(4)} compact />
            </Section>
          )}

          {ligneBas.length > 0 && (
            <Section className={cn("grid items-start gap-4 @3xl/main:grid-cols-2", ligneBas.length >= 3 && "@5xl/main:grid-cols-3")}>
              {ligneBas}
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
      </div>
    </>
  )
}
