const MINIMUM_CONFIDENCE = 0.5
const PLAIN_TEXT_LANGUAGE = "text"

const isHighlightable = (code: Node | null): code is Text =>
  "gpu" in navigator && "highlights" in CSS && code?.nodeType === Node.TEXT_NODE

const getHighlight = (name: string): Highlight => {
  const known = CSS.highlights.get(name)
  if (known) {
    return known
  }
  const created = new Highlight()
  CSS.highlights.set(name, created)
  return created
}

const paint = async (
  code: Text,
  signal: AbortSignal
): Promise<ReadonlyArray<() => void>> => {
  const { parse } = await import("gpu-lexer")
  const spans = await parse(code.data)
  if (signal.aborted) {
    return []
  }
  return spans.flatMap(({ type, start, end, confidence }) => {
    if (type === "plain" || confidence < MINIMUM_CONFIDENCE) {
      return []
    }
    const highlight = getHighlight(`tok-${type}`)
    const range = new StaticRange({
      startContainer: code,
      startOffset: start,
      endContainer: code,
      endOffset: end,
    })
    highlight.add(range)
    return [() => highlight.delete(range)]
  })
}

export const highlightCodeBlock = (block: HTMLElement): (() => void) => {
  const controller = new AbortController()
  const code = block.querySelector("code")?.firstChild ?? null
  if (block.dataset.lang === PLAIN_TEXT_LANGUAGE || !isHighlightable(code)) {
    return () => controller.abort()
  }
  const run = async () => {
    try {
      const removals = await paint(code, controller.signal)
      controller.signal.addEventListener("abort", () => {
        for (const remove of removals) {
          remove()
        }
      })
    } catch (error) {
      console.info("Code highlighting is unavailable", error)
    }
  }
  void run()
  return () => controller.abort()
}
