import { pgTable, text, serial, integer, boolean, timestamp, decimal } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { relations } from "drizzle-orm";

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  companyName: text("company_name").notNull(),
  email: text("email"),
  bankDetails: text("bank_details"),
  minimumThreshold: decimal("minimum_threshold", { precision: 10, scale: 2 }).default("100.00").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const revenues = pgTable("revenues", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull(),
  month: text("month").notNull(), // Format: "YYYY-MM"
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  invoiceReceived: boolean("invoice_received").default(false).notNull(),
  isPaid: boolean("is_paid").default(false).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const clientsRelations = relations(clients, ({ many }) => ({
  revenues: many(revenues),
}));

export const revenuesRelations = relations(revenues, ({ one }) => ({
  client: one(clients, {
    fields: [revenues.clientId],
    references: [clients.id],
  }),
}));

export const insertClientSchema = createInsertSchema(clients).omit({ id: true, createdAt: true });
export const insertRevenueSchema = createInsertSchema(revenues).omit({ id: true, createdAt: true });

export type Client = typeof clients.$inferSelect;
export type InsertClient = z.infer<typeof insertClientSchema>;
export type Revenue = typeof revenues.$inferSelect;
export type InsertRevenue = z.infer<typeof insertRevenueSchema>;
