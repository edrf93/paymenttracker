import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // Clients
  app.get(api.clients.list.path, async (req, res) => {
    const clients = await storage.getClients();
    res.json(clients);
  });

  app.get(api.clients.get.path, async (req, res) => {
    const client = await storage.getClient(Number(req.params.id));
    if (!client) return res.status(404).json({ message: "Client not found" });
    res.json(client);
  });

  app.post(api.clients.create.path, async (req, res) => {
    try {
      const input = api.clients.create.input.parse(req.body);
      const client = await storage.createClient(input);
      res.status(201).json(client);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation failed", errors: err.errors });
      }
      throw err;
    }
  });

  app.put(api.clients.update.path, async (req, res) => {
    try {
      const input = api.clients.update.input.parse(req.body);
      const updated = await storage.updateClient(Number(req.params.id), input);
      res.json(updated);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation failed", errors: err.errors });
      }
      throw err;
    }
  });

  // Revenues
  app.get(api.revenues.list.path, async (req, res) => {
    const clientId = req.query.clientId ? Number(req.query.clientId) : undefined;
    const revenues = await storage.getRevenues(clientId);
    res.json(revenues);
  });

  app.post(api.revenues.create.path, async (req, res) => {
    try {
      const input = api.revenues.create.input.parse(req.body);
      const revenue = await storage.createRevenue(input);
      res.status(201).json(revenue);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation failed", errors: err.errors });
      }
      throw err;
    }
  });

  app.put(api.revenues.update.path, async (req, res) => {
    try {
      const input = api.revenues.update.input.parse(req.body);
      const updated = await storage.updateRevenue(Number(req.params.id), input);
      res.json(updated);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation failed", errors: err.errors });
      }
      throw err;
    }
  });

  app.delete(api.revenues.delete.path, async (req, res) => {
    await storage.deleteRevenue(Number(req.params.id));
    res.status(204).send();
  });

  // Helper for seeding (optional, but good for testing)
  // This route is not in api definition but useful for development
  app.post("/api/seed", async (req, res) => {
    const existing = await storage.getClients();
    if (existing.length === 0) {
      const c1 = await storage.createClient({
        companyName: "Acme Corp",
        email: "billing@acme.com",
        bankDetails: "IBAN: US123456789",
        minimumThreshold: "500.00",
        isActive: true
      });
      await storage.createRevenue({
        clientId: c1.id,
        month: "2023-10",
        amount: "200.00",
        invoiceReceived: true,
        isPaid: false
      });
      await storage.createRevenue({
        clientId: c1.id,
        month: "2023-11",
        amount: "150.00",
        invoiceReceived: true,
        isPaid: false
      });
      // Total 350 < 500 -> Accumulating

      const c2 = await storage.createClient({
        companyName: "Beta Ltd",
        email: "accounts@beta.com",
        bankDetails: "SWIFT: BETAUS33",
        minimumThreshold: "100.00",
        isActive: true
      });
      await storage.createRevenue({
        clientId: c2.id,
        month: "2023-11",
        amount: "120.00",
        invoiceReceived: true,
        isPaid: false
      });
      // 120 > 100 -> Payable
      res.json({ message: "Seeded" });
    } else {
      res.json({ message: "Already seeded" });
    }
  });

  return httpServer;
}
