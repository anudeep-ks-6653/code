import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const genderEnum = pgEnum("gender", ["M", "F", "U"]);
export const parentTypeEnum = pgEnum("parent_type", ["birth", "adoptive", "step"]);
export const roleEnum = pgEnum("role", ["admin", "viewer"]);

export const person = pgTable("person", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  gender: genderEnum("gender").notNull().default("U"),
  deceased: boolean("deceased").notNull().default(false),
  siblingOrder: integer("sibling_order").notNull().default(0),
  notes: text("notes"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  // Bumped on every edit so a second admin saving stale data is asked to reload.
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const parentChild = pgTable(
  "parent_child",
  {
    parentId: uuid("parent_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    childId: uuid("child_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    type: parentTypeEnum("type").notNull().default("birth"),
    notes: text("notes"),
  },
  (t) => [
    primaryKey({ columns: [t.parentId, t.childId] }),
    index("parent_child_child_idx").on(t.childId),
    check("parent_child_not_self", sql`${t.parentId} <> ${t.childId}`),
  ],
);

// Stored with person_a_id < person_b_id so each couple has exactly one row.
export const partnership = pgTable(
  "partnership",
  {
    personAId: uuid("person_a_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    personBId: uuid("person_b_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    notes: text("notes"),
  },
  (t) => [
    primaryKey({ columns: [t.personAId, t.personBId] }),
    index("partnership_b_idx").on(t.personBId),
    check("partnership_ordered", sql`${t.personAId} < ${t.personBId}`),
  ],
);

export const account = pgTable("account", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("viewer"),
  active: boolean("active").notNull().default(true),
  // Bumped on password reset or disable, which signs the account out everywhere.
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Person = typeof person.$inferSelect;
export type ParentChild = typeof parentChild.$inferSelect;
export type Partnership = typeof partnership.$inferSelect;
export type Account = typeof account.$inferSelect;
export type Gender = (typeof genderEnum.enumValues)[number];
export type ParentType = (typeof parentTypeEnum.enumValues)[number];
export type Role = (typeof roleEnum.enumValues)[number];
