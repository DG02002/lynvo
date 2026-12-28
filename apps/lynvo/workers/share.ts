const FIRST_URL = /https?:\/\/[^\s<>"']+/i

export const readSharedUrl = (form: FormData): string | null => {
  for (const key of ["url", "text", "title"]) {
    const value = form.get(key)
    const match =
      typeof value === "string"
        ? value.match(FIRST_URL)?.[0].replace(/[.,!?;:]+$/, "")
        : undefined
    if (match && match.length <= 4096 && URL.canParse(match)) {
      return new URL(match).href
    }
  }
  return null
}

export type ShareOutcome =
  | { kind: "save"; url: string }
  | { kind: "redirect"; location: string }

export const decideShare = (input: {
  url: string | null
  signedIn: boolean
  fetchSite: string | undefined
}): ShareOutcome => {
  if (!input.url) {
    return { kind: "redirect", location: "/save" }
  }
  const prefill = `#share=${encodeURIComponent(input.url)}`
  if (!input.signedIn) {
    return { kind: "redirect", location: `/auth/log-in${prefill}` }
  }
  if (input.fetchSite !== "none") {
    return { kind: "redirect", location: `/save${prefill}` }
  }
  return { kind: "save", url: input.url }
}
