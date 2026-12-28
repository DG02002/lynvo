import { nonempty, struct } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { DurableObject } from "cloudflare:workers"

import { randomId, sha256Hex } from "./crypto"

const CODE_LETTERS = 8
const LETTER_COUNT = 26
const RANDOM_LIMIT = Math.floor(256 / LETTER_COUNT) * LETTER_COUNT

export const PAIRING_TTL_MS = 10 * 60 * 1000

export const createPairingCode = (): string => {
  let letters = ""
  while (letters.length < CODE_LETTERS) {
    for (const value of crypto.getRandomValues(new Uint8Array(CODE_LETTERS))) {
      if (value < RANDOM_LIMIT && letters.length < CODE_LETTERS) {
        letters += String.fromCodePoint(65 + (value % LETTER_COUNT))
      }
    }
  }
  return `${letters.slice(0, 4)}-${letters.slice(4)}`
}

export const isPairingCode = (code: string): boolean =>
  /^[A-Z]{4}-[A-Z]{4}$/.test(code)

interface Pairing {
  readonly secretDigest: string
  readonly deviceName: string
  readonly expiresAt: number
  readonly approval?: { readonly userId: string; readonly sessionId: string }
  readonly isExchanged?: boolean
}

interface PairingSummary {
  readonly status: "pending" | "authorized" | "consumed"
  readonly deviceName: string
  readonly expiresAt: number
}

const helloSchema = struct({ pollSecret: nonempty })

const statusOf = (pairing: Pairing): PairingSummary["status"] => {
  if (pairing.isExchanged) {
    return "consumed"
  }
  return pairing.approval ? "authorized" : "pending"
}

export class DevicePairingRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong")
    )
  }

  async open(input: {
    readonly secretDigest: string
    readonly deviceName: string
    readonly expiresAt: number
  }): Promise<boolean> {
    if (this.read()) {
      return false
    }
    this.write({ ...input })
    await this.ctx.storage.setAlarm(input.expiresAt)
    return true
  }

  summary(): PairingSummary | null {
    const pairing = this.read()
    return pairing
      ? {
          status: statusOf(pairing),
          deviceName: pairing.deviceName,
          expiresAt: pairing.expiresAt,
        }
      : null
  }

  authorize(userId: string): "authorized" | "unknown" | "used" {
    const pairing = this.read()
    if (!pairing) {
      return "unknown"
    }
    if (pairing.approval) {
      return pairing.approval.userId === userId && !pairing.isExchanged
        ? "authorized"
        : "used"
    }
    this.write({ ...pairing, approval: { userId, sessionId: randomId() } })
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment() === true) {
        this.send(socket, "authorized")
      }
    }
    return "authorized"
  }

  exchange(secretDigest: string): {
    readonly userId: string
    readonly sessionId: string
    readonly deviceName: string
  } | null {
    const pairing = this.read()
    if (
      !pairing?.approval ||
      pairing.isExchanged ||
      pairing.secretDigest !== secretDigest
    ) {
      return null
    }
    this.write({ ...pairing, isExchanged: true })
    return { ...pairing.approval, deviceName: pairing.deviceName }
  }

  override fetch(): Response {
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(
    socket: WebSocket,
    message: ArrayBuffer | string
  ): Promise<void> {
    const pairing = this.read()
    if (!pairing) {
      this.send(socket, "expired")
      socket.close(1000, "Expired")
      return
    }
    let secret: string | undefined
    try {
      const decoded = helloSchema.decode(
        JSON.parse(typeof message === "string" ? message : "")
      )
      secret = decoded.ok ? decoded.success.pollSecret : undefined
    } catch {
      secret = undefined
    }
    if (!secret || (await sha256Hex(secret)) !== pairing.secretDigest) {
      socket.close(1008, "Invalid pairing secret")
      return
    }
    socket.serializeAttachment(true)
    this.send(socket, statusOf(this.read() ?? pairing))
  }

  override async alarm(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, "expired")
      socket.close(1000, "Expired")
    }
    await this.ctx.storage.deleteAll()
  }

  private read = (): Pairing | undefined => {
    const pairing = this.ctx.storage.kv.get<Pairing>("pairing")
    return pairing && pairing.expiresAt > Date.now() ? pairing : undefined
  }

  private write = (pairing: Pairing): void => {
    this.ctx.storage.kv.put("pairing", pairing)
  }

  private send = (
    socket: WebSocket,
    status: PairingSummary["status"] | "expired"
  ): void => {
    try {
      socket.send(JSON.stringify({ type: "pairing.status", status }))
    } catch {
      socket.close(1011, "Unreachable")
    }
  }
}
