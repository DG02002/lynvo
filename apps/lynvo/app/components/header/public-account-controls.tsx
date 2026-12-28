import { authCopy } from "~/features/auth/auth.copy"
import { authPaths, savePaths } from "~/lib/paths"
import { useSignedInHint } from "~/lib/signed-in-hint"

import { PrimaryNavLink } from "./primary-nav-link"

export const PublicAccountControls = () =>
  useSignedInHint() ? (
    <PrimaryNavLink to={savePaths.root}>Open Library</PrimaryNavLink>
  ) : (
    <PrimaryNavLink to={authPaths.signIn}>{authCopy.nav.signIn}</PrimaryNavLink>
  )
