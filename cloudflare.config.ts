import { bindings, defineConfig } from "cf/config";

const hyperdriveId = process.env.SABOR_HYPERDRIVE_ID ?? "71d44b9140f441689eee5bd7462e6dbb";

export default defineConfig({
  accountId: "ca9a8575335bc3cd5f247ecb5d861e5f",
  worker: {
    name: "sabor-arte",
    entrypoint: "./server/worker.mjs",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat", "enable_nodejs_http_server_modules"],
    workersDev: true,
    previewUrls: false,
    env: {
      ASSETS: bindings.assets(),
      APP_ORIGIN: bindings.secret(),
      HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }),
      SUPABASE_URL: bindings.secret(),
      SUPABASE_PUBLISHABLE_KEY: bindings.secret(),
      SUPABASE_SECRET_KEY: bindings.secret(),
      AUDIT_SECRET: bindings.secret(),
    },
    assets: { runWorkerFirst: true },
    placement: { host: "aws-0-sa-east-1.pooler.supabase.com:5432" },
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true },
    },
  },
});
