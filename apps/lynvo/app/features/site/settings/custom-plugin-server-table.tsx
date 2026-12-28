import type { Menu } from "@base-ui/react/menu"
import {
  Alert01Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  Refresh01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import React from "react"

import { AnimatedStateIcon } from "~/components/animated-state-icon"
import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { PluginIcon, PluginServerAvatar } from "~/components/plugin-icon"
import { Badge } from "~/components/ui/badge"
import { Button } from "~/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { Switch } from "~/components/ui/switch"
import { sourceStatusVariant } from "~/lib/source-status-variant"
import { useDoneFeedback } from "~/lib/use-done-feedback"
import { cn } from "~/lib/utils"

import { PluginInfoPopover } from "./plugin-info-popover"
import { getPluginServerManifestView } from "./plugin-server-manifest"
import type { CustomPluginServer } from "./plugin-settings-interaction"
import {
  SettingsHeadingText,
  SettingsDisclosure,
  SettingsList,
  SettingsRow,
} from "./settings-layout"
import { settingsRowIconClass } from "./settings-layout-classes"

interface CustomPluginServerActions {
  requestOrigin: string
  onDeletePluginServer: (pluginServerId: string) => Promise<void>
  onRefreshPluginServer: (pluginServerId: string) => Promise<boolean>
  onTogglePluginServer: (
    pluginServerId: string,
    currentEnabled: boolean
  ) => void
}

interface CustomPluginServerRowProps extends CustomPluginServerActions {
  pluginServer: CustomPluginServer
}

const REFRESH_LABELS = {
  idle: "Refresh",
  running: "Refreshing",
  done: "Refreshed",
}

const RefreshMenuItem = ({
  onRefresh,
  menuRef,
}: {
  readonly onRefresh: () => Promise<boolean>
  readonly menuRef: React.RefObject<Menu.Root.Actions | null>
}) => {
  const { status, run } = useDoneFeedback(onRefresh, () =>
    menuRef.current?.close()
  )
  return (
    <DropdownMenuItem closeOnClick={false} onClick={() => void run()}>
      <AnimatedStateIcon stateKey={status === "done" ? "done" : "refresh"}>
        <HugeiconsIcon
          icon={status === "done" ? Tick02Icon : Refresh01Icon}
          className={cn(
            status === "running" && "animate-spin motion-reduce:animate-none"
          )}
        />
      </AnimatedStateIcon>
      <span aria-live="polite">{REFRESH_LABELS[status]}</span>
    </DropdownMenuItem>
  )
}

const CustomPluginServerRow = ({
  pluginServer,
  requestOrigin,
  onDeletePluginServer,
  onRefreshPluginServer,
  onTogglePluginServer,
}: CustomPluginServerRowProps) => {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = React.useState(false)
  const [isDeleting, setIsDeleting] = React.useState(false)
  const menuRef = React.useRef<Menu.Root.Actions>(null)
  const manifest = getPluginServerManifestView(
    pluginServer.manifest,
    requestOrigin
  )
  const sourceListId = `custom-plugin-server-sources-${pluginServer.id}`
  const isDown = pluginServer.verificationStatus === "down"
  const isUsable =
    pluginServer.enabled && pluginServer.verificationStatus === "verified"

  return (
    <>
      <SettingsDisclosure
        label={`${manifest.name} plugins`}
        canExpand={manifest.plugins.length > 0}
        contentId={sourceListId}
        contentClassName="divide-y divide-border"
        renderHeader={(disclosureButton) => (
          <SettingsRow className="gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <PluginServerAvatar
                serverId={pluginServer.id}
                name={manifest.name}
                className="size-12"
              />
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex min-w-0 items-center gap-2">
                  <SettingsHeadingText as="h3" className="truncate">
                    {manifest.name}
                  </SettingsHeadingText>
                  {isDown && <Badge variant="destructive">Unavailable</Badge>}
                </div>
                <span
                  className="truncate text-sm text-muted-foreground"
                  title={pluginServer.baseUrl}
                >
                  {pluginServer.baseUrl}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Switch
                className="me-2"
                checked={isUsable}
                disabled={isDown}
                onCheckedChange={() =>
                  onTogglePluginServer(pluginServer.id, pluginServer.enabled)
                }
                aria-label={
                  isDown
                    ? `${manifest.name} is unavailable`
                    : `${pluginServer.enabled ? "Disable" : "Enable"} ${manifest.name}`
                }
              />

              <DropdownMenu actionsRef={menuRef}>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10"
                      aria-label={`Actions for ${manifest.name}`}
                    />
                  }
                >
                  <HugeiconsIcon
                    icon={MoreHorizontalIcon}
                    className={settingsRowIconClass}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-max min-w-max">
                  <DropdownMenuGroup>
                    <RefreshMenuItem
                      onRefresh={() => onRefreshPluginServer(pluginServer.id)}
                      menuRef={menuRef}
                    />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setIsDeleteDialogOpen(true)}
                    >
                      <HugeiconsIcon icon={Delete02Icon} />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              {disclosureButton}
            </div>
          </SettingsRow>
        )}
      >
        {manifest.plugins.map((source) => {
          const projectUrl = source.homepage ?? source.hosts.at(0)
          return (
            <SettingsRow key={source.id} className="gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <PluginIcon iconUrl={source.iconUrl} className="size-10" />
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm text-foreground">
                    {source.displayName}
                  </span>
                  <PluginInfoPopover
                    pluginName={source.displayName}
                    description={source.description}
                    version={source.version}
                    usageMultiplier={source.usageMultiplier}
                    proxyCreditUsage={source.proxyCreditUsage}
                    projectUrl={
                      projectUrl &&
                      (source.homepage ? projectUrl : `https://${projectUrl}`)
                    }
                  />
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 pr-1">
                {(source.status === "down" ||
                  source.status === "maintenance") && (
                  <Badge variant={sourceStatusVariant(source.status)}>
                    {source.status === "down" ? "Unavailable" : "Maintenance"}
                  </Badge>
                )}
              </div>
            </SettingsRow>
          )
        })}
      </SettingsDisclosure>
      <ConfirmationAlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        title="Delete this Custom Plugin Server?"
        media={
          <HugeiconsIcon
            icon={Alert01Icon}
            className="mx-auto size-16 text-destructive"
          />
        }
        description={`${manifest.name} and its server connection will be removed. You can add it again later.`}
        confirmLabel="Delete server"
        confirmVariant="destructive"
        pending={isDeleting}
        onConfirm={() => {
          setIsDeleting(true)
          void onDeletePluginServer(pluginServer.id).finally(() => {
            setIsDeleting(false)
            setIsDeleteDialogOpen(false)
          })
        }}
      />
    </>
  )
}

export const CustomPluginServerTable = ({
  pluginServers,
  ...actions
}: CustomPluginServerActions & {
  pluginServers: ReadonlyArray<CustomPluginServer>
}) => (
  <SettingsList>
    {pluginServers.map((pluginServer) => (
      <CustomPluginServerRow
        key={pluginServer.id}
        pluginServer={pluginServer}
        {...actions}
      />
    ))}
  </SettingsList>
)
