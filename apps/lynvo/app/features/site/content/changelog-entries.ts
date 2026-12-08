import { sitePaths } from "~/lib/paths"

import googleDriveIndexImage from "../changelog/images/2026-08-08-google-drive-index.webp"
import androidPlayerSelectionImage from "../changelog/images/2026-08-08-player-selection.webp"
import libraryViewsImage from "../changelog/images/2026-08-31-library-view-setting.webp"
import customPluginUsageImage from "../changelog/images/2026-08-31-plugin-usage-details.webp"
import expiredPlayableLinkImage from "../changelog/images/2026-10-18-expired-playable-link.webp"
import proxySettingsImage from "../changelog/images/2026-10-18-proxy-settings.webp"
import saveRetryReportingImage from "../changelog/images/2026-10-18-save-retry-reporting.webp"
import galleryGroupPagesImage from "../changelog/images/2026-10-22-gallery-group-pages.webp"
import galleryOverviewImage from "../changelog/images/2026-10-22-gallery-overview.webp"
import gallerySeasonsImage from "../changelog/images/2026-10-22-gallery-seasons.webp"
import inAppGuidesImage from "../changelog/images/2026-10-22-in-app-guides.webp"
import pluginDomainSetupImage from "../changelog/images/2026-10-22-plugin-domain-setup.webp"
import pluginServerGuideImage from "../changelog/images/2026-10-22-plugin-server-guide.webp"
import googleDriveIndexCover from "../changelog/images/framed/2026-08-08-google-drive-index.webp"
import androidPlayerSelectionCover from "../changelog/images/framed/2026-08-08-player-selection.webp"
import libraryViewsCover from "../changelog/images/framed/2026-08-31-library-view-setting.webp"
import customPluginUsageCover from "../changelog/images/framed/2026-08-31-plugin-usage-details.webp"
import galleryOverviewCover from "../changelog/images/framed/2026-10-22-gallery-overview.webp"
import pluginDomainSetupCover from "../changelog/images/framed/2026-10-22-plugin-domain-setup.webp"
import remotePlayConnectImage from "../docs/images/remote-play-connect.webp"

export interface ChangelogEntry {
  slug: string
  type: ChangelogType
  date: string
  dateTime: string
  title: string
  category: "Product" | "Plugin Server"
  image: ChangelogImage
  coverImage?: ChangelogImage
  description: readonly string[]
  sections: readonly ChangelogSection[]
  updates: readonly ChangelogUpdateGroup[]
}

export interface ChangelogImage {
  src: string
  alt: string
  width: number
  height: number
}

interface ChangelogSection {
  title: string
  paragraphs: readonly ChangelogParagraph[]
  image?: ChangelogImage
}

interface ChangelogInlineText {
  type: "text"
  text: string
}

interface ChangelogInlineLink {
  type: "link"
  label: string
  to: string
}

export type ChangelogParagraphSegment =
  | ChangelogInlineText
  | ChangelogInlineLink
export type ChangelogParagraph = string | readonly ChangelogParagraphSegment[]
export interface ChangelogUpdateGroup {
  category: "Features" | "Improvements" | "Fixes" | "API"
  items: readonly ChangelogUpdateItem[]
}

export interface ChangelogUpdateItem {
  area:
    | "Library"
    | "Save"
    | "Extraction"
    | "Remote Play"
    | "Player"
    | "Android TV"
    | "Settings"
    | "Proxy"
    | "Plugin Server"
    | "API"
    | "Docs"
    | "Changelog"
  text: string
}

export type ChangelogType = "general" | "plugin-server"

