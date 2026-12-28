import { createHash } from "node:crypto"
import { readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { parseArgs } from "node:util"

import { record, text } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import sharp from "sharp"

import { getAvifWidths } from "../app/lib/avif.ts"
import { createFidelityMeter } from "./image-fidelity.ts"

const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")
const MANIFEST_PATH = path.join(import.meta.dirname, "avif-manifest.json")
const IMAGE_DIRECTORIES = [
  "public/images/homepage",
  "public/images/player-previews",
  "app/features/site/docs/images",
  "app/features/site/changelog/images",
  "app/features/site/changelog/images/framed",
]
const RESIZED_COPY = /-\d{3,4}\.webp$/
const ENCODER = { qualities: [70, 75, 80, 85, 90], effort: 6, fidelity: 0.955 }

const { values: options } = parseArgs({
  options: { check: { type: "boolean", default: false } },
})

const listSources = async (): Promise<ReadonlyArray<string>> => {
  const files = await Promise.all(
    IMAGE_DIRECTORIES.map(async (directory) => {
      const names = await readdir(path.join(APP_DIRECTORY, directory))
      return names
        .values()
        .filter((name) => name.endsWith(".webp") && !RESIZED_COPY.test(name))
        .map((name) => `${directory}/${name}`)
        .toArray()
    })
  )
  return files.flat().toSorted()
}

const readManifest = async (): Promise<Record<string, string>> => {
  const serialized = await readFile(MANIFEST_PATH, "utf8").catch(() => "{}")
  return { ...record(text).parse(JSON.parse(serialized)) }
}

const removeCopies = async (source: string): Promise<void> => {
  const directory = path.join(APP_DIRECTORY, path.dirname(source))
  const stem = path.basename(source, ".webp")
  const names = await readdir(directory)
  await Promise.all(
    names
      .values()
      .filter(
        (name) =>
          name.startsWith(`${stem}-`) &&
          /^\d{3,4}\.avif$/.test(name.slice(stem.length + 1))
      )
      .map((name) => rm(path.join(directory, name)))
  )
}

const encodeWidth = async (input: Buffer, width: number) => {
  const original = sharp(
    await sharp(input).resize({ width }).png({ compressionLevel: 0 }).toBuffer()
  )
  const measure = await createFidelityMeter(original.clone())
  const search = async (
    qualities: ReadonlyArray<number>
  ): Promise<{ readonly copy: Buffer; readonly quality: number }> => {
    const [quality = 100, ...higher] = qualities
    const copy = await original
      .clone()
      .avif({ quality, effort: ENCODER.effort })
      .toBuffer()
    const isFaithful = (await measure(copy)) >= ENCODER.fidelity
    return isFaithful || higher.length === 0
      ? { copy, quality }
      : await search(higher)
  }
  return { width, ...(await search(ENCODER.qualities)) }
}

const encode = async (source: string, input: Buffer): Promise<string> => {
  const { width: sourceWidth } = await sharp(input).metadata()
  const copies = await Promise.all(
    getAvifWidths(sourceWidth).map((width) => encodeWidth(input, width))
  )
  await removeCopies(source)
  await Promise.all(
    copies.map(({ width, copy }) =>
      writeFile(
        path.join(APP_DIRECTORY, source.replace(/\.webp$/, `-${width}.avif`)),
        copy
      )
    )
  )
  return copies
    .map(
      ({ width, copy, quality }) =>
        `${width}px q${quality} ${Math.round(copy.length / 1024)} KB`
    )
    .join(", ")
}

const manifest = await readManifest()
const sources = await listSources()
const stale: Array<string> = []

await Promise.all(
  sources.map(async (source) => {
    const input = await readFile(path.join(APP_DIRECTORY, source))
    const hash = createHash("sha256")
      .update(input)
      .update(JSON.stringify(ENCODER))
      .digest("hex")
      .slice(0, 16)
    if (manifest[source] === hash) {
      return
    }
    stale.push(source)
    if (!options.check) {
      const summary = await encode(source, input)
      manifest[source] = hash
      process.stdout.write(`${source}: ${summary}\n`)
    }
  })
)

if (options.check && stale.length > 0) {
  process.stderr.write(
    `Run "pnpm images:avif". Out-of-date AVIF copies:\n${stale.join("\n")}\n`
  )
  process.exitCode = 1
}
if (!options.check) {
  const current = Object.fromEntries(
    sources.map((source) => [source, manifest[source]])
  )
  await writeFile(MANIFEST_PATH, `${JSON.stringify(current, null, 2)}\n`)
}
