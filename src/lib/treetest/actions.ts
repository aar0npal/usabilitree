"use server";

import { db } from "@/db";
import { participants, studies, treeConfigs, treeTaskResults, treeTasks, users } from "@/db/schema";
import { nanoid } from "nanoid";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { desc, and, ne, eq, sql, count, inArray, isNull, isNotNull } from "drizzle-orm";
import * as z from "zod";
import { StudyFormData, TreeNode } from "@/lib/types/tree-test";
import { getDefaultLanguage } from "@/lib/languages";
import { canCreateStudy } from "@/lib/billing/study-limit";
import { planFor } from "@/lib/billing/plan";
import { captureServerEvent } from "@/lib/posthog/server-events";
import { ForbiddenError } from "@/lib/treetest/forbidden-error";
import { requireStudyAccess } from "@/lib/treetest/study-access";
import { parseAcceptedAnswers, rescoreResult, scoreSubmission } from "@/lib/treetest/scoring";
import { collectValidLinks, sortValidLinks } from "@/lib/treetest/selected-link";

const defaultLanguage = getDefaultLanguage();
const defaultWelcomeMessage = defaultLanguage.messages.welcome;
const defaultCompletionMessage = defaultLanguage.messages.completion;
const defaultCustomText = defaultLanguage.customText;

export async function createStudy(type: "tree_test" | "card_sort") {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  const studyId = nanoid();

  try {
    await db.transaction(
      async (tx) => {
        const [countRow] = await tx
          .select({ n: count() })
          .from(studies)
          .where(eq(studies.userId, user.id));
        const studyCount = countRow.n;
        if (!canCreateStudy(studyCount, user.studyLimit)) {
          throw new ForbiddenError("Study limit reached");
        }

        await tx.insert(studies).values({
          id: studyId,
          userId: user.id,
          title: "Untitled Study",
          description: "",
          status: "draft",
          type: type,
        });

        await tx.insert(treeConfigs).values({
          id: nanoid(),
          studyId: studyId,
          treeStructure: "",
          parsedTree: JSON.stringify([]),
          welcomeMessage: defaultWelcomeMessage,
          completionMessage: defaultCompletionMessage,
          instructionsText: defaultCustomText.instructions,
          startTestText: defaultCustomText.startTest,
          findItHereText: defaultCustomText.findItHere,
          selectAsAnswerText: defaultCustomText.selectAsAnswer,
          startTaskText: defaultCustomText.startTask,
          confidenceQuestionText: defaultCustomText.confidenceQuestion,
          stronglyAgreeText: defaultCustomText.stronglyAgree,
          stronglyDisagreeText: defaultCustomText.stronglyDisagree,
          taskProgressText: defaultCustomText.taskProgress,
          skipTaskText: defaultCustomText.skipTask,
          submitContinueText: defaultCustomText.submitContinue,
          completedMessageText: defaultCustomText.completedMessage,
          nextButtonText: defaultCustomText.nextButton,
          confidenceDescriptionText: defaultCustomText.confidenceDescription,
        });
      },
      { behavior: "immediate" }
    );

    revalidatePath("/dashboard");

    await captureServerEvent(user.id, "study_created", {
      study_id: studyId,
      study_type: type,
      plan: planFor(user.creemCustomerId),
    });

    return { id: studyId };
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to create study:", error);
    throw new Error("Failed to create study");
  }
}

