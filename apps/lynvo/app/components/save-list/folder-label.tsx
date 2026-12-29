import { cn } from "~/lib/utils"

const LANGUAGE_CODES = [
  "hi",
  "en",
  "ja",
  "ko",
  "ta",
  "te",
  "ml",
  "kn",
  "bn",
  "mr",
  "pa",
  "gu",
  "ur",
  "zh",
  "th",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ru",
  "tr",
  "ar",
]
const languageNames = new Intl.DisplayNames(["en"], { type: "language" })
const codesByLanguage = new Map(
  LANGUAGE_CODES.map((code) => [languageNames.of(code), code.toUpperCase()])
)

export const getShortAudio = (audio: string): string =>
  audio
    .split(", ")
    .map((part) =>
      part.replace(/[a-z]+$/i, (word) => codesByLanguage.get(word) ?? word)
    )
    .join(" ")

interface FolderLabelProps {
  readonly name: string
  readonly audio: string | undefined
  readonly className?: string
}

export const FolderLabel = ({ name, audio, className }: FolderLabelProps) => (
  <span
    className={cn("flex min-w-0 flex-col text-left leading-tight", className)}
  >
    <span className="truncate">{name}</span>
    {audio && (
      <span className="truncate text-2xs text-muted-foreground">{audio}</span>
    )}
  </span>
)
