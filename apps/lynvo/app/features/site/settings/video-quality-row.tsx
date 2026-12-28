import { useId, useSyncExternalStore } from "react"
import { VIDEO_QUALITIES } from "~shared/video-quality"
import type { VideoQuality } from "~shared/video-quality"

import {
  Select,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "~/components/ui/select"
import {
  getDefaultPlayerPreferences,
  getPlayerPreferences,
  subscribeToPlayerPreferences,
} from "~/lib/player-utils"

import { saveAccountPreference } from "./save-account-preference"
import {
  SettingsRow,
  SettingsRowInfo,
  SettingsSelectContent,
  SettingsSelectTrigger,
} from "./settings-layout"

const EVERY_QUALITY = "all"

type QualityOption = VideoQuality | typeof EVERY_QUALITY

export const VideoQualityRow = () => {
  const labelId = useId()
  const { videoQualities } = useSyncExternalStore(
    subscribeToPlayerPreferences,
    getPlayerPreferences,
    getDefaultPlayerPreferences
  )
  const chosen = VIDEO_QUALITIES.filter((quality) =>
    videoQualities.includes(quality)
  )
  const value: Array<QualityOption> =
    chosen.length > 0 ? chosen : [EVERY_QUALITY]

  const changeQualities = (next: Array<QualityOption>) => {
    const didChooseEvery = chosen.length > 0 && next.includes(EVERY_QUALITY)
    void saveAccountPreference({
      videoQualities: didChooseEvery
        ? []
        : VIDEO_QUALITIES.filter((quality) => next.includes(quality)),
    })
  }

  return (
    <SettingsRow>
      <SettingsRowInfo
        label="Video quality"
        labelId={labelId}
        description="Save only these qualities from a folder. Files that don’t name a quality are always saved."
      />
      <Select multiple value={value} onValueChange={changeQualities}>
        <SettingsSelectTrigger aria-labelledby={labelId}>
          <SelectValue>
            {chosen.length > 0 ? chosen.join(", ") : "All"}
          </SelectValue>
        </SettingsSelectTrigger>
        <SettingsSelectContent align="end">
          <SelectGroup>
            <SelectItem value={EVERY_QUALITY}>All</SelectItem>
            {VIDEO_QUALITIES.map((quality) => (
              <SelectItem key={quality} value={quality}>
                {quality}
              </SelectItem>
            ))}
          </SelectGroup>
        </SettingsSelectContent>
      </Select>
    </SettingsRow>
  )
}
