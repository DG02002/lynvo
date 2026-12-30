# TV Bro UI

TV Bro on Android TV has specific WebView and remote-control quirks that standard desktop/mobile testing misses.

## Profile and visual-effects separation

- Production detects TV Bro via `window.TVBro` (present even when Desktop Site View is enabled) and redirects `/` straight to `/save` or `/auth/log-in` before rendering marketing pages. Dev testing instructions live in [development](../operations/00_development.md#test-tv-bro-specific-ui).
- Keep `data-lynvo-client-profile` (TV layout and player handoff) independent from `data-lynvo-reduced-effects` (user preference) so toggling effects back on never breaks TV layout or player handoff.

## WebView scrolling trap

Keep document scrolling enabled around `data-immersive-*` headers and sidebars. TV Bro can deliver wheel events to the very top of the viewport, where a scroll-locked `body` strands them above an inner scroll area. Full `data-tvbro-scrollable-dialog` panels must scroll as a single surface.

## Remote navigation invariants

- Every focusable row needs a stable `data-nav-key`; sidebars/lists use `data-nav-region`, Back controls use `data-nav-back`, and secondary targets use `data-nav-skip`.
- Register all overlay dismissals with `useBackDismiss` so Back closes dialogs before selection mode, expanded rows, and folder exits (most recent entry wins within a priority).
- **Cold-start Back trap:** On a cold replacement navigation to `/save`, `history.length` can be `1`. TV Bro has no previous entry there and cannot fire a history Back event.

## Measuring navigation layout cost

To separate layout thrashing from slow TV hardware:

1. Open a clean dev profile at `960 × 540` with the TV Bro preview enabled.
2. Count `getBoundingClientRect` calls during a single Right press from the first gallery item, recording mounted item count alongside it.
3. Confirm scrolling and timing on the real WebView build before drawing conclusions.