export async function updateStudyStatus(id: string, status: "draft" | "active" | "completed") {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  try {
    // Going live from draft is a launch. One conditional update decides it, so two tabs
    // launching together can't both count; reopening a closed study isn't a launch.
    if (status === "active") {
      const launched = await db
        .update(studies)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(studies.id, id), eq(studies.userId, user.id), eq(studies.status, "draft")))
        .returning({ type: studies.type });
      if (launched.length > 0) {
        revalidatePath(`/treetest/setup/${id}`);
        await captureServerEvent(user.id, "study_launched", {
          study_id: id,
          study_type: launched[0].type,
          plan: planFor(user.creemCustomerId),
        });
        return;
      }
    }

    const result = await db
      .update(studies)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(studies.id, id), eq(studies.userId, user.id)));
    // rowsAffected === 0 means study not found or not owned — intentionally ambiguous
    if (result.rowsAffected === 0) throw new ForbiddenError();

    revalidatePath(`/treetest/setup/${id}`);
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to update study status:", error);
    throw new Error("Failed to update study status");
  }
}

export async function deleteStudy(id: string) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  try {
    const result = await db
      .delete(studies)
      .where(and(eq(studies.id, id), eq(studies.userId, user.id)));
    // rowsAffected === 0 means study not found or not owned — intentionally ambiguous
    if (result.rowsAffected === 0) throw new ForbiddenError();
    revalidatePath("/dashboard");
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to delete study:", error);
    throw new Error("Failed to delete study");
  }
}

