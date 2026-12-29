import { useRouter } from "@tanstack/react-router"

import { Link } from "~/components/app-link"
import { Header } from "~/components/header"
import {
  MESSAGE_PAGE_ACTION_CLASS,
  MessagePage,
} from "~/components/message-page"

export const AppUnavailablePage = () => {
  const router = useRouter()
  return (
    <>
      <Header accountControls={null} />
      <main className="pt-14 md:pt-16">
        <MessagePage title="Lynvo couldn’t load.">
          <button
            type="button"
            className={MESSAGE_PAGE_ACTION_CLASS}
            onClick={() => void router.invalidate()}
          >
            Try again
          </button>
          <Link to="/" className={MESSAGE_PAGE_ACTION_CLASS}>
            Go home
          </Link>
        </MessagePage>
      </main>
    </>
  )
}
