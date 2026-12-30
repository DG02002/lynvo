import type { LinkDebugLogEntry } from "~shared/link-debug-log"

import { getLinkViewItemFlatMeta } from "~/features/links/link-metadata-accessors"
import type { LinkViewItem } from "~/features/links/types"
import { getBrowserDeviceName } from "~/lib/device-name"

const GITHUB_ISSUES_URL = "https://github.com/DG02002/lynvo/issues/new"
const TELEGRAM_SHARE_URL = "https://t.me/share/url"

interface IssueReportDetail {
  readonly label: string
  readonly value: string
}

export interface IssueReport {
  readonly title: string
  readonly message: string
  readonly details: ReadonlyArray<IssueReportDetail>
}

const findLatestAttempt = (
  attempts: ReadonlyArray<LinkDebugLogEntry>
): LinkDebugLogEntry | undefined => {
  const settled = attempts.filter(
    ({ outcome }) => outcome === "failed" || outcome === "complete"
  )
  return settled.at(-1)
}

const formatTime = (time: number): string =>
  new Date(time).toISOString().replace("T", " ").replace(/\..+/, " UTC")

const describeResult = ({
  outcome,
  detail,
  errorCode,
  nodeCount = 0,
}: LinkDebugLogEntry): string => {
  if (outcome === "complete") {
    return `Loaded ${nodeCount} ${nodeCount === 1 ? "item" : "items"}`
  }
  return detail && errorCode
    ? `${detail} (${errorCode})`
    : (detail ?? errorCode ?? "Failed")
}

const describeTime = ({ at, durationMs }: LinkDebugLogEntry): string =>
  durationMs === undefined
    ? formatTime(at)
    : `${formatTime(at)}, took ${(durationMs / 1000).toFixed(1)}s`

const describePlugin = (item: LinkViewItem): string | undefined => {
  const { pluginId, pluginName, sourceName, sourceVersion } =
    getLinkViewItemFlatMeta(item)
  const plugin = [sourceName ?? pluginId, sourceVersion]
    .filter(Boolean)
    .join(" ")
  return pluginName && pluginName !== sourceName
    ? [plugin, pluginName].filter(Boolean).join(" · ")
    : plugin || undefined
}

export const buildIssueReport = (
  item: LinkViewItem,
  attempts: ReadonlyArray<LinkDebugLogEntry>
): IssueReport => {
  const latest = findLatestAttempt(attempts)
  const host = URL.parse(item.url)?.hostname ?? item.url
  const details = [
    { label: "Source", value: item.url },
    { label: "File", value: latest?.url },
    { label: "Result", value: latest && describeResult(latest) },
    { label: "Time", value: latest && describeTime(latest) },
    { label: "Plugin", value: describePlugin(item) },
    { label: "Request ID", value: latest?.requestId },
    { label: "Device", value: getBrowserDeviceName() },
    { label: "Lynvo version", value: __APP_VERSION__ },
  ].flatMap(({ label, value }) => (value ? [{ label, value }] : []))
  return {
    title:
      latest?.outcome === "failed"
        ? `${host}: ${latest.errorCode ?? "failed"}`
        : `Problem with ${host}`,
    message: [
      "Lynvo issue report",
      "",
      ...details.map(({ label, value }) => `${label}: ${value}`),
    ].join("\n"),
    details,
  }
}

const BROKEN_LINK_TEMPLATE = "broken_link.yml"

const findDetail = (report: IssueReport, label: string): string | undefined =>
  report.details.find((detail) => detail.label === label)?.value

const formatReportDetails = (report: IssueReport): string =>
  report.details
    .filter(({ label }) => label !== "Source" && label !== "Device")
    .map(({ label, value }) => `${label}: ${value}`)
    .join("\n")

const formatEnvironment = (report: IssueReport): string =>
  [
    findDetail(report, "Device"),
    findDetail(report, "Lynvo version")
      ? `Lynvo ${findDetail(report, "Lynvo version")}`
      : undefined,
  ]
    .filter(Boolean)
    .join(", ")

export const buildGitHubIssueUrl = (report: IssueReport): string => {
  const params = new URLSearchParams({
    template: BROKEN_LINK_TEMPLATE,
    title: `[Link]: ${report.title}`,
  })
  const sourceUrl = findDetail(report, "Source")
  const reportDetails = formatReportDetails(report)
  const environment = formatEnvironment(report)
  if (sourceUrl) {
    params.set("source-url", sourceUrl)
  }
  if (reportDetails) {
    params.set("report-details", reportDetails)
  }
  if (environment) {
    params.set("environment", environment)
  }
  return `${GITHUB_ISSUES_URL}?${params.toString()}`
}

export const buildTelegramReportUrl = (report: IssueReport): string =>
  `${TELEGRAM_SHARE_URL}?text=${encodeURIComponent(report.message)}`
