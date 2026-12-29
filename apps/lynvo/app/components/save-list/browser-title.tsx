import { ExpandableFilename } from "~/components/expandable-filename"

interface BrowserTitleProps {
  readonly title: string
}

export const MobileBrowserTitle = ({
  title,
  as: Title = "h1",
}: BrowserTitleProps & { readonly as?: "h1" | "p" }) => (
  <Title className="my-auto line-clamp-2 min-w-0 text-center text-base leading-tight font-medium tracking-tight text-balance wrap-anywhere md:hidden">
    {title}
  </Title>
)

export const BrowserTitle = ({ title }: BrowserTitleProps) => (
  <div className="flex min-w-0 justify-center md:w-full md:items-center md:px-4 md:py-3">
    <MobileBrowserTitle title={title} />
    <h1
      aria-label={title}
      className="hidden w-full min-w-0 text-lg font-medium tracking-tight md:block"
    >
      <ExpandableFilename
        value={title}
        clampClassName="line-clamp-1"
        className="w-full"
      />
    </h1>
  </div>
)
