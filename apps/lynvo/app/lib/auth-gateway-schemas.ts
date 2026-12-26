import {
  nonempty,
  numeric,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

export const deviceCodeRequestSchema = struct({
  deviceName: text
    .map((name) => name.trim())
    .refine(
      (name) => name.length > 0 && name.length <= 256,
      "Expected a device name"
    ),
})

export const deviceCodeResponseSchema = struct({
  code: nonempty,
  pollSecret: nonempty,
  expiresAt: numeric,
  deviceName: nonempty,
})
