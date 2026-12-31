import { z } from "zod";
import type {
  PetCounters,
  UsageDay,
  PetGithub,
  PetLevel,
  PetMerges,
  PetCelebration,
  PetQuota,
} from "#src/pet/types.ts";

const MAX_DAYS = 4000;
const MAX_SAMPLES = 2000;
const MAX_MODELS_PER_DAY = 32;
const MAX_TIME_MS = 1e14;

const dayStringSchema = z
  .string()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/);
const timeSchema = z.int().min(0).max(MAX_TIME_MS);
const countSchema = z.int().min(0);
const pctSchema = z.number().min(0).max(1000);

export const usageDaySchema = z.strictObject({
  day: dayStringSchema,
  tokens: countSchema,
  costUsd: z.number().min(0).max(1e7),
  cacheRead: countSchema.optional(),
  promptTokens: countSchema.optional(),
}) satisfies z.ZodType<UsageDay>;

/**
 * What one model used on one day: fresh input tokens (not read from the cache
 * and not written to it), output tokens, cache-read tokens, 5-minute and
 * 1-hour cache-write tokens, and messages. It has no cost, because a price
 * list changes and the tokens do not.
 */
const modelUsageSchema = z.tuple([
  countSchema,
  countSchema,
  countSchema,
  countSchema,
  countSchema,
  countSchema,
]);

export type ModelUsage = z.infer<typeof modelUsageSchema>;

/** A day's usage by price key: the model id, with `+long` after it for the tokens at the model's long-prompt rate. */
const dayModelsSchema = z.record(
  z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:@/+-]{0,99}$/),
  modelUsageSchema,
);

/** A day as a Mac's snapshot keeps it. Only the archive reads `models`: the page and the read API do not get it. */
export const snapshotDaySchema = usageDaySchema.extend({
  models: dayModelsSchema.optional(),
});

export type SnapshotDay = z.infer<typeof snapshotDaySchema>;

const uploadDaySchema = usageDaySchema.extend({
  models: dayModelsSchema
    .refine((models) => Object.keys(models).length <= MAX_MODELS_PER_DAY)
    .optional(),
});

const petLimitSchema = z.strictObject({
  pct: pctSchema,
  resetsAt: timeSchema.nullable(),
});

const petQuotaSchema = z.strictObject({
  at: timeSchema.nullable(),
  fiveHour: petLimitSchema.nullable(),
  sevenDay: petLimitSchema.nullable(),
  samples: z
    .array(
      z.strictObject({
        at: timeSchema,
        fiveHour: pctSchema.optional(),
        sevenDay: pctSchema.optional(),
      }),
    )
    .max(MAX_SAMPLES),
}) satisfies z.ZodType<PetQuota>;

const petGithubSchema = z.strictObject({
  fetchedAt: timeSchema,
  total: countSchema,
  start: dayStringSchema,
  levels: z
    .string()
    .regex(/^[0-4]*$/)
    .max(MAX_DAYS),
  counts: z.array(countSchema).max(MAX_DAYS).optional(),
}) satisfies z.ZodType<PetGithub>;

const petMergesSchema = z.strictObject({
  from: dayStringSchema,
  days: z
    .array(
      z.strictObject({
        day: dayStringSchema,
        prs: countSchema,
        additions: countSchema,
        deletions: countSchema,
      }),
    )
    .max(MAX_DAYS),
}) satisfies z.ZodType<PetMerges>;

const petCelebrationSchema = z.strictObject({
  number: countSchema,
  until: timeSchema,
}) satisfies z.ZodType<PetCelebration>;

const levelUpSchema = z.strictObject({
  level: z.int().min(0).max(1000),
  until: timeSchema,
});

const petLevelSchema = z.strictObject({
  highest: z.int().min(0).max(1000).nullable(),
  levelUp: levelUpSchema.nullable(),
}) satisfies z.ZodType<PetLevel>;

const petCountersSchema = z.strictObject({
  watered: countSchema,
  patted: countSchema,
}) satisfies z.ZodType<PetCounters>;

/**
 * The body of `POST /api/v1/u/[publicId]/upload`. Every object is strict, so a
 * field that the page does not show, such as a PR title or a repository name,
 * can never reach the store.
 */
export const uploadBodySchema = z.strictObject({
  v: z.literal(2),
  at: timeSchema,
  tzOffsetMin: z.int().min(-720).max(840),
  firstDay: dayStringSchema.nullable(),
  days: z.array(uploadDaySchema).max(MAX_DAYS),
  quota: petQuotaSchema.nullable(),
  github: petGithubSchema.nullable(),
  merges: petMergesSchema.nullable(),
  prCelebration: petCelebrationSchema.nullable(),
  level: petLevelSchema,
  macCare: petCountersSchema,
});

export type UploadBody = z.infer<typeof uploadBodySchema>;
