import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/posthog/server-events", () => ({ captureServerEvent: vi.fn() }));
vi.mock("@/db", async () => {
  const { createTestDb } = await import("./test-db");
  return { db: await createTestDb() };
});

import { db } from "@/db";
import { participants, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { captureServerEvent } from "@/lib/posthog/server-events";
import {
  createStudy,
  updateParticipantCompletion,
  updateStudyStatus,
} from "@/lib/treetest/actions";
import { owner, seedStudy, type TestDb } from "./test-db";

const testDb = db as unknown as TestDb;
const capture = vi.mocked(captureServerEvent);
const eventsNamed = (event: string) => capture.mock.calls.filter((call) => call[1] === event);

beforeAll(async () => {
  await testDb.insert(users).values(owner).onConflictDoNothing();
});

beforeEach(() => {
  capture.mockClear();
  vi.mocked(getCurrentUser).mockResolvedValue({ ...owner, studyLimit: 3 } as never);
});

describe("product events", () => {
  it("sends study_created with the study type and plan", async () => {
    const { id } = await createStudy("tree_test");
    expect(capture).toHaveBeenCalledWith(owner.id, "study_created", {
      study_id: id,
      study_type: "tree_test",
      plan: "free",
    });
  });

  it("sends study_launched only when a draft goes live", async () => {
    await seedStudy(testDb, { id: "launch", status: "draft" });

    await updateStudyStatus("launch", "active");
    await updateStudyStatus("launch", "completed");
    await updateStudyStatus("launch", "active");

    expect(eventsNamed("study_launched")).toEqual([
      [owner.id, "study_launched", { study_id: "launch", study_type: "tree_test", plan: "free" }],
    ]);
  });

  it("sends first_response_received once per study, under the owner", async () => {
    const { participantId } = await seedStudy(testDb, { id: "responses", status: "active" });
    await testDb
      .insert(participants)
      .values({ id: "responses-second", studyId: "responses", sessionId: "responses-session-2" });

    await updateParticipantCompletion(participantId, 30);
    await updateParticipantCompletion("responses-second", 40);

    expect(eventsNamed("first_response_received")).toEqual([
      [
        owner.id,
        "first_response_received",
        { study_id: "responses", study_type: "tree_test", plan: "free" },
      ],
    ]);
  });
});
