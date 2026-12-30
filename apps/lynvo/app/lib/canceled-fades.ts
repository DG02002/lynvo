const CANCELED_FADE_ERRORS = new Set(["AbortError", "InvalidStateError"])

const allowCanceledFade = async (
  transition: ViewTransition | null | undefined
): Promise<void> => {
  try {
    await transition?.ready
  } catch (error) {
    if (!(
      error instanceof DOMException && CANCELED_FADE_ERRORS.has(error.name)
    )) {
      throw error
    }
  }
}

interface FadingRouter {
  startViewTransition: (update: () => Promise<void>) => Promise<void>
}

export const allowCanceledFades = (router: FadingRouter): void => {
  const { startViewTransition } = router
  router.startViewTransition = (update) => {
    const previousTransition = document.activeViewTransition
    const updated = startViewTransition(update)
    if (document.activeViewTransition !== previousTransition) {
      void allowCanceledFade(document.activeViewTransition)
    }
    return updated
  }
}