// Newest first. The home changelog section reads the leading entries.
export const changelogEntries: ChangelogEntry[] = [
  {
    slug: "2026-12-08-gallery-view-generally-available",
    type: "general",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "Gallery view is now generally available",
    category: "Product",
    image: {
      src: galleryOverviewImage,
      alt: "The Lynvo Library in Gallery view with a Recent row and saved movie and show artwork.",
      width: 2940,
      height: 1672,
    },
    description: [
      "Gallery view is available to every account. Choose Gallery or List under Saved links view in Settings > General; Gallery groups movies and shows with artwork.",
    ],
    sections: [],
    updates: [],
  },
  {
    slug: "2026-12-08-gallery-groups-and-library-navigation",
    type: "general",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "Gallery now shows the full Library at a glance",
    category: "Product",
    image: {
      src: galleryOverviewImage,
      alt: "The Lynvo Library in Gallery view with a Recent row and saved movie and show artwork.",
      width: 2940,
      height: 1672,
    },
    coverImage: {
      src: galleryOverviewCover,
      alt: "The Lynvo Library in Gallery view with a Recent row and saved movie and show artwork.",
      width: 2940,
      height: 1654,
    },
    description: [
      "Gallery is now the default Library view. Recent links appear first, followed by movies and shows grouped into artwork cards; choose List in Settings > General when you prefer rows.",
    ],
    sections: [
      {
        title: "Browse a show by season",
        paragraphs: [
          "Open a show group to browse its seasons and saved links. Gallery uses posters, season artwork, and episode stills when a Source provides them; Show episode names controls whether episode names appear in the Library.",
        ],
        image: {
          src: galleryGroupPagesImage,
          alt: "The Bear season page in Lynvo Gallery view, with its poster, genres, rating, and a saved episode.",
          width: 2940,
          height: 1672,
        },
      },
      {
        title: "Return to the page that opened a folder",
        paragraphs: [
          "Gallery group pages show genres and content ratings when metadata is available. Folder paths stay in sync, and Back returns to the Library or group page that opened the folder.",
        ],
        image: {
          src: gallerySeasonsImage,
          alt: "A Lynvo Gallery folder showing season folders beside the show poster and a Back control.",
          width: 2940,
          height: 1672,
        },
      },
    ],
    updates: [
      {
        category: "Fixes",
        items: [
          {
            area: "Library",
            text: "Nested folders keep their own names, sidecar files do not create false media matches, and mixed folders do not borrow a show or episode name from their contents.",
          },
          {
            area: "Library",
            text: "Folder paths and Back stay in sync while moving between the Library, a Gallery group, and a folder.",
          },
          {
            area: "Library",
            text: "Episode stills match when a Source numbers seasons differently from TMDB, including episodes filed under Specials.",
          },
          {
            area: "Library",
            text: "Episodes that TMDB lists without a still show No episode image instead of repeating the show poster.",
          },
          {
            area: "Library",
            text: "Sequel titles with a season numeral, such as Overlord II, group under their show so Gallery cards get posters.",
          },
          {
            area: "Library",
            text: "Failed artwork lookups stop loading, so their rows show a fallback instead of a skeleton.",
          },
          {
            area: "Library",
            text: "Deep links to nested folders open the right folder on the first load.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Library",
            text: "Recent keeps the newest Saved links visible above the Gallery groups.",
          },
          {
            area: "Library",
            text: "Group pages show genres and content ratings when metadata is available, and Change artwork stays in the group menu.",
          },
          {
            area: "Library",
            text: "Touch-and-hold a Saved link or Gallery group to open its menu; group actions include Change artwork and Delete all.",
          },
          {
            area: "Settings",
            text: "General settings can ask before marking an item as watched.",
          },
          {
            area: "Android TV",
            text: "Android TV sessions use a TV icon.",
          },
          {
            area: "Library",
            text: "Folders list first in natural order, so Episode 2 comes before Episode 10. Quality folders list the highest resolution first, then the largest size.",
          },
          {
            area: "Library",
            text: "Folders have open and closed icons, and a folder that still needs Extraction has its own icon.",
          },
          {
            area: "Library",
            text: "Playing an unresolved link resolves it first. A link that cannot be resolved shows Couldn’t resolve — retry.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-08-playable-links-survive-expiry-and-extraction-errors",
    type: "general",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "Playable links stay available through failures",
    category: "Product",
    image: {
      src: saveRetryReportingImage,
      alt: "A failed Source row in Lynvo with Retry, Delete, and Report issue actions.",
      width: 2940,
      height: 1672,
    },
    description: [
      "A Source’s expiry estimate no longer disables a Playable link. If a later Extraction fails, Lynvo keeps the last saved Playable links and shows the Source error with a way to retry.",
    ],
    sections: [
      {
        title: "Retry or report a failed Extraction",
        paragraphs: [
          "A failed Extraction keeps its returned error on the Saved link. Retry starts Extraction again; Report issue opens a message with the Request ID and error details, which you can review or edit before sending.",
        ],
      },
      {
        title: "Read expiry as an estimate",
        paragraphs: [
          "A Source may report that a Playable link has expired, but the link stays openable because some hosts keep serving it. Open it as usual, then refresh the Saved link if playback fails.",
        ],
        image: {
          src: expiredPlayableLinkImage,
          alt: "A Lynvo Saved link still shows its play action beside the Link may have expired estimate.",
          width: 2940,
          height: 1672,
        },
      },
    ],
    updates: [
      {
        category: "Fixes",
        items: [
          {
            area: "Extraction",
            text: "A failed refresh no longer removes the Playable links already saved for an item.",
          },
          {
            area: "Library",
            text: "A Playable link stays openable after its Source expiry estimate passes.",
          },
          {
            area: "Save",
            text: "Repeated saves of a URL already in the Library return the existing Saved link instead of stranding a second Extraction.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Save",
            text: "Report issue includes the Request ID and Extraction details and lets you edit the message before sending it.",
          },
          {
            area: "Settings",
            text: "Keyboard and screen reader support covers the Library, Save, Settings, Plugin configuration, and Remote Play flows.",
          },
          {
            area: "Library",
            text: "Save, Settings, and deep-linked folders open without waiting for the previous route to finish loading.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-08-recognized-plugin-domains-and-retries",
    type: "plugin-server",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "Add a recognized Plugin Domain while saving",
    category: "Plugin Server",
    image: {
      src: pluginDomainSetupImage,
      alt: "Settings > Plugins with the Add domain dialog open for Bhadoo’s Google Drive Index.",
      width: 2940,
      height: 1672,
    },
    coverImage: {
      src: pluginDomainSetupCover,
      alt: "Settings > Plugins with the Add domain dialog open for Bhadoo’s Google Drive Index.",
      width: 2940,
      height: 1654,
    },
    description: [
      "When Save recognizes a domain handled by a Lynvo Plugin, it can offer to add that Plugin Domain for future Extractions. Manage the domain and its encrypted credentials in Settings > Plugins.",
    ],
    sections: [],
    updates: [
      {
        category: "Features",
        items: [
          {
            area: "Save",
            text: "Save can suggest a Plugin Domain after Lynvo recognizes a supported Source URL.",
          },
          {
            area: "Plugin Server",
            text: "Settings > Plugins lets you add, replace credentials for, or remove supported Plugin Domains.",
          },
          {
            area: "Save",
            text: "When a link needs a sign-in, Save asks for the site’s username and password, stores them encrypted with the Plugin Domain, and loads the link again.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Plugin Server",
            text: "The managed Plugin Server retries temporary upstream network failures, rate limits, and server errors within the Extraction time budget.",
          },
        ],
      },
      {
        category: "API",
        items: [
          {
            area: "API",
            text: "Managed Plugin adapters retry transient network errors, HTTP 429 responses, and HTTP 5xx responses while Extraction time remains.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-08-proxy-and-usage-by-plugin-server",
    type: "plugin-server",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "Manage proxy access for each Plugin Server",
    category: "Plugin Server",
    image: {
      src: proxySettingsImage,
      alt: "Settings > Proxy showing the Scrape.do provider and per-server proxy switches.",
      width: 2940,
      height: 1672,
    },
    description: [
      "Save one Scrape.do key for your Lynvo account, then choose which supported Custom Plugin Servers can use it during Extraction. Lynvo encrypts the key and sends it only to servers whose proxy switch is on.",
      "Settings > Usage keeps the built-in allowance separate from each Custom Plugin Server’s reported totals, with per-Plugin counts, reset details, and the reason a usage read failed.",
    ],
    sections: [],
    updates: [
      {
        category: "Features",
        items: [
          {
            area: "Proxy",
            text: "One account-level Scrape.do key can be enabled for each supported Custom Plugin Server independently.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Proxy",
            text: "The Scrape.do provider shows reported monthly credit usage and when Lynvo last checked it.",
          },
          {
            area: "Settings",
            text: "Usage keeps each server’s reported totals separate and shows the reason a usage read failed.",
          },
          {
            area: "Settings",
            text: "Monthly usage limits show the percentage used and the reset date, instead of the percentage remaining.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-08-in-app-and-plugin-server-guides",
    type: "general",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "In-app guides now walk through Lynvo tasks",
    category: "Product",
    image: {
      src: inAppGuidesImage,
      alt: "The Lynvo Library views guide with its page navigation and a Library screenshot.",
      width: 2940,
      height: 1672,
    },
    description: [
      "The in-app guides now cover saving links, browsing the Library, choosing a player, Remote Play, settings, and Plugin Server setup. Find user guides under Docs in Lynvo’s header.",
    ],
    sections: [
      {
        title: "Follow steps beside current product screens",
        paragraphs: [
          [
            { type: "text", text: "The " },
            {
              type: "link",
              label: "Start guide",
              to: "/docs/start-guide",
            },
            {
              type: "text",
              text: " walks through saving a link and opening it on an Android player. Task guides place real Lynvo screenshots beside the instructions; open a screenshot to inspect it at full size, or use the page contents and previous or next links to move through a guide.",
            },
          ],
        ],
      },
      {
        title: "Build a Plugin Server with examples",
        paragraphs: [
          [
            {
              type: "text",
              text: "Developer guides cover the protocol, manifest, authentication, Plugins, testing, and deployment. Follow the ",
            },
            {
              type: "link",
              label: "connection guide",
              to: "/developer/connect",
            },
            {
              type: "text",
              text: " to connect a server to Lynvo. Code examples use syntax highlighting and have a Copy control.",
            },
          ],
        ],
        image: {
          src: pluginServerGuideImage,
          alt: "The Plugin Server manifest guide with a syntax-highlighted TypeScript example in Lynvo Developer docs.",
          width: 2940,
          height: 1672,
        },
      },
    ],
    updates: [
      {
        category: "Improvements",
        items: [
          {
            area: "Docs",
            text: "Task-based guides cover the current Save, Library, Player, Remote Play, Settings, and Plugin Server flows.",
          },
          {
            area: "Docs",
            text: "Product screenshots open at full size, and long pages include section links and previous or next guide navigation.",
          },
          {
            area: "Docs",
            text: "Plugin Server examples use syntax-highlighted code blocks with a Copy control.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-08-31-library-list-and-hybrid-views",
    type: "general",
    date: "Aug 31, 2026",
    dateTime: "2026-08-31",
    title: "List and Gallery offer two ways to browse",
    category: "Product",
    image: {
      src: libraryViewsImage,
      alt: "Settings > General showing List view and Gallery view choices for Saved links.",
      width: 2940,
      height: 1672,
    },
    coverImage: {
      src: libraryViewsCover,
      alt: "Settings > General showing List view and Gallery view choices for Saved links.",
      width: 2940,
      height: 1654,
    },
    description: [
      "The Library added List view for row-by-row browsing and Gallery view for grouping movies and shows with artwork. Gallery can open a one-season folder directly to its season and uses posters, season artwork, and episode stills when available.",
    ],
    sections: [],
    updates: [
      {
        category: "Fixes",
        items: [
          {
            area: "Library",
            text: "Nested folders keep their own names, sidecar files do not create false media matches, and mixed folders stay folders instead of borrowing a child’s title.",
          },
          {
            area: "Library",
            text: "Folder paths, Back, and Show episode names stay in sync.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Library",
            text: "Search TMDB to change a group’s artwork or remove every Saved link in that group.",
          },
          {
            area: "Save",
            text: "A single Playable mirror can be saved directly, and the Save page works on smaller screens.",
          },
          {
            area: "Extraction",
            text: "Saved links show when Extraction is queued, loading, or failed, with the returned error and available recovery actions.",
          },
          {
            area: "Remote Play",
            text: "The device picker explains when it is searching, when no devices are found, and when the list could not load; Search again retries the lookup.",
          },
        ],
      },
      {
        category: "Features",
        items: [
          {
            area: "Library",
            text: "Choose List or Gallery in Settings > General, and show or hide episode names in Gallery.",
          },
          {
            area: "Save",
            text: "Turn off Save all links automatically when you want to choose which Playable links to keep.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-08-31-plugin-server-shared-and-server-usage",
    type: "plugin-server",
    date: "Aug 31, 2026",
    dateTime: "2026-08-31",
    title: "Plugin usage separates shared and server totals",
    category: "Plugin Server",
    image: {
      src: customPluginUsageImage,
      alt: "Settings > Usage showing separate built-in and Custom Plugin Server usage groups.",
      width: 2940,
      height: 1672,
    },
    coverImage: {
      src: customPluginUsageCover,
      alt: "Settings > Usage showing separate built-in and Custom Plugin Server usage groups.",
      width: 2940,
      height: 1654,
    },
    description: [
      "Settings > Usage shows one shared monthly allowance for Lynvo Plugins alongside the usage each Custom Plugin Server reports for your account.",
    ],
    sections: [],
    updates: [
      {
        category: "Improvements",
        items: [
          {
            area: "Plugin Server",
            text: "Each Lynvo Plugin has its own usage row under the shared monthly allowance, separate from Custom Plugin Server totals.",
          },
        ],
      },
      {
        category: "API",
        items: [
          {
            area: "API",
            text: "Plugin Server Protocol 0.1.5 adds typed errors, deferred Extraction for polling Sources, usage deltas per Extraction, vendor node extensions, and additive compatibility across wire version 1.x.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-08-08-lynvo-saved-links-to-android-players",
    type: "general",
    date: "Aug 8, 2026",
    dateTime: "2026-08-08",
    title: "Save a link and open it on an Android player",
    category: "Product",
    image: {
      src: androidPlayerSelectionImage,
      alt: "Settings > Player choosing Just (Video) Player and VLC for different link types.",
      width: 2940,
      height: 1672,
    },
    coverImage: {
      src: androidPlayerSelectionCover,
      alt: "Settings > Player choosing Just (Video) Player and VLC for different link types.",
      width: 2940,
      height: 1654,
    },
    description: [
      "Save a supported URL to your Lynvo Library, choose Playable links after Extraction, and open one in an Android player you already use. Lynvo hands links to external players; it does not stream media.",
    ],
    sections: [
      {
        title: "Send a link to another signed-in device",
        paragraphs: [
          "Remote Play sends a Playable link from one Lynvo session to another. The receiving session opens it in its configured Android player; Lynvo does not stream the media.",
        ],
        image: {
          src: remotePlayConnectImage,
          alt: "Connect Remote Play dialog listing a signed-in receiver and keeping Cancel visible.",
          width: 2940,
          height: 1654,
        },
      },
    ],
    updates: [
      {
        category: "Features",
        items: [
          {
            area: "Save",
            text: "Save a supported direct media URL or Source page to your Library.",
          },
          {
            area: "Extraction",
            text: "Choose which Playable links to keep when a Source returns several choices.",
          },
          {
            area: "Player",
            text: "Open links in Just (Video) Player, VLC for Android, MPV, or MX Player, using separate defaults for links with and without HTTP byte-range support.",
          },
          {
            area: "Remote Play",
            text: "Send a Playable link between signed-in Lynvo sessions and open it in the receiving session’s external player.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Library",
            text: "Saving, removing, and synchronizing Saved links work reliably for accounts with larger Libraries.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-08-08-bhadoo-google-drive-onedrive-vercel-index-plugins",
    type: "plugin-server",
    date: "Aug 8, 2026",
    dateTime: "2026-08-08",
    title: "Save from Bhadoo and OneDrive indexes",
    category: "Plugin Server",
    image: {
      src: googleDriveIndexImage,
      alt: "Bhadoo’s Google Drive Index chooser listing folders and playable links to save.",
      width: 2940,
      height: 1654,
    },
    coverImage: {
      src: googleDriveIndexCover,
      alt: "Bhadoo’s Google Drive Index chooser listing folders and playable links to save.",
      width: 2940,
      height: 1654,
    },
    description: [
      "The built-in Lynvo Plugin Server supports Bhadoo’s Google Drive Index and Spencerwooo’s OneDrive Vercel Index. Save an index page, then choose the Playable links returned by Extraction.",
    ],
    sections: [],
    updates: [
      {
        category: "Features",
        items: [
          {
            area: "Plugin Server",
            text: "Use either supported index without connecting a separate Custom Plugin Server.",
          },
          {
            area: "Save",
            text: "Paste a supported index URL in Save and choose the Playable links to keep.",
          },
        ],
      },
    ],
  },
]

export const getChangelogEntryPath = (entry: ChangelogEntry) =>
  `${sitePaths.changelog}/${entry.dateTime}?type=${entry.type}#${entry.slug}`
