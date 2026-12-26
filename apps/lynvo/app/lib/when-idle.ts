export const whenIdle = (task: () => void): void => {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => task(), { timeout: 2000 })
    return
  }
  setTimeout(task, 200)
}
