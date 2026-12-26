import {
  ArrowRight02Icon,
  MoreHorizontalIcon,
  PlayIcon,
  Shield01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ExpandableFilename } from "~/components/expandable-filename"
import { MenuTriggerButton } from "~/components/menu-trigger-button"
import { ExtractionStatusTitle } from "~/components/save-list/extraction-status"
import {
  FolderTree,
  MobileFolderTreeToggle,
} from "~/components/save-list/folder-tree"
import {
  GalleryCardArtworkFrame,
  GalleryCardArtworkGloss,
} from "~/components/save-list/gallery-card-artwork-frame"
import {
  MediaListRow,
  MediaListRowMeta,
  SaveListRowIcon,
} from "~/components/save-list/media-list-row"
import { SaveDateGroupSection } from "~/components/save-list/save-date-group-heading"
import {
  getFolderIcon,
  getFolderVisualState,
} from "~/components/save-list/save-list-browser-model"
import type { FolderLevel } from "~/components/save-list/save-list-browser-model"
import {
  FINDER_FOLDER_CONTENT_GRID_CLASS,
  SAVE_LIST_BROWSER_LAYOUT_CLASS,
} from "~/components/save-list/save-list-layout-constants"
import { ImmersiveBrowserHeader } from "~/components/save-list/save-list-shared-layout"
import { ClipboardAccessIcon } from "~/components/send-link/clipboard-access-icon"
import { LinkSelectionFooter } from "~/components/send-link/link-selection-footer"
import { LinkSelectionHeader } from "~/components/send-link/link-selection-header"
import { LinkSelectionTree } from "~/components/send-link/link-selection-tree"
import { Spinner } from "~/components/spinner"
import { Dialog } from "~/components/ui/dialog"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/components/ui/input-group"
import {
  getMediaNodeInteractionState,
  getMediaNodeKey,
} from "~/features/links/media-node-interaction"
import { sortMediaNodes } from "~/features/links/sort-media-entries"
import type { ExtractedLink } from "~/features/links/types"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import type { CSSVariableStyle } from "~/lib/style"
import { cn } from "~/lib/utils"

import { HOME_DEMO_BROWSER_URL } from "./home-demo-constants"
import {
  HomeDemoCursor,
  useHomeDemoCursorPosition,
  useHomeDemoScript,
} from "./home-demo-shared"
import { HOME_SECTION_PY_CLASS } from "./home-section-classes"
import { LearnMoreLink } from "./home-sections"

import "./home-library-demo.css"
import { useAnimationActivity } from "./use-animation-activity"

const noop = () => undefined

const LIBRARY_DEMO_STEP = {
  IDLE: 0,
  CURSOR_TO_INPUT: 1,
  PASTE_URL: 2,
  CURSOR_TO_SAVE: 3,
  SAVING: 4,
  CHOOSE_LINKS: 5,
  CONFIRM_LINKS: 6,
  INSERT_CARD: 7,
  OPEN_CARD: 8,
  FOLDER_VIEW: 9,
  OPEN_EPISODE: 10,
  RESET: 11,
  // Reduced motion shows the Library after the new card has arrived. It is
  // not part of the timed loop.
  SETTLED: 12,
} as const

// Timed loop, about 14.7 s in total. Index matches LIBRARY_DEMO_STEP.
const LIBRARY_DEMO_STEP_DURATIONS_MS = [
  1800, 900, 800, 800, 1100, 2000, 500, 1800, 500, 1600, 2200, 700,
]

// Which element the cursor points at for each step. Null hides the cursor
// target and lets the cursor fade out.
const LIBRARY_DEMO_CURSOR_TARGETS: ReadonlyArray<string | null> = [
  null,
  "link-input",
  "link-input",
  "save-link",
  "save-link",
  "dialog-save",
  "dialog-save",
  "new-card",
  "new-card",
  "folder-row",
  "episode-row",
  null,
  null,
]

// The seed's Bhadoo Google Drive Index fixture for Band of Brothers.
const LIBRARY_DEMO_SOURCE_URL =
  "https://drive.example.invalid/0:/Lynvo%20Demo/Media/"
const LIBRARY_DEMO_SOURCE_NAME = "Bhadoo Google Drive Index"
const LIBRARY_DEMO_SAVED_TITLE = "Band of Brothers"

interface LibraryDemoPoster {
  readonly id: string
  readonly title: string
  readonly image: string
}

