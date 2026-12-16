import { databaseOptions } from "../lib/database-options.mjs";
import pg from "pg";
const client = new pg.Client({ ...databaseOptions(process.env.DATABASE_URL), connectionTimeoutMillis: 8000 });
try {
  await client.connect();
  await client.query("SELECT 1 FROM telegram_users LIMIT 1");
  console.log("Database connection verified.");
} catch (err) {
  console.error("Database connection failed:", err.code ?? err.name, err.syscall ?? "");
  process.exitCode = 1;
} finally {
  await client.end();
}