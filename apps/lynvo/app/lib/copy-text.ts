import { notifyClipboardWrite } from "./clipboard-events"

const copyWithTextArea = (value: string): void => {
  const textArea = document.createElement("textarea")
  textArea.value = value
  textArea.style.cssText = "position:fixed;left:-9999px;top:0"
  document.body.appendChild(textArea)
  try {
    textArea.focus()
    textArea.select()
    if (!document.execCommand("copy")) {
      throw new Error("Clipboard copy failed")
    }
  } finally {
    textArea.remove()
  }
}

export const copyText = async (value: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    copyWithTextArea(value)
  }
  notifyClipboardWrite()
}
