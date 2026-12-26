import {
  choices,
  nonempty,
  numeric,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { readApiResponseError } from "~/lib/api-errors"
import { requestSameOrigin } from "~/lib/api/client"

import { deviceAuthCopy } from "./device-copy"

const approvalSchema = struct({
  code: nonempty,
  status: choices(["pending", "authorized", "consumed"]),
  deviceName: text,
  expiresAt: numeric,
})

export type DeviceCodeApproval = typeof approvalSchema.Type

export const readDeviceCodeApproval = async (
  code: string
): Promise<DeviceCodeApproval | null> => {
  const response = await requestSameOrigin(
    `/api/auth/device/approval?code=${encodeURIComponent(code)}`
  )
  if (response.status === 404) {
    return null
  }
  if (!response.ok) {
    throw await readApiResponseError(response, deviceAuthCopy.codeCheckFailure)
  }
  return approvalSchema.parse(await response.json())
}

export const authorizeDeviceCode = async (code: string): Promise<void> => {
  const response = await requestSameOrigin("/api/auth/device/authorize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    payload: { code },
  })
  if (!response.ok) {
    throw await readApiResponseError(response, deviceAuthCopy.approvalFailure)
  }
}
