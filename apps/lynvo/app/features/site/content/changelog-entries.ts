import googleDriveIndexImage from "../changelog/images/2026-08-08-google-drive-index.webp"
import androidPlayerSelectionImage from "../changelog/images/2026-08-08-player-selection.webp"
import libraryViewsImage from "../changelog/images/2026-08-31-library-view-setting.webp"
import customPluginUsageImage from "../changelog/images/2026-08-31-plugin-usage-details.webp"
import expiredPlayableLinkImage from "../changelog/images/2026-10-18-expired-playable-link.webp"
import proxySettingsImage from "../changelog/images/2026-10-18-proxy-settings.webp"
import saveRetryReportingImage from "../changelog/images/2026-10-18-save-retry-reporting.webp"
import galleryGroupPagesImage from "../changelog/images/2026-10-22-gallery-group-pages.webp"
import gallerySeasonsImage from "../changelog/images/2026-10-22-gallery-seasons.webp"
import inAppGuidesImage from "../changelog/images/2026-10-22-in-app-guides.webp"
import pluginDomainSetupImage from "../changelog/images/2026-10-22-plugin-domain-setup.webp"
import pluginServerGuideImage from "../changelog/images/2026-10-22-plugin-server-guide.webp"
import videoQualityImage from "../changelog/images/2026-12-28-video-quality.webp"
import androidPlayerSelectionCover from "../changelog/images/framed/2026-08-08-player-selection.webp"
import libraryViewsCover from "../changelog/images/framed/2026-08-31-library-view-setting.webp"
import customPluginUsageCover from "../changelog/images/framed/2026-08-31-plugin-usage-details.webp"
import galleryOverviewCover from "../changelog/images/framed/2026-10-22-gallery-overview.webp"
import pluginDomainSetupCover from "../changelog/images/framed/2026-10-22-plugin-domain-setup.webp"
import folderSelectCover from "../changelog/images/framed/2026-12-28-folder-select.webp"
import sourceErrorCover from "../changelog/images/framed/2026-12-28-source-error.webp"
import remotePlayConnectImage from "../docs/images/remote-play-connect.webp"

export interface ChangelogEntry {
  slug: string
  type: ChangelogType
  date: string
  dateTime: string
  title: string
  category: "Product" | "Plugin Server"
  image?: ChangelogImage
  coverImage?: ChangelogImage
  chart?: ChangelogChart
  description: ReadonlyArray<string>
  sections: ReadonlyArray<ChangelogSection>
  updates: ReadonlyArray<ChangelogUpdateGroup>
}

export interface ChangelogImage {
  src: string
  alt: string
  width: number
  height: number
}

interface ChangelogSection {
  title: string
  paragraphs: ReadonlyArray<ChangelogParagraph>
  image?: ChangelogImage
}

