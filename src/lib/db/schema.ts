import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const admins = pgTable(
  "admins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    role: text("role").notNull().default("admin"),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [check("admins_role_check", sql`${t.role} in ('owner','admin')`)],
);

export const elections = pgTable(
  "elections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    isActive: boolean("is_active").notNull().default(false),
    title: text("title").notNull(),
    tagline: text("tagline"),
    accentColor: text("accent_color").notNull().default("#7A1E48"),
    logoUrl: text("logo_url"),
    doneMessage: text("done_message").notNull().default("See you at the Award Night · 11 Dec"),
    accessMode: text("access_mode").notNull().default("code"),
    opensAt: ts("opens_at"),
    closesAt: ts("closes_at"),
    isPaused: boolean("is_paused").notNull().default(false),
    allowSkip: boolean("allow_skip").notNull().default(true),
    shuffleNominees: boolean("shuffle_nominees").notNull().default(true),
    showVoteCountsOnReveal: boolean("show_vote_counts_on_reveal").notNull().default(false),
    linkMaxBallotsPerIpPerHour: integer("link_max_ballots_per_ip_per_hour").notNull().default(0),
    codePrefix: text("code_prefix").notNull().default("LM"),
    /** Secret for the shareable no-save preview link (/vote?preview=<token>). Null = link turned off. */
    previewToken: text("preview_token").unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("elections_access_mode_check", sql`${t.accessMode} in ('code','link')`),
    check("elections_code_prefix_check", sql`${t.codePrefix} ~ '^[A-Z]{1,4}$'`),
    // Only one active election at a time.
    uniqueIndex("elections_one_active").on(t.isActive).where(sql`${t.isActive}`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    /** Stable key for seeding ("most-influential-male"). Null for categories made in the admin. */
    slug: text("slug"),
    title: text("title").notNull(), // full title, e.g. "Most Influential (Male)"
    description: text("description"),
    /** Pairs Male/Female categories of one award: "Most Influential". */
    awardGroup: text("award_group"),
    division: text("division"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    unique("categories_id_election_unique").on(t.id, t.electionId),
    unique("categories_election_slug_unique").on(t.electionId, t.slug),
    check("categories_division_check", sql`${t.division} in ('male','female')`),
    index("categories_election_idx").on(t.electionId, t.sortOrder),
  ],
);

export const nominees = pgTable(
  "nominees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    subtitle: text("subtitle"),
    photoUrl: text("photo_url"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    unique("nominees_id_category_unique").on(t.id, t.categoryId),
    index("nominees_category_idx").on(t.categoryId, t.sortOrder),
  ],
);

export const codeBatches = pgTable("code_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  electionId: uuid("election_id")
    .notNull()
    .references(() => elections.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  quantity: integer("quantity").notNull(),
  requestId: text("request_id").unique(),
  createdBy: uuid("created_by").references(() => admins.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// NO name, phone, email, or any other personal data. Ever.
export const voterCodes = pgTable(
  "voter_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => codeBatches.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    status: text("status").notNull().default("unused"),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    check("voter_codes_status_check", sql`${t.status} in ('unused','used','void')`),
    unique("voter_codes_election_code_unique").on(t.electionId, t.code),
    index("voter_codes_election_status_idx").on(t.electionId, t.status),
    index("voter_codes_batch_idx").on(t.batchId),
  ],
);

// NO reference to voter_codes. This is intentional: ballots are anonymous.
export const ballots = pgTable(
  "ballots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    deviceToken: text("device_token"), // link mode only
    submittedAt: ts("submitted_at").notNull().defaultNow(),
  },
  (t) => [
    unique("ballots_election_device_unique").on(t.electionId, t.deviceToken),
    index("ballots_election_submitted_idx").on(t.electionId, t.submittedAt),
  ],
);

export const votes = pgTable(
  "votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ballotId: uuid("ballot_id")
      .notNull()
      .references(() => ballots.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").notNull(),
    categoryId: uuid("category_id").notNull(),
    nomineeId: uuid("nominee_id").notNull(),
  },
  (t) => [
    unique("votes_ballot_category_unique").on(t.ballotId, t.categoryId),
    foreignKey({
      name: "votes_category_election_fk",
      columns: [t.categoryId, t.electionId],
      foreignColumns: [categories.id, categories.electionId],
    }),
    foreignKey({
      name: "votes_nominee_category_fk",
      columns: [t.nomineeId, t.categoryId],
      foreignColumns: [nominees.id, nominees.categoryId],
    }),
    index("votes_category_nominee_idx").on(t.categoryId, t.nomineeId),
  ],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: ts("window_start").notNull().defaultNow(),
});

export const tieResolutions = pgTable("tie_resolutions", {
  categoryId: uuid("category_id")
    .primaryKey()
    .references(() => categories.id, { onDelete: "cascade" }),
  winnerNomineeId: uuid("winner_nominee_id")
    .notNull()
    .references(() => nominees.id, { onDelete: "cascade" }),
  note: text("note").notNull(),
  resolvedBy: uuid("resolved_by").references(() => admins.id, { onDelete: "set null" }),
  resolvedAt: ts("resolved_at").notNull().defaultNow(),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminId: uuid("admin_id").references(() => admins.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt)],
);

// Used only by the zero-config "db" image storage provider.
export const images = pgTable("images", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});


export type Election = typeof elections.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Nominee = typeof nominees.$inferSelect;
export type Admin = typeof admins.$inferSelect;
