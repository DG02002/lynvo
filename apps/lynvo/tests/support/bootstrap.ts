import { runInNewContext } from "node:vm"

export function runBootstrap(script: string) {
  runInNewContext(script, {
    window,
    document,
    navigator,
    localStorage,
    matchMedia: window.matchMedia,
    addEventListener: window.addEventListener.bind(window),
  })
}
