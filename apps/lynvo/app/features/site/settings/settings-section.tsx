import type { ReactNode } from "react"

export const SettingsSection = ({
  title,
  description,
  leading,
  screenshotTarget,
  children,
}: {
  title: string
  description?: string
  leading?: ReactNode
  screenshotTarget?: string
  children: ReactNode
}) => (
  <section className="flex flex-col" data-screenshot-target={screenshotTarget}>
    {leading ? (
      <header className="flex items-center gap-3 pb-4">
        {leading}
        <h1 className="text-2xl font-normal">{title}</h1>
      </header>
    ) : (
      <h1 className="sr-only">{title}</h1>
    )}
    {description && (
      <p className="pb-4 text-sm text-muted-foreground">{description}</p>
    )}
    {children}
  </section>
)
