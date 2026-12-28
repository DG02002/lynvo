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
    <header className="pb-4">
      <div className="flex items-center gap-3">
        {leading}
        <h1 className="text-2xl font-normal">{title}</h1>
      </div>
      {description && (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      )}
    </header>
    {children}
  </section>
)
