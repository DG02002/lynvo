import type { Plugin } from "vite"

interface ModuleGraph {
  getModuleInfo(
    id: string
  ): { readonly importedIds: ReadonlyArray<string> } | null
}

interface ChunkRoot {
  readonly name: string
  readonly roots: ReadonlyArray<RegExp>
}

const SMALL_CHUNK_BYTES = 32_000

const APP_CORE: ChunkRoot = {
  name: "app-core",
  roots: [/\/app\/app-client\.tsx$/],
}

const SITE: ChunkRoot = {
  name: "site",
  roots: [
    /\/app\/routes\/_public\.tsx\?tsr-split=component/,
    /\/app\/features\/site\/pages\/home\.tsx$/,
  ],
}

const PUBLIC_PAGES: ChunkRoot = {
  name: "public-pages",
  roots: [/\/app\/routes\/_(?:public|auth)[./].*\?tsr-split=/],
}

const LIBRARY: ChunkRoot = {
  name: "library",
  roots: [
    /\/app\/routes\/_app\.tsx\?tsr-split=component/,
    /\/app\/routes\/_app\/save\.tsx\?tsr-split=component/,
    /\/app\/components\/save-list\.tsx$/,
  ],
}

const GALLERY: ChunkRoot = {
  name: "gallery",
  roots: [/\/app\/components\/save-list\/gallery-library\.tsx$/],
}

const staticClosure = (
  roots: ReadonlyArray<string>,
  graph: ModuleGraph
): ReadonlySet<string> => {
  const seen = new Set(roots)
  for (const id of seen) {
    for (const importedId of graph.getModuleInfo(id)?.importedIds ?? []) {
      seen.add(importedId)
    }
  }
  return seen
}

export const createPageChunks = () => {
  let moduleIds: ReadonlyArray<string> = []
  const closures = new Map<ChunkRoot, ReadonlySet<string>>()

  const closureOf = (chunk: ChunkRoot, graph: ModuleGraph) => {
    const known = closures.get(chunk)
    if (known) {
      return known
    }
    const roots = moduleIds.filter((id) =>
      chunk.roots.some((root) => root.test(id))
    )
    if (roots.length === 0) {
      throw new Error(`No module matches the "${chunk.name}" chunk.`)
    }
    const closure = staticClosure(roots, graph)
    closures.set(chunk, closure)
    return closure
  }

  const groupOf = ({
    name,
    priority,
    inside,
    entriesAware = false,
  }: {
    readonly name: string
    readonly priority: number
    readonly entriesAware?: boolean
    readonly inside: ReadonlyArray<ChunkRoot>
  }) => ({
    name: (id: string, graph: ModuleGraph): string | null =>
      inside.every((chunk) => closureOf(chunk, graph).has(id)) ? name : null,
    debugName: name,
    ...(entriesAware && {
      entriesAware,
      entriesAwareMergeThreshold: SMALL_CHUNK_BYTES,
      minSize: 0,
    }),
    priority,
  })

  return {
    plugin: {
      name: "lynvo-page-chunks",
      buildEnd() {
        moduleIds = [...this.getModuleIds()]
        closures.clear()
      },
    } satisfies Plugin,
    groups: [
      groupOf({ name: "app-core", priority: 20, inside: [APP_CORE] }),
      groupOf({ name: "shared", priority: 19, inside: [SITE, LIBRARY] }),
      groupOf({ name: "site", priority: 18, inside: [SITE] }),
      groupOf({
        name: "common",
        priority: 17,
        inside: [LIBRARY, PUBLIC_PAGES],
        entriesAware: true,
      }),
      groupOf({ name: "library", priority: 16, inside: [LIBRARY] }),
      groupOf({ name: "gallery", priority: 15, inside: [GALLERY] }),
    ],
  }
}
