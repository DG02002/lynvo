import { useRouter } from "@tanstack/react-router"

import { Button } from "~/components/ui/button"

export const AppUnavailablePage = () => {
  const router = useRouter()
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-3xl flex-col items-center justify-center gap-6 px-4 py-16 text-center">
      <h1 className="text-4xl font-normal text-balance sm:text-6xl">
        Lynvo couldn’t load.
      </h1>
      <p className="text-lg text-muted-foreground">
        Check the connection, then try again.
      </p>
      <Button type="button" onClick={() => void router.invalidate()}>
        Try again
      </Button>
    </main>
  )
}