export async function saveStudyData(id: string, data: StudyFormData) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Unauthorized");

  try {
    await db.transaction(async (tx) => {
      const [study] = await tx
        .select({ status: studies.status, userId: studies.userId })
        .from(studies)
        .where(eq(studies.id, id));

      if (!study || study.userId !== user.id) throw new ForbiddenError();
      // Answers are scored and shown against the tree, so a launched study must keep one
      if (study.status !== "draft" && !data.tree.parsed?.length) {
        throw new ForbiddenError("A launched study's tree can't be empty");
      }

      await tx
        .update(studies)
        .set({
          title: data.general.title || "Untitled Study",
          description: data.general.description,
          updatedAt: new Date(),
        })
        .where(eq(studies.id, id));

      const [existingConfig] = await tx
        .select()
        .from(treeConfigs)
        .where(eq(treeConfigs.studyId, id));

      if (existingConfig) {
        await tx
          .update(treeConfigs)
          .set({
            treeStructure: data.tree.structure,
            parsedTree: JSON.stringify(data.tree.parsed),
            welcomeMessage: data.messages.welcome,
            completionMessage: data.messages.completion,
            randomizeTasks: data.tasks.randomizeTasks ?? false,
            allowNonLeafAnswers: data.tasks.allowNonLeafAnswers ?? false,
            instructionsText: data.customText.instructions,
            startTestText: data.customText.startTest,
            findItHereText: data.customText.findItHere,
            selectAsAnswerText: data.customText.selectAsAnswer,
            startTaskText: data.customText.startTask,
            confidenceQuestionText: data.customText.confidenceQuestion,
            stronglyAgreeText: data.customText.stronglyAgree,
            stronglyDisagreeText: data.customText.stronglyDisagree,
            taskProgressText: data.customText.taskProgress,
            skipTaskText: data.customText.skipTask,
            submitContinueText: data.customText.submitContinue,
            completedMessageText: data.customText.completedMessage,
            nextButtonText: data.customText.nextButton,
            confidenceDescriptionText: data.customText.confidenceDescription,
          })
          .where(eq(treeConfigs.studyId, id));
      } else {
        await tx.insert(treeConfigs).values({
          id: nanoid(),
          studyId: id,
          treeStructure: data.tree.structure,
          parsedTree: JSON.stringify(data.tree.parsed),
          welcomeMessage: data.messages.welcome,
          completionMessage: data.messages.completion,
          randomizeTasks: data.tasks.randomizeTasks ?? false,
          allowNonLeafAnswers: data.tasks.allowNonLeafAnswers ?? false,
          instructionsText: data.customText.instructions,
          startTestText: data.customText.startTest,
          findItHereText: data.customText.findItHere,
          selectAsAnswerText: data.customText.selectAsAnswer,
          startTaskText: data.customText.startTask,
          confidenceQuestionText: data.customText.confidenceQuestion,
          stronglyAgreeText: data.customText.stronglyAgree,
          stronglyDisagreeText: data.customText.stronglyDisagree,
          taskProgressText: data.customText.taskProgress,
          skipTaskText: data.customText.skipTask,
          submitContinueText: data.customText.submitContinue,
          completedMessageText: data.customText.completedMessage,
          nextButtonText: data.customText.nextButton,
          confidenceDescriptionText: data.customText.confidenceDescription,
        });
      }

      // Handle tasks based on study status
      if (study?.status === "draft") {
        // In draft mode, can delete and recreate tasks
        await tx.delete(treeTasks).where(eq(treeTasks.studyId, id));

        if (data.tasks.items.length > 0) {
          const tasksToInsert = data.tasks.items
            .filter((task) => task.description && task.answer)
            .map((task, index) => ({
              id: nanoid(),
              studyId: id,
              taskIndex: index,
              description: task.description,
              expectedAnswer: task.answer,
              createdAt: new Date(),
              updatedAt: new Date(),
            }));

          if (tasksToInsert.length > 0) {
            await tx.insert(treeTasks).values(tasksToInsert);
          }
        }
      } else {
        // Not in draft mode, update existing tasks only
        const existingTasks = await tx
          .select()
          .from(treeTasks)
          .where(eq(treeTasks.studyId, id))
          .orderBy(treeTasks.taskIndex);

        // Edits are matched to existing tasks by position, so a removed task would shift
        // later tasks' wording and answers onto earlier tasks' results
        if (data.tasks.items.length < existingTasks.length) {
          throw new ForbiddenError("Tasks can't be removed after launch");
        }

        const now = new Date();
        // Precompute once: the tree is identical across every task's result
        // re-evaluation, so we only walk + sort it a single time per save.
        const sortedLinks = sortValidLinks(collectValidLinks(data.tree.parsed));

        await Promise.all(
          existingTasks.map(async (task, index) => {
            const updatedTask = data.tasks.items[index];
            if (
              !updatedTask?.description ||
              !updatedTask?.answer ||
              (task.description === updatedTask.description &&
                task.expectedAnswer === updatedTask.answer)
            ) {
              return;
            }

            // Update task
            await tx
              .update(treeTasks)
              .set({
                description: updatedTask.description,
                expectedAnswer: updatedTask.answer,
                updatedAt: now,
              })
              .where(eq(treeTasks.id, task.id));

            // If answer changed, update all results for this task
            if (task.expectedAnswer !== updatedTask.answer) {
              const taskResults = await tx
                .select()
                .from(treeTaskResults)
                .where(eq(treeTaskResults.taskId, task.id));

              const correctAnswers = parseAcceptedAnswers(updatedTask.answer);

              await Promise.all(
                taskResults.map((result) => {
                  const successful = rescoreResult(result, correctAnswers, sortedLinks);
                  if (successful === null) return;

                  return tx
                    .update(treeTaskResults)
                    .set({ successful })
                    .where(eq(treeTaskResults.id, result.id));
                })
              );
            }
          })
        );
      }
    });

    revalidatePath(`/treetest/setup/${id}`);
    revalidatePath(`/treetest/results/${id}`);
    return { success: true };
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to save study data:", error);
    throw new Error("Failed to save study data");
  }
}

