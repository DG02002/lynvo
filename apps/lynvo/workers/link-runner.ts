import { enrichEvent } from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import type { SavedArtwork } from "~shared/api-contracts"
import type { ServerMessage } from "~shared/realtime-messages"

import {
  getMediaNodeTargetOrUndefined,
  isMirrorResolvableMediaNode,
} from "~/features/links/media-node-interaction"
import type { ExtractedLink, LinkDebugLogEntry } from "~/features/links/types"
import { decideSavePresentation } from "~/lib/extraction/presentation"
import { parseHttpBasicCredential } from "~/lib/plugins/http-basic-credential"

import { savedLinkScope, unseal } from "./crypto"
import {
  ExtractionError,
  isTransientFailure,
  toExtractionError,
} from "./extraction"
import type { Extractor } from "./extraction"
import type { ExtractionResult } from "./extraction-results"
import type { Library, LinkClaim } from "./library"

export const EXTRACTION_DEADLINE_MS = 20_000

const PAGE_INTERVAL_MS = 1000
const MAX_ATTEMPTS = 3
const MAX_PENDING_ATTEMPTS = 10
const MAX_PENDING_DELAY_SECONDS = 600
const FIRST_RETRY_DELAY_MS = 250
const MAX_SHORT_WAIT_SECONDS = 3
const TIMEOUT_CODE = "SOURCE_TIMEOUT"

const SIGNED_URL_PARAMETERS = [
  "Expires",
  "X-Amz-Expires",
  "X-Amz-Signature",
  "X-Goog-Expires",
  "X-Goog-Signature",
  "authkey",
  "se",
  "sig",
  "token",
]

const isSignedUrl = (value: string): boolean => {
  const url = URL.parse(value)
  return (
    url !== null &&
    SIGNED_URL_PARAMETERS.some((parameter) => url.searchParams.has(parameter))
  )
}

const SETUP_CODES = new Set([
  "AUTH_REQUIRED",
  "AUTH_INVALID",
  "PASSWORD_REQUIRED",
  "INVALID_PASSWORD",
])

export const describeExtractionError = (
  error: Pick<ExtractionError, "message" | "status">,
  url: string
): string => {
  if (
    SETUP_CODES.has(error.message) ||
    /credential|plugin|configuration|sign in/i.test(error.message)
  ) {
    return "Set up this source to load the link."
  }
  if (
    error.message === "NODE_EXPIRED" ||
    error.status === 410 ||
    ((error.status === 400 || error.status === 403) && isSignedUrl(url))
  ) {
    return "This link may have expired. Save it again from the source."
  }
  if (error.message === "UNSUPPORTED_URL") {
    return "The URL does not point at playable media."
  }
  if (error.message === TIMEOUT_CODE) {
    return "This source took too long to answer. Try again."
  }
  return "Unable to load links."
}

const countPlayable = (links: ReadonlyArray<ExtractedLink>): number =>
  links.reduce(
    (total, link) =>
      total +
      (link.mediaNodeKind === "playable" ? 1 : 0) +
      countPlayable(link.children ?? []),
    0
  )

const findOnlyMirror = (
  links: ReadonlyArray<ExtractedLink>
): ExtractedLink | undefined =>
  countPlayable(links) === 0
    ? links.find((link) => isMirrorResolvableMediaNode(link) && !link.copyOnly)
    : undefined

export interface RunnerClock {
  readonly now: () => number
  readonly sleep: (delayMs: number) => Promise<void>
  readonly random: () => number
}

export interface LinkRunnerInput {
  readonly clock: RunnerClock
  readonly env: Env
  readonly userId: () => string
  readonly library: Library
  readonly extractor: Extractor
  readonly broadcast: (message: ServerMessage) => void
  readonly isUsageFrozen: () => boolean
  readonly findArtwork: (linkId: string) => Promise<SavedArtwork | undefined>
}

type ExtractionProgress = Extract<
  ServerMessage,
  { type: "extraction.progress" }
>

interface Run {
  readonly claim: LinkClaim
  readonly operationId: string
  readonly startedAt: number
  nextPageAt: number
  hasFirstPlayable: boolean
  readonly signal: AbortSignal
}

const untilAborted = (signal: AbortSignal): Promise<never> =>
  new Promise((_, reject) => {
    const abort = () => reject(new ExtractionError({ code: TIMEOUT_CODE }))
    if (signal.aborted) {
      abort()
      return
    }
    signal.addEventListener("abort", abort, { once: true })
  })

