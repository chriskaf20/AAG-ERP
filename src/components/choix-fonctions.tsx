import { ORGANIGRAMME, type Fonction } from "@/lib/organigramme"

export function ChoixFonctions({ selection = [] }: { selection?: readonly Fonction[] }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">Fonctions dans l’organigramme</legend>
      <div className="max-h-60 space-y-3 overflow-y-auto rounded-md border p-3">
        {ORGANIGRAMME.map(({ groupe, departement, postes }) => (
          <fieldset key={groupe}>
            <legend className="mb-1 text-sm font-medium">{groupe}</legend>
            {departement && <p className="mb-1 text-xs text-muted-foreground">Direction des opérations · {departement}</p>}
            <div className="grid gap-1 sm:grid-cols-2">
              {postes.map(([id, libelle]) => (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="fonctions" value={id} defaultChecked={selection.includes(id)} />
                  {libelle}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Plusieurs fonctions possibles. Les droits d’accès se règlent séparément.</p>
    </fieldset>
  )
}
