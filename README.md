# Atlas ERP

ERP d'ATLAS AFRICA GROUP SARL (Lubumbashi), conçu pour plusieurs entreprises.
Next.js (App Router), TypeScript, Tailwind et shadcn/ui ; Supabase (Postgres, Auth, Storage, RLS) ; déploiement Vercel.
Règles du projet : [CLAUDE.md](CLAUDE.md). Recette : [RECETTE.md](RECETTE.md).

## Démarrer

```bash
npm ci
cp .env.example .env.local   # puis renseigner les clés
npm run dev                  # http://localhost:3000
```

## Vérifications

| Commande | Contrôle |
| --- | --- |
| `npm run typecheck` | Génère les types de routes Next.js, puis contrôle TypeScript strict |
| `npm run lint` | ESLint (règles Next.js) |
| `npm run test:unit` | Tests unitaires (`tests/*.test.ts`) |
| `npm run build` puis `npm run test:e2e` | Parcours Playwright sur le build de production, bureau et mobile |
| `npm run test:db` | Migrations, jeu de démo et tests pgTAP sur une base en mémoire (PGlite), sans Docker ni réseau ; `npm run test:db -- 37` pour un seul fichier |
| `supabase start` puis `supabase test db` | Migrations sur une base jetable et tests pgTAP (`supabase/tests`), Docker requis |

La CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) lance tout à chaque push, sur toute branche.
Les tests de base et les parcours connectés tournent sur une pile Supabase locale chargée avec le jeu de démo (`supabase/seed*.sql`), jamais sur la base principale.

## Base de données

- Migrations versionnées dans `supabase/migrations` ; une migration appliquée ne se modifie jamais.
- `src/lib/database.types.ts` est généré depuis Supabase. La forme des retours jsonb des fonctions SQL est déclarée dans `src/lib/database.ts`, qui fournit le type `Database` utilisé par les clients.
