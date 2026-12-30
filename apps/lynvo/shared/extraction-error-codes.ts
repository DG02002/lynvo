export const isCredentialRequiredErrorCode = (
  code: string | undefined
): boolean => code === "AUTH_REQUIRED" || code === "PASSWORD_REQUIRED"

export const SOURCE_TIMEOUT_CODE = "SOURCE_TIMEOUT"

const SOURCE_FAILURE_MESSAGES = new Map([
  ["SOURCE_NOT_FOUND", "This link no longer exists on the source site."],
  [
    "SOURCE_QUOTA_EXCEEDED",
    "The source site has used up its download limit for this file.",
  ],
  ["LINK_EXPIRED", "This link has expired."],
  ["LINK_REJECTED", "The source site no longer accepts this link."],
  ["SOURCE_DENIED", "The source site refused access to this link."],
  ["SOURCE_UNAVAILABLE", "The source site isn’t working right now."],
  ["PERMANENT_FAILURE", "The source site can’t provide this link."],
  ["RATE_LIMITED", "The Plugin Server has reached its request limit."],
  [SOURCE_TIMEOUT_CODE, "This source took too long to answer. Try again."],
])

export const describeSourceFailure = (code: string): string | undefined =>
  SOURCE_FAILURE_MESSAGES.get(code)
