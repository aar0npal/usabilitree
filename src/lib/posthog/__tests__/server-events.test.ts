import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({
  env: {
    NEXT_PUBLIC_POSTHOG_HOST: "https://us.i.posthog.com",
    NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
  },
}));

import { captureServerEvent } from "../server-events";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("captureServerEvent", () => {
  it("sends the event to PostHog's capture endpoint in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await captureServerEvent("user-1", "study_created", { study_type: "tree_test" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://us.i.posthog.com/i/v0/e/");
    expect(JSON.parse(init.body)).toMatchObject({
      api_key: "phc_test",
      event: "study_created",
      distinct_id: "user-1",
      properties: { study_type: "tree_test" },
    });
  });

  it("never throws when PostHog is down", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(captureServerEvent("user-1", "study_launched")).resolves.toBeUndefined();
  });

  it("sends nothing outside production", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await captureServerEvent("user-1", "study_created");

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
