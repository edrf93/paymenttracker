import { Express, RequestHandler } from "express";
import session from "express-session";
import connectPg from "connect-pg-simple";
import { users, type User } from "@shared/models/auth";
import { db } from "./db";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";

declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}

export function setupAuth(app: Express) {
  if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET environment variable is required");
  }
  
  // Trust proxy for secure cookies behind Replit's reverse proxy
  app.set("trust proxy", 1);
  
  const sessionTtlSeconds = 7 * 24 * 60 * 60; // 1 week in seconds for pg store
  const sessionTtlMs = sessionTtlSeconds * 1000; // 1 week in ms for cookie
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: false,
    ttl: sessionTtlSeconds,
    tableName: "sessions",
  });

  const isProduction = !!(process.env.NODE_ENV === "production" || process.env.REPL_SLUG);
  
  app.use(
    session({
      secret: process.env.SESSION_SECRET!,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      proxy: true,
      cookie: {
        httpOnly: true,
        sameSite: "none" as const,
        secure: true,
        maxAge: sessionTtlMs,
      },
    })
  );

  app.post("/api/login", async (req, res) => {
    const { email, password } = req.body;

    console.log("[LOGIN] Attempt:", { email: email?.trim(), hasPassword: !!password });

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    try {
      const trimmedEmail = email.trim().toLowerCase();
      const [user] = await db.select().from(users).where(eq(users.email, trimmedEmail));

      console.log("[LOGIN] User found:", !!user, user?.email);

      if (!user) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      const isValidPassword = await bcrypt.compare(password, user.password);
      console.log("[LOGIN] Password valid:", isValidPassword);
      
      if (!isValidPassword) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      req.session.userId = user.id;
      
      const { password: _, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ message: "Login failed" });
    }
  });

  app.post("/api/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: "Logout failed" });
      }
      res.clearCookie("connect.sid");
      res.json({ message: "Logged out successfully" });
    });
  });

  app.get("/api/auth/user", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    try {
      const [user] = await db.select().from(users).where(eq(users.id, req.session.userId));
      if (!user) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const { password: _, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(401).json({ message: "Unauthorized" });
    }
  });

  app.post("/api/auth/change-password", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "Current password and new password are required" });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters" });
    }

    try {
      const [user] = await db.select().from(users).where(eq(users.id, req.session.userId));
      if (!user) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const isValidPassword = await bcrypt.compare(currentPassword, user.password);
      if (!isValidPassword) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }

      const hashedNewPassword = await bcrypt.hash(newPassword, 10);
      await db.update(users).set({ password: hashedNewPassword }).where(eq(users.id, req.session.userId));

      res.json({ message: "Password changed successfully" });
    } catch (error) {
      console.error("Password change error:", error);
      res.status(500).json({ message: "Failed to change password" });
    }
  });
}

export const isAuthenticated: RequestHandler = async (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.session.userId));
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    (req as any).user = user;
    next();
  } catch (error) {
    res.status(401).json({ message: "Unauthorized" });
  }
};

export const isAdmin: RequestHandler = async (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.session.userId));
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    if (!user.isAdmin) {
      return res.status(403).json({ message: "Admin access required" });
    }
    (req as any).user = user;
    next();
  } catch (error) {
    res.status(401).json({ message: "Unauthorized" });
  }
};

export async function createUser(email: string, password: string, firstName?: string, lastName?: string, isAdmin?: boolean): Promise<User> {
  const hashedPassword = await bcrypt.hash(password, 10);
  const [user] = await db
    .insert(users)
    .values({
      email,
      password: hashedPassword,
      firstName,
      lastName,
      isAdmin: isAdmin || false,
    })
    .returning();
  return user;
}

export async function getAllUsers(): Promise<Omit<User, 'password'>[]> {
  const allUsers = await db.select().from(users);
  return allUsers.map(({ password, ...rest }) => rest);
}

export async function updateUser(id: string, data: { email?: string; firstName?: string; lastName?: string; isAdmin?: boolean }): Promise<Omit<User, 'password'> | null> {
  const [updated] = await db
    .update(users)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();
  if (!updated) return null;
  const { password, ...rest } = updated;
  return rest;
}

export async function resetUserPassword(id: string, newPassword: string): Promise<boolean> {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user) return false;
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  await db.update(users).set({ password: hashedPassword, updatedAt: new Date() }).where(eq(users.id, id));
  return true;
}

export async function deleteUser(id: string): Promise<boolean> {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user) return false;
  await db.delete(users).where(eq(users.id, id));
  return true;
}