// Artwork is cropped from the bundled Gallery screenshot so the demo never
// requests external artwork.
const LIBRARY_DEMO_POSTERS: ReadonlyArray<LibraryDemoPoster> = [
  {
    id: "schindlers-list",
    title: "Schindler's List (1993)",
    image: "/images/homepage/library-demo/schindlers-list.jpg",
  },
  {
    id: "the-office-us",
    title: "The Office (2005) S01",
    image: "/images/homepage/library-demo/the-office-us.jpg",
  },
  {
    id: "blade-runner-2049",
    title: "Blade Runner 2049 (2017)",
    image: "/images/homepage/library-demo/blade-runner-2049.jpg",
  },
  {
    id: "the-office-uk",
    title: "The Office (2001) S01",
    image: "/images/homepage/library-demo/the-office-uk.jpg",
  },
  {
    id: "godfather-part-two",
    title: "The Godfather Part II (1974)",
    image: "/images/homepage/library-demo/godfather-part-two.jpg",
  },
]

const LIBRARY_DEMO_NEW_POSTER: LibraryDemoPoster = {
  id: "band-of-brothers",
  title: "Band of Brothers (2001) S01",
  image: "/images/homepage/library-demo/band-of-brothers.jpg",
}

interface LibraryDemoViewState {
  readonly isLinkPasted: boolean
  readonly isSaving: boolean
  readonly isDialogOpen: boolean
  readonly isCardInserted: boolean
  readonly isFolderOpen: boolean
  readonly isRootListVisible: boolean
  readonly isEpisodeListVisible: boolean
  // The season folder is the open one in the tree and holds the opened episode.
  // It stays set through RESET so the folder fades out with its content.
  readonly isEpisodeFolderSelected: boolean
}

const getLibraryDemoViewState = (step: number): LibraryDemoViewState => ({
  isLinkPasted:
    step >= LIBRARY_DEMO_STEP.PASTE_URL &&
    step <= LIBRARY_DEMO_STEP.CONFIRM_LINKS,
  isSaving: step === LIBRARY_DEMO_STEP.SAVING,
  isDialogOpen:
    step === LIBRARY_DEMO_STEP.CHOOSE_LINKS ||
    step === LIBRARY_DEMO_STEP.CONFIRM_LINKS,
  isCardInserted:
    (step >= LIBRARY_DEMO_STEP.INSERT_CARD &&
      step <= LIBRARY_DEMO_STEP.OPEN_EPISODE) ||
    step === LIBRARY_DEMO_STEP.SETTLED,
  isFolderOpen:
    step === LIBRARY_DEMO_STEP.FOLDER_VIEW ||
    step === LIBRARY_DEMO_STEP.OPEN_EPISODE,
  isRootListVisible: step === LIBRARY_DEMO_STEP.FOLDER_VIEW,
  isEpisodeListVisible: step === LIBRARY_DEMO_STEP.OPEN_EPISODE,
  isEpisodeFolderSelected:
    step === LIBRARY_DEMO_STEP.OPEN_EPISODE || step === LIBRARY_DEMO_STEP.RESET,
})

const isCursorPressedAtStep = (step: number) =>
  step === LIBRARY_DEMO_STEP.SAVING ||
  step === LIBRARY_DEMO_STEP.CONFIRM_LINKS ||
  step === LIBRARY_DEMO_STEP.OPEN_CARD ||
  step === LIBRARY_DEMO_STEP.OPEN_EPISODE

const isCursorVisibleAtStep = (step: number) =>
  step >= LIBRARY_DEMO_STEP.CURSOR_TO_INPUT &&
  step <= LIBRARY_DEMO_STEP.OPEN_EPISODE

type LibraryDemoCardStyle = CSSVariableStyle<"--library-demo-slot">

interface LibraryDemoCardProps {
  readonly poster: LibraryDemoPoster
  readonly slot: number
  readonly isNew?: boolean
  readonly isInserted?: boolean
  readonly isHighlighted?: boolean
  readonly targetName?: string
}

