import { docsCatalog } from "~/features/site/docs/docs-catalog"
import type { DocumentationSectionKey } from "~/features/site/docs/docs-sections"

import { DocsMobileNavigation } from "./docs-mobile-navigation"

export const DocsMobileNavigationWithCatalog = ({
  sectionKey,
}: {
  sectionKey: DocumentationSectionKey
}) => (
  <DocsMobileNavigation
    sectionKey={sectionKey}
    groups={docsCatalog.getGroups(sectionKey)}
  />
)
