/**
 * Vérifie, pour chaque compte de test, le menu affiché et le code HTTP de chaque page.
 * Démarrer la copie locale sur la branche configurée dans .env.recette.local, puis lancer npm run test:acces.
 */
import { createHmac } from "node:crypto"
import { parseEnv } from "node:util"
import { readFileSync } from "node:fs"
import { createServerClient } from "@supabase/ssr"
import { createClient } from "@supabase/supabase-js"

import * as M from "../src/lib/permissions"
import type { AppRole, Permission } from "../src/lib/permissions"

// Module TypeScript du projet (CommonJS) chargé depuis ESM
const P = ((M as unknown as { default?: typeof M }).default ?? M) as typeof M
const { aUne, LECTURE_DOSSIERS, LECTURE_FOURNISSEURS, LECTURE_MISSIONS, permissionsDe } = P

const BASE = process.env.BASE_URL ?? "http://localhost:3001"
const ORG = "a0000000-0000-4000-8000-000000000001"
// Cette suite se connecte à Auth et recrée les facteurs MFA de ses comptes de recette.
const config = parseEnv(readFileSync(".env.recette.local", "utf8"))
const projet = config.ATLAS_RECETTE_PROJECT_REF
const urlRecette = config.NEXT_PUBLIC_SUPABASE_URL
const clePublique = config.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? config.NEXT_PUBLIC_SUPABASE_ANON_KEY
const cleServeur = config.SUPABASE_SERVICE_ROLE_KEY
if (!projet || !/^[a-z]{20}$/.test(projet) || projet === "washvttijowldzckfamu" ||
    urlRecette !== `https://${projet}.supabase.co` || !clePublique || !cleServeur ||
    !["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname)) {
  throw new Error("Configurez une branche Supabase de recette et une copie locale de l’ERP.")
}
const recette = { url: urlRecette, publique: clePublique, serveur: cleServeur }

const COMPTES: [string, AppRole[]][] = [
  ["super", ["super_admin"]],
  ["admin", ["admin_systeme"]],
  ["gerant", ["gerant"]],
  ["associe", ["associe"]],
  ["dir.commercial", ["directeur_commercial"]],
  ["dir.operations", ["directeur_operations"]],
  ["daf", ["daf"]],
  ["resp.aff", ["responsable_departement"]],
  ["resp.dossier", ["responsable_dossier"]],
  ["acheteur", ["acheteur"]],
  ["rh", ["responsable_rh"]],
  ["agent", ["agent_terrain"]],
  ["multi", ["responsable_dossier", "acheteur"]],
  ["multi.direction", ["gerant", "admin_systeme"]],
  ["resp.sup", ["responsable_departement"]],
  ["client", ["client"]],
]

type Regle = Permission[] | "tous" | "general" | "client"
const PAGES: [string, Regle, boolean][] = [
  // [url, permissions (une suffit), présent dans le menu]
  ["/tableau-de-bord", "general", true],
  ["/missions", ["missions.read_assigned", "dossiers.read_assigned"], true],
  ["/planning", LECTURE_MISSIONS, true],
  ["/dossiers", LECTURE_DOSSIERS, true],
  ["/f03", LECTURE_DOSSIERS, true],
  ["/dossiers/nouveau", ["dossiers.create"], true],
  ["/clients", ["clients.read"], true],
  ["/clients/nouveau", ["clients.write"], false],
  ["/achats", ["achats.read"], true],
  ["/fournisseurs", LECTURE_FOURNISSEURS, true],
  ["/stock", ["achats.read", "achats.write"], true],
  ["/finance", ["factures.write"], true],
  ["/devis", ["devis.read"], true],
  ["/factures", ["factures.read"], true],
  ["/paiements", ["paiements.write"], true],
  ["/services", ["services.manage", "devis.write"], false],
  ["/rapports", ["reports.read"], true],
  ["/rh", ["rh.read", "rh.personnel"], true],
  ["/admin/utilisateurs", ["admin.users"], true],
  ["/admin/roles", ["admin.users"], true],
  ["/admin/parametres", ["admin.settings"], true],
  ["/admin/audit", ["audit.read"], true],
  ["/admin/erreurs", ["admin.settings"], true],
  ["/profil", "tous", false],
  ["/portail", "client", true],
]
const MENU_SERVICES = (p: Permission[]) => aUne(p, "services.manage")

// Mot de passe des comptes de test de la recette (jamais celui de la production)
const MOT_DE_PASSE = process.env.TEST_PASSWORD ?? "AtlasTest2026!"
const ROLES_2FA: AppRole[] = ["super_admin", "gerant", "daf", "admin_systeme"]

/** Code TOTP (RFC 6238, SHA-1, 6 chiffres, 30 s) à partir d'une clé base32. */
function totp(secret: string) {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  let bits = ""
  for (const c of secret.replace(/=+$/, "").toUpperCase()) bits += alpha.indexOf(c).toString(2).padStart(5, "0")
  const cle = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const compteur = Buffer.alloc(8)
  compteur.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac("sha1", cle).update(compteur).digest()
  const o = h[h.length - 1] & 0xf
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0")
}

/** Comptes soumis à la 2FA : facteurs réinitialisés (API admin), nouveau facteur vérifié → session aal2. */
async function doubleAuthentification(sb: ReturnType<typeof createServerClient>, userId: string) {
  const admin = createClient(recette.url, recette.serveur, { auth: { persistSession: false } })
  const { data: existants } = await admin.auth.admin.mfa.listFactors({ userId })
  for (const f of existants?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId })
  const ins = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Recette" })
  if (ins.error) throw new Error(`2FA : ${ins.error.message}`)
  const v = await sb.auth.mfa.challengeAndVerify({ factorId: ins.data.id, code: totp(ins.data.totp.secret) })
  if (v.error) throw new Error(`2FA : ${v.error.message}`)
}

