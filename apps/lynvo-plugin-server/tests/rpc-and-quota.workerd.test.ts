import { runInDurableObject } from "cloudflare:test"
import { exports } from "cloudflare:workers"
import { expect, it } from "vitest"

import { USAGE_RESERVATION_SETTLEMENT_GRACE_MS } from "../src/constants"

it("gives delayed alarms a full settlement window and deletes settled rows", async () => {
  const stub = exports.LynvoPluginServerUsageLimiter.getByName("delayed-alarm")
  const reservation = await stub.reserve()
  const id = reservation.reservationId
  if (!id) {
    throw new Error("Missing reservation")
  }
  await runInDurableObject(stub, async (instance, state) => {
    state.storage.sql.exec("UPDATE usage_reservations SET expires_at = 0")
    const start = Date.now()
    await instance.alarm()
    const row = state.storage.sql
      .exec<{ expires_at: number }>("SELECT expires_at FROM usage_reservations")
      .one()
    expect(row.expires_at).toBeGreaterThanOrEqual(
      start + USAGE_RESERVATION_SETTLEMENT_GRACE_MS
    )
  })
  await stub.settle(id, true)
  await stub.settle(id, true)
  expect((await stub.usage()).metrics[0].used).toBe(1)
  await runInDurableObject(stub, (_instance, state) => {
    expect(
      state.storage.sql.exec("SELECT * FROM usage_reservations").toArray()
    ).toEqual([])
  })
})

it("serves identical HTTP and RPC manifests with conditional revalidation", async () => {
  const response = await exports.default.fetch(
    "https://worker.example/manifest"
  )
  expect(await exports.default.manifest()).toEqual(await response.json())
  const etag = response.headers.get("etag")
  if (!etag) {
    throw new Error("Expected ETag")
  }
  const cached = await exports.default.fetch(
    "https://worker.example/manifest",
    { headers: { "If-None-Match": etag } }
  )
  expect(cached.status).toBe(304)
  expect(await cached.text()).toBe("")
  await expect(
    exports.default.discover("https://index.example/0:/folder/")
  ).resolves.toMatchObject({ matched: true })
  await expect(
    exports.default.extract(
      {
        input: { kind: "source", sourceUrl: "https://media.example/a.mp4" },
        pluginId: "missing",
      },
      "request-one"
    )
  ).resolves.toMatchObject({ ok: false, error: { code: "UNSUPPORTED_URL" } })
})