export class LinkRunner {
  private readonly input: LinkRunnerInput

  constructor(input: LinkRunnerInput) {
    this.input = input
  }

  runAll = async (claims: ReadonlyArray<LinkClaim>): Promise<void> => {
    await Promise.allSettled(claims.map(this.run))
  }

  run = async (claim: LinkClaim): Promise<void> => {
    const { clock, library } = this.input
    const run: Run = {
      claim,
      operationId: `link:${claim.id}:${claim.leaseExpiresAt}`,
      startedAt: clock.now(),
      nextPageAt: 0,
      hasFirstPlayable: false,
      signal: AbortSignal.timeout(EXTRACTION_DEADLINE_MS),
    }
    this.progress(claim.id, { state: "running", step: "Opening the source" })
    try {
      if (claim.attempt > MAX_ATTEMPTS) {
        throw new ExtractionError({ code: "INTERRUPTED" })
      }
      const result = await Promise.race([
        this.extractWithRetries(run, 1),
        untilAborted(run.signal),
      ])
      await this.accept(run, result)
    } catch (error) {
      const known = toExtractionError(error)
      enrichEvent({ ok: false, errorCode: known.message })
      const settled = library.fail(claim, {
        message: describeExtractionError(known, claim.url),
        entry: this.entry(run, {
          outcome: "failed",
          errorCode: known.message.split(".")[0],
          detail:
            known.detail ??
            `Plugin Server rejected the request with ${known.message}`,
          httpStatus: known.status,
          pluginServerId: known.credentialSource?.pluginServerId,
          pluginId: known.credentialSource?.pluginId,
        }),
        meta: known.credentialSource,
      })
      if (settled) {
        this.progress(claim.id, { state: "failed", step: "Finished" })
      }
    }
  }

  private accept = async (
    run: Run,
    result: ExtractionResult
  ): Promise<void> => {
    const { library } = this.input
    const { claim } = run
    const source = {
      pluginServerId: result.meta.pluginServerId,
      pluginId: result.meta.pluginId,
    }
    if (result.pending && claim.pendingAttempt < MAX_PENDING_ATTEMPTS) {
      const seconds = Math.min(
        MAX_PENDING_DELAY_SECONDS,
        result.pending.retryAfterSeconds
      )
      library.defer(claim, {
        resumeNodeId: result.pending.resumeNodeId,
        delayMs: seconds * 1000,
        entry: this.entry(run, {
          ...source,
          outcome: "pending",
          detail: `Server deferred extraction; retrying in ${seconds}s`,
        }),
      })
      this.progress(claim.id, {
        state: "pending",
        step: "Waiting for the source",
      })
      return
    }
    if (decideSavePresentation(result.links).kind === "error") {
      library.fail(claim, {
        message: "No playable links found. Try a different link.",
        entry: this.entry(run, {
          ...source,
          outcome: "failed",
          errorCode: "EMPTY_RESULT",
          nodeCount: result.links.length,
          detail: "Extraction succeeded but produced no playable links",
        }),
      })
      this.progress(claim.id, { state: "failed", step: "Finished" })
      return
    }
    const settled = library.complete(
      claim,
      { meta: result.meta, extractedLinks: result.links },
      this.entry(run, {
        ...source,
        outcome: "complete",
        nodeCount: result.links.length,
      })
    )
    this.recordFirstPlayable(run)
    enrichEvent({ nodeCount: result.links.length })
    if (settled) {
      this.progress(claim.id, {
        state: "complete",
        step: "Finished",
        resolvedCount: countPlayable(result.links),
      })
      await Promise.allSettled([
        this.resolveOnlyMirror(run, result),
        this.saveArtwork(claim.id),
      ])
    }
  }

