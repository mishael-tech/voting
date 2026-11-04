import { z } from "zod";

export const uuid = z.string().uuid();

export const sessionRequestSchema = z.object({
  code: z.string().max(40).optional(),
  deviceToken: z.string().uuid().optional(),
  preview: z.boolean().optional(),
  /** Token from a shareable preview link (/vote?preview=<token>). */
  previewToken: z.string().min(10).max(64).optional(),
});

export const pickSchema = z.object({ categoryId: uuid, nomineeId: uuid });

export const submitSchema = z.object({
  submissionId: uuid,
  picks: z
    .array(pickSchema)
    .min(1, "Pick at least one nominee.")
    .max(200)
    .refine((p) => new Set(p.map((x) => x.categoryId)).size === p.length, {
      message: "Duplicate category in ballot.",
    }),
});
export type SubmitInput = z.infer<typeof submitSchema>;

const trimmed = (max: number) => z.string().trim().min(1, "Required").max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const categorySchema = z.object({
  title: trimmed(80),
  description: optionalText(140),
  /** Male/Female pairing, e.g. "Most Influential". */
  awardGroup: optionalText(80),
  division: z
    .enum(["male", "female"])
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

export const nomineeSchema = z.object({
  name: trimmed(80),
  subtitle: optionalText(80),
});

export const bulkNomineesSchema = z
  .string()
  .transform((s) =>
    s
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().max(80)).min(1, "Paste at least one name.").max(100));

export const batchSchema = z.object({
  label: trimmed(60),
  quantity: z.coerce.number().int().min(1).max(2000),
  requestId: z.string().min(8).max(64),
});

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour like #7A1E48.");

export const brandingSchema = z.object({
  title: trimmed(80),
  tagline: optionalText(120),
  accentColor: hexColor,
  doneMessage: trimmed(120),
});

export const ballotOptionsSchema = z.object({
  allowSkip: z.boolean(),
  shuffleNominees: z.boolean(),
  showVoteCountsOnReveal: z.boolean(),
});

export const accessSchema = z
  .object({
    accessMode: z.enum(["code", "link"]),
    opensAt: z.date().nullable(),
    closesAt: z.date().nullable(),
    linkMaxBallotsPerIpPerHour: z.coerce.number().int().min(0).max(10000),
    codePrefix: z.string().regex(/^[A-Z]{1,4}$/, "1–4 capital letters"),
  })
  .refine((v) => !v.opensAt || !v.closesAt || v.opensAt < v.closesAt, {
    message: "Closing time must be after opening time.",
    path: ["closesAt"],
  });

export const passwordSchema = z.string().min(10, "Use at least 10 characters.").max(200);

export const newAdminSchema = z.object({
  name: trimmed(60),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema,
});

export const tieSchema = z.object({
  categoryId: uuid,
  winnerNomineeId: uuid,
  note: trimmed(300),
});
