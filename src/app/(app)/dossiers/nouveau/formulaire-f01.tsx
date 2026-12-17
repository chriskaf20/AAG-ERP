"use client"

import * as React from "react"
import { ChevronDownIcon } from "lucide-react"
import { useTranslations } from "next-intl"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useFormAction } from "@/hooks/use-form-action"
import type { Membre } from "@/lib/membres"
import { creerDossier } from "../actions"
import { ChoixResponsables } from "../responsables"

type Contact = { id: string; nom: string; fonction: string | null; telephone: string | null; email: string | null }
type Client = {
  id: string
  raison_sociale: string
  type: "entreprise" | "particulier"
  adresse: string | null
  telephone: string | null
  email: string | null
  contacts: Contact[]
}
type ServiceCatalogue = { nom: string; department_id: string | null }

const CANAUX = ["visite", "appel", "whatsapp", "email", "site_web"] as const
const PIECES = ["rccm", "id_nat", "nif", "piece_identite", "autre"] as const
const NOUVEAU = "nouveau"
// Champs rangés dans « Plus de détails » : une erreur sur l'un d'eux ouvre la section.
const CHAMPS_DETAILS = [
  "date_reception", "delai_souhaite", "budget_indicatif", "client_adresse", "client_email", "contact_fonction",
  "contact_email", "responsable_id", "coresponsables", "type_site_web", "pieces_autres",
]

function aujourdhui() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lubumbashi" }).format(new Date())
}

const PUCE =
  "flex cursor-pointer items-center rounded-lg border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"

/** Boutons radio compacts : canal, département, type de client. */
function Puces({ nom, options, valeur, defaut, onChange }: {
  nom: string
  options: { valeur: string; libelle: string }[]
  valeur?: string
  defaut?: string
  onChange?: (v: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.valeur} className={PUCE}>
          <input type="radio" name={nom} value={o.valeur} className="sr-only"
            {...(onChange ? { checked: valeur === o.valeur, onChange: () => onChange(o.valeur) } : { defaultChecked: defaut === o.valeur })} />
          {o.libelle}
        </label>
      ))}
    </div>
  )
}

