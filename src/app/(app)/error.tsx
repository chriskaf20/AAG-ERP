"use client"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { PageBody, Section } from "@/components/page-body"

export default function ErreurLecture({ retry }: { retry: () => void }) {
  return (
    <PageBody>
      <Section>
        <Alert variant="destructive" role="alert">
          <AlertTitle>Chargement impossible</AlertTitle>
          <AlertDescription>
            Les données de cette page sont momentanément indisponibles.
            <Button variant="outline" size="sm" onClick={retry}>Réessayer</Button>
          </AlertDescription>
        </Alert>
      </Section>
    </PageBody>
  )
}
