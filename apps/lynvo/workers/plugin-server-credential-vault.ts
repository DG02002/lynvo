import { Result, Schema } from "effect"

import { SEALED_RECORD_KEY_VERSION } from "../app/lib/security/constants"
import {
  isSealedRecord,
  sealRecord,
  unsealRecord,
} from "../app/lib/security/sealed-record"
import type { SealedRecord } from "../app/lib/security/sealed-record"

type EncryptedPluginServerCredential = SealedRecord

interface CredentialVaultContext {
  readonly userId: string
  readonly scopeId: string
}

export type CredentialVaultRequest =
  | (CredentialVaultContext & { readonly apiKey: string })
  | (CredentialVaultContext & { readonly credential: SealedRecord })

type CredentialVaultEnvironment = Partial<
  Pick<Env, "PLUGIN_CREDENTIAL_ENCRYPTION_KEY">
>

const UNAVAILABLE_RESPONSE = { error: "Credential protection is unavailable." }
const credentialContextSchema = Schema.Struct({
  userId: Schema.NonEmptyString,
  scopeId: Schema.NonEmptyString,
})
const encryptCredentialPayloadSchema = Schema.Struct({
  userId: Schema.NonEmptyString,
  scopeId: Schema.NonEmptyString,
  apiKey: Schema.NonEmptyString,
})

// Persisted ciphertext uses this domain prefix, so retain it as scopes evolve.
const additionalData = ({ userId, scopeId }: CredentialVaultContext) =>
  new TextEncoder().encode(
    `plugin-server\u0000v${SEALED_RECORD_KEY_VERSION}\u0000${userId}\u0000${scopeId}`
  )

const isContext = <Value>(
  value: Value
): value is Value & CredentialVaultContext =>
  Result.isSuccess(Schema.decodeUnknownResult(credentialContextSchema)(value))

const encryptCredential = async (
  encodedKey: string,
  payload: CredentialVaultContext
): Promise<Response> => {
  const encryptPayload = Schema.decodeUnknownResult(
    encryptCredentialPayloadSchema
  )(payload)
  if (Result.isFailure(encryptPayload)) {
    return new Response(null, { status: 400 })
  }
  try {
    const credential = await sealRecord({
      encodedKey,
      additionalData: additionalData(encryptPayload.success),
      plaintext: new TextEncoder().encode(encryptPayload.success.apiKey),
    })
    return Response.json(credential satisfies EncryptedPluginServerCredential)
  } catch {
    return Response.json(UNAVAILABLE_RESPONSE, { status: 503 })
  }
}

const decryptCredential = async (
  encodedKey: string,
  payload: CredentialVaultContext
): Promise<Response> => {
  if (!("credential" in payload) || !isSealedRecord(payload.credential)) {
    return new Response(null, { status: 400 })
  }
  try {
    const plaintext = await unsealRecord({
      encodedKey,
      additionalData: additionalData(payload),
      record: payload.credential,
    })
    return Response.json({ apiKey: new TextDecoder().decode(plaintext) })
  } catch {
    return new Response(null, { status: 422 })
  }
}

export class PluginServerCredentialVault implements DurableObject {
  constructor(
    _state: DurableObjectState,
    private readonly environment: CredentialVaultEnvironment
  ) {}

  fetch = async (request: Request): Promise<Response> => {
    if (request.method !== "POST") {
      return new Response(null, { status: 405 })
    }
    const encodedKey = this.environment.PLUGIN_CREDENTIAL_ENCRYPTION_KEY
    if (!encodedKey) {
      return Response.json(UNAVAILABLE_RESPONSE, { status: 503 })
    }
    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      return Response.json(UNAVAILABLE_RESPONSE, { status: 503 })
    }
    if (!isContext(payload)) {
      return new Response(null, { status: 400 })
    }
    const { pathname } = new URL(request.url)
    if (pathname === "/encrypt") {
      return encryptCredential(encodedKey, payload)
    }
    if (pathname === "/decrypt") {
      return decryptCredential(encodedKey, payload)
    }
    return new Response(null, { status: 404 })
  }
}
