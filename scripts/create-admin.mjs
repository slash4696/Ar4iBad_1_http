import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import pg from "pg";

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
if (!stdin.isTTY || !stdout.isTTY || typeof stdin.setRawMode !== "function") {
  throw new Error("Run this command in an interactive terminal so the password can be entered privately.");
}

const pool = new Pool({ connectionString: databaseUrl });
const rl = createInterface({ input: stdin, output: stdout });
const bootstrapLockId = 1847693201;

function askHidden(question) {
  return new Promise((resolve, reject) => {
    stdout.write(question);
    let value = "";
    const onData = (chunk) => {
      const character = String(chunk);
      if (character === "\u0003") {
        stdin.setRawMode(false);
        stdin.off("data", onData);
        reject(new Error("Cancelled."));
      } else if (character === "\r" || character === "\n") {
        stdin.setRawMode(false);
        stdin.off("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (character === "\u007f" || character === "\b") {
        value = value.slice(0, -1);
      } else {
        value += character;
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
  });
}

try {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1::bigint)", [bootstrapLockId]);
    const existingAdmin = await client.query(`SELECT 1 FROM "user" WHERE role = 'admin' LIMIT 1`);
    if (existingAdmin.rowCount) throw new Error("Администратор уже существует; первичная настройка отключена.");

    const name = (await rl.question("Имя администратора: ")).trim();
    const email = (await rl.question("Email администратора: ")).trim().toLowerCase();
    const password = await askHidden("Пароль (минимум 10 символов, ввод скрыт): ");
    const confirmation = await askHidden("Повторите пароль: ");
    if (!name || name.length > 100) throw new Error("Введите имя длиной от 1 до 100 символов.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Введите корректный email.");
    if (password.length < 10) throw new Error("Пароль должен содержать минимум 10 символов.");
    if (password !== confirmation) throw new Error("Пароли не совпадают.");

  // This short-lived CLI is the only place where signup is enabled. Production auth keeps it disabled.
    const bootstrapAuth = betterAuth({
      baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
      secret: process.env.BETTER_AUTH_SECRET || "local-development-secret-change-this-before-deploying-0000000000",
      database: pool,
      emailAndPassword: { enabled: true, minPasswordLength: 10 },
      plugins: [admin({ defaultRole: "admin", adminRoles: ["admin"] })],
    });
    const result = await bootstrapAuth.api.signUpEmail({ body: { name, email, password } });
    if (result.error) throw new Error(result.error.message || "Не удалось создать администратора.");
    await client.query(`UPDATE "user" SET role = 'admin' WHERE email = $1`, [email]);
    const verifiedAdmin = await client.query(`SELECT 1 FROM "user" WHERE email = $1 AND role = 'admin' LIMIT 1`, [email]);
    if (!verifiedAdmin.rowCount) throw new Error("Аккаунт создан, но роль администратора не подтвердилась.");
    console.log(`Администратор ${email} создан. Публичная регистрация на сайте остаётся выключенной.`);
  } finally {
    await client.query("SELECT pg_advisory_unlock($1::bigint)", [bootstrapLockId]).catch(() => undefined);
    client.release();
  }
} finally {
  rl.close();
  await pool.end();
}
