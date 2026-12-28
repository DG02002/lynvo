import { ExpandableFilename } from "~/components/expandable-filename"

export const BrowserTitle = ({ title }: { readonly title: string }) => (
  <div className="min-w-0 md:flex md:w-full md:items-center md:px-4 md:py-3">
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
