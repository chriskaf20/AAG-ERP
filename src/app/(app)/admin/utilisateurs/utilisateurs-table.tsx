"use client"

import { AccesTemporaire } from "./acces-temporaire"
import * as React from "react"
import { toast } from "sonner"
import { KeyRoundIcon, PencilIcon, SearchIcon, Trash2Icon, UserCheckIcon, UserXIcon } from "lucide-react"
import Link from "next/link"

import { colonnes, DataTable } from "@/components/data-table"
import { AvatarCompte } from "@/components/nav-user"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useFormAction } from "@/hooks/use-form-action"
import { changerAcces, forcerReinitialisation, modifierMotDePasse, modifierProfil, supprimerCompte } from "../actions"

type Utilisateur = {
  id: string
  nom: string
  email: string
  telephone: string | null
  desactive: boolean
  roles: string[]
  photo: string | null
}

const col = colonnes<Utilisateur>()

export function UtilisateursTable({ utilisateurs, moi }: { utilisateurs: Utilisateur[]; moi: string }) {
  const [recherche, setRecherche] = React.useState("")
  const [edition, setEdition] = React.useState<Utilisateur | null>(null)
  const [secret, setSecret] = React.useState<Utilisateur | null>(null)
  const supprimer = React.useCallback(async (u: Utilisateur) => {
    if (!window.confirm(`Supprimer définitivement le compte de ${u.nom} (${u.email}) ? La connexion et les rôles seront supprimés. Les documents et leur historique seront conservés.`)) return
    const r = await supprimerCompte(u.id)
    if (r?.ok) toast.success(r.message)
    else toast.error(r?.message ?? "Suppression non confirmée")
  }, [])
  const basculer = React.useCallback(async (u: Utilisateur) => {
    const actif = u.desactive
    if (!actif && !window.confirm(`Désactiver ${u.nom} ? La connexion sera bloquée ; l’historique est conservé.`)) return
    const r = await changerAcces(u.id, actif)
    if (r?.ok) toast.success(r.message)
    else if (r?.message) toast.error(r.message)
  }, [])

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor("nom", {
          header: "Nom",
          cell: ({ row }) => (
            <div className="flex items-center gap-3">
              <AvatarCompte utilisateur={row.original} className="size-9" />
              <div className="min-w-0">
                <p className="font-medium">
                  {row.original.nom}
                  {row.original.desactive && <Badge variant="destructive" className="ml-2">Désactivé</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">{row.original.email}</p>
              </div>
            </div>
          ),
        }),
        col.display({
          id: "roles",
          header: "Rôles et départements",
          cell: ({ row }) => (
            <Link
              href={`/admin/roles#membre-${row.original.id}`}
              className="flex flex-wrap gap-1 rounded-md hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Gérer les accès de ${row.original.nom} · ${row.original.roles.join(", ")}`}
            >
              {row.original.roles.map((r) => (
                <Badge key={r} variant="outline">
                  {r}
                </Badge>
              ))}
            </Link>
          ),
        }),
        col.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          cell: ({ row }) => (
            <div className="flex justify-end gap-1">
              {row.original.id === moi ? <Link href="/profil" className="text-sm underline">Mon profil</Link> : <>
              <Button variant="ghost" size="icon-sm" title="Modifier les coordonnées et les attributions" onClick={() => setEdition(row.original)}>
                <PencilIcon />
                <span className="sr-only">Modifier {row.original.nom}</span>
              </Button>
              <Button variant="ghost" size="icon-sm" title="Changer le mot de passe" onClick={() => setSecret(row.original)}>
                <KeyRoundIcon />
                <span className="sr-only">Réinitialiser le mot de passe de {row.original.nom}</span>
              </Button>
              <Button variant="ghost" size="icon-sm" title={row.original.desactive ? "Réactiver le compte" : "Désactiver le compte"} onClick={() => basculer(row.original)}>
                {row.original.desactive ? <UserCheckIcon /> : <UserXIcon />}
                <span className="sr-only">{row.original.desactive ? "Réactiver" : "Désactiver"} {row.original.nom}</span>
              </Button>
              <Button variant="destructive" size="icon-sm" title="Supprimer le compte" aria-label={`Supprimer ${row.original.nom}`} onClick={() => supprimer(row.original)}>
                <Trash2Icon />
              </Button></>}
            </div>
          ),
        }),
      ]),
    [basculer, supprimer, moi]
  )

  const filtres = utilisateurs.filter((u) => {
    const q = recherche.trim().toLowerCase()
    return !q || [u.nom, u.email, ...u.roles].some((v) => v.toLowerCase().includes(q))
  })

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          placeholder="Nom, e-mail, rôle ou département…"
          aria-label="Rechercher un utilisateur"
          className="pl-8"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />
      </div>
      <DataTable data={filtres} columns={columns} getRowId={(u) => u.id} />
      <Dialog open={edition !== null} onOpenChange={(o) => !o && setEdition(null)}>
        <DialogContent>
          {edition && <EditionProfil key={edition.id} u={edition} onFini={() => setEdition(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={secret !== null} onOpenChange={(o) => !o && setSecret(null)}>
        <DialogContent>
          {secret && <EditionMotDePasse key={secret.id} u={secret} onFini={() => setSecret(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function EditionProfil({ u, onFini }: { u: Utilisateur; onFini: () => void }) {
  const [etat, onSubmit, enCours] = useFormAction(modifierProfil.bind(null, u.id))
  React.useEffect(() => {
    if (etat?.ok) {
      toast.success(etat.message)
      onFini()
    } else if (etat?.message) toast.error(etat.message)
  }, [etat, onFini])
  return (
    <form onSubmit={onSubmit} noValidate>
      <DialogHeader>
        <DialogTitle>Modifier {u.nom}</DialogTitle>
      </DialogHeader>
      <FieldGroup className="py-4">
        <Field data-invalid={!!etat?.erreurs?.email}>
          <FieldLabel htmlFor="p-email">Adresse de connexion</FieldLabel>
          <Input id="p-email" type="email" name="email" defaultValue={u.email} required />
          <FieldError>{etat?.erreurs?.email?.[0]}</FieldError>
        </Field>
        <Field data-invalid={!!etat?.erreurs?.nom_complet}>
          <FieldLabel htmlFor="p-nom">Nom complet</FieldLabel>
          <Input id="p-nom" name="nom_complet" defaultValue={u.nom} />
          <FieldError>{etat?.erreurs?.nom_complet?.[0]}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="p-tel">Téléphone</FieldLabel>
          <Input id="p-tel" name="telephone" type="tel" maxLength={50} defaultValue={u.telephone ?? ""} />
          <FieldError>{etat?.erreurs?.telephone?.[0]}</FieldError>
        </Field>
        <Link href={`/admin/roles#membre-${u.id}`} className="text-sm underline">Modifier les rôles et départements de {u.nom}</Link>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onFini}>
          Annuler
        </Button>
        <Button type="submit" disabled={enCours}>
          Enregistrer
        </Button>
      </DialogFooter>
    </form>
  )
}

function EditionMotDePasse({ u, onFini }: { u: Utilisateur; onFini: () => void }) {
  const [etat, soumettre, attente] = useFormAction(modifierMotDePasse.bind(null, u.id))
  if (etat?.ok && etat.secretTemporaire) {
    return <>
      <DialogHeader><DialogTitle>Accès de {u.nom}</DialogTitle></DialogHeader>
      <AccesTemporaire secret={etat.secretTemporaire} />
      <DialogFooter><Button onClick={onFini}>Terminer</Button></DialogFooter>
    </>
  }
  return (
    <form onSubmit={soumettre}>
      <DialogHeader><DialogTitle>Mot de passe de {u.nom}</DialogTitle></DialogHeader>
      <Field className="my-4">
        <p className="text-sm text-muted-foreground">Le nouveau mot de passe sera affiché une seule fois. Le titulaire devra le changer dès sa prochaine connexion.</p>
        <FieldError>{etat?.erreurs?.password?.[0] ?? (!etat?.ok && etat?.message)}</FieldError>
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={attente} onClick={async () => {
          if (!window.confirm(`Envoyer un lien de réinitialisation à ${u.email} ?`)) return
          const r = await forcerReinitialisation(u.id)
          if (r?.ok) { toast.success(r.message); onFini() } else toast.error(r?.message)
        }}>Envoyer un lien par email</Button>
        <Button type="submit" disabled={attente}>Générer un mot de passe</Button>
      </DialogFooter>
    </form>
  )
}
