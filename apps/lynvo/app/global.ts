import type { MDXComponents } from "mdx/types.js"
import type { ComponentType, LazyExoticComponent } from "react"

import type { LynvoPlugin } from "~/features/site/settings/plugin-settings-data"

import type { DocumentationFrontmatter } from "./features/site/docs/docs-frontmatter"
import type { PluginIconSource } from "./lib/plugin-icons"

declare global {
  const __BUILD_TIME__: string

  interface UsageReadInput {
    lynvoPlugins: ReadonlyArray<LynvoPlugin>
  }

  interface UsageReadTotal {
    used: number
    limit: number
  }

  interface UsageReadEntry {
    key: string
    name: string
    used: number
    limit: number
    icon?: PluginIconSource
    iconUrl?: string
    iconKind: "hidden" | "source" | "direct"
  }

  interface UsageReadSection {
    total: UsageReadTotal
    resetsAt?: string
    entries: ReadonlyArray<UsageReadEntry>
    failures: ReadonlyArray<string>
  }

  interface UsageReadCustomGroup {
    key: string
    serverName: string
    usedPercent: number
    resetsAt?: string
    entries: ReadonlyArray<UsageReadEntry>
  }

  interface UsageReadCustomSection {
    groups: ReadonlyArray<UsageReadCustomGroup>
    failures: ReadonlyArray<string>
  }

  interface UsageReadSnapshot {
    lynvo: UsageReadSection
    custom: UsageReadCustomSection
  }

  interface UsageReadModule {
    read: (input: UsageReadInput) => Promise<UsageReadSnapshot>
  }

  interface DocumentationPage {
    slug: string
    url: string
    markdownUrl: string
    navLabel: string
    title: string
    description: string
    contentType: "Tutorial" | "How-to" | "Reference" | "Conceptual"
    Content: LazyExoticComponent<DocumentationMdxModule["default"]>
    /** Warms the lazy content chunk so navigation renders it without a
     * placeholder. Safe to call repeatedly; the import is memoized. */
    preloadContent: () => void
  }

  interface DocumentationHeading {
    id: string
    label: string
    level?: 3
  }

  interface DocumentationChapterGroup {
    group: string
    pages: ReadonlyArray<DocumentationPage>
  }

  interface DocumentationPageContext {
    page: DocumentationPage
    groups: ReadonlyArray<DocumentationChapterGroup>
    group: string
    section: "user" | "developer"
    previous?: DocumentationPage
    next?: DocumentationPage
  }

  interface DocumentationMdxModule {
    default: ComponentType<{ components?: MDXComponents }>
    frontmatter: DocumentationFrontmatter
  }

  interface DocumentationMetaGroup {
    title: string
    pages: ReadonlyArray<string>
  }
}
