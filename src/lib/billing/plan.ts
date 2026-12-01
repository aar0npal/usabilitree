export type Plan = "free" | "starter_pack";

/**
 * The plan analytics reports. Only a completed purchase sets a Creem customer id; the
 * study limit can't tell, because migration 0005 raised every existing user's limit to 7.
 * PostHog's `has_purchased` person property uses the same rule.
 */
export function planFor(creemCustomerId: string | null | undefined): Plan {
  return creemCustomerId ? "starter_pack" : "free";
}
