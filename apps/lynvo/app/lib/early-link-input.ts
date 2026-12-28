export const LINK_INPUT_ID = "link-input"

interface EarlyLinkInput {
  readonly value: string
  readonly isFocused: boolean
}

let early: EarlyLinkInput | undefined

export const keepEarlyLinkInput = (): void => {
  const input = document.querySelector<HTMLInputElement>(
    `input#${LINK_INPUT_ID}`
  )
  if (input) {
    early = {
      value: input.value,
      isFocused: document.activeElement === input,
    }
  }
}

export const takeEarlyLinkInput = (): EarlyLinkInput | undefined => {
  const taken = early
  early = undefined
  return taken
}
