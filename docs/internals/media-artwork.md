# Media artwork

Lynvo looks up posters and episode stills with TMDB. It asks TVmaze only when
TMDB has no still for that episode. Keep this order: comparing images from both
services or scoring backdrops was slower and did not improve the result.

The lookup is in `apps/lynvo/workers/artwork.ts` and
`apps/lynvo/workers/artwork/`. One title may use at most `READS_PER_TITLE`
requests, so a Worker request stays below its subrequest limit.

The requests go through the `ArtworkCache` entry point of the managed Plugin
Server. That Worker owns `TMDB_API_READ_ACCESS_TOKEN` and the shared cache.

The result is stored with the Saved link. `artworkSource: "none"` means that the
search finished and found nothing, so it is not repeated on every visit. A
failed search stores nothing and can run again.
