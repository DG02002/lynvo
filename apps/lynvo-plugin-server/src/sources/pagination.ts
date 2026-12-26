import {
  EXTRACTION_ELAPSED_TIME_LIMIT_MS,
  EXTRACTION_NODE_LIMIT,
  PAGINATION_PAGE_LIMIT,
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
  readonly onFirstPages?: (nodes: ReadonlyArray<Node>) => void
}

export const paginateUpstream = async <Page, Node>(
  fetchPage: (token: string) => Promise<UpstreamPage<Page>>,
  toNodes: (page: Page) => ReadonlyArray<Node>,
  options: PaginateUpstreamOptions<Node>
): Promise<Array<Node>> => {
  const nodes: Array<Node> = []
  const seenTokens = new Set<string>()
  const startedAtMs = options.startedAtMs ?? Date.now()
  const now = options.now ?? Date.now

  const visitPage = async (token: string, pageCount: number): Promise<void> => {
    if (
      pageCount >= PAGINATION_PAGE_LIMIT ||
      now() - startedAtMs >= EXTRACTION_ELAPSED_TIME_LIMIT_MS
    ) {
      throw new Error(`${options.sourceName} pagination exceeded its limit.`)
    }
    if (token && seenTokens.has(token)) {
      throw new Error(`${options.sourceName} repeated a continuation token.`)
    }
    if (token) {
      seenTokens.add(token)
    }

    const result = await fetchPage(token)
    nodes.push(...toNodes(result.value))
    if (nodes.length > EXTRACTION_NODE_LIMIT) {
      throw new Error(`${options.sourceName} returned too many nodes.`)
    }
    if (result.nextToken) {
      options.onFirstPages?.([...nodes])
      await visitPage(result.nextToken, pageCount + 1)
    }
  }

  await visitPage(options.initialToken ?? "", 0)
  return nodes
}