const LibraryDemoCard = ({
  poster,
  slot,
  isNew = false,
  isInserted = true,
  isHighlighted = false,
  targetName,
}: LibraryDemoCardProps) => {
  const cardStyle: LibraryDemoCardStyle = {
    "--library-demo-slot": String(slot),
  }

  return (
    <div
      className="group relative w-full"
      data-library-demo-card
      data-demo-target={targetName}
      data-inserted={isNew ? isInserted : undefined}
      data-highlighted={isHighlighted ? true : undefined}
      style={cardStyle}
    >
      <div data-library-demo-card-body>
        <GalleryCardArtworkFrame>
          <img
            src={poster.image}
            alt=""
            width={408}
            height={612}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="size-full object-cover"
          />
          <GalleryCardArtworkGloss />
        </GalleryCardArtworkFrame>
        <div className="px-1 pt-3 text-center">
          <ExtractionStatusTitle
            status="idle"
            titleClassName="font-heading text-base font-normal"
          >
            <div className="min-h-12">
              <h3
                title={poster.title}
                className="font-heading text-base font-normal break-words line-clamp-2"
              >
                {poster.title}
              </h3>
            </div>
          </ExtractionStatusTitle>
        </div>
      </div>
    </div>
  )
}

const LibraryDemoGallery = ({
  isLinkPasted,
  isSaving,
  isCardInserted,
  isCardHighlighted,
  isSavePressed,
  isHidden,
}: {
  readonly isLinkPasted: boolean
  readonly isSaving: boolean
  readonly isCardInserted: boolean
  readonly isCardHighlighted: boolean
  readonly isSavePressed: boolean
  readonly isHidden: boolean
}) => {
  const existingSlotOffset = isCardInserted ? 1 : 0

  return (
    <div
      data-library-demo-layer
      data-visible={!isHidden}
      className={cn(
        "flex w-full flex-col gap-6 overflow-hidden bg-background py-8 md:py-12",
        PAGE_GUTTER_CLASS
      )}
    >
      <div className="w-full">
        <div className="mx-auto mb-8 flex w-full flex-col gap-4">
          {/* The clipboard suggestion row is collapsed here, but it still takes
              part in the gap that spaces the input from the page edge. */}
          <div aria-hidden="true" className="grid grid-rows-[0fr] opacity-0">
            <div className="min-h-0 overflow-hidden" />
          </div>
          <InputGroup
            data-demo-target="link-input"
            variant="url"
            className="w-full sm:flex-1"
          >
            <InputGroupInput
              aria-label="Link"
              variant="url"
              placeholder="https://example.com/video"
              readOnly
              tabIndex={-1}
              value={isLinkPasted ? LIBRARY_DEMO_SOURCE_URL : ""}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="button"
                tabIndex={-1}
                size="icon-lg"
                variant="quiet"
                title="Enable clipboard suggestions"
                aria-label="Enable clipboard suggestions"
                className="active:scale-[0.96]"
              >
                <ClipboardAccessIcon className="size-8" />
              </InputGroupButton>
              <InputGroupButton
                data-demo-target="save-link"
                aria-label="Save link"
                data-library-demo-press
                className="size-12 -my-[5px] sm:size-13"
                data-pressed={isSavePressed}
                disabled={!isLinkPasted}
                size="icon-lg"
                title="Save link"
                type="button"
                variant="default"
              >
                {isSaving ? (
                  <Spinner className="size-7" />
                ) : (
                  <HugeiconsIcon
                    icon={ArrowRight02Icon}
                    strokeWidth={2}
                    className="size-8"
                  />
                )}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </div>
      </div>

      <div className="w-full">
        <SaveDateGroupSection label="Recent">
          {/* Breakpoints and gaps mirror GALLERY_GRID_CLASS. Cards are moved
              by transform across the same grid cells, so a new card reflows
              the Library the way the real grid does. */}
          <div data-library-demo-track>
            {LIBRARY_DEMO_POSTERS.map((poster, index) => (
              <LibraryDemoCard
                key={poster.id}
                poster={poster}
                slot={index + existingSlotOffset}
              />
            ))}
            <LibraryDemoCard
              poster={LIBRARY_DEMO_NEW_POSTER}
              slot={0}
              isNew
              isInserted={isCardInserted}
              isHighlighted={isCardHighlighted}
              targetName="new-card"
            />
          </div>
        </SaveDateGroupSection>
      </div>
    </div>
  )
}

// The saved season's episodes, with the filenames and sizes the seed gives the
// same Source files.
const LIBRARY_DEMO_EPISODES = [
  {
    id: "s01e01",
    label:
      "Band of Brothers (2001) - S01E01 - Currahee - 2160p Blu-ray HEVC HDR10.mkv",
    size: "3.6 GB",
  },
] as const

const LIBRARY_DEMO_SEASON_FOLDER_ID = "band-of-brothers-s01"
const LIBRARY_DEMO_SEASON_FOLDER_LABEL = "Season 01"

