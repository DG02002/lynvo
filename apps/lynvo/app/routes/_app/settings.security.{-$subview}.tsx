import { ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { createFileRoute, redirect } from "@tanstack/react-router"

import { Button } from "~/components/ui/button"
import { SecuritySettings } from "~/features/site/settings/security-settings"
import { preloadTabData } from "~/features/site/settings/settings-preload"
import {
  getSettingsPath,
  useSettingsUser,
} from "~/features/site/settings/settings-route"
import { SettingsSection } from "~/features/site/settings/settings-section"
import { useBackKey } from "~/hooks/use-spatial-navigation"
import { useAppNavigate } from "~/lib/navigation"

const SecuritySettingsRoute = () => {
  const { subview } = Route.useParams()
  const showActiveSessions = subview === "active-sessions"
  const user = useSettingsUser()
  const navigate = useAppNavigate()
  const closeActiveSessions = () =>
    void navigate(getSettingsPath("security"), { replace: true })
  useBackKey(closeActiveSessions, showActiveSessions)
  return (
    <SettingsSection
      title={showActiveSessions ? "Active sessions" : "Security and sign-in"}
      leading={
        showActiveSessions && (
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2 h-9 w-9"
            data-nav-back
            onClick={closeActiveSessions}
            aria-label="Back to Security and sign-in"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-5" />
          </Button>
        )
      }
    >
      <SecuritySettings
        user={user}
        showActiveSessions={showActiveSessions}
        onShowActiveSessionsChange={(show) => {
          if (show) {
            void navigate(getSettingsPath("security", "active-sessions"))
          } else {
            closeActiveSessions()
          }
        }}
      />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/security/{-$subview}")({
  beforeLoad: ({ params }) => {
    if (params.subview && params.subview !== "active-sessions") {
      throw redirect({ href: "/settings/security", replace: true })
    }
  },
  loader: preloadTabData("security"),
  component: SecuritySettingsRoute,
})
