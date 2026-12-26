;(() => {
  const root = document.documentElement
  let stored
  try {
    stored =
      localStorage.getItem("lynvo-theme") ?? localStorage.getItem("theme")
  } catch {
    stored = null
  }
  const dark =
    stored === "dark" ||
    (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  if ("TVBro" in window) {
    root.dataset.lynvoClientProfile = "tvbro-android-tv"
  }
})()
