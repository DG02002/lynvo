import React, { useRef } from "react"

import { Link } from "~/components/app-link"
import { FieldSet } from "~/components/field"
import { LoadErrorRetry } from "~/components/load-error-retry"
import { LynvoLink } from "~/components/lynvo-link"
import { Spinner } from "~/components/spinner"
import { Button } from "~/components/ui/button"
import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { authPaths } from "~/lib/paths"
import { createResource, useResource } from "~/lib/resource"
import { showErrorToast } from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import { AuthPolicyLinks, DeviceVerificationCode } from "./auth-form-parts"
import { authorizeDeviceCode, readDeviceCodeApproval } from "./device-auth-http"
import { deviceAuthCopy } from "./device-copy"
import { useExpiryClock } from "./use-expiry-clock"

interface DeviceApprovalStatusMessageProps {
  readonly code: string
  readonly canApprove: boolean
  readonly didApprove: boolean
  readonly isCheckingCode: boolean
}

const useDeviceApprovalAction = (code: string) => {
  const [isAuthorizing, setIsAuthorizing] = React.useState(false)
  const [didApprove, setDidApprove] = React.useState(false)

  const authorize = async () => {
    if (!code) {
      return
    }
    setIsAuthorizing(true)
    try {
      await authorizeDeviceCode(code)
      setDidApprove(true)
    } catch (error) {
      showErrorToast({
        title: "Couldn’t approve the sign-in",
        description: getUserFacingErrorMessage(
          error,
          deviceAuthCopy.approvalFailure
        ),
      })
    } finally {
      setIsAuthorizing(false)
    }
  }

  return { authorize, didApprove, isAuthorizing }
}

type DeviceApprovalPhase =
  | "approved"
  | "checking"
  | "ready"
  | "failed"
  | "invalid"

const approvalPhaseHeadings = {
  approved: "Sign-in approved",
  checking: "Approve sign-in",
  ready: "Approve sign-in",
  failed: "Couldn’t check the code",
  invalid: "Code invalid or expired",
} satisfies Record<DeviceApprovalPhase, string>

const DeviceApprovalStatusMessage = ({
  code,
  canApprove,
  didApprove,
  isCheckingCode,
}: DeviceApprovalStatusMessageProps) => {
  if (didApprove) {
    return (
      <p className="text-balance text-lg text-muted-foreground">
        Lynvo is now signed in on the other device.
      </p>
    )
  }

  const instruction = canApprove
    ? "Confirm this code is shown on your device."
    : "Generate a new code on the device you want to sign in."
  return (
    <>
      <p
        role={isCheckingCode ? "status" : undefined}
        className="min-h-7 text-balance text-lg text-muted-foreground"
      >
        {isCheckingCode ? "Checking code…" : instruction}
      </p>
      {(canApprove || isCheckingCode) && (
        <DeviceVerificationCode code={isCheckingCode ? "" : code} />
      )}
    </>
  )
}

export const DeviceApproval = () => {
  const params = new URLSearchParams(
    globalThis.window !== undefined ? window.location.search : ""
  )
  const code = params.get("user_code") ?? ""
  const hasValidCode = /^[A-Z]{4}-[A-Z]{4}$/.test(code)
  const codeResource = React.useMemo(
    () =>
      createResource(async () =>
        hasValidCode ? await readDeviceCodeApproval(code) : undefined
      ),
    [code, hasValidCode]
  )
  const {
    data: codeRecord,
    isLoading: isCodeQueryPending,
    error: codeQueryError,
  } = useResource(codeResource)
  const isCheckingCode = hasValidCode && isCodeQueryPending
  const didCodeCheckFail =
    hasValidCode && codeRecord === undefined && codeQueryError !== undefined
  const hasExpired = useExpiryClock(codeRecord?.expiresAt)
  const canApprove = codeRecord?.status === "pending" && !hasExpired
  const { authorize, didApprove, isAuthorizing } = useDeviceApprovalAction(code)
  let approvalPhase: DeviceApprovalPhase = "invalid"
  if (didApprove) {
    approvalPhase = "approved"
  } else if (isCheckingCode) {
    approvalPhase = "checking"
  } else if (canApprove) {
    approvalPhase = "ready"
  } else if (didCodeCheckFail) {
    approvalPhase = "failed"
  }
  const heading = approvalPhaseHeadings[approvalPhase]

  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({
    containerRef,
    viewKey: "device-approval",
    isReady: !isCheckingCode,
  })
  return (
    <div ref={containerRef} className="mx-auto flex w-full max-w-md flex-col">
      <div className="flex-1 py-6 pb-16 md:py-8 md:pb-8">
        <FieldSet className="flex flex-col gap-6">
          <div className="flex flex-col gap-4 text-center">
            <LynvoLink className="text-lg font-medium text-foreground no-underline hover:text-foreground hover:no-underline focus-visible:no-underline" />
            <h1 className="text-4xl font-normal">{heading}</h1>
            {approvalPhase === "failed" ? (
              <LoadErrorRetry
                className="items-center"
                isRetrying={isCodeQueryPending}
                message={getUserFacingErrorMessage(
                  codeQueryError,
                  deviceAuthCopy.codeCheckFailure
                )}
                onRetry={() => void codeResource.retry()}
              />
            ) : (
              <DeviceApprovalStatusMessage
                code={code}
                canApprove={canApprove}
                didApprove={didApprove}
                isCheckingCode={isCheckingCode}
              />
            )}
          </div>

          <div className="mx-auto flex w-full max-w-sm flex-col gap-3">
            {didApprove ? (
              <Button
                className="h-13.5 w-full"
                nativeButton={false}
                render={<Link to="/">Go home</Link>}
              />
            ) : (
              <>
                {(canApprove || isCheckingCode) && (
                  <Button
                    type="button"
                    className="h-13.5 w-full"
                    data-nav-key="approve"
                    disabled={isCheckingCode || isAuthorizing}
                    onClick={() => void authorize()}
                  >
                    {isAuthorizing && (
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                    )}
                    Approve sign-in
                  </Button>
                )}
                <Button
                  variant="secondary"
                  className="h-13.5 w-full"
                  nativeButton={false}
                  render={<Link to={authPaths.signIn}>Back to sign in</Link>}
                />
              </>
            )}
          </div>

          <AuthPolicyLinks />
        </FieldSet>
      </div>
    </div>
  )
}
