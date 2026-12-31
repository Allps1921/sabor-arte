import { AsyncLocalStorage } from "node:async_hooks";
import { createServer } from "node:http";
import { httpServerHandler } from "cloudflare:node";
import pg from "pg";
import { createApp, securityHeaders, verifyDatabaseRole } from "./app.mjs";

const dispatch = new AsyncLocalStorage();
const bridge = httpServerHandler(createServer((req, res) => dispatch.getStore()(req, res)));
const refusalBudget = { minute: 0, count: 0 };
const lightVisits = new Map();

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const secure = !/^http:\/\/127\.0\.0\.1:\d+$/.test(url.origin);
    const origin = new URL(env.APP_ORIGIN);
    if (origin.protocol === "https:" && url.protocol === "http:" && url.host === origin.host) {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    if (url.origin !== env.APP_ORIGIN) {
      return Response.json({ error: "Origem indisponível." }, {
        status: 403, headers: { ...securityHeaders(), "Cache-Control": "no-store" },
      });
    }
    if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }
    let pool;
    try {
      const getPool = () => {
        if (!env.HYPERDRIVE?.connectionString) throw new Error("Hyperdrive não configurado");
        pool ??= new pg.Pool({
          connectionString: env.HYPERDRIVE.connectionString,
          max: 1,
          query_timeout: 15000,
          connectionTimeoutMillis: 5000,
        });
        return pool;
      };
      let roleVerified;
      const app = createApp({
        db: { async connect() {
          const db = getPool();
          roleVerified ??= verifyDatabaseRole(db);
          await roleVerified;
          return db.connect();
        } },
        origin: env.APP_ORIGIN,
        secure,
        authUrl: env.SUPABASE_URL,
        authKey: env.SUPABASE_PUBLISHABLE_KEY,
        adminKey: env.SUPABASE_SECRET_KEY,
        authFetch: (url, options) => fetch(url, options),
        auditSecret: env.AUDIT_SECRET,
        clientAddress: () => request.headers.get("CF-Connecting-IP"),
        refusalBudget,
        lightVisits,
      });
      return await dispatch.run(app, () => bridge.fetch(request, env, ctx));
    } catch (error) {
      console.error("Falha no runtime do Worker", { code: error?.code });
      return Response.json({ error: "Serviço indisponível." }, {
        status: 503, headers: { ...securityHeaders(), "Cache-Control": "no-store" },
      });
    } finally {
      if (pool) ctx.waitUntil(pool.end());
    }
  },
};