export async function loadStudyData(id: string) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  try {
    const [study] = await db
      .select()
      .from(studies)
      .where(and(eq(studies.id, id), eq(studies.userId, user.id)));
    if (!study) throw new ForbiddenError();

    const [config] = await db.select().from(treeConfigs).where(eq(treeConfigs.studyId, id));

    const tasks = await db
      .select()
      .from(treeTasks)
      .where(eq(treeTasks.studyId, id))
      .orderBy(treeTasks.taskIndex);

    return {
      general: {
        title: study.title,
        description: study.description || "",
        status: study.status,
      },
      tree: {
        structure: config?.treeStructure || "",
        parsed: config?.parsedTree ? (JSON.parse(config.parsedTree) as TreeNode[]) : [],
      },
      tasks: {
        items: tasks.map((task) => ({
          description: task.description,
          answer: task.expectedAnswer,
        })),
        randomizeTasks: config?.randomizeTasks ?? false,
        allowNonLeafAnswers: config?.allowNonLeafAnswers ?? false,
      },
      messages: {
        welcome: config?.welcomeMessage || "",
        completion: config?.completionMessage || "",
      },
      customText: {
        instructions: config?.instructionsText || defaultCustomText.instructions,
        startTest: config?.startTestText || defaultCustomText.startTest,
        findItHere: config?.findItHereText || defaultCustomText.findItHere,
        selectAsAnswer: config?.selectAsAnswerText || defaultCustomText.selectAsAnswer,
        startTask: ensureRequiredPlaceholders(
          config?.startTaskText || defaultCustomText.startTask,
          "startTask"
        ),
        confidenceQuestion: config?.confidenceQuestionText || defaultCustomText.confidenceQuestion,
        stronglyAgree: config?.stronglyAgreeText || defaultCustomText.stronglyAgree,
        stronglyDisagree: config?.stronglyDisagreeText || defaultCustomText.stronglyDisagree,
        taskProgress: ensureRequiredPlaceholders(
          config?.taskProgressText || defaultCustomText.taskProgress,
          "taskProgress"
        ),
        skipTask: config?.skipTaskText || defaultCustomText.skipTask,
        submitContinue: config?.submitContinueText || defaultCustomText.submitContinue,
        completedMessage: config?.completedMessageText || defaultCustomText.completedMessage,
        nextButton: config?.nextButtonText || defaultCustomText.nextButton,
        confidenceDescription:
          config?.confidenceDescriptionText || defaultCustomText.confidenceDescription,
      },
    } satisfies StudyFormData;
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to load study data:", error);
    throw new Error("Failed to load study data");
  }
}

const INSTRUCTION_IMAGE_URL =
  "https://e9o0t6wxcl.ufs.sh/f/N8tEtWy9srqHruPeXEOiWZmNoFO2y4vQ9UbTEwSCe3B8AfYJ";

function processInstructionsText(text: string): string {
  return text.replace(/!\[\]\(instruction-img\)/g, `![](${INSTRUCTION_IMAGE_URL})`);
}

function ensureRequiredPlaceholders(text: string, fieldType: "startTask" | "taskProgress"): string {
  if (fieldType === "startTask") {
    // Ensure {0} is present for task number
    if (!text.includes("{0}")) {
      return text + " {0}";
    }
  } else if (fieldType === "taskProgress") {
    // Ensure both {0} and {1} are present
    if (!text.includes("{0}")) {
      text = text + " {0}";
    }
    if (!text.includes("{1}")) {
      text = text.replace("{0}", "{0} of {1}");
    }
  }
  return text;
}

export async function loadTestPageData(id: string) {
  try {
    const [config] = await db
      .select({
        welcomeMessage: treeConfigs.welcomeMessage,
        instructionsText: treeConfigs.instructionsText,
        startTestText: treeConfigs.startTestText,
        nextButtonText: treeConfigs.nextButtonText,
        completedMessageText: treeConfigs.completedMessageText,
        status: studies.status,
      })
      .from(treeConfigs)
      .innerJoin(studies, eq(studies.id, treeConfigs.studyId))
      .where(eq(treeConfigs.studyId, id));

    const instructionsText = config?.instructionsText || defaultCustomText.instructions;

    return {
      welcomeMessage: config?.welcomeMessage || defaultWelcomeMessage,
      customText: {
        instructions: processInstructionsText(instructionsText),
        startTest: config?.startTestText || defaultCustomText.startTest,
        nextButton: config?.nextButtonText || defaultCustomText.nextButton,
      },
      completedMessage: config?.completedMessageText || defaultCustomText.completedMessage,
      isCompleted: config?.status === "completed",
    };
  } catch (error) {
    console.error("Failed to load test page data:", error);
    throw new Error("Failed to load test page data");
  }
}

