import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth, registerAuthRoutes, isAuthenticated } from "./replit_integrations/auth";
import multer from "multer";
import path from "path";
import fs from "fs";

const uploadsDir = path.join(process.cwd(), "uploads", "invoices");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      cb(null, uniqueSuffix + '-' + file.originalname);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'));
    }
  }
});

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  await setupAuth(app);
  registerAuthRoutes(app);

  // Clients - Protected routes
  app.get(api.clients.list.path, isAuthenticated, async (req, res) => {
    const clients = await storage.getClients();
    res.json(clients);
  });

  app.get(api.clients.get.path, isAuthenticated, async (req, res) => {
    const client = await storage.getClient(Number(req.params.id));
    if (!client) return res.status(404).json({ message: "Client not found" });
    res.json(client);
  });

  app.post(api.clients.create.path, isAuthenticated, async (req, res) => {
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

  app.put(api.clients.update.path, isAuthenticated, async (req, res) => {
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

  app.delete(api.clients.delete.path, isAuthenticated, async (req, res) => {
    await storage.deleteClient(Number(req.params.id));
    res.status(204).send();
  });

  // Revenues
  app.get(api.revenues.list.path, isAuthenticated, async (req, res) => {
    const clientId = req.query.clientId ? Number(req.query.clientId) : undefined;
    const revenues = await storage.getRevenues(clientId);
    res.json(revenues);
  });

  app.post(api.revenues.create.path, isAuthenticated, async (req, res) => {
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

  app.put(api.revenues.update.path, isAuthenticated, async (req, res) => {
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

  app.delete(api.revenues.delete.path, isAuthenticated, async (req, res) => {
    await storage.deleteRevenue(Number(req.params.id));
    res.status(204).send();
  });

  // Invoice upload
  app.post(api.invoices.upload.path, isAuthenticated, upload.single('invoice'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      const revenueId = Number(req.params.id);
      await storage.updateRevenue(revenueId, {
        invoiceFileName: req.file.originalname,
        invoiceFilePath: req.file.path,
        invoiceReceived: true
      });
      res.json({ fileName: req.file.originalname, filePath: req.file.path });
    } catch (err) {
      res.status(400).json({ message: "Upload failed" });
    }
  });

  // Invoice download
  app.get(api.invoices.download.path, isAuthenticated, async (req, res) => {
    const revenue = await storage.getRevenue(Number(req.params.id));
    if (!revenue || !revenue.invoiceFilePath) {
      return res.status(404).json({ message: "Invoice not found" });
    }
    res.download(revenue.invoiceFilePath, revenue.invoiceFileName || "invoice");
  });

  return httpServer;
}