export interface ChangelogChart {
  headline: { value: string; label: string; before: string }
  rows: ReadonlyArray<{
    label: string
    before: number
    now: number
    unit: string
  }>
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
export type ChangelogParagraph =
  | string
  | ReadonlyArray<ChangelogParagraphSegment>
export interface ChangelogUpdateGroup {
  category: "Features" | "Improvements" | "Fixes" | "API"
  items: ReadonlyArray<ChangelogUpdateItem>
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

export const changelogEntries: Array<ChangelogEntry> = [
  {
    slug: "2026-12-28-faster-and-offline",
    type: "general",
    date: "Dec 28, 2026",
    dateTime: "2026-12-28",
    title: "Lynvo is lighter, faster, and opens offline",
    category: "Product",
    chart: {
      headline: {
        value: "0 ms",
        label: "of server time to build your Library page",
        before: "It was up to 321 ms.",
      },
      rows: [
        { label: "Server code", before: 5743, now: 165, unit: "KB" },
        { label: "Changelog page", before: 1263, now: 434, unit: "KB" },
        { label: "Home page code", before: 329, now: 141, unit: "KB" },
        { label: "Library code", before: 350, now: 209, unit: "KB" },
      ],
    },
    description: [
      "We rebuilt the app so pages arrive ready to show, instead of being made on a server for every visit. After the first visit, your Library opens from your device and catches up in the background.",
    ],
    sections: [
      {
        title: "Faster behind the scenes",
        paragraphs: [
          "The server used to spend up to 321 milliseconds building the Library page each time you opened it, and up to 164 for the home page. Now every page is ready before you ask for it, so the server does nothing.",
          "A change on one device sends only that change to your others, not the whole Library. Posters are stored with your links, so they no longer wait for a lookup. Cleanup that ran every minute now runs once an hour.",
          "There is less to download too. A phone now loads 819 KB for the home page instead of 1,477 KB, because pictures come in the size your screen needs.",
        ],
      },
      {
        title: "Your Library without a network",
        paragraphs: [
          "Lynvo keeps a copy of your Library on your device, so it opens even when you are offline. Playing a link still needs a connection.",
        ],
      },
      {
        title: "What changed underneath",
        paragraphs: [
          "Each account now has its own small database instead of a share of one big one, so your devices talk to it directly.",
          "Sessions are simpler too, so you need to sign in once more after this update. Your Saved links and settings move over the first time you open Lynvo.",
        ],
      },
    ],
    updates: [
      {
        category: "Improvements",
        items: [
          {
            area: "Library",
            text: "Refreshing the Library or opening a folder no longer shows a loading screen or flashes the posters.",
          },
          {
            area: "Library",
            text: "Episode images are saved with each show, so they are ready when you open a folder.",
          },
          {
            area: "Docs",
            text: "Shared links to Lynvo pages show a preview picture made for that page.",
          },
          {
            area: "Changelog",
            text: "Product and Plugin Server posts have their own addresses.",
          },
          {
            area: "Library",
            text: "Long lists draw only what is near the screen, so a folder with 1,000 files opens quickly.",
          },
          {
            area: "Docs",
            text: "Screenshots are sharper and smaller, and code examples are easier to read.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-28-select-and-video-quality",
    type: "general",
    date: "Dec 28, 2026",
    dateTime: "2026-12-28",
    title: "Tidy your folders and save only the quality you want",
    category: "Product",
    image: {
      src: folderSelectCover,
      alt: "A Lynvo folder with two of its three files selected, a Select all button, and a Delete button.",
      width: 2940,
      height: 1654,
    },
    description: [
      "Folders in your Library now work like folders on a computer. Open the menu of a folder or file, choose Select, pick as many items as you want, and delete them together.",
    ],
    sections: [
      {
        title: "Save only the video quality you want",
        paragraphs: [
          [
            {
              type: "text",
              text: "Pick 2160p, 1080p, 720p, or any mix of them under Video quality in ",
            },
            {
              type: "link",
              label: "Settings > General",
              to: "/settings/general",
            },
            {
              type: "text",
              text: ". New saves and refreshes then leave out the other versions. Files that do not name a quality are always kept, and All keeps everything.",
            },
          ],
        ],
        image: {
          src: videoQualityImage,
          alt: "The Video quality setting in Lynvo with All, 2160p, 1080p, and 720p.",
          width: 2940,
          height: 1672,
        },
      },
      {
        title: "Let Lynvo pick a working server",
        paragraphs: [
          [
            {
              type: "text",
              text: "When a file is on several servers, Lynvo can check them and open the first one that works. It remembers the result, so opening the file again starts at once, and it lists the servers only when none of them works. Turn on Pick the best server automatically in ",
            },
            {
              type: "link",
              label: "Settings > Player",
              to: "/settings/player",
            },
            { type: "text", text: "; it is off by default." },
          ],
        ],
      },
    ],
    updates: [
      {
        category: "Features",
        items: [
          {
            area: "Android TV",
            text: "Arrow keys on a TV remote move between cards and rows in the Library.",
          },
          {
            area: "Save",
            text: "Install Lynvo on Android to send it links from the share menu of other apps.",
          },
          {
            area: "Save",
            text: "Add link, in the menu of an open folder or show, saves a link without leaving the page.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Library",
            text: "Shows use their TMDB name, with a year only when two saved shows share a name. Folders inside a show no longer repeat the show name and season.",
          },
          {
            area: "Library",
            text: "When TMDB has no picture for an episode, Lynvo now looks for one on TVmaze.",
          },
          {
            area: "Library",
            text: "Change artwork appears only when Lynvo found no poster or is not sure about the one it found.",
          },
          {
            area: "Library",
            text: "When two direct links have the same name, each one shows the server it comes from.",
          },
          {
            area: "Library",
            text: "Report issue now sends the full link, the file that failed, the real error, and an ID that finds the request in the server logs.",
          },
          {
            area: "Library",
            text: "Copying a link turns its icon into a check. Settings and Remote Play also show results in place instead of in a notification.",
          },
          {
            area: "Library",
            text: "Show episode names moved into the menu of an open show.",
          },
          {
            area: "Library",
            text: "A link that failed to load keeps its name, with the reason under it.",
          },
          {
            area: "Library",
            text: "Touch-and-hold a row to open its menu on a small screen, or right-click it on a computer.",
          },
          {
            area: "Library",
            text: "Content ratings show the age they stand for, such as TV-MA 17+.",
          },
          {
            area: "Library",
            text: "Folder addresses are much shorter. Bookmarks to a folder inside a Saved link open the Saved link instead.",
          },
          {
            area: "Save",
            text: "The limits of 1,000 Saved links and 256 KB per link are gone. Your Library can use up to 3 MB.",
          },
          {
            area: "Player",
            text: "MX Player and MX Player Pro are one choice. Lynvo opens the one you have installed.",
          },
        ],
      },
      {
        category: "Fixes",
        items: [
          {
            area: "Library",
            text: "Shows saved from a page find the right poster when the address or the file names are unclear.",
          },
          {
            area: "Extraction",
            text: "One link that can’t be opened no longer blocks other links from the same Plugin Server.",
          },
          {
            area: "Extraction",
            text: "When a Plugin Server reaches its request limit, the message says so instead of blaming the link.",
          },
          {
            area: "Settings",
            text: "A new Plugin Server or Plugin Domain appears without a page reload, and changing one player no longer resets the other.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-28-clear-source-errors-and-large-folders",
    type: "plugin-server",
    date: "Dec 28, 2026",
    dateTime: "2026-12-28",
    title: "See why a link fails, and open large folders in part",
    category: "Plugin Server",
    coverImage: {
      src: sourceErrorCover,
      alt: "The Lynvo Library with one failed card that says the link no longer exists on the source site.",
      width: 2940,
      height: 1654,
    },
    description: [
      "When a file is deleted, out of download quota, or its site is down, Lynvo now says so. You can tell a problem with the Source from a problem with Lynvo.",
    ],
    sections: [
      {
        title: "Keep what was read from a large folder",
        paragraphs: [
          "A folder that is too large or too slow to read in full keeps the files Lynvo could read, and is marked as incomplete. Refresh reads it again.",
        ],
      },
      {
        title: "Plugin Server Protocol package 0.3.0",
        paragraphs: [
          [
            {
              type: "text",
              text: "The protocol is now version 2.0, and Lynvo no longer accepts version 1.0. Update a Custom Plugin Server to this package, deploy it again, then refresh it in Settings > Plugins. The JavaScript package has no dependencies now, and its schemas are read with schema.decode or schema.parse instead of Effect. The ",
            },
            {
              type: "link",
              label: "protocol overview",
              to: "/developer/protocol-overview",
            },
            { type: "text", text: " describes the current contract." },
          ],
        ],
      },
    ],
    updates: [
      {
        category: "API",
        items: [
          {
            area: "API",
            text: "Report SOURCE_NOT_FOUND, SOURCE_QUOTA_EXCEEDED, SOURCE_DENIED, or SOURCE_UNAVAILABLE when the Source is the reason for a failure.",
          },
          {
            area: "API",
            text: "Set autoPick on playable nodes to say in which order Lynvo tries servers for the same file, and return a page node for a web page that people can only copy.",
          },
          {
            area: "API",
            text: "List Plugins under plugins in the manifest, and declare the URLs of each Plugin only in its matchers. The extensions objects are gone.",
          },
          {
            area: "API",
            text: "Return pluginId, pageTitle, and audio at the top level of an Extraction response. Lynvo takes names and icons from the manifest.",
          },
          {
            area: "API",
            text: "Remove POST /discover and the manifest fields auth, usage, features.password, and features.lazyNodes.",
          },
          {
            area: "API",
            text: "Await validateBearerCredential, which is asynchronous now. Use isKeylessLocalRequest to accept localhost requests without a key while developing.",
          },
          {
            area: "API",
            text: "Private endpoints refuse request bodies over 64 KiB, and all redirects of one request share a single deadline.",
          },
        ],
      },
      {
        category: "Improvements",
        items: [
          {
            area: "Plugin Server",
            text: "Direct Media links no longer count toward the daily or monthly allowance.",
          },
          {
            area: "Plugin Server",
            text: "Moving through a list loads at most three servers ahead of time, so browsing no longer uses up a Plugin Server’s daily limit.",
          },
          {
            area: "Plugin Server",
            text: "A domain assigned to a Plugin in Settings > Plugins now sends its links to that Plugin on a Custom Plugin Server.",
          },
          {
            area: "Plugin Server",
            text: "Lynvo waits up to 45 seconds for a Custom Plugin Server, so slow Sources can finish.",
          },
          {
            area: "Plugin Server",
            text: "The starter project can share a local Plugin Server with the live Lynvo app through a temporary address, protected by its API key.",
          },
        ],
      },
    ],
  },
  {
    slug: "2026-12-08-gallery-view-generally-available",
    type: "general",
    date: "Dec 8, 2026",
    dateTime: "2026-12-08",
    title: "Gallery view is now generally available",
    category: "Product",
    coverImage: {
      src: galleryOverviewCover,
      alt: "The Lynvo Library in Gallery view with a Recent row and saved movie and show artwork.",
      width: 2940,
      height: 1654,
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
    description: [
      "Gallery is now the default Library view. Recent links appear first, followed by movies and shows grouped into artwork cards; choose List in Settings > General when you prefer rows.",
    ],
    sections: [
      {
        title: "Browse a show by season",
        paragraphs: [
          "Open a show group to browse its seasons and saved links. Gallery uses posters, season artwork, and episode stills from TMDB when available; Show episode names controls whether episode names appear in the Library.",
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
            text: "Episode stills match for releases whose season numbering differs from TMDB, including episodes filed under Specials.",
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
      "The in-app guides now cover saving links, browsing the Library, choosing a player, Remote Play, settings, and Plugin Server setup. Find user guides under Docs in Lynvo’s footer.",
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
        category: "Improvements",
        items: [
          {
            area: "Library",
            text: "Search TMDB to change a group’s artwork or remove every Saved link in that group.",
          },
          {
            area: "Save",
            text: "A single Playable link can be saved directly, and the Library works on smaller screens.",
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
      src: googleDriveIndexImage,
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