async function cookie(email: string, roles2fa = false) {
  const jar = new Map<string, string>()
  const sb = createServerClient(recette.url, recette.publique, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)),
    },
  })
  const { data, error } = await sb.auth.signInWithPassword({ email, password: MOT_DE_PASSE })
  if (error) throw new Error(`${email} : ${error.message}`)
  if (roles2fa) await doubleAuthentification(sb, data.user.id)
  jar.set("atlas_org", ORG)
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ")
}

let echecs = 0
for (const [compte, roles] of COMPTES) {
  const perms = permissionsDe(roles)
  const general = perms.some((p) => !["dossiers.read_assigned", "missions.read_assigned", "missions.report"].includes(p))
  const autorise = (r: Regle) =>
    r === "tous" ? true : r === "general" ? general : r === "client" ? roles.includes("client") : aUne(perms, ...r)
  const c = await cookie(`recette.${compte}@atlasafricagroup.com`, roles.some((r) => ROLES_2FA.includes(r)))

  // Compte client seul : espace interne refusé, portail uniquement
  const interne = roles.some((r) => r !== "client")
  const attendusMenu = interne ? PAGES.filter(([, r, menu]) => menu && autorise(r)).map(([u]) => u) : []
  if (interne && MENU_SERVICES(perms)) attendusMenu.push("/services")
  const html = await (await fetch(`${BASE}/profil`, { headers: { cookie: c } })).text()
  const menu = [...html.matchAll(/data-sidebar="menu-button"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*data-sidebar="menu-button"/g)].map(
    (m) => m[1] ?? m[2]
  )
  const menuOk = JSON.stringify([...menu].sort()) === JSON.stringify([...attendusMenu].sort())
  if (!menuOk) echecs++

  const lignes: string[] = []
  for (const [url, regle] of PAGES) {
    const res = await fetch(`${BASE}${url}`, { headers: { cookie: c }, redirect: "manual" })
    const attendu = !interne ? (url === "/portail" ? 200 : 403) : url === "/tableau-de-bord" && !general ? 307 : autorise(regle) ? 200 : 403
    const ok = res.status === attendu
    if (!ok) echecs++
    lignes.push(`${ok ? "  ok " : "  KO "} ${url.padEnd(20)} ${res.status}${ok ? "" : ` (attendu ${attendu})`}`)
  }
  console.log(`\n${compte} [${roles.join(" + ")}] — ${perms.length} permissions`)
  console.log(`  menu ${menuOk ? "ok" : "KO"} : ${menu.join(", ") || "(vide)"}`)
  if (!menuOk) console.log(`  menu attendu : ${attendusMenu.join(", ")}`)
  console.log(lignes.join("\n"))
}
console.log(`\n${echecs === 0 ? "Tous les contrôles d'accès sont conformes." : `${echecs} écart(s).`}`)
process.exitCode = echecs ? 1 : 0
