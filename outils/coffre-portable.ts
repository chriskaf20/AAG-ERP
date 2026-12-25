import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import assert from "node:assert/strict"

const marque = Buffer.from("ATLAS-KEY-01\n")

/** Enveloppe portable : une clé de récupération aléatoire de 256 bits, distincte du contenu. */
export function coffrePortable(cleRecuperation: Buffer) {
  assert.equal(cleRecuperation.length, 32, "Clé de récupération invalide (32 octets requis)")
  return {
    proteger(cle: Buffer) {
      assert.equal(cle.length, 32)
      const iv = randomBytes(12)
      const c = createCipheriv("aes-256-gcm", cleRecuperation, iv)
      c.setAAD(marque)
      const chiffre = Buffer.concat([c.update(cle), c.final()])
      return Buffer.concat([marque, iv, c.getAuthTag(), chiffre])
    },
    ouvrir(bloc: Buffer) {
      assert.equal(bloc.length, marque.length + 12 + 16 + 32)
      assert(bloc.subarray(0, marque.length).equals(marque), "Enveloppe de récupération inconnue")
      const offset = marque.length
      const d = createDecipheriv("aes-256-gcm", cleRecuperation, bloc.subarray(offset, offset + 12))
      d.setAAD(marque)
      d.setAuthTag(bloc.subarray(offset + 12, offset + 28))
      return Buffer.concat([d.update(bloc.subarray(offset + 28)), d.final()])
    },
  }
}
