"use client"

import * as React from "react"
import { CameraIcon, LoaderCircleIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { initiales } from "@/lib/format"
import { changerPhoto, retirerPhoto } from "./actions"

const COTE = 256

/** Recadre l'image au centre en carré de 256 px et la convertit en JPEG. */
async function preparerPhoto(fichier: File): Promise<Blob> {
  const image = await createImageBitmap(fichier, { imageOrientation: "from-image" })
  const cote = Math.min(image.width, image.height)
  const canevas = document.createElement("canvas")
  canevas.width = COTE
  canevas.height = COTE
  const contexte = canevas.getContext("2d")
  if (!contexte) throw new Error("Canevas indisponible")
  contexte.drawImage(image, (image.width - cote) / 2, (image.height - cote) / 2, cote, cote, 0, 0, COTE, COTE)
  image.close()
  return new Promise((resoudre, rejeter) =>
    canevas.toBlob((blob) => (blob ? resoudre(blob) : rejeter(new Error("Conversion impossible"))), "image/jpeg", 0.85)
  )
}

export function PhotoProfil({ nom, photo }: { nom: string; photo: string | null }) {
  const champ = React.useRef<HTMLInputElement>(null)
  const [enCours, demarrer] = React.useTransition()

  const choisir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichier = e.target.files?.[0]
    e.target.value = ""
    if (!fichier) return
    if (!fichier.type.startsWith("image/")) {
      toast.error("Choisissez une image (JPEG, PNG, WebP…)")
      return
    }
    demarrer(async () => {
      try {
        const fd = new FormData()
        fd.append("photo", new File([await preparerPhoto(fichier)], "photo.jpg", { type: "image/jpeg" }))
        const etat = await changerPhoto(fd)
        if (etat?.ok) toast.success(etat.message)
        else toast.error(etat?.message ?? "Envoi impossible")
      } catch {
        toast.error("Cette image n’a pas pu être lue")
      }
    })
  }

  const retirer = () =>
    demarrer(async () => {
      const etat = await retirerPhoto()
      if (etat?.ok) toast.success(etat.message ?? "Photo retirée")
      else toast.error(etat?.message ?? "Retrait impossible")
    })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Photo de profil</CardTitle>
        <CardDescription>Visible par les collaborateurs internes de votre entreprise. Elle est recadrée en carré.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <Avatar className="size-20 text-xl">
          {photo && <AvatarImage src={photo} alt="" />}
          <AvatarFallback className="bg-primary text-primary-foreground">{initiales(nom)}</AvatarFallback>
        </Avatar>
        <div className="flex flex-wrap gap-2">
          <input ref={champ} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={choisir} />
          <Button type="button" variant="outline" disabled={enCours} onClick={() => champ.current?.click()}>
            {enCours ? <LoaderCircleIcon data-icon="inline-start" className="animate-spin" /> : <CameraIcon data-icon="inline-start" />}
            {photo ? "Changer la photo" : "Ajouter une photo"}
          </Button>
          {photo && (
            <Button type="button" variant="ghost" disabled={enCours} onClick={retirer}>
              <Trash2Icon data-icon="inline-start" />
              Retirer
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
