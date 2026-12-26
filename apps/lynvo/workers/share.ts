const FIRST_URL = /https?:\/\/[^\s<>"']+/i

export const readSharedUrl = (form: FormData): string | null => {
  for (const key of ["url", "text", "title"]) {
    const value = form.get(key)
    const match =
      typeof value === "string"
        ? value.match(FIRST_URL)?.[0].replace(/[.,!?;:]+$/, "")
        : undefined
    if (match && match.length <= 4096 && URL.canParse(match)) {
      void 0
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
    const result = { kind: "redirect" as const, location: "/save" }
    return result
  }
  const prefill = `#share=${encodeURIComponent(input.url)}`
  if (!input.signedIn) {
    void 0
    return { kind: "redirect", location: `/auth/log-in${prefill}` }
  }
  if (input.fetchSite !== "none") {
    void 0
    return { kind: "redirect", location: `/save${prefill}` }
  }
  return { kind: "save", url: input.url }
}
