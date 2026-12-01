import "server-only";
import { env } from "@/env";

export type ServerEvent =
  | "study_created"
  | "study_launched"
  | "first_response_received"
  | "purchase_completed";

type EventProperties = Record<string, string | number | boolean | null>;

/**
 * Sends one product event to PostHog from the server, under the user's id. The browser
 * identifies with the same id, so server and browser events land on one person.
 *
 * Waits at most one second and never throws: analytics must not break a create, a
 * launch or a payment. Sends only in production builds, so local runs and tests stay out.
 * On Vercel, a request that isn't awaited can be dropped when the function freezes, so
 * callers await it.
 */
export async function captureServerEvent(
  distinctId: string,
  event: ServerEvent,
  properties: EventProperties = {}
) {
  if (process.env.NODE_ENV !== "production") return;
  try {
    const response = await fetch(new URL("/i/v0/e/", env.NEXT_PUBLIC_POSTHOG_HOST), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: env.NEXT_PUBLIC_POSTHOG_KEY,
        event,
        distinct_id: distinctId,
        properties,
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(1000),
    });
    if (!response.ok) console.warn(`[posthog] ${event} not sent: HTTP ${response.status}`);
  } catch (error) {
    console.warn(`[posthog] ${event} not sent:`, error);
  }
}
