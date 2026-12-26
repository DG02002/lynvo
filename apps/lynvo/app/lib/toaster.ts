import { createExternalStore } from "./external-store"

export const toasterWantedStore = createExternalStore(false)

const toaster = Promise.withResolvers<undefined>()

export const announceToaster = (): void => toaster.resolve(undefined)

export const whenToasterReady = async (): Promise<void> => {
  toasterWantedStore.set(true)
  await toaster.promise
}
