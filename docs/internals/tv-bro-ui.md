# TV Bro-specific UI

The TV Bro profile keeps Lynvo usable in the TV Bro Android TV browser, where
filters and long-URL entry are costly. Production detection uses TV Bro's
native `window.TVBro` bridge. Development builds also recognize the `TV Bro/`
user-agent and the per-browser **Use TV Bro-specific UI** setting. See
[the development preview instructions](development.md#test-tv-bro-specific-ui).

## Profile and effects

The standard WebView build exposes the bridge even in Desktop Site View.
On that profile, the root address redirects to the Library or sign-in before
the public page renders. Use `data-lynvo-client-profile` for TV behavior.
Use `data-lynvo-reduced-effects` for the independent device preference so
turning effects back on preserves the TV layout and player handoff.

Keep document scrolling available around `data-immersive-*` headers and
sidebars. TV Bro can send wheel events to the very top of the viewport.
A locked body strands those events above an inner scroll area. Full
`data-tvbro-scrollable-dialog` panels scroll as one surface.

## Remote navigation

Give every row a stable `data-nav-key`. Mark sidebars and lists with
`data-nav-region`, Back controls with `data-nav-back` and secondary targets
with `data-nav-skip`. A single router blocker handles Back and Go. Register
dismissals with `useBackDismiss` so dialogs close before selection, expanded
rows and folder exits. The most recent entry wins within a priority.
On a cold replacement navigation to `/save`, history length can be one.
TV Bro has no previous entry there and cannot send a history Back event.

## Measuring navigation

Use a clean development profile at 960 × 540, enable the TV Bro preview,
and count calls to `getBoundingClientRect` during one Right press from
the first gallery item. Record the mounted item count with the result.
This isolates layout reads from device latency. Repeat timing and scrolling
checks on the WebView build before drawing conclusions about TV performance.
