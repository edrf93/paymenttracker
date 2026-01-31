import { createUser } from "../server/auth";
import { db } from "../server/db";
import { users } from "../shared/models/auth";
import { eq } from "drizzle-orm";

async function main() {
  const email = process.argv[2];
  const password = process.argv[3];
  const firstName = process.argv[4] || "";
  const lastName = process.argv[5] || "";

  if (!email || !password) {
    console.log("Usage: npx tsx scripts/create-user.ts <email> <password> [firstName] [lastName]");
    process.exit(1);
  }

  const existing = await db.select().from(users).where(eq(users.email, email));
  if (existing.length > 0) {
    console.log(`User with email ${email} already exists`);
    process.exit(1);
  }

  const user = await createUser(email, password, firstName, lastName);
  console.log(`Created user: ${user.email} (${user.firstName} ${user.lastName})`);
  process.exit(0);
}

main().catch(console.error);
