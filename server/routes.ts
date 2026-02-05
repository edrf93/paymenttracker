import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth, isAuthenticated, isAdmin, createUser, getAllUsers, updateUser, resetUserPassword, deleteUser } from "./auth";
import { ObjectStorageService, ObjectNotFoundError, registerObjectStorageRoutes } from "./replit_integrations/object_storage";

const objectStorageService = new ObjectStorageService();

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  setupAuth(app);
  registerObjectStorageRoutes(app);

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

  // Invoice upload - request presigned URL for upload
  app.post(api.invoices.upload.path, isAuthenticated, async (req, res) => {
    try {
      const revenueId = Number(req.params.id);
      const { name, size, contentType, objectPath } = req.body;
      
      if (objectPath) {
        // Step 2: Confirm upload - save the objectPath to database
        await storage.updateRevenue(revenueId, {
          invoiceFileName: name,
          invoiceFilePath: objectPath,
          invoiceReceived: true
        });
        res.json({ fileName: name, filePath: objectPath });
      } else {
        // Step 1: Generate presigned URL and normalized object path
        const { uploadURL, objectPath: newObjectPath } = await objectStorageService.getObjectEntityUploadURLWithPath();
        res.json({
          uploadURL,
          objectPath: newObjectPath,
          metadata: { name, size, contentType }
        });
      }
    } catch (err) {
      console.error("Invoice upload error:", err);
      res.status(400).json({ message: "Upload failed" });
    }
  });

  // Invoice download
  app.get(api.invoices.download.path, isAuthenticated, async (req, res) => {
    const revenue = await storage.getRevenue(Number(req.params.id));
    if (!revenue || !revenue.invoiceFilePath) {
      return res.status(404).json({ message: "Invoice record not found in database" });
    }
    
    try {
      const objectFile = await objectStorageService.getObjectEntityFile(revenue.invoiceFilePath);
      res.setHeader('Content-Disposition', `attachment; filename="${revenue.invoiceFileName || 'invoice'}"`);
      await objectStorageService.downloadObject(objectFile, res);
    } catch (err) {
      console.error("Invoice download error:", err);
      if (err instanceof ObjectNotFoundError) {
        return res.status(404).json({ message: "Invoice file not found in storage" });
      }
      return res.status(500).json({ message: "Failed to download invoice" });
    }
  });

  // Invoice delete
  app.delete(api.invoices.delete.path, isAuthenticated, async (req, res) => {
    const revenue = await storage.getRevenue(Number(req.params.id));
    if (!revenue || !revenue.invoiceFilePath) {
      return res.status(404).json({ message: "Invoice not found" });
    }
    await storage.updateRevenue(Number(req.params.id), {
      invoiceFileName: null,
      invoiceFilePath: null,
      invoiceReceived: false
    });
    res.status(204).send();
  });

  // Client Agreement Upload - request presigned URL for upload
  app.post("/api/clients/:id/agreement", isAuthenticated, async (req, res) => {
    try {
      const clientId = Number(req.params.id);
      const { name, size, contentType, objectPath } = req.body;
      
      if (objectPath) {
        // Step 2: Confirm upload - save the objectPath to database
        await storage.updateClient(clientId, {
          agreementFileName: name,
          agreementFilePath: objectPath
        });
        res.json({ fileName: name, filePath: objectPath });
      } else {
        // Step 1: Generate presigned URL and normalized object path
        const { uploadURL, objectPath: newObjectPath } = await objectStorageService.getObjectEntityUploadURLWithPath();
        res.json({
          uploadURL,
          objectPath: newObjectPath,
          metadata: { name, size, contentType }
        });
      }
    } catch (err) {
      console.error("Agreement upload error:", err);
      res.status(400).json({ message: "Upload failed" });
    }
  });

  // Client Agreement Download
  app.get("/api/clients/:id/agreement/download", isAuthenticated, async (req, res) => {
    const client = await storage.getClient(Number(req.params.id));
    if (!client || !client.agreementFilePath) {
      return res.status(404).json({ message: "Agreement record not found in database" });
    }

    try {
      const objectFile = await objectStorageService.getObjectEntityFile(client.agreementFilePath);
      res.setHeader('Content-Disposition', `attachment; filename="${client.agreementFileName || 'agreement'}"`);
      await objectStorageService.downloadObject(objectFile, res);
    } catch (err) {
      console.error("Agreement download error:", err);
      if (err instanceof ObjectNotFoundError) {
        return res.status(404).json({ message: "Agreement file not found in storage" });
      }
      return res.status(500).json({ message: "Failed to download agreement" });
    }
  });

  // Client Agreement Delete
  app.delete("/api/clients/:id/agreement", isAuthenticated, async (req, res) => {
    const client = await storage.getClient(Number(req.params.id));
    if (!client || !client.agreementFilePath) {
      return res.status(404).json({ message: "Agreement not found" });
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
