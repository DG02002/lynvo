export const isCredentialRequiredErrorCode = (
  code: string | undefined
): boolean => code === "AUTH_REQUIRED" || code === "PASSWORD_REQUIRED"
