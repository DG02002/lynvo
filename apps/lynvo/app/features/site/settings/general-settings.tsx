import { useId, useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { Button } from "~/components/ui/button"
import {
  Select,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "~/components/ui/select"
import { Switch } from "~/components/ui/switch"
import { installApp, useCanInstallApp } from "~/lib/pwa-install"
import {
  setShouldAskBeforeMarkingAsWatched,
  useShouldAskBeforeMarkingAsWatched,
} from "~/lib/settings/opened-confirmation-preference"
import {
  useReducedVisualEffects,
  setReducedVisualEffectsEnabled,
} from "~/lib/settings/reduced-visual-effects-preference"
import { setThemePreference, useThemePreference } from "~/lib/theme"

import {
  setShouldAutoSaveAllLinks,
  useShouldAutoSaveAllLinks,
} from "./auto-save-links-preference"
import { setMediaView, useMediaView } from "./media-view-preference"
import { MediaViewSelector } from "./media-view-selector"
import {
  SettingsPanel,
  SettingsSelectContent,
  SettingsSelectTrigger,
  SettingsList,
  SettingsRow,
  SettingsRowInfo,
} from "./settings-layout"
import { VideoQualityRow } from "./video-quality-row"

const appearanceOptions = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
] as const

export const GeneralSettings = () => {
  const reduced = useReducedVisualEffects()
  const reducedVisualEffectsLabelId = useId()
  const [isConfirmingReduced, setIsConfirmingReduced] = useState(false)
  const canInstall = useCanInstallApp()
  const theme = useThemePreference()
  const shouldAutoSaveAllLinks = useShouldAutoSaveAllLinks()
  const shouldAskBeforeMarkingAsWatched = useShouldAskBeforeMarkingAsWatched()
  const mediaView = useMediaView()
  const appearanceLabelId = useId()
  const watchedConfirmationLabelId = useId()

  const handleAppearanceChange = (value: string | null) => {
    const option = appearanceOptions.find((entry) => entry.value === value)
    if (option) {
      setThemePreference(option.value)
    }
  }

  const selectedOption = appearanceOptions.find(
    (option) => option.value === theme
  )
  const appearanceValue = selectedOption?.label || "System"

  return (
    <SettingsPanel>
      <SettingsList>
        {canInstall && (
          <SettingsRow>
            <SettingsRowInfo label="Install Lynvo app" />
            <Button onClick={() => void installApp()}>Install</Button>
          </SettingsRow>
        )}
        <SettingsRow>
          <SettingsRowInfo label="Appearance" labelId={appearanceLabelId} />
          <Select value={theme} onValueChange={handleAppearanceChange}>
            <SettingsSelectTrigger aria-labelledby={appearanceLabelId}>
              <SelectValue>{appearanceValue}</SelectValue>
            </SettingsSelectTrigger>
            <SettingsSelectContent align="end">
              <SelectGroup>
                {appearanceOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SettingsSelectContent>
          </Select>
        </SettingsRow>
        <SettingsRow>
          <SettingsRowInfo
            label="Save all links automatically"
            description="Save every playable link without a selection step."
          />
          <Switch
            checked={shouldAutoSaveAllLinks}
            onCheckedChange={setShouldAutoSaveAllLinks}
            aria-label="Save all links automatically"
          />
        </SettingsRow>
        <VideoQualityRow />
        <SettingsRow>
          <SettingsRowInfo
            label="Reduced visual effects"
            labelId={reducedVisualEffectsLabelId}
            description="Turn off animations, shadows, blur, and hover highlights for faster performance on TVs and older devices."
          />
          <Switch
            checked={reduced}
            onCheckedChange={(isReduced) =>
              isReduced
                ? setIsConfirmingReduced(true)
                : setReducedVisualEffectsEnabled(false)
            }
            aria-labelledby={reducedVisualEffectsLabelId}
          />
        </SettingsRow>
        <SettingsRow>
          <SettingsRowInfo
            label="Ask before marking items as watched"
            labelId={watchedConfirmationLabelId}
            description="After a link opens in a player, ask whether to mark it as watched."
          />
          <Switch
            checked={shouldAskBeforeMarkingAsWatched}
            onCheckedChange={setShouldAskBeforeMarkingAsWatched}
            aria-labelledby={watchedConfirmationLabelId}
          />
        </SettingsRow>
        <SettingsRow className="items-start flex-col gap-4">
          <SettingsRowInfo
            className="w-full pr-0"
            label="Saved links view"
            description="Choose how saved links appear in your library."
          />
          <MediaViewSelector value={mediaView} onValueChange={setMediaView} />
        </SettingsRow>
      </SettingsList>
      <ConfirmationAlertDialog
        open={isConfirmingReduced}
        onOpenChange={setIsConfirmingReduced}
        title="Reduce visual effects?"
        description="This option is meant for Android TV browsers. On phones and computers, Lynvo looks better with effects on."
        confirmLabel="Reduce effects"
        onConfirm={() => {
          setReducedVisualEffectsEnabled(true)
          setIsConfirmingReduced(false)
        }}
      />
    </SettingsPanel>
  )
}
