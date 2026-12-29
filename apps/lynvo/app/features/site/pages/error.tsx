import {
  MESSAGE_PAGE_ACTION_CLASS,
  MessagePage,
} from "~/components/message-page"
import { GITHUB_ISSUES_URL } from "~/lib/support-links"

export const ErrorPage = () => (
  <main>
    <MessagePage title="Something went off course." isFullScreen>
      <button
        type="button"
        className={MESSAGE_PAGE_ACTION_CLASS}
        onClick={() => window.location.reload()}
      >
        Reload the page
      </button>
      <a
        href={GITHUB_ISSUES_URL}
        target="_blank"
        rel="noreferrer"
        className={MESSAGE_PAGE_ACTION_CLASS}
      >
        Report a problem
      </a>
    </MessagePage>
  </main>
)
