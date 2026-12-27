import type { ReactNode } from "react"

export const SAVE_LIST_SECTION_STACK_CLASS = "flex flex-col gap-12"

interface SaveDateGroupHeadingProps {
  readonly label: string
  readonly id?: string
}

const SaveDateGroupHeading = ({ label, id }: SaveDateGroupHeadingProps) => (
  <h2 id={id} className="font-heading text-2xl font-bold">
    {label}
  </h2>
)

interface SaveDateGroupSectionProps {
  readonly label: string
  readonly children: ReactNode
}

export const SaveDateGroupSection = ({
  label,
  children,
}: SaveDateGroupSectionProps) => {
  const headingId = `save-section-${label.toLowerCase().replaceAll(" ", "-")}`

  return (
    <section
      aria-labelledby={headingId}
      aria-label={label}
      className="flex flex-col gap-4"
    >
      <SaveDateGroupHeading label={label} id={headingId} />
      {children}
    </section>
  )
}