export async function loadWelcomeMessage(id: string) {
  try {
    const [config] = await db
      .select({
        welcomeMessage: treeConfigs.welcomeMessage,
      })
      .from(treeConfigs)
      .where(eq(treeConfigs.studyId, id));

    return config?.welcomeMessage || defaultWelcomeMessage;
  } catch (error) {
    console.error("Failed to load welcome message:", error);
    throw new Error("Failed to load welcome message");
  }
}

export async function loadCustomText(id: string) {
  try {
    const [config] = await db
      .select({
        instructionsText: treeConfigs.instructionsText,
        startTestText: treeConfigs.startTestText,
      })
      .from(treeConfigs)
      .where(eq(treeConfigs.studyId, id));

    return {
      instructions: config?.instructionsText || defaultCustomText.instructions,
      startTest: config?.startTestText || defaultCustomText.startTest,
    };
  } catch (error) {
    console.error("Failed to load custom text:", error);
    throw new Error("Failed to load custom text");
  }
}

export async function loadCompletedMessage(id: string) {
  try {
    const [config] = await db
      .select({
        completedMessageText: treeConfigs.completedMessageText,
      })
      .from(treeConfigs)
      .where(eq(treeConfigs.studyId, id));

    return config?.completedMessageText || defaultCustomText.completedMessage;
  } catch (error) {
    console.error("Failed to load completed message:", error);
    throw new Error("Failed to load completed message");
  }
}

export async function loadCompletionMessage(id: string) {
  try {
    const [config] = await db
      .select({
        completionMessage: treeConfigs.completionMessage,
      })
      .from(treeConfigs)
      .where(eq(treeConfigs.studyId, id));

    return config?.completionMessage || defaultCompletionMessage;
  } catch (error) {
    console.error("Failed to load completion message:", error);
    throw new Error("Failed to load completion message");
  }
}

