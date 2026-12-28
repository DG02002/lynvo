# Media artwork

Lynvo looks up posters and episode stills with TMDB. It asks TVmaze only when
TMDB has no still for that episode. Keep this order: comparing images from both
services or scoring backdrops was slower and did not improve the result.

The lookup is in `apps/lynvo-plugin-server/src/artwork/`. The application Worker
sends a list of titles to the managed Plugin Server in one `findArtwork` call.
`apps/lynvo/workers/artwork.ts` only builds the request for a Saved link and
stores the answer. One title may use at most `READS_PER_TITLE` requests, so a
call stays below the subrequest limit.

The Plugin Server reads TMDB and TVmaze through its own `ArtworkCache` entry
point. It owns `TMDB_API_READ_ACCESS_TOKEN` and the shared cache.

The result is stored with the Saved link. `artworkSource: "none"` means that the
search finished and found nothing, so it is not repeated on every visit. A
failed search stores nothing and can run again.
