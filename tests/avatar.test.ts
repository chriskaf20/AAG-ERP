import { test } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { avatarsOrphelins, cheminAvatarPersonnel, normaliserAvatar } from "../src/lib/avatar"

const uid = "10000000-0000-4000-8000-000000000004"
const nom = "aaaaaaaa-0000-4000-8000-000000000001.jpg"
const autre = "aaaaaaaa-0000-4000-8000-000000000002.jpg"

test("avatar : décode et normalise le JPEG au lieu de faire confiance au MIME", async () => {
  const image = sharp({ create: { width: 32, height: 16, channels: 3, background: "red" } })
  const jpeg = await image.jpeg().toBuffer()
  const resultat = await normaliserAvatar(new File([new Uint8Array(jpeg)], "photo.jpg", { type: "image/jpeg" }))
  const meta = await sharp(resultat).metadata()
  assert.equal(meta.format, "jpeg")
  assert.equal(meta.width, 256)
  assert.equal(meta.height, 256)
  assert.equal(meta.exif, undefined)
  await assert.rejects(normaliserAvatar(new File(["pas une image"], "photo.jpg", { type: "image/jpeg" })))
  const png = await image.png().toBuffer()
  await assert.rejects(normaliserAvatar(new File([new Uint8Array(png)], "photo.jpg", { type: "image/jpeg" })))
})

test("avatar : aucun chemin étranger, actif ou récent n’est nettoyé", () => {
  const maintenant = Date.parse("2026-12-25T09:00:00Z")
  assert.equal(cheminAvatarPersonnel(uid, `${uid}/${nom}`), true)
  assert.equal(cheminAvatarPersonnel(uid, `${uid}/../${nom}`), false)
  assert.equal(cheminAvatarPersonnel(uid, `autre/${nom}`), false)
  assert.deepEqual(avatarsOrphelins(uid, `${uid}/${nom}`, [
    { name: nom, created_at: "2026-12-24T09:00:00Z" },
    { name: autre, created_at: "2026-12-24T09:00:00Z" },
    { name: "aaaaaaaa-0000-4000-8000-000000000003.jpg", created_at: "2026-12-25T08:50:00Z" },
    { name: "../fichier.jpg", created_at: "2026-12-24T09:00:00Z" },
  ], maintenant), [`${uid}/${autre}`])
})
