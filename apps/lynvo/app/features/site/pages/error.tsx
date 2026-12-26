import { GITHUB_ISSUES_URL } from "~/lib/support-links"

const linkClassName =
  "underline underline-offset-4 transition-opacity hover:opacity-70"

export const ErrorPage = () => (
  <main className="mx-auto flex min-h-svh w-full max-w-3xl flex-col items-center justify-center px-4 py-16 text-center">
    <h1 className="text-4xl font-normal text-balance sm:text-6xl">
      Something went off course.
    </h1>
    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
      <button
        type="button"
        className={linkClassName}
        onClick={() => window.location.reload()}
      >
        Reload the page
      </button>
      <a
        href={GITHUB_ISSUES_URL}
        target="_blank"
        rel="noreferrer"
        className={linkClassName}
      >
        Report a problem
      </a>
    </div>
  </main>
)
