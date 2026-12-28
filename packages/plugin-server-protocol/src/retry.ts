import { sleep } from "./sleep.js"

type RetryOutcome<Value> =
  | { readonly _tag: "success"; readonly value: Value }
  | { readonly _tag: "failure"; readonly cause: unknown }

type RetryDecision =
  | { readonly retry: false }
  | { readonly retry: true; readonly delayMs: number }

interface RetryOptions<Value> {
  readonly maxRetries: number
  readonly decide: (
    outcome: RetryOutcome<Value>,
    retryNumber: number
  ) => RetryDecision
  readonly sleep?: (delayMs: number) => Promise<void>
}

export const runWithRetries = async <Value>(
  execute: () => Promise<Value>,
  options: RetryOptions<Value>
): Promise<Value> => {
  const sleepForRetry = options.sleep ?? sleep
  const waitForRetry = async (
    decision: Extract<RetryDecision, { readonly retry: true }>
  ): Promise<void> => {
    if (decision.delayMs > 0) {
      await sleepForRetry(decision.delayMs)
    }
  }
  const shouldRetry = async (
    outcome: RetryOutcome<Value>,
    retryNumber: number
  ): Promise<boolean> => {
    const decision = options.decide(outcome, retryNumber)
    if (!decision.retry) {
      return false
    }
    await waitForRetry(decision)
    return true
  }
  async function attempt(retryNumber: number): Promise<Value> {
    let value: Value
    try {
      value = await execute()
    } catch (error) {
      if (retryNumber >= options.maxRetries) {
        throw error
      }
      if (
        !(await shouldRetry({ _tag: "failure", cause: error }, retryNumber + 1))
      ) {
        throw error
      }
      return attempt(retryNumber + 1)
    }
    if (retryNumber >= options.maxRetries) {
      return value
    }
    if (!(await shouldRetry({ _tag: "success", value }, retryNumber + 1))) {
      return value
    }
    return attempt(retryNumber + 1)
  }
  return attempt(0)
}