// A saved link's folders and episodes.
const createLibraryDemoPlayable = (
  nodeKey: string,
  label: string,
  size: string
): ExtractedLink => ({
  nodeKey,
  label,
  size,
  sourceName: LIBRARY_DEMO_SOURCE_NAME,
  url: `${LIBRARY_DEMO_SOURCE_URL}${encodeURIComponent(label)}`,
  mediaNodeKind: "playable",
})

const getLibraryDemoSeasonLinks = (
  isEpisodeOpened: boolean
): Array<ExtractedLink> => [
  {
    nodeKey: LIBRARY_DEMO_SEASON_FOLDER_ID,
    label: LIBRARY_DEMO_SEASON_FOLDER_LABEL,
    sourceName: LIBRARY_DEMO_SOURCE_NAME,
    mediaNodeKind: "group",
    children: LIBRARY_DEMO_EPISODES.map(({ id, label, size }, index) => {
      const episode = createLibraryDemoPlayable(
        `band-of-brothers-${id}`,
        label,
        size
      )
      // The episode the demo opens is marked opened only in its own step.
      return index === 0 ? { ...episode, opened: isEpisodeOpened } : episode
    }),
  },
]

// Mirrors the row rendering in FinderBrowserLinkRow (finder-browser.tsx) for a
// listing without posters: icon cell, title, source meta, New badge, and the
// "..." cell from LinkActionsDotMenu's trigger.
interface LibraryDemoFinderRowProps {
  readonly link: ExtractedLink
  readonly demoTarget?: string
}

const LibraryDemoFinderRow = ({
  link,
  demoTarget,
}: LibraryDemoFinderRowProps) => {
  const { isFolder } = getMediaNodeInteractionState(link)
  const rowFallbackIcon = (
    <HugeiconsIcon
      icon={isFolder ? getFolderIcon(link, false) : PlayIcon}
      className="size-6"
    />
  )

  return (
    <MediaListRow
      label={link.label}
      icon={<SaveListRowIcon>{rowFallbackIcon}</SaveListRowIcon>}
      title={{ value: link.label }}
      meta={
        <MediaListRowMeta
          sourceName={link.sourceName ?? LIBRARY_DEMO_SOURCE_NAME}
          size={link.size}
        />
      }
      newBadge={!link.opened ? { mobilePlacement: "metadata" } : undefined}
      overlay={
        <MenuTriggerButton look="media-row" type="button" tabIndex={-1}>
          <HugeiconsIcon icon={MoreHorizontalIcon} />
        </MenuTriggerButton>
      }
      onActivate={noop}
      isOpened={link.opened === true}
      buttonDataAttributes={{
        "data-demo-target": demoTarget,
        "data-folder-state": isFolder
          ? getFolderVisualState(link, false)
          : undefined,
      }}
    />
  )
}

interface LibraryDemoFolderProps {
  readonly isVisible: boolean
  readonly isRootListVisible: boolean
  readonly isEpisodeListVisible: boolean
  readonly isEpisodeFolderSelected: boolean
}