export function FormulaireF01({
  demandeId,
  clients,
  departements,
  responsables,
  tousDepartements = departements,
  services,
  userId,
  devise,
}: {
  demandeId: string
  clients: Client[]
  departements: { id: string; code: string; nom: string }[]
  responsables: Membre[]
  tousDepartements?: { id: string; code: string }[]
  services: ServiceCatalogue[]
  userId: string
  devise: "USD" | "CDF"
}) {
  const t = useTranslations()
  const [etat, action, enCours] = useFormAction(creerDossier)
  const err = etat?.erreurs ?? {}
  const e = (k: string) => err[k]?.[0]
  const invalide = (k: string) => !!err[k]

  const [idOuverture] = React.useState(demandeId)
  const [clientId, setClientId] = React.useState(clients.length === 0 ? NOUVEAU : "")
  const [contactId, setContactId] = React.useState("")
  const [departement, setDepartement] = React.useState(departements.length === 1 ? departements[0]!.id : "")
  const [service, setService] = React.useState("")
  const [pieces, setPieces] = React.useState<string[]>([])
  const [details, setDetails] = React.useState(false)

  // Ajustement pendant le rendu (sans effet) : une erreur dans une section repliée l'ouvre.
  const [etatVu, setEtatVu] = React.useState(etat)
  if (etat !== etatVu) {
    setEtatVu(etat)
    if (CHAMPS_DETAILS.some((k) => etat?.erreurs?.[k])) setDetails(true)
  }

  const nouveauClient = clientId === NOUVEAU
  const client = clients.find((c) => c.id === clientId)
  const nouveauContact = nouveauClient || !contactId
  const codeDepartement = departements.find((d) => d.id === departement)?.code
  const suggestions = services.filter((s) => s.department_id === departement && s.nom !== service)
  const moi = responsables.find((m) => m.id === userId)
  const responsableParDefaut = departement && moi?.departementsOperations.includes(departement) ? userId : undefined

  return (
    <form onSubmit={action} noValidate className="flex flex-col gap-5">
      {etat?.message && !etat.ok && (
        <Alert variant="destructive">
          <AlertDescription>{etat.message}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="demande_id" value={idOuverture} />
      <input type="hidden" name="nouveau_client" value={nouveauClient ? "1" : "0"} />
      <input type="hidden" name="client_id" value={nouveauClient ? "" : clientId} />
      <input type="hidden" name="client_nom" value={client?.raison_sociale ?? ""} />

      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={invalide("client_id")}>
          <FieldLabel htmlFor="choix-client">Client</FieldLabel>
          <NativeSelect id="choix-client" value={clientId} className="w-full" aria-invalid={invalide("client_id")}
            onChange={(ev) => {
              const id = ev.target.value
              setClientId(id)
              setContactId(clients.find((c) => c.id === id)?.contacts[0]?.id ?? "")
            }}>
            <NativeSelectOption value="">— Choisir un client —</NativeSelectOption>
            <NativeSelectOption value={NOUVEAU}>+ Nouveau client</NativeSelectOption>
            {clients.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>{c.raison_sociale}</NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError>{e("client_id")}</FieldError>
        </Field>

        {nouveauClient ? (
          <Field data-invalid={invalide("client_raison_sociale")}>
            <FieldLabel htmlFor="client_raison_sociale">Nom ou raison sociale</FieldLabel>
            <Input id="client_raison_sociale" name="client_raison_sociale" autoComplete="organization"
              aria-invalid={invalide("client_raison_sociale")} />
            <FieldError>{e("client_raison_sociale")}</FieldError>
          </Field>
        ) : (
          <Field>
            <FieldLabel htmlFor="contact_id">Personne de contact</FieldLabel>
            <NativeSelect id="contact_id" name="contact_id" value={contactId} disabled={!client} className="w-full"
              onChange={(ev) => setContactId(ev.target.value)}>
              <NativeSelectOption value="">+ Nouveau contact</NativeSelectOption>
              {client?.contacts.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.nom}{c.fonction ? ` — ${c.fonction}` : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}

        {nouveauClient && (
          <>
            <Field>
              <FieldLabel htmlFor="client_telephone">Téléphone du client</FieldLabel>
              <Input id="client_telephone" name="client_telephone" type="tel" inputMode="tel" autoComplete="tel" />
            </Field>
            <FieldSet>
              <FieldLegend variant="label">Type de client</FieldLegend>
              <Puces nom="client_type" defaut="entreprise"
                options={[{ valeur: "entreprise", libelle: "Entreprise" }, { valeur: "particulier", libelle: "Particulier" }]} />
            </FieldSet>
          </>
        )}

        {nouveauContact && (
          <>
            <Field data-invalid={invalide("contact_nom")}>
              <FieldLabel htmlFor="contact_nom">Nom du contact</FieldLabel>
              <Input id="contact_nom" name="contact_nom" aria-invalid={invalide("contact_nom")}
                placeholder="Facultatif : par défaut, le client" />
              <FieldError>{e("contact_nom")}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="contact_telephone">Téléphone du contact</FieldLabel>
              <Input id="contact_telephone" name="contact_telephone" type="tel" inputMode="tel" />
            </Field>
          </>
        )}
        {client && !nouveauContact && (
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {[client.contacts.find((c) => c.id === contactId)?.telephone ?? client.telephone,
              client.contacts.find((c) => c.id === contactId)?.email ?? client.email]
              .filter(Boolean).join(" · ") || "Coordonnées non renseignées"}
          </p>
        )}

        <FieldSet className="sm:col-span-2" data-invalid={invalide("department_id")}>
          <FieldLegend variant="label">Département</FieldLegend>
          <Puces nom="department_id" valeur={departement} onChange={(v) => { setDepartement(v); setService("") }}
            options={departements.map((d) => ({ valeur: d.id, libelle: `${d.code} — ${d.nom}` }))} />
          <FieldError>{e("department_id")}</FieldError>
        </FieldSet>

        <Field className="sm:col-span-2" data-invalid={invalide("service")}>
          <FieldLabel htmlFor="service">Service demandé</FieldLabel>
          <Input id="service" name="service" value={service} onChange={(ev) => setService(ev.target.value)}
            aria-invalid={invalide("service")} aria-describedby={suggestions.length ? "service-catalogue" : undefined} />
          {suggestions.length > 0 && (
            <div id="service-catalogue" className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Catalogue :</span>
              {suggestions.map((s) => (
                <Button key={s.nom} type="button" variant="outline" size="xs" onClick={() => setService(s.nom)}>
                  {s.nom}
                </Button>
              ))}
            </div>
          )}
          <FieldError>{e("service")}</FieldError>
        </Field>

        <Field className="sm:col-span-2" data-invalid={invalide("besoin")}>
          <FieldLabel htmlFor="besoin">Besoin du client</FieldLabel>
          <Textarea id="besoin" name="besoin" rows={3} aria-invalid={invalide("besoin")}
            placeholder="Quoi, où, quelle quantité, pour quand" />
          <FieldError>{e("besoin")}</FieldError>
        </Field>

        <FieldSet className="sm:col-span-2" data-invalid={invalide("canal")}>
          <FieldLegend variant="label">Reçu par</FieldLegend>
          <Puces nom="canal" defaut="appel" options={CANAUX.map((c) => ({ valeur: c, libelle: t(`canaux.${c}`) }))} />
          <FieldError>{e("canal")}</FieldError>
        </FieldSet>
      </FieldGroup>

      <details open={details} onToggle={(ev) => setDetails(ev.currentTarget.open)} className="group rounded-xl border">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          Plus de détails
          <span className="truncate font-normal text-muted-foreground">date, délai, budget, responsables, pièces</span>
          <ChevronDownIcon aria-hidden className="ml-auto size-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <FieldGroup className="grid gap-4 border-t p-4 sm:grid-cols-2">
          <Field data-invalid={invalide("date_reception")}>
            <FieldLabel htmlFor="date_reception">Date de réception</FieldLabel>
            <Input id="date_reception" name="date_reception" type="date" defaultValue={aujourdhui()} required />
            <FieldError>{e("date_reception")}</FieldError>
          </Field>
          <Field data-invalid={invalide("delai_souhaite")}>
            <FieldLabel htmlFor="delai_souhaite">Délai souhaité</FieldLabel>
            <Input id="delai_souhaite" name="delai_souhaite" type="date" />
            <FieldError>{e("delai_souhaite")}</FieldError>
          </Field>
          <Field data-invalid={invalide("budget_indicatif")}>
            <FieldLabel htmlFor="budget_indicatif">Budget indicatif</FieldLabel>
            <div className="flex gap-2">
              <Input id="budget_indicatif" name="budget_indicatif" inputMode="decimal" className="flex-1" />
              <NativeSelect name="budget_devise" defaultValue={devise} aria-label="Devise">
                <NativeSelectOption value="USD">USD</NativeSelectOption>
                <NativeSelectOption value="CDF">CDF</NativeSelectOption>
              </NativeSelect>
            </div>
            <FieldError>{e("budget_indicatif")}</FieldError>
          </Field>
          {codeDepartement === "DIG" && (
            <Field data-invalid={invalide("type_site_web")}>
              <FieldLabel htmlFor="type_site_web">Type de projet web</FieldLabel>
              <NativeSelect id="type_site_web" name="type_site_web" className="w-full" aria-invalid={invalide("type_site_web")}>
                <NativeSelectOption value="">Selon le service demandé</NativeSelectOption>
                <NativeSelectOption value="creation">Création de site web</NativeSelectOption>
                <NativeSelectOption value="refonte">Refonte de site web</NativeSelectOption>
              </NativeSelect>
              <FieldError>{e("type_site_web")}</FieldError>
            </Field>
          )}

          {nouveauClient && (
            <>
              <Field>
                <FieldLabel htmlFor="client_adresse">Adresse du client</FieldLabel>
                <Input id="client_adresse" name="client_adresse" autoComplete="street-address" />
              </Field>
              <Field data-invalid={invalide("client_email")}>
                <FieldLabel htmlFor="client_email">Email du client</FieldLabel>
                <Input id="client_email" name="client_email" type="email" inputMode="email" />
                <FieldError>{e("client_email")}</FieldError>
              </Field>
            </>
          )}
          {nouveauContact && (
            <>
              <Field>
                <FieldLabel htmlFor="contact_fonction">Fonction du contact</FieldLabel>
                <Input id="contact_fonction" name="contact_fonction" />
              </Field>
              <Field data-invalid={invalide("contact_email")}>
                <FieldLabel htmlFor="contact_email">Email du contact</FieldLabel>
                <Input id="contact_email" name="contact_email" type="email" inputMode="email" />
                <FieldError>{e("contact_email")}</FieldError>
              </Field>
            </>
          )}

          <div className="grid gap-1 sm:col-span-2">
            <ChoixResponsables key={departement} membres={responsables} userId={userId} defaut={responsableParDefaut}
              departement={departement} departements={tousDepartements} />
            <FieldError>{e("responsable_id") ?? e("coresponsables")}</FieldError>
          </div>

          <FieldSet className="sm:col-span-2">
            <FieldLegend variant="label">Pièces reçues</FieldLegend>
            <FieldDescription>Les fichiers se déposent ensuite dans la fiche du client ou du dossier.</FieldDescription>
            <div className="grid gap-2 sm:grid-cols-2">
              {PIECES.map((p) => (
                <Field key={p} orientation="horizontal">
                  <Checkbox id={`piece-${p}`} name="pieces_recues" value={p} checked={pieces.includes(p)}
                    onCheckedChange={(v) => setPieces((l) => (v ? [...l, p] : l.filter((x) => x !== p)))} />
                  <FieldLabel htmlFor={`piece-${p}`} className="font-normal">{t(`pieces.${p}`)}</FieldLabel>
                </Field>
              ))}
            </div>
          </FieldSet>
          {pieces.includes("autre") && (
            <Field data-invalid={invalide("pieces_autres")}>
              <FieldLabel htmlFor="pieces_autres">Autres pièces (préciser)</FieldLabel>
              <Input id="pieces_autres" name="pieces_autres" />
              <FieldError>{e("pieces_autres")}</FieldError>
            </Field>
          )}
          <Field orientation="horizontal" className="sm:col-span-2">
            <Switch id="accuse_reception_envoye" name="accuse_reception_envoye" />
            <FieldLabel htmlFor="accuse_reception_envoye">Accusé de réception envoyé</FieldLabel>
          </Field>
        </FieldGroup>
      </details>

      <Button type="submit" size="lg" className="sm:self-end" disabled={enCours}>
        {enCours ? "Enregistrement…" : "Ouvrir le dossier"}
      </Button>
    </form>
  )
}
