import { useId, useState } from "react"
import { Link } from "react-router"

import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { cn } from "~/lib/utils"

import { FREE_PLAN } from "../pricing/pricing-content"
import { HOME_SECTION_PY_CLASS } from "./home-sections"

const FOCUS_RING_CLASS =
  "rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"

interface HomeFaqEntry {
  question: string
  answer: string
  link: { to: string; label: string }
}

// Each answer is checked against the in-app docs (app/features/site/docs) or
// the plan data in pricing-content.ts. Keep them in step with those sources.
const HOME_FAQ_ENTRIES: ReadonlyArray<HomeFaqEntry> = [
  {
    question: "What is Lynvo?",
    answer:
      "Lynvo is a link library. Save supported links in any browser, then open them in an Android player. It began as a way to get a link onto a TV without typing a long URL with a remote.",
    link: { to: "/docs/start-guide", label: "Read the start guide →" },
  },
  {
    question: "Is Lynvo like Stremio or a streaming service?",
    answer:
      "No. You add the links you choose, and you need permission to access and play them. Lynvo does not host or stream media. It passes each Playable link to your player.",
    link: { to: "/docs/concepts", label: "Read the concepts →" },
  },
  {
    question: "Do I need to install anything?",
    answer:
      "There is no Lynvo app to install. Open Lynvo in a browser; on Android TV the setup guide uses TV Bro. Install at least one Android player on the device you watch on, such as Just (Video) Player or VLC for Android.",
    link: { to: "/docs/android-tv", label: "Read the Android TV setup →" },
  },
  {
    question: "Which links can I save?",
    answer:
      "You can save Direct Media links and Source pages that Lynvo Plugins support: Bhadoo’s Google Drive Index, Google Drive Public Folders & Files, and Spencerwooo’s OneDrive Vercel Index.",
    link: { to: "/docs/saving-links", label: "Read saving links →" },
  },
  {
    question: "How do I sign in on my TV?",
    answer:
      "In TV Bro, choose Sign in, then Use a QR code. Scan the code with a phone or computer you are already signed in on, check that both screens show the same code, then choose Approve sign-in.",
    link: { to: "/docs/sign-in", label: "Read the sign-in steps →" },
  },
  {
    question: "Which players does Lynvo work with?",
    answer:
      "Just (Video) Player, VLC for Android, mpv, and MX Player. By default Lynvo uses Just for links that let a player seek forward and back, and VLC for the rest. Change either default in Settings > Player, or choose Open in on a Saved link to pick a player for one open.",
    link: { to: "/docs/player", label: "Read player settings →" },
  },
  {
    question: "Does Lynvo remember where I stopped watching?",
    answer:
      "No. The player keeps any playback position, and Lynvo does not store one. Lynvo only records that you opened a link, which marks it as watched; turn on Ask before marking items as watched in Settings > General to confirm each time.",
    link: { to: "/docs/opening-links", label: "Read opening links →" },
  },
  {
    question: "What is a Plugin Server?",
    answer:
      "A Plugin Server runs Plugins that read a Source page and return the Folders and Playable links inside it. The Lynvo Plugin Server runs Lynvo Plugins. You can also connect a Custom Plugin Server in Settings > Plugins.",
    link: { to: "/developer", label: "Read the developer guide →" },
  },
  {
    question: "Is Lynvo free?",
    answer: `The Free plan costs ₹${FREE_PLAN.priceRupeesPerMonth} a month. Its limits are listed above.`,
    link: { to: "/pricing", label: "See the pricing page →" },
  },
  {
    question: "What happens to my links and account?",
    answer: `Saved links are removed after the period you choose in Settings > Storage: ${FREE_PLAN.savedLinkRetentionOptionsDays.join(", ")} days. The default is ${FREE_PLAN.savedLinkRetentionDays} days. You can also delete all Saved links at any time. Deleting your account permanently removes your Saved links, settings, and Plugin Server connections. Accounts with no recorded activity for ${FREE_PLAN.inactiveAccountDeletionDays} days are deleted automatically.`,
    link: { to: "/docs/storage", label: "Read storage settings →" },
  },
]

const PlusIcon = () => (
  <svg
    viewBox="0 0 20 20"
    className="size-5"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M10 4V16M4 10H16" />
  </svg>
)

const HomeFaqItem = ({ question, answer, link }: HomeFaqEntry) => {
  const [isOpen, setIsOpen] = useState(false)
  const id = useId()
  const triggerId = `${id}-trigger`
  const panelId = `${id}-panel`

  return (
    <div className="border-b border-border">
      <h3>
        <button
          type="button"
          id={triggerId}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((wasOpen) => !wasOpen)}
          className={cn(
            "group flex w-full cursor-pointer items-center justify-between gap-6 py-5 text-left text-lg text-foreground md:text-xl",
            FOCUS_RING_CLASS
          )}
        >
          <span>{question}</span>
          <span className="flex shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded:rotate-45 motion-reduce:transition-none">
            <PlusIcon />
          </span>
        </button>
      </h3>
      {/* inert keeps the link inside a collapsed answer out of the Tab and
          D-pad order, and out of the accessibility tree. */}
      <div
        id={panelId}
        aria-labelledby={triggerId}
        inert={!isOpen}
        className={cn(
          "grid transition-collapse duration-200 ease-out-strong motion-reduce:transition-none",
          isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex max-w-2xl flex-col items-start gap-4 pb-6">
            <p className="text-base leading-relaxed text-muted-foreground">
              {answer}
            </p>
            <Link
              to={link.to}
              prefetch="intent"
              className={cn(
                "inline-flex min-h-11 items-center text-base text-link underline-offset-4 hover:underline",
                FOCUS_RING_CLASS
              )}
            >
              {link.label}
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export const HomeFaqSection = () => (
  <section
    className={cn(
      PAGE_GUTTER_CLASS,
      HOME_SECTION_PY_CLASS,
      "grid w-full gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16"
    )}
  >
    <h2 className="text-balance text-4xl font-normal text-foreground md:text-5xl lg:sticky lg:top-24 lg:self-start">
      Questions
    </h2>
    <div className="border-t border-border">
      {HOME_FAQ_ENTRIES.map((entry) => (
        <HomeFaqItem key={entry.question} {...entry} />
      ))}
    </div>
  </section>
)
