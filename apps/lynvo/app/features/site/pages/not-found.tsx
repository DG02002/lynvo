import { Link } from "~/components/app-link"

export const NotFoundPage = () => (
  <section className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-3xl flex-col items-center justify-center px-4 py-16 text-center">
    <h1 className="text-4xl font-normal text-balance sm:text-6xl">
      The page you’re looking for can’t be found.
    </h1>
    <div className="mt-8 flex flex-wrap justify-center gap-3">
      <Link
        to="/"
        className="underline underline-offset-4 transition-opacity hover:opacity-70"
      >
        Go home
      </Link>
    </div>
  </section>
)
