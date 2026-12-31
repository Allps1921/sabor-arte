import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import express from "express";
import pg from "pg";
import defaultChecklist from "../shared/checklist.json" with { type: "json" };
import { acceptInvite, authAdmin, createInvite, renewInvite, updateTechnician } from "./convites.mjs";
import { fotosDe, fotoReferencia, restaurarFotos } from "./fotos.mjs";
import { pesquisaVencida, validarChecklist, validarVisita } from "./regras.mjs";

const schema = "sabor_arte";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const validSession = `s.token_hash = $1 AND p.id = s.pessoa_id AND p.active
  AND s.expires_at > now() AND s.last_seen_at > now() - interval '30 minutes'`;

function parseUrl(value, error) {
  try {
    return new URL(value);
  } catch {
    throw new Error(error);
  }
}

export function database(env) {
  const url = parseUrl(env.DATABASE_URL, "DATABASE_URL inválida");
  if (!/^sabor_app(?:\.[a-z0-9]+)?$/.test(url.username) || url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL deve usar o papel sabor_app");
  }
  if (url.search) throw new Error("Configure TLS com DATABASE_CA_FILE, sem parâmetros na URL");
  return new pg.Pool({
    connectionString: url.href,
    ssl: env.DATABASE_CA_FILE
      ? { ca: readFileSync(env.DATABASE_CA_FILE, "utf8"), rejectUnauthorized: true }
      : { rejectUnauthorized: true },
    max: 8,
    query_timeout: 15000,
    statement_timeout: 12000,
    connectionTimeoutMillis: 5000,
  });
}

export async function verifyDatabaseRole(db) {
  const { rows } = await db.query(`
    SELECT 1 FROM pg_catalog.pg_roles r
    WHERE r.rolname = 'sabor_app' AND current_user = r.rolname AND session_user = r.rolname
      AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)
      AND NOT pg_catalog.has_schema_privilege(r.oid, 'sabor_arte', 'CREATE')
      AND 8 = (
        SELECT count(*) FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'sabor_arte'
          AND c.relname IN ('pessoas', 'sessoes', 'visitas', 'checklist', 'catalogo', 'idempotencia', 'auditoria', 'convites')
          AND pg_catalog.row_security_active(c.oid)
      )`);
  if (!rows.length) throw new Error("A conexão deve usar sabor_app sem privilégios administrativos e com RLS ativo");
}

