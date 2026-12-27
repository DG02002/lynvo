import {
  EXTRACTION_ELAPSED_TIME_LIMIT_MS,
  EXTRACTION_NODE_LIMIT,
  PAGINATION_PAGE_LIMIT,
  SHARE_PAGES_INTERVAL_MS,
} from "../constants"

export interface UpstreamPage<Page> {
  readonly value: Page
  readonly nextToken?: string
}

export interface PaginateUpstreamOptions<Node> {
  readonly sourceName: string
  readonly initialToken?: string
  readonly startedAtMs?: number
  readonly now?: () => number
  readonly signal?: AbortSignal
  readonly onFirstPages?: (nodes: ReadonlyArray<Node>) => void
}

export interface PaginatedNodes<Node> {
  readonly nodes: Array<Node>
  readonly isIncomplete: boolean
}

export const describeCompleteness = ({
  isIncomplete,
}: Pick<PaginatedNodes<unknown>, "isIncomplete">) =>
  isIncomplete ? { lynvo: { isIncomplete } } : {}

export const paginateUpstream = async <Page, Node>(
  fetchPage: (token: string) => Promise<UpstreamPage<Page>>,
  toNodes: (page: Page) => ReadonlyArray<Node>,
  options: PaginateUpstreamOptions<Node>
): Promise<PaginatedNodes<Node>> => {
  const nodes: Array<Node> = []
  const seenTokens = new Set<string>()
  const now = options.now ?? Date.now
  const startedAtMs = options.startedAtMs ?? now()
  let nextShareAt = 0

  const readPage = async (
    token: string
  ): Promise<UpstreamPage<Page> | undefined> => {
    try {
      return await fetchPage(token)
    } catch (error) {
      if (nodes.length === 0 || options.signal?.aborted) {
        throw error
      }
      return undefined
    }
  }

  const sharePages = (): void => {
    if (now() >= nextShareAt) {
      nextShareAt = now() + SHARE_PAGES_INTERVAL_MS
      options.onFirstPages?.([...nodes])
    }
  }

  const canContinue = (token: string): boolean =>
    seenTokens.size < PAGINATION_PAGE_LIMIT &&
    nodes.length < EXTRACTION_NODE_LIMIT &&
    now() - startedAtMs < EXTRACTION_ELAPSED_TIME_LIMIT_MS &&
    !seenTokens.has(token)

  const readEverything = async (token: string): Promise<boolean> => {
    seenTokens.add(token)
    const page = await readPage(token)
    if (!page) {
      return false
    }
    for (const node of toNodes(page.value)) {
      nodes.push(node)
    }
    if (!page.nextToken) {
      return true
    }
    sharePages()
    return canContinue(page.nextToken)
      ? await readEverything(page.nextToken)
      : false
  }

  const isComplete = await readEverything(options.initialToken ?? "")
  if (!isComplete && nodes.length === 0) {
    throw new Error(`${options.sourceName} could not be read completely.`)
  }
  return { nodes, isIncomplete: !isComplete }
}
