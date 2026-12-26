;(() => {
  try {
    const stored = localStorage.getItem("lynvo-theme") || "system"
    const dark =
      stored === "dark" ||
      (stored === "system" &&
        matchMedia("(prefers-color-scheme: dark)").matches)
    document.documentElement.classList.toggle("dark", dark)
    document.documentElement.style.colorScheme = dark ? "dark" : "light"
  } catch {
    void 0
  }
  try {
    if ("TVBro" in window) {
      document.documentElement.dataset.lynvoClientProfile = "tvbro-android-tv"
    }
  } catch {
    void 0
  }
})()
