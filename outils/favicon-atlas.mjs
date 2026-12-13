import { writeFile } from "node:fs/promises"
import sharp from "sharp"

// Emblème vectoriel simplifié pour les petites tailles de la barre d'onglets.
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512">
  <rect width="64" height="64" rx="13" fill="#fff"/>
  <path fill="#081e47" d="M32 3 61 57 47 51 32 22 17 51 3 57Z"/>
  <path fill="#cf921e" d="M25 33 32 31 36 33 39 38 43 38 39 42 38 47 35 49 32 43 32 40 26 40 22 37Z"/>
  <path fill="#d39a26" d="M2 60 Q32 39 62 60 Q32 50 2 60Z"/>
</svg>`)
const tailles = [16, 32, 48, 64, 128, 256]
const images = await Promise.all(tailles.map(n => sharp(svg).resize(n, n).png().toBuffer()))
const entete = Buffer.alloc(6 + 16 * images.length)
entete.writeUInt16LE(1, 2)
entete.writeUInt16LE(images.length, 4)
let position = entete.length
for (const [i, image] of images.entries()) {
  const debut = 6 + i * 16
  entete[debut] = entete[debut + 1] = tailles[i] % 256
  entete.writeUInt16LE(1, debut + 4)
  entete.writeUInt16LE(32, debut + 6)
  entete.writeUInt32LE(image.length, debut + 8)
  entete.writeUInt32LE(position, debut + 12)
  position += image.length
}
await writeFile(new URL("../src/app/favicon.ico", import.meta.url), Buffer.concat([entete, ...images]))
