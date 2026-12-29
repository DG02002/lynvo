import { useRouter } from "@tanstack/react-router"

import { Link } from "~/components/app-link"
import {
  MESSAGE_PAGE_ACTION_CLASS,
  MessagePage,
} from "~/components/message-page"

export const AppUnavailablePage = () => {
  const router = useRouter()
  return (
    <main>
      <MessagePage title="Lynvo couldn’t load." isFullScreen>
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
  )
}
