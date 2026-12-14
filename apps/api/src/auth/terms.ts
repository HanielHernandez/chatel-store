import { APIError } from "better-auth/api";

/** The public sign-up route. Admin-created accounts accept elsewhere. */
export const signUpPath = "/sign-up/email";

/**
 * Public sign-up must carry `acceptTerms: true`, sent by the required
 * checkbox on the register form. Calls without it are refused.
 */
export function requireTermsOnSignUp(path: string, body: unknown): void {
  if (path !== signUpPath) {
    return;
  }

  const accepted =
    body !== null &&
    typeof body === "object" &&
    (body as Record<string, unknown>).acceptTerms === true;

  if (!accepted) {
    throw new APIError("BAD_REQUEST", {
      code: "TERMS_NOT_ACCEPTED",
      message: "You must accept the terms and the privacy policy.",
    });
  }
}
