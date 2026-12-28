import type {
  GroupNode,
  MediaNode,
  PageNode,
  PlayableNode,
  RangeRequestCapability,
  ResolvableNode,
  RequiredNodeIdentity,
} from "./models.js"

export interface PlayableNodeInput {
  readonly url: string
  readonly label: string
  readonly id?: string
  readonly badge?: string
  readonly size?: string
  readonly sourceName?: string
  readonly expiry?: number
  readonly status?: "up" | "down" | "unknown"
  readonly rangeRequest?: RangeRequestCapability
  readonly autoPick?: number
}

export const createPlayableNode = (input: PlayableNodeInput): PlayableNode => ({
  kind: "playable",
  ...input,
})

export type ResolvableNodeInput = RequiredNodeIdentity & {
  readonly label: string
  readonly resolutionKind?: "folder" | "mirrors"
  readonly id?: string
  readonly badge?: string
  readonly size?: string
  readonly sourceName?: string
}

export const createResolvableNode = (
  input: ResolvableNodeInput
): ResolvableNode => ({
  kind: "resolvable",
  ...input,
})

export interface GroupNodeInput {
  readonly label: string
  readonly children: ReadonlyArray<MediaNode>
  readonly selectable?: boolean
  readonly id?: string
  readonly badge?: string
  readonly size?: string
  readonly sourceName?: string
}

export const createGroupNode = (input: GroupNodeInput): GroupNode => ({
  kind: "group",
  ...input,
})

export type PageNodeInput = Omit<PageNode, "kind">

export const createPageNode = (input: PageNodeInput): PageNode => ({
  kind: "page",
  ...input,
})
