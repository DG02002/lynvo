import { enqueuePreload } from "~/lib/preload-intent"
import { showErrorToast } from "~/lib/toast-notifications"

import type { commands as linkCommands } from "./commands"

type Commands = typeof linkCommands

const loadCommands = async (): Promise<Commands | undefined> => {
  try {
    const { commands } = await import("./commands")
    return commands
  } catch (error) {
    console.error("Unable to load the link actions", error)
    return undefined
  }
}

export const preloadCommands = (): void =>
  enqueuePreload(() => void loadCommands(), true)

export const runCommand = async <Result>(
  command: (commands: Commands) => Result
): Promise<Awaited<Result> | null> => {
  const commands = await loadCommands()
  if (!commands) {
    showErrorToast({
      title: "That didn’t work",
      description: "Check your connection and try again.",
    })
    return null
  }
  return await command(commands)
}
