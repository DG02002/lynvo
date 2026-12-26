import type {
  PluginCredential,
  PluginServerMatcher,
} from "@dg02002/lynvo-plugin-server-protocol"

import {
  BHADOO_FALLBACK_PATH,
  BHADOO_SOURCE_ID,
  BHADOO_SOURCE_IMPLEMENTATION_VERSION,
  DIRECT_MEDIA_SOURCE_ID,
  GOOGLE_DRIVE_PUBLIC_FILES_SOURCE_ID,
  ONEDRIVE_SOURCE_ID,
  SOURCE_IMPLEMENTATION_VERSION,
} from "./constants"

export interface PluginDetails {
  readonly id: string
  readonly displayName: string
  readonly description: string
  readonly homepage: string
  readonly iconPath?: string
  readonly status: "active" | "maintenance" | "degraded" | "down"
  readonly version: string
  readonly matchStrategy?: "static" | "probe"
  readonly matchers?: Array<PluginServerMatcher>
  readonly credential?: PluginCredential
  readonly discovery?: { confidence: "pattern" | "verified" }
}

const bhadooMatchers: Array<PluginServerMatcher> = [
  {
    hosts: ["drive.example.invalid"],
    hostPatterns: ["*"],
    pathPatterns: ["/0:/**", BHADOO_FALLBACK_PATH],
    schemes: ["https"],
  },
]

const googleDrivePublicFileMatchers: Array<PluginServerMatcher> = [
  {
    hosts: ["drive.google.com"],
    pathPatterns: ["/file/d/**", "/drive/folders/**"],
    schemes: ["https"],
  },
]

export const PLUGIN_DETAILS = [
  {
    id: BHADOO_SOURCE_ID,
    displayName: "Bhadoo’s Google Drive Index",
    description:
      "Extracts playable files and unresolved items from Bhadoo Google Drive Index deployments.",
    homepage: "https://gitlab.com/GoogleDriveIndex/Google-Drive-Index",
    iconPath: "/icons/sources/bhadoo-cloud.svg",
    status: "active",
    version: BHADOO_SOURCE_IMPLEMENTATION_VERSION,
    matchers: bhadooMatchers,
    credential: { kind: "http-basic", scope: "domain", required: false },
    discovery: { confidence: "pattern" },
  },
  {
    id: GOOGLE_DRIVE_PUBLIC_FILES_SOURCE_ID,
    displayName: "Google Drive Public Folders & Files",
    description:
      "Extracts public Google Drive files and folders shared with anyone who has the link.",
    homepage: "https://drive.google.com",
    iconPath: "/icons/sources/google-drive-public-files.webp",
    status: "active",
    version: SOURCE_IMPLEMENTATION_VERSION,
    matchers: googleDrivePublicFileMatchers,
  },
  {
    id: DIRECT_MEDIA_SOURCE_ID,
    displayName: "Direct Media",
    description: "Validates and opens direct audio and video URLs.",
    homepage: "https://lynvo.dg02002.workers.dev",
    iconPath: "/icons/sources/direct-media.webp",
    status: "active",
    version: SOURCE_IMPLEMENTATION_VERSION,
    matchStrategy: "probe",
  },
  {
    id: ONEDRIVE_SOURCE_ID,
    displayName: "Spencerwooo’s OneDrive Vercel Index",
    description:
      "Extracts playable files and unresolved items from OneDrive Vercel Index deployments.",
    homepage: "https://github.com/spencerwooo/onedrive-vercel-index",
    iconPath: "/icons/sources/onedrive-index.webp",
    status: "active",
    version: SOURCE_IMPLEMENTATION_VERSION,
    matchStrategy: "probe",
    credential: { kind: "domain-password", scope: "domain", required: false },
  },
] as const satisfies ReadonlyArray<PluginDetails>