  private extractWithRetries = async (
    run: Run,
    attempt: number
  ): Promise<ExtractionResult> => {
    const { clock, extractor, env, userId, isUsageFrozen } = this.input
    const { claim } = run
    enrichEvent({ upstreamHops: attempt })
    try {
      const { pluginServerId, pluginId } = claim.metadata.source
      const basicAuth = claim.credential
        ? parseHttpBasicCredential(
            await unseal(
              env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
              savedLinkScope(userId(), claim.url),
              claim.credential
            )
          )
        : undefined
      return await extractor.extract({
        url: claim.url,
        kind: "source",
        operationId: run.operationId,
        resumeNodeId: claim.resumeNodeId,
        pluginServerId:
          typeof pluginServerId === "string" ? pluginServerId : undefined,
        pluginId: typeof pluginId === "string" ? pluginId : undefined,
        basicAuth,
        freezeUsage: isUsageFrozen(),
        signal: run.signal,
        showFirstPages: (links) => this.showFirstPages(run, links),
      })
    } catch (error) {
      const known = toExtractionError(error)
      const shortWait =
        known.retryAfterSeconds !== undefined &&
        known.retryAfterSeconds <= MAX_SHORT_WAIT_SECONDS
      if (
        attempt >= MAX_ATTEMPTS ||
        run.signal.aborted ||
        !(isTransientFailure(known) || shortWait)
      ) {
        throw known
      }
      this.progress(claim.id, {
        state: "running",
        step: "Trying the source again",
      })
      const backoff = FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1)
      await clock.sleep(
        shortWait && known.retryAfterSeconds
          ? known.retryAfterSeconds * 1000
          : backoff * (0.5 + clock.random())
      )
      return await this.extractWithRetries(run, attempt + 1)
    }
  }

  private recordFirstPlayable = (run: Run): void => {
    if (!run.hasFirstPlayable) {
      run.hasFirstPlayable = true
      enrichEvent({
        firstPlayableMs: this.input.clock.now() - run.startedAt,
      })
    }
  }

  private showFirstPages = (run: Run, links: Array<ExtractedLink>): void => {
    const { clock, library } = this.input
    if (clock.now() < run.nextPageAt) {
      return
    }
    run.nextPageAt = clock.now() + PAGE_INTERVAL_MS
    this.recordFirstPlayable(run)
    library.showFirstPages(run.claim, links)
    this.progress(run.claim.id, {
      state: "running",
      step: "Loading the rest of the folder",
      resolvedCount: countPlayable(links),
    })
  }

  private resolveOnlyMirror = async (
    run: Run,
    result: ExtractionResult
  ): Promise<void> => {
    const { extractor, library, isUsageFrozen } = this.input
    const mirror = findOnlyMirror(result.links)
    const target = mirror && getMediaNodeTargetOrUndefined(mirror)
    const spentCredits = result.usageDelta?.some(
      ({ id, used }) => id.includes("proxy") && used > 0
    )
    if (
      !target ||
      !URL.canParse(target) ||
      spentCredits ||
      !extractor.canResolveForFree(result.meta)
    ) {
      return
    }
    const resolved = await extractor.extract({
      url: target,
      kind: "node",
      operationId: `${run.operationId}:mirror`,
      pluginServerId: result.meta.pluginServerId,
      pluginId: result.meta.pluginId,
      freezeUsage: isUsageFrozen(),
      signal: AbortSignal.timeout(EXTRACTION_DEADLINE_MS),
    })
    if (!resolved.pending && countPlayable(resolved.links) > 0) {
      library.cacheResolvedMirrors(run.claim.id, target, resolved.links)
    }
  }

  private saveArtwork = async (linkId: string): Promise<void> => {
    const artwork = await this.input.findArtwork(linkId)
    if (artwork) {
      this.input.library.setResolvedArtwork(linkId, artwork)
    }
  }

  private entry = (
    run: Run,
    details: Pick<LinkDebugLogEntry, "outcome"> & Partial<LinkDebugLogEntry>
  ): LinkDebugLogEntry => {
    const { source } = run.claim.metadata
    const at = this.input.clock.now()
    return {
      ...details,
      at,
      requestId: run.operationId,
      attempt: run.claim.attempt + run.claim.pendingAttempt,
      durationMs: at - run.startedAt,
      pluginServerId:
        details.pluginServerId ??
        (typeof source.pluginServerId === "string"
          ? source.pluginServerId
          : undefined),
      pluginId:
        details.pluginId ??
        (typeof source.pluginId === "string" ? source.pluginId : undefined),
    }
  }

  private progress = (
    linkId: string,
    change: Pick<ExtractionProgress, "state" | "step"> &
      Partial<ExtractionProgress>
  ): void => {
    this.input.broadcast({
      resolvedCount: 0,
      ...change,
      type: "extraction.progress",
      linkId,
    })
  }
}
