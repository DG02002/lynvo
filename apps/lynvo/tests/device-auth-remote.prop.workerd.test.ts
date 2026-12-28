import { runInDurableObject } from "cloudflare:test"
import { exports } from "cloudflare:workers"
import {
  array,
  assert,
  asyncProperty,
  constantFrom,
  scheduler,
} from "fast-check"
import { expect, it } from "vitest"

import { createRemoteTargetId } from "~/lib/remote-target"

import { createPairingCode, isPairingCode } from "../workers/device-pairing-do"
import { connect, createUser, HOUR_MS, openRoom } from "./support/account"

it("never pairs a device with two accounts or two sessions", async () => {
  await assert(
    asyncProperty(
      scheduler(),
      array(
        constantFrom(
          "authorize-a",
          "authorize-b",
          "exchange",
          "guess",
          "expire",
          "reopen"
        ),
        { minLength: 2, maxLength: 10 }
      ),
      async (order, steps) => {
        const stub = exports.DevicePairingRoom.getByName(createPairingCode())
        const pairing = {
          secretDigest: "digest",
          deviceName: "TV",
          expiresAt: Date.now() + HOUR_MS,
        }
        await stub.open(pairing)
        const sessions = new Set<string>()
        const approvals = new Set<string>()
        let isExpired = false
        let wasReopened = false
        const run = async (step: (typeof steps)[number]): Promise<void> => {
          switch (step) {
            case "exchange": {
              const session = await stub.exchange("digest")
              if (session) {
                expect(await stub.exchange("digest")).toBeNull()
                sessions.add(`${session.userId}:${session.sessionId}`)
              }
              break
            }
            case "guess":
              expect(await stub.exchange("guess")).toBeNull()
              break
            case "expire":
              await runInDurableObject(stub, async (instance) => {
                isExpired = true
                await instance.alarm()
              })
              break
            case "reopen":
              if (
                await stub.open({
                  ...pairing,
                  secretDigest: "next",
                })
              ) {
                wasReopened = true
              }
              expect(wasReopened && !isExpired).toBe(false)
              break
            default:
              if ((await stub.authorize(step)) === "authorized") {
                approvals.add(step)
              }
          }
        }
        const work = steps.map(order.scheduleFunction(run))
        await order.waitFor(Promise.all(work))
        expect(sessions.size).toBeLessThanOrEqual(1)
        expect(approvals.size).toBeLessThanOrEqual(wasReopened ? 2 : 1)
        for (const session of sessions) {
          expect(approvals.has(session.split(":")[0] ?? "")).toBe(true)
        }
        if (isExpired && !wasReopened) {
          expect(await stub.summary()).toBeNull()
        }
      }
    ),
    { numRuns: 40 }
  )
})

it("makes codes that are easy to type and never repeat a pattern", () => {
  const codes = Array.from({ length: 500 }, createPairingCode)
  expect(codes.every(isPairingCode)).toBe(true)
  expect(new Set(codes).size).toBe(codes.length)
})

it("delivers each remote play once and never throws for a missing TV", async () => {
  await assert(
    asyncProperty(
      scheduler(),
      array(
        constantFrom("play-1", "play-2", "ack-1", "ack-2", "revoke", "offline"),
        { minLength: 2, maxLength: 10 }
      ),
      async (order, steps) => {
        const userId = await createUser()
        const phone = openRoom(userId, "session-phone")
        const tv = await connect(userId, {
          sessionId: "session-tv",
          receiverId: "tv",
        })
        const watcher = await connect(userId, {
          sessionId: "session-phone",
          receiverId: "phone",
        })
        const play = (commandId: string, receiverId: string) =>
          phone.send("/api/remote/play", {
            commandId,
            targetId: createRemoteTargetId("session-tv", receiverId),
            intent: { url: "https://cdn.example/a.mkv" },
          })
        const accepted = new Set<string>()
        const run = async (step: (typeof steps)[number]): Promise<void> => {
          switch (step) {
            case "revoke":
              await phone.stub.revokeSession(
                userId,
                "session-tv",
                Date.now() + HOUR_MS
              )
              break
            case "offline":
              expect((await play("play-x", "missing")).status).toBe(400)
              break
            case "ack-1":
            case "ack-2": {
              const commandId = step.replace("ack", "play")
              if (!steps.includes("revoke")) {
                tv.send({ type: "remote.ack", commandId, ok: true })
              }
              break
            }
            default: {
              const response = await play(step, "tv")
              expect([200, 400]).toContain(response.status)
              if (response.status === 200) {
                accepted.add(step)
              }
            }
          }
        }
        await order.waitFor(Promise.all(steps.map(order.scheduleFunction(run))))
        if (!steps.includes("revoke")) {
          await Promise.all(
            [...accepted].map((commandId) => {
              tv.send({ type: "remote.ack", commandId, ok: true })
              return watcher.find(
                (message) =>
                  message.type === "remote.status" &&
                  message.commandId === commandId
              )
            })
          )
          expect(accepted.size).toBe(
            new Set(steps.filter((step) => step.startsWith("play"))).size
          )
        }
        const delivered = tv.received.flatMap((message) =>
          message.type === "remote.play" ? [message.commandId] : []
        )
        expect(delivered).toHaveLength(new Set(delivered).size)
        const finished = watcher.received.flatMap((message) =>
          message.type === "remote.status" ? [message.commandId] : []
        )
        expect(finished).toHaveLength(new Set(finished).size)
        if (steps.includes("revoke")) {
          expect((await play("play-late", "tv")).status).toBe(400)
        }
        watcher.close()
      }
    ),
    { numRuns: 25 }
  )
})