const LibraryDemoFolder = ({
  isVisible,
  isRootListVisible,
  isEpisodeListVisible,
  isEpisodeFolderSelected,
}: LibraryDemoFolderProps) => {
  const seasonLinks = getLibraryDemoSeasonLinks(isEpisodeFolderSelected)
  const sortedRootLinks = sortMediaNodes(seasonLinks)
  const folderPath: Array<FolderLevel> = isEpisodeFolderSelected
    ? [
        {
          id: LIBRARY_DEMO_SEASON_FOLDER_ID,
          label: LIBRARY_DEMO_SEASON_FOLDER_LABEL,
        },
      ]
    : []
  const currentFolderLabel =
    folderPath.at(-1)?.label ?? LIBRARY_DEMO_SAVED_TITLE
  const episodeFolder = seasonLinks.find(
    (link) => getMediaNodeKey(link) === LIBRARY_DEMO_SEASON_FOLDER_ID
  )
  const episodeLinks = sortMediaNodes(episodeFolder?.children ?? [])

  return (
    <div
      data-library-demo-layer
      data-visible={isVisible}
      aria-hidden="true"
      className={cn(
        "flex flex-col overflow-hidden bg-background",
        SAVE_LIST_BROWSER_LAYOUT_CLASS
      )}
    >
      <ImmersiveBrowserHeader
        onNavigateBack={noop}
        title={
          <div className="min-w-0 md:flex md:w-full md:items-center md:px-4 md:py-3">
            <p
              aria-label={LIBRARY_DEMO_SAVED_TITLE}
              className="hidden w-full min-w-0 text-lg font-medium tracking-tight md:block"
            >
              <ExpandableFilename
                value={LIBRARY_DEMO_SAVED_TITLE}
                clampClassName="line-clamp-1"
                className="w-full"
              />
            </p>
          </div>
        }
        menu={
          <MenuTriggerButton
            look="media-row"
            type="button"
            className="shrink-0"
            tabIndex={-1}
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} />
          </MenuTriggerButton>
        }
      />

      <div className={FINDER_FOLDER_CONTENT_GRID_CLASS}>
        <aside className="min-w-0 overflow-x-hidden border-b px-4 py-3 md:border-r md:border-b-0 md:p-3">
          <MobileFolderTreeToggle
            currentFolderLabel={currentFolderLabel}
            isOpen={false}
            onToggle={noop}
          />
          <div className="mt-2 hidden max-h-[40svh] overflow-y-auto pr-1 md:mt-0 md:block md:max-h-none md:overflow-visible md:pr-0">
            <FolderTree
              rootLabel={LIBRARY_DEMO_SAVED_TITLE}
              folderPath={folderPath}
              links={seasonLinks}
              onSelectRoot={noop}
              onSelectFolder={noop}
            />
          </div>
        </aside>

        <div className="relative min-h-0 overflow-hidden">
          <div
            data-library-demo-layer
            data-visible={isRootListVisible}
            className="flex flex-col overflow-hidden bg-background"
          >
            {sortedRootLinks.map((link) => (
              <LibraryDemoFinderRow
                key={getMediaNodeKey(link)}
                link={link}
                demoTarget={
                  getMediaNodeKey(link) === LIBRARY_DEMO_SEASON_FOLDER_ID
                    ? "folder-row"
                    : undefined
                }
              />
            ))}
          </div>
          <div
            data-library-demo-layer
            data-visible={isEpisodeListVisible}
            className="flex flex-col overflow-hidden bg-background"
          >
            {episodeLinks.map((link, index) => (
              <LibraryDemoFinderRow
                key={getMediaNodeKey(link)}
                link={link}
                demoTarget={index === 0 ? "episode-row" : undefined}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const LIBRARY_DEMO_DIALOG_LINKS: Array<ExtractedLink> =
  LIBRARY_DEMO_EPISODES.map(({ id, label, size }) =>
    createLibraryDemoPlayable(`dialog-${id}`, label, size)
  )

const LIBRARY_DEMO_DIALOG_SELECTED_IDS = new Set<string>(
  LIBRARY_DEMO_EPISODES.map(({ id }) => `dialog-${id}`)
)

// The dialog uses the same header, tree, and footer as link selection.
const LibraryDemoDialog = ({ isOpen }: { readonly isOpen: boolean }) => (
  <div
    data-library-demo-dialog
    className="absolute inset-0 isolate z-50 flex items-center justify-center bg-black/80 p-0 supports-backdrop-filter:backdrop-blur-xs sm:p-4 md:p-8"
    data-open={isOpen}
    aria-hidden="true"
  >
    {/* Open stays false: the root only supplies the Base UI context that
        DialogTitle needs. An open root would lock page scroll and attach
        dismiss listeners to the page. */}
    <Dialog open={false}>
      <div className="flex h-full max-h-full w-full min-w-0 max-w-none flex-col overflow-hidden rounded-none bg-popover p-0 text-sm text-popover-foreground ring-1 ring-foreground/5 sm:h-auto sm:max-h-[85%] sm:rounded-4xl md:max-w-[60rem]">
        <LinkSelectionHeader
          pluginName={LIBRARY_DEMO_SOURCE_NAME}
          pageTitle={LIBRARY_DEMO_SAVED_TITLE}
        />

        <div className="min-w-0 flex-1 overflow-y-auto bg-popover px-4 py-4 md:px-8 md:py-6">
          <LinkSelectionTree
            links={LIBRARY_DEMO_DIALOG_LINKS}
            selectedIds={LIBRARY_DEMO_DIALOG_SELECTED_IDS}
            onToggleSelect={noop}
          />
        </div>

        <LinkSelectionFooter
          selectableCount={LIBRARY_DEMO_DIALOG_SELECTED_IDS.size}
          isAllSelected
          selectedCount={LIBRARY_DEMO_DIALOG_SELECTED_IDS.size}
          onToggleSelectAll={noop}
          onConfirm={noop}
          confirmButtonDataAttributes={{ "data-demo-target": "dialog-save" }}
        />
      </div>
    </Dialog>
  </div>
)

const LibraryDemo = () => {
  const { animationContainerRef, isAnimationActive } =
    useAnimationActivity<HTMLDivElement>()
  const [step] = useHomeDemoScript({
    stepDurationsMs: LIBRARY_DEMO_STEP_DURATIONS_MS,
    reducedMotionStep: LIBRARY_DEMO_STEP.SETTLED,
    isAnimationActive,
  })
  const cursorTarget = LIBRARY_DEMO_CURSOR_TARGETS[step] ?? null
  const cursorPosition = useHomeDemoCursorPosition(
    animationContainerRef,
    cursorTarget
  )
  const {
    isLinkPasted,
    isSaving,
    isDialogOpen,
    isCardInserted,
    isFolderOpen,
    isRootListVisible,
    isEpisodeListVisible,
    isEpisodeFolderSelected,
  } = getLibraryDemoViewState(step)

  return (
    <div
      ref={animationContainerRef}
      aria-hidden="true"
      inert
      data-library-demo
      className="relative w-full select-none pointer-events-none"
    >
      <div className="relative overflow-hidden rounded-2xl bg-background/95 shadow-browser-window ring-1 ring-black/10 backdrop-blur-xl dark:bg-background/90 dark:ring-white/10">
        <div className="flex h-12 items-center gap-3 bg-muted/65 px-4 shadow-hairline-bottom dark:bg-muted/35">
          <div className="flex shrink-0 items-center gap-2" aria-hidden="true">
            <span className="size-3 rounded-full bg-mac-red shadow-window-dot" />
            <span className="size-3 rounded-full bg-mac-yellow shadow-window-dot" />
            <span className="size-3 rounded-full bg-mac-green shadow-window-dot" />
          </div>
          <div className="mx-auto flex h-8 w-full max-w-md items-center justify-center gap-2 rounded-md bg-background/80 px-3 text-xs text-muted-foreground shadow-browser-field dark:bg-black/35">
            <HugeiconsIcon icon={Shield01Icon} className="size-3.5" />
            <span className="truncate">{HOME_DEMO_BROWSER_URL}</span>
          </div>
          <span className="hidden min-w-14 sm:block" aria-hidden="true" />
        </div>

        <div className="relative h-[clamp(27rem,70svh,40rem)] overflow-hidden sm:h-[30rem] md:h-[32rem]">
          <LibraryDemoGallery
            isLinkPasted={isLinkPasted}
            isSaving={isSaving}
            isCardInserted={isCardInserted}
            isCardHighlighted={
              step === LIBRARY_DEMO_STEP.INSERT_CARD ||
              step === LIBRARY_DEMO_STEP.OPEN_CARD
            }
            isSavePressed={step === LIBRARY_DEMO_STEP.SAVING}
            isHidden={isFolderOpen}
          />
          <LibraryDemoFolder
            isVisible={isFolderOpen}
            isRootListVisible={isRootListVisible}
            isEpisodeListVisible={isEpisodeListVisible}
            isEpisodeFolderSelected={isEpisodeFolderSelected}
          />
          <LibraryDemoDialog isOpen={isDialogOpen} />
        </div>
      </div>

      <HomeDemoCursor
        position={cursorPosition}
        isVisible={isCursorVisibleAtStep(step)}
        isPressed={isCursorPressedAtStep(step)}
      />
    </div>
  )
}

export const HomeLibrarySection = () => (
  <section
    aria-labelledby="home-library-heading"
    className={cn("bg-background", HOME_SECTION_PY_CLASS)}
  >
    <div
      className={cn(PAGE_GUTTER_CLASS, "mx-auto flex w-full flex-col gap-12")}
    >
      <div className="flex max-w-2xl flex-col gap-5">
        <h2
          id="home-library-heading"
          className="text-balance text-4xl font-normal md:text-5xl lg:text-6xl"
        >
          Save a link once. Find it everywhere.
        </h2>
        <p className="text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
          Paste a Source URL and choose the links you want. Saved links sync to
          every signed-in device without a manual refresh.
        </p>
        <LearnMoreLink
          to="/docs/saving-links"
          label="Learn more about saving links →"
        />
      </div>

      <LibraryDemo />
    </div>
  </section>
)
