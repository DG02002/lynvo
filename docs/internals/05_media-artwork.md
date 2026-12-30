# Media artwork

Why artwork lookup is ordered and cached the way it is (`apps/lynvo-plugin-server/src/artwork/`, `apps/lynvo/workers/artwork.ts`).

- **TMDB first, TVmaze fallback only:** Ask TVmaze only when TMDB has no episode still. Querying both services or scoring backdrops was measurably slower with no quality gain.
- **Single RPC batch + subrequest cap:** The app Worker sends titles in one `findArtwork` RPC call to `lynvo-plugin-server` (which owns `TMDB_API_READ_ACCESS_TOKEN` and `ArtworkCache`). Each title is bounded by `READS_PER_TITLE` so batches stay under Cloudflare's subrequest limit.
- **`artworkSource: "none"` vs. failure:** Storing `"none"` marks a completed lookup that found nothing, preventing repeat fetches on every visit. A failed lookup stores nothing so later visits can retry.
