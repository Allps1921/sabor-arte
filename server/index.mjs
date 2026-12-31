import express from "express";
import { fileURLToPath } from "node:url";
import { createApp, database, verifyDatabaseRole } from "./app.mjs";

const env = process.env;
const origin = env.APP_ORIGIN;
const secure = env.SABOR_LOCAL !== "1";
if (!secure && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin ?? "")) {
  throw new Error("SABOR_LOCAL requer APP_ORIGIN em 127.0.0.1");
}
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY ?? "")) {
  throw new Error("SUPABASE_PUBLISHABLE_KEY deve conter a chave publicável do projeto");
}
const db = database(env);
db.on("error", (error) => console.error("Falha na conexão PostgreSQL", { code: error.code }));
await verifyDatabaseRole(db);
await db.query("SELECT 1 FROM sabor_arte.pessoas LIMIT 1");

const app = createApp({
  db, origin, secure, authUrl: env.SUPABASE_URL,
  authKey: env.SUPABASE_PUBLISHABLE_KEY, adminKey: env.SUPABASE_SECRET_KEY, auditSecret: env.AUDIT_SECRET,
});
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
app.use(express.static(dist, { index: false, dotfiles: "deny" }));
app.get("/", (_req, res) => res.sendFile("index.html", { root: dist }));
app.listen(Number(env.PORT ?? 3000), "127.0.0.1");