export async function loadTestConfig(id: string, preview: boolean = false, participantId?: string) {
  try {
    const [config] = await db
      .select({
        treeStructure: treeConfigs.parsedTree,
        requireConfidenceRating: treeConfigs.requireConfidenceRating,
        randomizeTasks: treeConfigs.randomizeTasks,
        allowNonLeafAnswers: treeConfigs.allowNonLeafAnswers,
        instructionsText: treeConfigs.instructionsText,
        startTestText: treeConfigs.startTestText,
        findItHereText: treeConfigs.findItHereText,
        selectAsAnswerText: treeConfigs.selectAsAnswerText,
        startTaskText: treeConfigs.startTaskText,
        confidenceQuestionText: treeConfigs.confidenceQuestionText,
        stronglyAgreeText: treeConfigs.stronglyAgreeText,
        stronglyDisagreeText: treeConfigs.stronglyDisagreeText,
        taskProgressText: treeConfigs.taskProgressText,
        skipTaskText: treeConfigs.skipTaskText,
        submitContinueText: treeConfigs.submitContinueText,
        completedMessageText: treeConfigs.completedMessageText,
        nextButtonText: treeConfigs.nextButtonText,
        confidenceDescriptionText: treeConfigs.confidenceDescriptionText,
        status: studies.status,
      })
      .from(treeConfigs)
      .innerJoin(studies, eq(studies.id, treeConfigs.studyId))
      .where(eq(treeConfigs.studyId, id));

    if (!config) throw new Error("Test configuration not found");
    // Preview works for any status; live sessions only while the study is running
    if (!preview && config.status !== "active") throw new ForbiddenError();

    const tasks = await db
      .select({
        id: treeTasks.id,
        description: treeTasks.description,
        expectedAnswer: treeTasks.expectedAnswer,
      })
      .from(treeTasks)
      .where(eq(treeTasks.studyId, id))
      .orderBy(treeTasks.taskIndex);

    // check if participantId is already in the database
    let existingParticipantId;
    if (participantId) {
      const result = await db
        .select({ id: participants.id })
        .from(participants)
        .where(and(eq(participants.id, participantId), eq(participants.studyId, id)));
      if (result.length > 0) {
        existingParticipantId = result[0].id;
      }
    }
    if (!preview && !existingParticipantId) {
      const [participant] = await db
        .insert(participants)
        .values({
          id: nanoid(),
          studyId: id,
          sessionId: nanoid(),
          startedAt: new Date(),
        })
        .returning({ id: participants.id });
      participantId = participant.id;
    }

    return {
      tree: JSON.parse(config.treeStructure),
      tasks: tasks.map((task) => ({
        id: task.id,
        description: task.description,
        link: task.expectedAnswer,
      })),
      requireConfidenceRating: config.requireConfidenceRating,
      randomizeTasks: config.randomizeTasks,
      allowNonLeafAnswers: config.allowNonLeafAnswers ?? false,
      preview,
      participantId,
      studyId: id,
      customText: {
        instructions: config.instructionsText || defaultCustomText.instructions,
        startTest: config.startTestText || defaultCustomText.startTest,
        findItHere: config.findItHereText || defaultCustomText.findItHere,
        selectAsAnswer: config.selectAsAnswerText || defaultCustomText.selectAsAnswer,
        startTask: ensureRequiredPlaceholders(
          config.startTaskText || defaultCustomText.startTask,
          "startTask"
        ),
        confidenceQuestion: config.confidenceQuestionText || defaultCustomText.confidenceQuestion,
        stronglyAgree: config.stronglyAgreeText || defaultCustomText.stronglyAgree,
        stronglyDisagree: config.stronglyDisagreeText || defaultCustomText.stronglyDisagree,
        taskProgress: ensureRequiredPlaceholders(
          config.taskProgressText || defaultCustomText.taskProgress,
          "taskProgress"
        ),
        skipTask: config.skipTaskText || defaultCustomText.skipTask,
        submitContinue: config.submitContinueText || defaultCustomText.submitContinue,
        completedMessage: config.completedMessageText || defaultCustomText.completedMessage,
        nextButton: config.nextButtonText || defaultCustomText.nextButton,
        confidenceDescription:
          config.confidenceDescriptionText || defaultCustomText.confidenceDescription,
      },
    };
  } catch (error) {
    console.error("Failed to load test configuration:", error);
    throw new Error("Failed to load test configuration");
  }
}

const idSchema = z.string().min(1).max(64);

// No outcome fields: the server scores answers, and drops any the browser still sends
const taskResultSchema = z
  .object({
    completionTimeSeconds: z.number().finite().nonnegative(),
    confidenceRating: z.number().int().min(1).max(7).optional(),
    pathTaken: z.string().max(10_000),
    selectedLink: z.string().min(1).max(10_000).nullish(),
    skipped: z.boolean(),
  })
  .refine((result) => result.skipped || !!result.selectedLink, {
    message: "selectedLink is required unless the task was skipped",
  });

