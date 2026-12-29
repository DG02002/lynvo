import {
  choices,
  list,
  nonempty,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

export const MAX_SERVERS_TO_PICK_FROM = 10

const rangeRequestSchema = choices(["supported", "unsupported", "unknown"])

export const serverPickRequestSchema = struct({
  servers: list(
    struct({ url: nonempty, rangeRequest: optional(rangeRequestSchema) })
  ).refine(
    ({ length }) => length > 0 && length <= MAX_SERVERS_TO_PICK_FROM,
    "Send between 1 and 10 servers"
  ),
})

export const serverProblemSchema = struct({ url: nonempty, code: nonempty })

export type ServerProblem = typeof serverProblemSchema.Type

export const serverPickResponseSchema = struct({
  picked: optional(struct({ url: nonempty, rangeRequest: rangeRequestSchema })),
  problems: optional(list(serverProblemSchema)),
})
