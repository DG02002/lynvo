import { expect, it } from "vitest"
import type { LinkDebugLogEntry } from "~shared/link-debug-log"

import {
  buildGitHubIssueUrl,
  buildIssueReport,
} from "~/features/links/report-issue"
import type { LinkViewItem } from "~/features/links/types"

const item: LinkViewItem = {
  id: "link-1",
  url: "https://films.example/film?part=1",
  timestamp: 0,
  metadata: {
    schemaVersion: 3,
    source: {
      pluginId: "films",
      sourceName: "Films",
      sourceVersion: "1.2.0",
      pluginName: "Example Server",
    },
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [] },
  },
}

const loaded: LinkDebugLogEntry = {
  at: Date.UTC(2026, 11, 28, 10),
  outcome: "complete",
  nodeCount: 6,
  requestId: "request-1",
}

const report = (attempts: ReadonlyArray<LinkDebugLogEntry>) => {
  const { title, details, message } = buildIssueReport(item, attempts)
  const values = Object.fromEntries(
    details.map(({ label, value }) => [label, value])
  )
  return { title, message, values }
}

it("reports the file that failed, why, and the ID to search for", () => {
  const { title, message, values } = report([
    loaded,
    {
      at: Date.UTC(2026, 11, 28, 11),
      outcome: "failed",
      url: "https://films.example/file-2",
      errorCode: "SOURCE_NOT_FOUND",
      detail: "The file is gone.",
      durationMs: 1240,
      requestId: "request-2",
    },
  ])
  expect(title).toBe("films.example: SOURCE_NOT_FOUND")
  expect(values).toMatchObject({
    Source: item.url,
    File: "https://films.example/file-2",
    Result: "The file is gone. (SOURCE_NOT_FOUND)",
    Time: "2026-12-28 11:00:00 UTC, took 1.2s",
    Plugin: "Films 1.2.0 · Example Server",
    "Request ID": "request-2",
    "Lynvo version": "1.2.3",
  })
  expect(message).toContain(`Source: ${item.url}`)
})

it("does not claim a failure when the link loaded", () => {
  const { title, values } = report([loaded])
  expect(title).toBe("Problem with films.example")
  expect(values.Result).toBe("Loaded 6 items")
})

it("leaves out what it does not know", () => {
  expect(Object.keys(report([]).values)).toEqual([
    "Source",
    "Plugin",
    "Device",
    "Lynvo version",
  ])
})

it("prefills the broken link GitHub issue form fields", () => {
  const issue = buildIssueReport(item, [
    {
      at: Date.UTC(2026, 11, 28, 11),
      outcome: "failed",
      url: "https://films.example/file-2",
      errorCode: "SOURCE_NOT_FOUND",
      detail: "The file is gone.",
      durationMs: 1240,
      requestId: "request-2",
    },
  ])
  const url = new URL(buildGitHubIssueUrl(issue))
  expect(`${url.origin}${url.pathname}`).toBe(
    "https://github.com/DG02002/lynvo/issues/new"
  )
  expect(url.searchParams.get("template")).toBe("broken_link.yml")
  expect(url.searchParams.get("title")).toBe(
    "[Link]: films.example: SOURCE_NOT_FOUND"
  )
  expect(url.searchParams.get("source-url")).toBe(item.url)
  expect(url.searchParams.get("report-details")).toContain(
    "Request ID: request-2"
  )
  expect(url.searchParams.get("report-details")).toContain(
    "Result: The file is gone. (SOURCE_NOT_FOUND)"
  )
  expect(url.searchParams.get("environment")).toContain("Lynvo 1.2.3")
})