export async function storeTreeTaskResult(
  participantId: string,
  taskId: string,
  result: z.input<typeof taskResultSchema>
) {
  const parsedIds = z.tuple([idSchema, idSchema]).safeParse([participantId, taskId]);
  const parsedResult = taskResultSchema.safeParse(result);
  if (!parsedIds.success || !parsedResult.success) throw new Error("Invalid task result");
  const input = parsedResult.data;

  try {
    // The task must belong to the participant's study, and that study must be running
    const [target] = await db
      .select({ expectedAnswer: treeTasks.expectedAnswer, status: studies.status })
      .from(participants)
      .innerJoin(studies, eq(studies.id, participants.studyId))
      .innerJoin(
        treeTasks,
        and(eq(treeTasks.studyId, participants.studyId), eq(treeTasks.id, taskId))
      )
      .where(eq(participants.id, participantId));
    if (!target || target.status !== "active") throw new ForbiddenError();

    const selectedLink = input.skipped ? null : (input.selectedLink ?? null);
    const outcome = scoreSubmission(target.expectedAnswer, {
      pathTaken: input.pathTaken,
      selectedLink,
    });

    await db.insert(treeTaskResults).values({
      id: nanoid(),
      participantId,
      taskId,
      successful: outcome.successful,
      directPathTaken: outcome.directPathTaken,
      completionTimeSeconds: input.completionTimeSeconds,
      confidenceRating: input.confidenceRating,
      pathTaken: input.pathTaken,
      selectedLink,
      skipped: input.skipped,
    });

    return { success: true };
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to store tree task result:", error);
    throw new Error("Failed to store tree task result");
  }
}

export async function updateParticipantCompletion(
  participantId: string,
  activeTime: number | null
) {
  const parsedId = idSchema.safeParse(participantId);
  if (!parsedId.success) throw new Error("Invalid participant");
  // A corrupt saved time shouldn't block completion; store it as unknown instead
  const durationSeconds = z
    .number()
    .finite()
    .nonnegative()
    .nullable()
    .catch(null)
    .parse(activeTime);

  try {
    // Only the first completion counts, and only while the study is running
    const result = await db
      .update(participants)
      .set({
        completedAt: new Date(),
        durationSeconds,
      })
      .where(
        and(
          eq(participants.id, participantId),
          isNull(participants.completedAt),
          inArray(
            participants.studyId,
            db.select({ id: studies.id }).from(studies).where(eq(studies.status, "active"))
          )
        )
      );
    if (result.rowsAffected === 0) throw new ForbiddenError();

    await reportFirstResponse(participantId);

    return { success: true };
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    console.error("Failed to update participant completion time:", error);
    throw new Error("Failed to update participant completion time");
  }
}

/**
 * Tells PostHog when a study gets its first completed response, under the owner's id.
 * Runs after the completion is saved; a failure here never fails the completion.
 */
async function reportFirstResponse(participantId: string) {
  try {
    const [study] = await db
      .select({
        id: studies.id,
        type: studies.type,
        ownerId: studies.userId,
        creemCustomerId: users.creemCustomerId,
      })
      .from(participants)
      .innerJoin(studies, eq(studies.id, participants.studyId))
      .innerJoin(users, eq(users.id, studies.userId))
      .where(eq(participants.id, participantId));
    if (!study) return;

    // The study's earliest completion is the first response. Only one call can be the
    // earliest, even when two participants finish together and both saves land first.
    const [first] = await db
      .select({ id: participants.id })
      .from(participants)
      .where(and(eq(participants.studyId, study.id), isNotNull(participants.completedAt)))
      .orderBy(participants.completedAt, participants.id)
      .limit(1);
    if (first?.id !== participantId) return;

    await captureServerEvent(study.ownerId, "first_response_received", {
      study_id: study.id,
      study_type: study.type,
      plan: planFor(study.creemCustomerId),
    });
  } catch (error) {
    console.warn("Failed to report first response:", error);
  }
}

export async function getStudyDetails(studyId: string): Promise<{ title: string; status: string }> {
  await requireStudyAccess(studyId);

  try {
    const study = await db
      .select({
        title: studies.title,
        status: studies.status,
      })
      .from(studies)
      .where(eq(studies.id, studyId))
      .get();

    return {
      title: study?.title || "Study Results",
      status: study?.status || "draft",
    };
  } catch (error) {
    console.error("Failed to get study details:", error);
    return {
      title: "Study Results",
      status: "draft",
    };
  }
}

