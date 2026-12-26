import { ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { redirect, useLoaderData, useNavigate } from "react-router"
import type { LoaderFunctionArgs } from "react-router"

import { Button } from "~/components/ui/button"
import { SecuritySettings } from "~/features/site/settings/security-settings"
import {
  getSettingsPath,
  useSettingsUser,
} from "~/features/site/settings/settings-route"

export const loader = ({ params }: LoaderFunctionArgs) => {
  if (params.subview && params.subview !== "active-sessions") {
    throw redirect("/settings/security")
  }
  return { showActiveSessions: params.subview === "active-sessions" }
}

export default function SecuritySettingsRoute() {
  const { showActiveSessions } = useLoaderData<typeof loader>()
  const user = useSettingsUser()
  const navigate = useNavigate()
  return (
    <section className="flex flex-col">
      <header className="flex items-center gap-3 pb-4">
        {showActiveSessions && (
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2 h-9 w-9"
            onClick={() =>
              void navigate(getSettingsPath("security"), { replace: true })
            }
            aria-label="Back to Security and sign-in"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-5" />
          </Button>
        )}
        <h1 className="text-2xl font-normal">
          {showActiveSessions ? "Active sessions" : "Security and sign-in"}
        </h1>
      </header>
      <SecuritySettings
        user={user}
        showActiveSessions={showActiveSessions}
        onShowActiveSessionsChange={(show) =>
          void navigate(
            getSettingsPath("security", show ? "active-sessions" : undefined),
            show ? undefined : { replace: true }
          )
        }
      />
    </section>
  )
}
