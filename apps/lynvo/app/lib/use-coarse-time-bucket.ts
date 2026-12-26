import { useSyncExternalStore } from "react"
import { DAY_MS } from "~shared/constants"

export const MINUTE_MS = 60 * 1000

const getTimeBucket = (intervalMs: number): number =>
  Math.floor(Date.now() / intervalMs) * intervalMs

const createTimeBucketStore = (intervalMs: number) => {
  const listeners = new Set<() => void>()
  let bucket = getTimeBucket(intervalMs)
  let timer: ReturnType<typeof setTimeout> | undefined

  const scheduleTick = (): void => {
    timer = setTimeout(
      () => {
        bucket = getTimeBucket(intervalMs)
        scheduleTick()
        for (const listener of listeners) {
          listener()
        }
      },
      getTimeBucket(intervalMs) + intervalMs - Date.now()
    )
  }

  return {
    getSnapshot: () => bucket,
    subscribe: (listener: () => void) => {
      if (listeners.size === 0) {
        bucket = getTimeBucket(intervalMs)
        scheduleTick()
      }
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          clearTimeout(timer)
        }
      }
    },
  }
}

const minuteStore = createTimeBucketStore(MINUTE_MS)
const dayStore = createTimeBucketStore(DAY_MS)

export const useDailyTimeBucket = () =>
  useSyncExternalStore(
    dayStore.subscribe,
    dayStore.getSnapshot,
    dayStore.getSnapshot
  )

export const useMinuteTimeBucket = () =>
  useSyncExternalStore(
    minuteStore.subscribe,
    minuteStore.getSnapshot,
    minuteStore.getSnapshot
  )

export const useCurrentTimeMs = (currentTimeMs?: number): number => {
  const minuteTimeBucket = useMinuteTimeBucket()
  return currentTimeMs ?? minuteTimeBucket
}