export function securityHeaders(secure = true) {
  return {
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(self), geolocation=(self), microphone=()",
      "Cross-Origin-Opener-Policy": "same-origin",
      ...(secure ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
  };
}

export function createApp({ db, origin, authUrl, authKey, adminKey, auditSecret, authFetch = globalThis.fetch, cepFetch = fetch, secure = true, now = () => new Date(), clientAddress = (req) => req.socket.remoteAddress, refusalBudget = { minute: 0, count: 0 }, lightVisits = new Map() }) {
  if (parseUrl(origin, "APP_ORIGIN inválida").origin !== origin || (secure && !origin.startsWith("https://"))) throw new Error("APP_ORIGIN inválida");
  const authOrigin = parseUrl(authUrl, "Configuração de autenticação inválida");
  if (authOrigin.protocol !== "https:" || !authKey || typeof auditSecret !== "string" || auditSecret.length < 32) {
    throw new Error("Configuração de autenticação inválida");
  }
  const admin = authAdmin({ authUrl: authOrigin, secretKey: adminKey, authFetch });
  const app = express();
  app.disable("x-powered-by");
  const cookie = secure ? "__Host-sabor-sessao" : "sabor-sessao";
  const cookieOptions = { httpOnly: true, secure, sameSite: "lax", path: "/" };

  async function transaction(run) {
    const conn = await db.connect();
    let connectionError;
    try {
      await conn.query("BEGIN");
      const result = await run(conn);
      await conn.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await conn.query("ROLLBACK");
      } catch (rollbackError) {
        connectionError = rollbackError;
      }
      throw error;
    } finally {
      conn.release(connectionError);
    }
  }

  function audit(conn, event, person = null, target = null) {
    return conn.query(`INSERT INTO ${schema}.auditoria (pessoa_id, evento, alvo) VALUES ($1, $2, $3)`, [person, event, target]);
  }

  const lock = (conn, key) => conn.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key]);
  const hashIdentity = (value) => createHmac("sha256", auditSecret).update(value).digest("hex");
  const sourceIdentity = (req) => hashIdentity("origem:" + (clientAddress(req) ?? "unknown"));

  async function auditRefusal(req, event, person = null) {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== refusalBudget.minute) {
      refusalBudget.minute = minute;
      refusalBudget.count = 0;
    }
    if (refusalBudget.count >= 60) return;
    refusalBudget.count++;
    try {
      await transaction((conn) => audit(conn, event, person, sourceIdentity(req)));
    } catch (error) {
      console.error("Falha ao registrar recusa na API", { code: error.code });
    }
  }

  function token(req) {
    const value = req.headers.cookie?.split(/;\s*/).find((item) => item.startsWith(cookie + "="))?.slice(cookie.length + 1);
    return /^[A-Za-z0-9_-]{43}$/.test(value ?? "") ? digest(value) : null;
  }

  async function session(conn, req, touch = true) {
    const hash = token(req);
    if (!hash) fail(401, "Entre novamente para continuar.");
    const result = await conn.query(touch ? `
      UPDATE ${schema}.sessoes s SET last_seen_at = now()
      FROM ${schema}.pessoas p
      WHERE ${validSession}
      RETURNING p.id, p.email, p.name, p.role` : `
      SELECT p.id, p.email, p.name, p.role FROM ${schema}.sessoes s JOIN ${schema}.pessoas p ON p.id = s.pessoa_id
      WHERE ${validSession}`, [hash]);
    if (!result.rows[0]) fail(401, "Entre novamente para continuar.");
    return result.rows[0];
  }

  // O cliente atual pede referências no lugar das fotos e busca as imagens por visita.
  // Sem o cabeçalho, uma tela antiga ainda aberta continua recebendo o formato completo.
  const lightPhotos = (req) => req.get("x-sabor-fotos") === "referencia";

  // Trocar as fotos por referência custa a leitura delas no banco. O resultado fica em memória
  // por versão da linha (revisão e transação), então só as visitas alteradas são relidas.
  async function visitsWithReferences(conn, person) {
    const { rows } = await conn.query(`SELECT id, revision || ':' || xmin AS version FROM ${schema}.visitas
      WHERE $1 = 'manager' OR data->>'tech' = $2 ORDER BY id`, [person.role, person.name]);
    const found = new Map();
    const missing = [];
    for (const { id, version } of rows) {
      const cached = lightVisits.get(String(id));
      if (cached?.version === version) found.set(String(id), cached);
      else missing.push(id);
    }
    if (lightVisits.size > 5000) lightVisits.clear();
    for (let start = 0; start < missing.length; start += 100) {
      const fresh = await conn.query(`SELECT id, revision, revision || ':' || xmin AS version, ${fotoReferencia}
        FROM ${schema}.visitas WHERE id = ANY($1::bigint[])`, [missing.slice(start, start + 100)]);
      for (const row of fresh.rows) {
        lightVisits.set(String(row.id), row);
        found.set(String(row.id), row);
      }
    }
    return { rows: rows.map(({ id }) => found.get(String(id)))
      .filter((row) => row && (person.role === "manager" || row.data.tech === person.name))
      .map(({ data, revision }) => ({ data, revision })) };
  }

  async function snapshot(conn, person, light) {
    const visits = light ? await visitsWithReferences(conn, person) : await conn.query(`SELECT data, revision FROM ${schema}.visitas
      WHERE $1 = 'manager' OR data->>'tech' = $2 ORDER BY id`, [person.role, person.name]);
    const checklist = await conn.query(`SELECT data, revision FROM ${schema}.checklist WHERE id`);
    const people = person.role === "manager"
      ? (await conn.query(`SELECT id, name FROM ${schema}.pessoas WHERE active AND role = 'tech' ORDER BY name`)).rows
      : [{ id: person.id, name: person.name }];
    const catalog = person.role === "manager"
      ? (await conn.query(`SELECT tipo, data, revision FROM ${schema}.catalogo`)).rows
      : [];
    // O técnico recebe das lojas das próprias visitas apenas o ponto do CEP, para conferir as fotos.
    if (person.role === "tech") {
      const codes = new Set(visits.rows.map((row) => row.data.code));
      const clients = await conn.query(`SELECT data, revision FROM ${schema}.catalogo WHERE tipo = 'clientes'`);
      catalog.push(...clients.rows.map(({ data, revision }) => ({ tipo: "clientes", revision,
        data: data.filter((item) => codes.has(item.code)).map(({ code, geo }) => ({ code, geo })) })));
    }
    return { person, people, visits: visits.rows.map((row) => {
      const data = { ...row.data };
      if (data.checkedIn && !data.checklistSnapshot) data.checklistSnapshot = defaultChecklist;
      if (person.role === "tech") delete data.survey;
      return { ...row, data };
    }), checklist: checklist.rows[0] ?? null,
      catalog: Object.fromEntries(catalog.map(({ tipo, data, revision }) => [tipo, { data, revision }])) };
  }

  app.use((req, res, next) => {
    res.set(securityHeaders(secure));
    next();
  });

  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST" && (req.get("origin") !== origin || req.get("sec-fetch-site") === "cross-site")) {
      fail(403, "Origem recusada.");
    }
    next();
  });
  const smallBody = express.json({ limit: "16kb", strict: true });
  const operationBody = express.json({ limit: "12mb", strict: true });
  function watchSession(_req, res, next) {
    res.locals.watchSession = true;
    next();
  }
  async function authenticateBeforeBody(req, _res, next) {
    if (!token(req)) fail(401, "Entre novamente para continuar.");
    await transaction((conn) => session(conn, req, false));
    next();
  }

  app.post("/api/login", smallBody, async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || typeof password !== "string" || password.length < 1 || password.length > 1024) {
      fail(400, "Informe e-mail e senha válidos.");
    }
    if (email.includes("\0") || password.includes("\0")) fail(400, "Informe e-mail e senha válidos.");
    const identity = hashIdentity(email);
    const source = hashIdentity(clientAddress(req) ?? "unknown");
    // A tentativa é registrada antes da senha ser conferida, para valer também em paralelo.
    // O acesso correto registra a compensação, então só as falhas consomem o limite.
    const accepted = (target) => hashIdentity("aceito:" + target);
    const allowed = await transaction(async (conn) => {
      await lock(conn, "login-source:" + source);
      await lock(conn, "login-email:" + identity);
      for (const [target, max] of [[identity, 5], [source, 30]]) {
        const count = await conn.query(`SELECT count(*) FILTER (WHERE alvo = $1) - count(*) FILTER (WHERE alvo = $2) AS count
          FROM ${schema}.auditoria WHERE evento = 'login_tentativa' AND alvo IN ($1, $2)
            AND created_at > now() - interval '15 minutes'`, [target, accepted(target)]);
        if (Number(count.rows[0].count) >= max) return false;
      }
      await audit(conn, "login_tentativa", null, identity);
      await audit(conn, "login_tentativa", null, source);
      return true;
    });
    if (!allowed) {
      await auditRefusal(req, "login_bloqueado");
      fail(429, "Muitas tentativas. Tente novamente em alguns minutos.");
    }
    let result;
    let user;
    try {
      result = await authFetch(new URL("/auth/v1/token?grant_type=password", authOrigin), {
        method: "POST",
        headers: { apikey: authKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(8000),
        redirect: "manual",
      });
      if (result.ok) user = (await result.json()).user;
    } catch {
      fail(503, "Autenticação indisponível.");
    }
    if (result.status === 429) {
      await auditRefusal(req, "login_bloqueado");
      fail(429, "Muitas tentativas. Tente novamente em alguns minutos.");
    }
    // 401 e 403 aqui indicam chave do projeto recusada, não senha errada.
    if ([401, 403].includes(result.status) || (result.status >= 300 && result.status < 400) || result.status >= 500) {
      fail(503, "Autenticação indisponível.");
    }
    const nonce = randomBytes(32).toString("base64url");
    const person = await transaction(async (conn) => {
      const { rows } = typeof user?.id === "string" && uuid.test(user.id) && user.email_confirmed_at
        && typeof user.email === "string" && user.email.toLowerCase() === email
        ? await conn.query(`SELECT id, email, name, role FROM ${schema}.pessoas WHERE id = $1 AND email = $2 AND active`, [user.id, email])
        : { rows: [] };
      if (!rows[0]) {
        await audit(conn, "login_recusado", null, identity);
        return null;
      }
      const previous = token(req);
      if (previous) await conn.query(`DELETE FROM ${schema}.sessoes WHERE token_hash = $1`, [previous]);
      await conn.query(`INSERT INTO ${schema}.sessoes (token_hash, pessoa_id, expires_at, last_seen_at)
        VALUES ($1, $2, now() + interval '8 hours', now())`, [digest(nonce), rows[0].id]);
      for (const target of [identity, source]) await audit(conn, "login_tentativa", null, accepted(target));
      await audit(conn, "login_sucesso", rows[0].id);
      return rows[0];
    });
    if (!person) fail(401, "E-mail ou senha inválidos.");
    res.cookie(cookie, nonce, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 }).json({ person });
  });

  app.post("/api/logout", smallBody, async (req, res) => {
    await transaction(async (conn) => {
      const hash = token(req);
      if (!hash) return;
      const { rows } = await conn.query(`DELETE FROM ${schema}.sessoes WHERE token_hash = $1 RETURNING pessoa_id`, [hash]);
      if (rows[0]) await audit(conn, "logout", rows[0].pessoa_id);
    });
    res.clearCookie(cookie, cookieOptions).status(204).end();
  });

  app.get("/api/operacao", watchSession, async (req, res) => {
    if (!token(req)) fail(401, "Entre novamente para continuar.");
    // A consulta automática do painel não renova a sessão: sem uso, ela expira como antes.
    const touch = req.get("x-sabor-fundo") !== "1";
    res.json(await transaction(async (conn) => snapshot(conn, await session(conn, req, touch), lightPhotos(req))));
  });

  app.get("/api/fotos/:id", watchSession, async (req, res) => {
    if (!token(req)) fail(401, "Entre novamente para continuar.");
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) fail(400, "Visita inválida.");
    res.json(await transaction(async (conn) => {
      const person = await session(conn, req);
      const { rows } = await conn.query(`SELECT data FROM ${schema}.visitas
        WHERE id = $1 AND ($2 = 'manager' OR data->>'tech' = $3)`, [id, person.role, person.name]);
      if (!rows[0]) fail(404, "Visita não encontrada.");
      return { fotos: Object.fromEntries(fotosDe(rows[0].data)) };
    }));
  });

  async function save(conn, table, id, expected, data, key = "id") {
    const row = (await conn.query(`SELECT data, revision FROM ${schema}.${table} WHERE ${key} = $1 FOR UPDATE`, [id])).rows[0];
    if (!Number.isSafeInteger(expected) || expected < 0) fail(400, "Revisão inválida.");
    if ((row?.revision ?? 0) !== expected) fail(409, "O registro mudou. Atualize antes de editar novamente.");
    data = await data(row?.data);
    if (row) {
      await conn.query(`UPDATE ${schema}.${table} SET data = $2, revision = revision + 1 WHERE ${key} = $1`, [id, JSON.stringify(data)]);
    } else {
      await conn.query(`INSERT INTO ${schema}.${table} (${key}, data, revision) VALUES ($1, $2, 1)`, [id, JSON.stringify(data)]);
    }
    return data;
  }

  function catalogData(kind, records, previous = []) {
    if (!Array.isArray(records) || records.length > 2000) fail(400, "Cadastro inválido.");
    const text = (value, size = 300) => typeof value === "string" && value.trim() && value.length <= size;
    const unique = new Set();
    const before = new Map(kind === "clientes" ? previous.map((record) => [record.id, record]) : []);
    const result = records.map((record) => {
      if (kind === "produtos") {
        if (!Array.isArray(record) || record.length !== 3 || !text(record[0], 160)
          || !text(record[1], 80) || typeof record[2] !== "string" || record[2].length > 2000) fail(400, "Ficha inválida.");
        const key = record[0].trim().toLowerCase();
        if (unique.has(key)) fail(409, "Já existe uma ficha com esse nome.");
        unique.add(key);
        return record;
      }
      if (!record || !Number.isSafeInteger(record.id) || record.id < 1
        || !text(record.name, 160) || !text(record.code, 80) || !text(record.cnpj, 40)
        || !text(record.address) || !["Ativo", "Inativo", "Em negociação"].includes(record.contract)
        || typeof record.geo !== "string" || record.geo.length > 100
        || (record.cep !== undefined && !/^(\d{5}-\d{3})?$/.test(record.cep))) fail(400, "Cliente inválido.");
      if (unique.has(record.id)) fail(409, "Cliente duplicado.");
      unique.add(record.id);
      const { id, name, code, cnpj, address, contract, geo, cep = "" } = record;
      const old = before.get(id);
      // As visitas apontam para o código. CNPJ antigo fora do formato é preservado até ser corrigido.
      if (old && old.code !== code) fail(409, "O código do cliente não pode mudar.");
      if (old?.cnpj !== cnpj && !/^[0-9A-Z]{12}\d{2}$/.test(cnpj.toUpperCase().replace(/[.\/\-\s]/g, ""))) fail(400, "Informe um CNPJ com 14 posições.");
      return { id, name, code, cnpj, address, contract, status: contract, geo, cep, freezers: 0, loss: [] };
    });
    if (previous.some((record) => !unique.has(kind === "produtos" ? record[0].trim().toLowerCase() : record.id))) {
      fail(409, "O histórico precisa ser preservado.");
    }
    if (kind === "clientes" && ["code", "cnpj"].some((field) =>
      new Set(result.map((record) => record[field].replace(/[^a-z0-9]/gi, "").toLowerCase())).size !== result.length)) {
      fail(409, "Código ou CNPJ já cadastrado.");
    }
    return result;
  }

  app.post("/api/operacao", watchSession, authenticateBeforeBody, operationBody, async (req, res) => {
    const key = req.get("idempotency-key")?.toLowerCase();
    const { visits = [], checklist, catalog } = req.body ?? {};
    if (!uuid.test(key ?? "") || !Array.isArray(visits) || visits.length > 100 || (!visits.length && !checklist && !catalog)) fail(400, "Alteração inválida.");
    const ids = visits.map((entry) => entry?.data?.id);
    if (ids.some((id) => !Number.isSafeInteger(id) || id < 1) || new Set(ids).size !== ids.length) fail(400, "Visita inválida.");
    const hash = digest(JSON.stringify(req.body));
    res.json(await transaction(async (conn) => {
      const person = await session(conn, req);
      res.locals.personId = person.id;
      await lock(conn, "operation:" + person.id + ":" + key);
      const { rows } = await conn.query(`SELECT request_hash FROM ${schema}.idempotencia WHERE pessoa_id = $1 AND chave = $2`, [person.id, key]);
      if (rows[0]) {
        if (rows[0].request_hash !== hash) fail(409, "Chave de alteração já utilizada.");
        return snapshot(conn, person, lightPhotos(req));
      }
      if (checklist && person.role !== "manager") fail(403, "Somente a gestão pode editar o checklist.");
      if (catalog && (person.role !== "manager" || !["clientes", "produtos"].includes(catalog.kind))) {
        fail(403, "Somente a gestão pode editar o cadastro.");
      }
      const batch = new Map(visits.map((entry) => [entry.data.id, entry.data]));
      const references = new Set(ids);
      for (const { data } of visits) {
        const id = data.correction?.visitId ?? data.occurrence?.visitId;
        if (Number.isSafeInteger(id) && id > 0) references.add(id);
      }
      const before = new Map();
      for (const id of [...references].sort((a, b) => a - b)) {
        await lock(conn, "visit:" + id);
        const { rows } = await conn.query(`SELECT data FROM ${schema}.visitas WHERE id = $1`, [id]);
        if (rows[0]) before.set(id, rows[0].data);
      }
      for (const entry of visits) {
        const stored = before.get(entry.data.id);
        if (stored) entry.data = restaurarFotos(entry.data, fotosDe(stored));
        // A identidade do técnico vem da sessão. O nome enviado pode ser anterior a uma correção do cadastro.
        if (person.role === "tech" && (!stored || stored.tech === person.name)) entry.data = { ...entry.data, tech: person.name };
        batch.set(entry.data.id, entry.data);
      }
      const corrections = new Map();
      for (const [id, data] of batch) {
        if (!data.correction?.usedAt || before.get(id)?.correction?.usedAt) continue;
        const parentId = data.correction.visitId;
        if (corrections.has(parentId) || !batch.has(parentId) || !before.has(id)) fail(409, "Adendo sem correção válida.");
        corrections.set(parentId, before.get(id));
      }
      const currentChecklist = visits.length
        ? (await conn.query(`SELECT data FROM ${schema}.checklist WHERE id`)).rows[0]?.data ?? defaultChecklist
        : defaultChecklist;
      const savedVisits = new Map();
      const operationTime = now();
      for (const entry of [...visits].sort((a, b) => a.data.id - b.data.id)) {
        const id = entry.data.id;
        const proposed = entry.data;
        const previous = before.get(id);
        if (person.role === "tech" && (proposed.tech !== person.name
          || (previous ? previous.tech !== person.name : entry.revision > 0))) {
          fail(403, "Esta atividade está fora do seu escopo.");
        }
        const linkedId = proposed.correction?.visitId ?? proposed.occurrence?.visitId;
        const saved = await save(conn, "visitas", id, entry.revision, async (previous) => {
          const input = { ...proposed };
          delete input.checklistSnapshot;
          const { checklistSnapshot: pinnedChecklist, ...prior } = previous ?? {};
          const checklistForVisit = pinnedChecklist ?? (prior.checkedIn ? defaultChecklist : currentChecklist);
          if (person.role === "tech") {
            if (prior.survey) input.survey = prior.survey;
            else delete input.survey;
          }
          const activeTechnician = async (name) => (await conn.query(
            `SELECT 1 FROM ${schema}.pessoas WHERE name = $1 AND active AND role = 'tech'`, [name])).rows.length > 0;
          const reassigned = person.role === "manager" && previous && input.tech !== previous.tech;
          const data = validarVisita(input, previous ? prior : null, person, {
            checklist: checklistForVisit,
            linkedVisit: before.get(linkedId),
            approvedCorrection: corrections.get(id) ?? (entry.data.correction?.usedAt ? corrections.get(linkedId) : undefined),
            technicianInactive: Boolean(reassigned) && !(await activeTechnician(previous.tech)),
            now: operationTime,
          });
          if (person.role === "manager" && data.tech !== previous?.tech) {
            if (!(await activeTechnician(data.tech))) fail(400, "Selecione um técnico ativo.");
          }
          if (person.role === "manager" && !previous) {
            const clients = await conn.query(`SELECT data FROM ${schema}.catalogo WHERE tipo = 'clientes'`);
            if (!clients.rows[0]?.data.some((item) => item.code === data.code && item.name === data.client
              && item.address === data.city && item.contract !== "Inativo")) fail(400, "Selecione um cliente ativo.");
          }
          if (!previous && ["Pedido de edição", "Solicitação da loja"].includes(data.kind)) {
            const duplicates = await conn.query(`SELECT 1 FROM ${schema}.visitas
              WHERE data->>'kind' = $1 AND data #>> '{occurrence,visitId}' = $2
                AND (($1 = 'Solicitação da loja' AND data->>'tech' = $4) OR (
                  $1 = 'Pedido de edição' AND data #>> '{correction,moduleId}' = $3 AND nullif(data #>> '{correction,usedAt}', '') IS NULL
                )) LIMIT 1`, [data.kind, String(linkedId), String(data.correction?.moduleId), data.tech]);
            if (duplicates.rows.length) fail(409, "Já existe uma solicitação para esta atividade.");
          }
          if (pinnedChecklist || data.checkedIn) data.checklistSnapshot = checklistForVisit;
          if (data.survey && (!previous?.survey || (pesquisaVencida(previous.survey, operationTime)
            && data.survey.token !== previous.survey.token))) {
            if (person.role !== "manager") fail(403, "Somente a gestão pode emitir pesquisa.");
            data.survey = { token: randomBytes(32).toString("base64url"), createdAt: operationTime.toISOString() };
          } else if (previous?.survey) {
            data.survey = previous.survey;
          }
          return data;
        });
        savedVisits.set(id, saved);
        await audit(conn, "visita_salva", person.id, String(id));
        if (previous && saved.tech !== previous.tech) await audit(conn, "visita_reatribuida", person.id, String(id));
        if (saved.checkedIn && !previous?.checkedIn) await audit(conn, "visita_checkin", person.id, String(id));
        if (saved.report && !previous?.report) await audit(conn, "visita_enviada", person.id, String(id));
        if (saved.correction && saved.status === "done" && previous?.status === "analysis") {
          await audit(conn, "edicao_aprovada", person.id, String(id));
        }
      }
      for (const [visitId, approval] of corrections) {
        const addendum = savedVisits.get(visitId)?.addenda?.at(-1);
        const usedAt = savedVisits.get(approval.id)?.correction?.usedAt;
        if (addendum?.correctionId !== approval.id || addendum.at !== usedAt) fail(409, "Adendo sem correção válida.");
        await audit(conn, "adendo_registrado", person.id, String(visitId));
        await audit(conn, "edicao_consumida", person.id, String(approval.id));
      }
      if (checklist) {
        await lock(conn, "checklist");
        await save(conn, "checklist", true, checklist.revision, () => {
          validarChecklist(checklist.data);
          return checklist.data;
        });
        await audit(conn, "checklist_salvo", person.id);
      }
      if (catalog) {
        await lock(conn, "catalog:" + catalog.kind);
        await save(conn, "catalogo", catalog.kind, catalog.revision,
          (previous) => catalogData(catalog.kind, catalog.data, previous), "tipo");
        await audit(conn, "cadastro_atualizado", person.id, catalog.kind);
      }
      await conn.query(`INSERT INTO ${schema}.idempotencia (pessoa_id, chave, request_hash, resposta)
        VALUES ($1, $2, $3, '{"ok":true}')`, [person.id, key, hash]);
      return snapshot(conn, person, lightPhotos(req));
    }));
  });

  // Só o CEP da loja sai do servidor; a localização do técnico não é enviada a terceiros.
  app.get("/api/cep/:cep", async (req, res) => {
    await transaction(async (conn) => {
      const person = await session(conn, req);
      if (person.role !== "manager") fail(403, "Somente a gestão pode consultar CEP.");
    });
    if (!/^\d{8}$/.test(req.params.cep)) fail(400, "CEP inválido.");
    let geo = "", address = "";
    try {
      const reply = await cepFetch(`https://cep.awesomeapi.com.br/json/${req.params.cep}`, { signal: AbortSignal.timeout(5000) });
      const found = reply.ok ? await reply.json() : {};
      const { lat, lng } = found;
      const city = [found.city, found.state].filter((part) => typeof part === "string" && part).join(" - ");
      address = [found.address, found.district, city].filter((part) => typeof part === "string" && part).join(", ").slice(0, 250);
      if (Number.isFinite(Number(lat || NaN)) && Number.isFinite(Number(lng || NaN))) geo = `${Number(lat)}, ${Number(lng)}`;
    } catch (error) {
      console.error("Falha ao consultar CEP", { name: error.name });
    }
    res.json({ geo, address });
  });

  app.post("/api/convites", smallBody, async (req, res) => {
    res.json(await transaction(async (conn) => {
      const person = await session(conn, req);
      res.locals.personId = person.id;
      if (person.role !== "manager") fail(403, "Somente a gestão pode convidar pessoas.");
      const invite = req.body?.id === undefined
        ? await createInvite(conn, admin, req.body, origin)
        : await renewInvite(conn, admin, req.body.id, origin);
      await audit(conn, "convite_criado", person.id, invite.id);
      return invite;
    }));
  });

  app.post("/api/pessoas", smallBody, async (req, res) => {
    res.json(await transaction(async (conn) => {
      const person = await session(conn, req);
      res.locals.personId = person.id;
      if (person.role !== "manager") fail(403, "Somente a gestão pode alterar cadastros.");
      const result = await updateTechnician(conn, req.body);
      await audit(conn, req.body.action === "rename" ? "pessoa_renomeada" : "pessoa_desativada", person.id, req.body.id);
      return result;
    }));
  });

  app.post("/api/senha", smallBody, async (req, res) => {
    res.json(await transaction(async (conn) => {
      const { id, email } = await acceptInvite(conn, admin, req.body?.code, req.body?.password);
      await audit(conn, "senha_definida", id);
      return { email };
    }));
  });

  app.post("/api/pesquisa", smallBody, async (req, res) => {
    const { token: code, rating } = req.body ?? {};
    if (typeof code !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(code)) fail(404, "Pesquisa indisponível.");
    res.json(await transaction(async (conn) => {
      const { rows } = await conn.query(`SELECT id FROM ${schema}.visitas WHERE data #>> '{survey,token}' = $1`, [code]);
      if (!rows[0]) fail(404, "Pesquisa indisponível.");
      const id = rows[0].id;
      await lock(conn, "visit:" + id);
      const { rows: [row] } = await conn.query(`SELECT data FROM ${schema}.visitas WHERE id = $1 FOR UPDATE`, [id]);
      const survey = row?.data.survey;
      if (survey?.token !== code || pesquisaVencida(survey, now())) fail(404, "Pesquisa indisponível.");
      if (survey.stars) {
        if (rating && (rating.stars !== survey.stars || rating.feedback !== survey.feedback
          || !rating.answers || Object.keys(rating.answers).length !== 7
          || Object.entries(survey.answers).some(([key, answer]) => rating.answers[key] !== answer))) fail(409, "Pesquisa já respondida.");
        return { answered: true };
      }
      if (!rating) return { answered: false };
      const { stars, feedback, answers } = rating;
      if (typeof stars !== "number" || stars < 0.5 || stars > 5 || !Number.isInteger(stars * 2)
        || typeof feedback !== "string" || feedback.length > 2000 || !answers || typeof answers !== "object"
        || Array.isArray(answers) || Object.keys(answers).length !== 7
        || Object.entries(answers).some(([key, value]) => key.length > 250 || !["Sim", "Não"].includes(value))) fail(400, "Avaliação inválida.");
      await conn.query(`UPDATE ${schema}.visitas SET data = $2, revision = revision + 1 WHERE id = $1`,
        [id, JSON.stringify({ ...row.data, survey: { ...survey, stars, feedback, answers } })]);
      await audit(conn, "pesquisa_respondida", null, id);
      return { answered: true };
    }));
  });

  app.use("/api", (_req, res) => res.status(404).json({ error: "Operação indisponível." }));
  app.use(async (error, req, res, _next) => {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (res.locals.watchSession && status === 401) await auditRefusal(req, "sessao_invalida");
    if (res.locals.personId && status === 403) await auditRefusal(req, "acao_negada", res.locals.personId);
    if (status >= 500) console.error("Falha na API", { status, code: error.code });
    res.status(status).json({ error: status === 413 ? "Envio acima do limite."
      : status >= 500 ? "Serviço indisponível." : error.type ? "Requisição inválida." : error.message });
  });
  return app;
}
