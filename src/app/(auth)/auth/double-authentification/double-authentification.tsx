"use client"

import { useRouter } from "next/navigation"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { createClient } from "@/lib/supabase/client"

type Etat =
  | { etape: "chargement" }
  | { etape: "inscription"; facteur: string; qr: string; secret: string }
  | { etape: "verification"; facteur: string }
  | { etape: "erreur"; message: string }

/** Inscription (QR code) puis vérification d'un code TOTP à 6 chiffres. */
export function DoubleAuthentification() {
  const router = useRouter()
  const supabase = React.useMemo(() => createClient(), [])
  const [etat, setEtat] = React.useState<Etat>({ etape: "chargement" })
  const [code, setCode] = React.useState("")
  const [erreur, setErreur] = React.useState<string | null>(null)
  const [enCours, setEnCours] = React.useState(false)

  React.useEffect(() => {
    let annule = false
    ;(async () => {
      const { data, error } = await supabase.auth.mfa.listFactors()
      if (error) return !annule && setEtat({ etape: "erreur", message: error.message })
      const verifie = data.totp.find((f) => f.status === "verified")
      if (verifie) return !annule && setEtat({ etape: "verification", facteur: verifie.id })
      // Inscription interrompue : on repart d'un facteur neuf
      for (const f of data.all.filter((x) => x.factor_type === "totp" && x.status !== "verified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const ins = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "ERP Atlas" })
      if (ins.error) return !annule && setEtat({ etape: "erreur", message: ins.error.message })
      if (!annule) setEtat({ etape: "inscription", facteur: ins.data.id, qr: ins.data.totp.qr_code, secret: ins.data.totp.secret })
    })()
    return () => {
      annule = true
    }
  }, [supabase])

  const valider = async (e: React.FormEvent) => {
    e.preventDefault()
    if (etat.etape !== "inscription" && etat.etape !== "verification") return
    if (!/^\d{6}$/.test(code)) return setErreur("Saisissez les 6 chiffres affichés par l’application")
    setEnCours(true)
    setErreur(null)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: etat.facteur, code })
    setEnCours(false)
    if (error) {
      setCode("")
      return setErreur("Code incorrect ou expiré. Réessayez avec le code suivant.")
    }
    router.replace("/")
    router.refresh()
  }

  const deconnecter = async () => {
    await supabase.auth.signOut()
    router.replace("/connexion")
  }

  if (etat.etape === "chargement") return <p className="text-sm text-muted-foreground">Chargement…</p>
  if (etat.etape === "erreur")
    return (
      <div className="grid gap-3 text-sm">
        <p>La double authentification est indisponible : {etat.message}</p>
        <Button variant="outline" onClick={deconnecter}>Se déconnecter</Button>
      </div>
    )

  return (
    <form onSubmit={valider} className="grid gap-4" noValidate>
      {etat.etape === "inscription" ? (
        <div className="grid gap-2 text-sm">
          <p>
            Votre rôle exige un second facteur. Scannez ce QR code avec une application d’authentification
            (Google Authenticator, Microsoft Authenticator, Authy…).
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- QR code SVG fourni par Supabase */}
          <img src={etat.qr} alt="QR code de double authentification" className="mx-auto size-48 rounded-md bg-white p-2" />
          <p className="text-muted-foreground">
            Ou saisissez la clé : <code className="break-all font-mono">{etat.secret}</code>
          </p>
        </div>
      ) : (
        <p className="text-sm">Saisissez le code à 6 chiffres affiché par votre application d’authentification.</p>
      )}
      <Field data-invalid={!!erreur}>
        <FieldLabel htmlFor="code-2fa">Code</FieldLabel>
        <Input
          id="code-2fa"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          aria-invalid={!!erreur}
          autoFocus
        />
        <FieldDescription>Le code change toutes les 30 secondes.</FieldDescription>
        <FieldError>{erreur}</FieldError>
      </Field>
      <Button type="submit" disabled={enCours}>{enCours ? "Vérification…" : "Valider"}</Button>
      <Button type="button" variant="ghost" onClick={deconnecter}>Se déconnecter</Button>
    </form>
  )
}
