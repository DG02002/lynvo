import type { MediaNode } from "@dg02002/lynvo-plugin-server-protocol"

import type { ExtractedLink } from "~/features/links/types"

const getNodeIdentityValue = (node: MediaNode) => {
  if (node.id !== undefined && node.id !== null) {
    return node.id
  }

  if (node.kind === "playable" || node.kind === "page") {
    return node.url
  }

  if (node.kind === "resolvable") {
    return node.nodeUrl ?? node.resourceId
  }

  return node.label
}

const getNodeIdentity = (node: MediaNode, treePath: string) =>
  `${treePath}:${node.kind}:${getNodeIdentityValue(node)}`

interface CommonNodeFields {
  id?: ExtractedLink["id"]
  size?: ExtractedLink["size"]
  sourceName?: ExtractedLink["sourceName"]
}

interface ResolvableNodeFields extends CommonNodeFields {
  nodeUrl?: ExtractedLink["nodeUrl"]
  resourceId?: ExtractedLink["resourceId"]
  resolutionKind?: ExtractedLink["resolutionKind"]
}

interface PlayableNodeFields extends CommonNodeFields {
  expiry?: ExtractedLink["expiry"]
  status?: ExtractedLink["status"]
  rangeRequest?: ExtractedLink["rangeRequest"]
}

const getCommonNodeFields = (node: MediaNode): CommonNodeFields => {
  const fields: CommonNodeFields = {}
  if (node.id) {
    fields.id = node.id
  }
  if (node.size) {
    fields.size = node.size
  }
  if (node.sourceName) {
    fields.sourceName = node.sourceName
  }
  return fields
}

const getResolvableNodeFields = (
  node: Extract<MediaNode, { kind: "resolvable" }>
): ResolvableNodeFields => {
  const fields: ResolvableNodeFields = getCommonNodeFields(node)
  if (node.nodeUrl) {
    fields.nodeUrl = node.nodeUrl
  }
  if (node.resourceId) {
    fields.resourceId = node.resourceId
  }
  if (node.resolutionKind) {
    fields.resolutionKind = node.resolutionKind
  }
  return fields
}

const getPlayableNodeFields = (
  node: Extract<MediaNode, { kind: "playable" }>
): PlayableNodeFields => {
  const fields: PlayableNodeFields = getCommonNodeFields(node)
  if (node.expiry) {
    fields.expiry = node.expiry
  }
  if (node.status && node.status !== "unknown") {
    fields.status = node.status
  }
  if (node.rangeRequest) {
    fields.rangeRequest = node.rangeRequest
  }
  return fields
}

const mapGroupNode = (
  node: Extract<MediaNode, { kind: "group" }>,
  treePath: string
): ExtractedLink => ({
  ...getCommonNodeFields(node),
  nodeKey: getNodeIdentity(node, treePath),
  label: node.label,
  selectable: node.selectable !== false,
  type: "folder",
  mediaNodeKind: "group",
  children: node.children.map((child, childIndex) =>
    mapNode(child, `${treePath}.${childIndex}`)
  ),
})

const mapResolvableNode = (
  node: Extract<MediaNode, { kind: "resolvable" }>,
  treePath: string
): ExtractedLink => ({
  ...getResolvableNodeFields(node),
  nodeKey: getNodeIdentity(node, treePath),
  label: node.label,
  type: "folder",
  selectable: true,
  mediaNodeKind: "resolvable",
})

const mapPageNode = (
  node: Extract<MediaNode, { kind: "page" }>,
  treePath: string
): ExtractedLink => ({
  ...getCommonNodeFields(node),
  nodeKey: getNodeIdentity(node, treePath),
  label: node.label,
  nodeUrl: node.url,
  type: "folder",
  selectable: true,
  copyOnly: true,
  mediaNodeKind: "resolvable",
})

const mapPlayableNode = (
  node: Extract<MediaNode, { kind: "playable" }>,
  treePath: string
): ExtractedLink => ({
  ...getPlayableNodeFields(node),
  nodeKey: getNodeIdentity(node, treePath),
  label: node.label,
  url: node.url,
  type: "file",
  autoPick: node.autoPick,
  mediaNodeKind: "playable",
})

const mapNode = (node: MediaNode, treePath: string): ExtractedLink => {
  switch (node.kind) {
    case "group":
      return mapGroupNode(node, treePath)
    case "resolvable":
      return mapResolvableNode(node, treePath)
    case "page":
      return mapPageNode(node, treePath)
    default:
      return mapPlayableNode(node, treePath)
  }
}

export const mapNodesToExtractedLinks = (
  nodes: ReadonlyArray<MediaNode>
): Array<ExtractedLink> =>
  nodes.map((node, nodeIndex) => mapNode(node, String(nodeIndex)))
