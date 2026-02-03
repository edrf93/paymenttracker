import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth, isAuthenticated, isAdmin, createUser, getAllUsers, updateUser, resetUserPassword, deleteUser } from "./auth";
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
  setupAuth(app);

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
      return res.status(404).json({ message: "Invoice record not found in database" });
    }
    
    // Normalize path to prevent relative path issues
    const fullPath = path.isAbsolute(revenue.invoiceFilePath) 
      ? revenue.invoiceFilePath 
      : path.join(process.cwd(), revenue.invoiceFilePath);

    if (!fs.existsSync(fullPath)) {
      console.error(`File not found on disk: ${fullPath}`);
      return res.status(404).json({ 
        message: `File not found on server storage. Path: ${revenue.invoiceFilePath}`,
        error: "ENOENT"
      });
    }

    res.download(fullPath, revenue.invoiceFileName || "invoice");
  });

  // Invoice delete
  app.delete(api.invoices.delete.path, isAuthenticated, async (req, res) => {
    const revenue = await storage.getRevenue(Number(req.params.id));
    if (!revenue || !revenue.invoiceFilePath) {
      return res.status(404).json({ message: "Invoice not found" });
    }
    // Delete the file from disk
    try {
      if (fs.existsSync(revenue.invoiceFilePath)) {
        fs.unlinkSync(revenue.invoiceFilePath);
      }
    } catch (err) {
      console.error("Failed to delete invoice file:", err);
    }
    // Update the revenue record
    await storage.updateRevenue(Number(req.params.id), {
      invoiceFileName: null,
      invoiceFilePath: null,
      invoiceReceived: false
    });
    res.status(204).send();
  });

  // Client Agreement Upload
  app.post("/api/clients/:id/agreement", isAuthenticated, upload.single('agreement'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      const clientId = Number(req.params.id);
      await storage.updateClient(clientId, {
        agreementFileName: req.file.originalname,
        agreementFilePath: req.file.path
      });
      res.json({ fileName: req.file.originalname, filePath: req.file.path });
    } catch (err) {
      res.status(400).json({ message: "Upload failed" });
    }
  });

  // Client Agreement Download
  app.get("/api/clients/:id/agreement/download", isAuthenticated, async (req, res) => {
    const client = await storage.getClient(Number(req.params.id));
    if (!client || !client.agreementFilePath) {
      return res.status(404).json({ message: "Agreement record not found in database" });
    }

    const fullPath = path.isAbsolute(client.agreementFilePath) 
      ? client.agreementFilePath 
      : path.join(process.cwd(), client.agreementFilePath);

    if (!fs.existsSync(fullPath)) {
      console.error(`Agreement file not found: ${fullPath}`);
      return res.status(404).json({ 
        message: `Agreement file not found on server. Path: ${client.agreementFilePath}` 
      });
    }

    res.download(fullPath, client.agreementFileName || "agreement");
  });

  // Client Agreement Delete
  app.delete("/api/clients/:id/agreement", isAuthenticated, async (req, res) => {
    const client = await storage.getClient(Number(req.params.id));
    if (!client || !client.agreementFilePath) {
      return res.status(404).json({ message: "Agreement not found" });
    }
    try {
      if (fs.existsSync(client.agreementFilePath)) {
        fs.unlinkSync(client.agreementFilePath);
      }
    } catch (err) {
      console.error("Failed to delete agreement file:", err);
    }
    await storage.updateClient(Number(req.params.id), {
      agreementFileName: null,
      agreementFilePath: null
    });
    res.status(204).send();
  });

  // User Management (Admin only)
  app.get("/api/admin/users", isAdmin, async (req, res) => {
    try {
      const users = await getAllUsers();
      res.json(users);
    } catch (error) {
      res.status(500).json({ message: "Failed to get users" });
    }
  });

  app.post("/api/admin/users", isAdmin, async (req, res) => {
    try {
      const { email, password, firstName, lastName } = req.body;
      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }
      if (typeof email !== 'string' || !email.includes('@')) {
        return res.status(400).json({ message: "Invalid email format" });
      }
      if (password.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }
      const user = await createUser(email, password, firstName, lastName, false);
      const { password: _, ...userWithoutPassword } = user;
      res.status(201).json(userWithoutPassword);
    } catch (error: any) {
      if (error.code === '23505') {
        return res.status(400).json({ message: "Email already exists" });
      }
      res.status(500).json({ message: "Failed to create user" });
    }
  });

  app.put("/api/admin/users/:id", isAdmin, async (req, res) => {
    try {
      const { email, firstName, lastName } = req.body;
      const userId = req.params.id as string;
      if (email && (typeof email !== 'string' || !email.includes('@'))) {
        return res.status(400).json({ message: "Invalid email format" });
      }
      const updated = await updateUser(userId, { email, firstName, lastName });
      if (!updated) {
        return res.status(404).json({ message: "User not found" });
      }
      res.json(updated);
    } catch (error: any) {
      if (error.code === '23505') {
        return res.status(400).json({ message: "Email already exists" });
      }
      res.status(500).json({ message: "Failed to update user" });
    }
  });

  app.post("/api/admin/users/:id/reset-password", isAdmin, async (req, res) => {
    try {
      const { newPassword } = req.body;
      if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }
      const userId = req.params.id as string;
      const success = await resetUserPassword(userId, newPassword);
      if (!success) {
        return res.status(404).json({ message: "User not found" });
      }
      res.json({ message: "Password reset successfully" });
    } catch (error) {
      res.status(500).json({ message: "Failed to reset password" });
    }
  });

  app.delete("/api/admin/users/:id", isAdmin, async (req, res) => {
    try {
      const currentUser = (req as any).user;
      const userId = req.params.id as string;
      if (currentUser.id === userId) {
        return res.status(400).json({ message: "Cannot delete your own account" });
      }
      const success = await deleteUser(userId);
      if (!success) {
        return res.status(404).json({ message: "User not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete user" });
    }
  });

  return httpServer;
}
