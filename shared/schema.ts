import { pgTable, text, serial, integer, boolean, timestamp, decimal } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { relations } from "drizzle-orm";

export * from "./models/auth";

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  networkName: text("network_name"),
  companyName: text("company_name").notNull(),
  companyAddress: text("company_address"),
  taxNo: text("tax_no"),
  country: text("country"),
  networkStatus: text("network_status").default("active"),
  legalCompanyName: text("legal_company_name"),
  nameOnBankAccount: text("name_on_bank_account"),
  bankName: text("bank_name"),
  swiftCode: text("swift_code"),
  ibanAccountNo: text("iban_account_no"),
  contactEmail: text("contact_email"),
  currency: text("currency").default("USD"),
  paymentTermDays: integer("payment_term_days").default(30),
  minimumThreshold: decimal("minimum_threshold", { precision: 10, scale: 2 }).default("100.00").notNull(),
  agreementFileName: text("agreement_file_name"),
  agreementFilePath: text("agreement_file_path"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const revenues = pgTable("revenues", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull(),
  month: text("month").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  invoiceReceived: boolean("invoice_received").default(false).notNull(),
  invoiceFileName: text("invoice_file_name"),
  invoiceFilePath: text("invoice_file_path"),
  isPaid: boolean("is_paid").default(false).notNull(),
  paidDate: timestamp("paid_date"),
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
export const insertRevenueSchema = createInsertSchema(revenues).omit({ id: true, createdAt: true }).extend({
  paidDate: z.union([z.date(), z.string().transform(s => s ? new Date(s) : null), z.null()]).optional(),
});

export type Client = typeof clients.$inferSelect;
export type InsertClient = z.infer<typeof insertClientSchema>;
export type Revenue = typeof revenues.$inferSelect;
export type InsertRevenue = z.infer<typeof insertRevenueSchema>;
