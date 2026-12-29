import { Link } from "~/components/app-link"
import {
  MESSAGE_PAGE_ACTION_CLASS,
  MessagePage,
} from "~/components/message-page"

export const NotFoundPage = () => (
  <MessagePage title="The page you’re looking for can’t be found.">
    <Link to="/" className={MESSAGE_PAGE_ACTION_CLASS}>
      Go home
    </Link>
  </MessagePage>
)