export async function checkStudyCompletion(id: string): Promise<boolean> {
  try {
    const [config] = await db
      .select({
        status: studies.status,
      })
      .from(studies)
      .where(eq(studies.id, id));

    return config?.status === "completed";
  } catch (error) {
    console.error("Failed to load welcome message:", error);
    throw new Error("Failed to load welcome message");
  }
}

export async function getExistingStudies(currentStudyId: string) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  try {
    const studiesList = await db
      .select({
        id: studies.id,
        title: studies.title,
        taskCount: sql<number>`count(${treeTasks.id})`.mapWith(Number),
        updatedAt: studies.updatedAt,
      })
      .from(studies)
      .leftJoin(treeTasks, eq(treeTasks.studyId, studies.id))
      .where(
        and(
          eq(studies.userId, user.id),
          eq(studies.type, "tree_test"),
          ne(studies.id, currentStudyId)
        )
      )
      .groupBy(studies.id, studies.title, studies.updatedAt)
      .having(sql`count(${treeTasks.id}) > 0`)
      .orderBy(desc(studies.updatedAt));

    return studiesList;
  } catch (error) {
    console.error("Failed to get existing studies:", error);
    throw new Error("Failed to get existing studies");
  }
}

export async function getStudyTasks(studyId: string) {
  await requireStudyAccess(studyId, "owner");

  try {
    const tasks = await db
      .select({
        description: treeTasks.description,
        answer: treeTasks.expectedAnswer,
      })
      .from(treeTasks)
      .where(eq(treeTasks.studyId, studyId))
      .orderBy(treeTasks.taskIndex);

    return tasks;
  } catch (error) {
    console.error("Failed to get study tasks:", error);
    throw new Error("Failed to get study tasks");
  }
}

export async function recalculateStudyResults(studyId: string) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }

  try {
    // Ownership + config fetched in a single query to avoid an extra Turso read.
    // This conflates "not owner" with "no treeConfig row", but treeConfigs is
    // always created atomically with the study in createStudy(), so the latter
    // case cannot occur in practice. Will be revisited in a future overhaul.
    const [configRow] = await db
      .select({ parsedTree: treeConfigs.parsedTree })
      .from(treeConfigs)
      .innerJoin(studies, eq(studies.id, treeConfigs.studyId))
      .where(and(eq(treeConfigs.studyId, studyId), eq(studies.userId, user.id)));
    if (configRow === undefined) throw new ForbiddenError();
    if (!configRow.parsedTree) throw new Error("No tree config found");

    const parsedTree = JSON.parse(configRow.parsedTree) as TreeNode[];
    // Precompute once: the tree is identical across every result in the study,
    // so walking + sorting per row (as the previous implementation did) was
    // pure waste. The sort carries the determinism tie-breaker that the
    // ambiguous fallback below relies on.
    const sortedLinks = sortValidLinks(collectValidLinks(parsedTree));

    const tasks = await db.select().from(treeTasks).where(eq(treeTasks.studyId, studyId));

    let updated = 0;

    for (const task of tasks) {
      const correctAnswers = parseAcceptedAnswers(task.expectedAnswer);

      const results = await db
        .select()
        .from(treeTaskResults)
        .where(eq(treeTaskResults.taskId, task.id));

      for (const result of results) {
        const successful = rescoreResult(result, correctAnswers, sortedLinks);

        if (successful !== null && result.successful !== successful) {
          await db
            .update(treeTaskResults)
            .set({ successful })
            .where(eq(treeTaskResults.id, result.id));
          updated++;
        }
      }
    }

    revalidatePath(`/treetest/setup/${studyId}`);
    revalidatePath(`/treetest/results/${studyId}`);
    return { success: true, updated };
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    if (error instanceof Error && error.message === "No tree config found") throw error;
    console.error("Failed to recalculate study results:", error);
    throw new Error("Failed to recalculate study results");
  }
}
