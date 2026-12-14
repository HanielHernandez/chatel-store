/**
 * True in the staging build. NEXT_PUBLIC_APP_ENV is a build variable of the
 * chatel-store-staging Workers Build (README, "Staging"); production leaves
 * it unset.
 */
export const isStaging = process.env.NEXT_PUBLIC_APP_ENV === "staging";
