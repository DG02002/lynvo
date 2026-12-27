import { sleep } from "@dg02002/lynvo-plugin-server-protocol"
import { createFileRoute } from "@tanstack/react-router"

import { loadLinkFiles } from "~/features/links/use-links"

const FILES_WAIT_MS = 150

export const Route = createFileRoute("/_app/save/folder/$linkId")({
  loader: ({ params }) =>
    Promise.race([
      loadLinkFiles([params.linkId]).catch(() => undefined),
      sleep(FILES_WAIT_MS),
    ]),
})
