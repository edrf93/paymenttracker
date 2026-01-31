import { clients, revenues, type Client, type InsertClient, type Revenue, type InsertRevenue } from "@shared/schema";
import { db } from "./db";
import { eq, desc } from "drizzle-orm";

export interface IStorage {
  getClients(): Promise<Client[]>;
  getClient(id: number): Promise<Client | undefined>;
  createClient(client: InsertClient): Promise<Client>;
  updateClient(id: number, client: Partial<InsertClient>): Promise<Client>;
  
  getRevenues(clientId?: number): Promise<Revenue[]>;
  createRevenue(revenue: InsertRevenue): Promise<Revenue>;
  updateRevenue(id: number, revenue: Partial<InsertRevenue>): Promise<Revenue>;
  deleteRevenue(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getClients(): Promise<Client[]> {
    return await db.select().from(clients).orderBy(desc(clients.createdAt));
  }

  async getClient(id: number): Promise<Client | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    return client;
  }

  async createClient(insertClient: InsertClient): Promise<Client> {
    const [client] = await db.insert(clients).values(insertClient).returning();
    return client;
  }

  async updateClient(id: number, updates: Partial<InsertClient>): Promise<Client> {
    const [updated] = await db.update(clients).set(updates).where(eq(clients.id, id)).returning();
    return updated;
  }

  async getRevenues(clientId?: number): Promise<Revenue[]> {
    if (clientId) {
      return await db.select().from(revenues).where(eq(revenues.clientId, clientId)).orderBy(desc(revenues.month));
    }
    return await db.select().from(revenues).orderBy(desc(revenues.month));
  }

  async createRevenue(insertRevenue: InsertRevenue): Promise<Revenue> {
    const [revenue] = await db.insert(revenues).values(insertRevenue).returning();
    return revenue;
  }

  async updateRevenue(id: number, updates: Partial<InsertRevenue>): Promise<Revenue> {
    const [updated] = await db.update(revenues).set(updates).where(eq(revenues.id, id)).returning();
    return updated;
  }

  async deleteRevenue(id: number): Promise<void> {
    await db.delete(revenues).where(eq(revenues.id, id));
  }
}

export const storage = new DatabaseStorage();
