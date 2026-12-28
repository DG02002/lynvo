import { useRouterState } from "@tanstack/react-router"

export const NavigationProgress = () => {
  const isLoading = useRouterState({
    select: (state) => state.status === "pending",
  })

  if (!isLoading) {
    return null
  }

  return (
    <div
      aria-label="Loading page"
      className="navigation-progress"
      role="progressbar"
    />
  )
}
