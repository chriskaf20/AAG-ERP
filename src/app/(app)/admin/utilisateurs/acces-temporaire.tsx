export function AccesTemporaire({ secret }: { secret: string }) {
  return (
    <div className="my-3 space-y-2 rounded-lg border p-4">
      <p className="text-sm font-medium">Mot de passe temporaire unique</p>
      <code className="block select-all break-all rounded bg-muted p-3 text-base">{secret}</code>
      <p className="text-sm text-muted-foreground">
        Transmettez-le au titulaire par un canal privé. Après fermeture, il faudra en générer un autre si vous l’avez perdu.
      </p>
    </div>
  )
}
