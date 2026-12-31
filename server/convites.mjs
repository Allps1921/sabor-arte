import { createHash, randomBytes } from "node:crypto";

const schema = "sabor_arte";
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

export const inviteCode = /^[A-Za-z0-9_-]{22}$/;

// API administrativa do Supabase Auth. A chave secreta nunca sai do servidor.
export function authAdmin({ authUrl, secretKey, authFetch = globalThis.fetch }) {
  if (!/^sb_secret_[A-Za-z0-9_-]+$/.test(secretKey ?? "")) return null;
  async function call(method, path, body) {
    try {
      const response = await authFetch(new URL("/auth/v1/admin/" + path, authUrl), {
        method,
        headers: { apikey: secretKey, "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
        redirect: "manual",
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    } catch {
      return fail(503, "Autenticação indisponível.");
    }
  }
  return {
    // Devolve o identificador da conta, criando-a sem senha quando não existe.
    async ensureUser(email) {
      const created = await call("POST", "users", { email, email_confirm: true });
      if (created.status === 200 && created.body?.id) return created.body.id;
      if (created.status === 422) {
        const list = await call("GET", "users?per_page=1000");
        const found = list.body?.users?.find((user) => user.email?.toLowerCase() === email);
        if (found) return found.id;
      }
      return fail(503, "Autenticação indisponível.");
    },
    async setPassword(id, password) {
      const { status } = await call("PUT", "users/" + encodeURIComponent(id), { password, email_confirm: true });
      if (status === 422 || status === 400) fail(400, "Senha recusada. Use uma senha mais forte.");
      if (status !== 200) fail(503, "Autenticação indisponível.");
    },
  };
}

// Emite um link para quem já está cadastrado. Um link novo invalida o anterior;
// a senha atual só muda quando o link é usado.
async function issueLink(conn, person, origin) {
  const code = randomBytes(16).toString("base64url");
  await conn.query(`DELETE FROM ${schema}.convites WHERE pessoa_id = $1`, [person.id]);
  await conn.query(`INSERT INTO ${schema}.convites (token_hash, pessoa_id, expires_at)
    VALUES ($1, $2, now() + interval '72 hours')`, [digest(code), person.id]);
  // O código vai no fragmento, que o navegador não envia ao servidor nem aos logs.
  return { id: person.id, name: person.name, role: person.role, link: origin + "/#convite=" + code };
}

export async function renewInvite(conn, admin, id, origin) {
  if (!admin) fail(503, "Convites indisponíveis: configure SUPABASE_SECRET_KEY no servidor.");
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) fail(400, "Pessoa inválida.");
  const person = (await conn.query(`SELECT id, name, role FROM ${schema}.pessoas WHERE id = $1 AND active`, [id])).rows[0];
  if (!person) fail(404, "Pessoa não encontrada.");
  return issueLink(conn, person, origin);
}

// Cadastra a pessoa (se for nova) e emite um link. Um link novo invalida o anterior,
// o que também serve para quem esqueceu a senha.
export async function createInvite(conn, admin, input, origin) {
  if (!admin) fail(503, "Convites indisponíveis: configure SUPABASE_SECRET_KEY no servidor.");
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const role = input?.role;
  if (email.length > 254 || !/^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/.test(email)) fail(400, "Informe um e-mail válido.");
  if (!name || name.length > 120 || name.includes("\0")) fail(400, "Informe o nome.");
  if (!["manager", "tech"].includes(role)) fail(400, "Perfil inválido.");

  await conn.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["invite:" + email]);
  let person = (await conn.query(`SELECT id, name, role, active FROM ${schema}.pessoas WHERE email = $1`, [email])).rows[0];
  if (person && !person.active) fail(409, "Esta pessoa está desativada.");
  if (!person) {
    if (role === "tech") {
      const same = await conn.query(`SELECT 1 FROM ${schema}.pessoas WHERE name = $1 AND role = 'tech'`, [name]);
      if (same.rows.length) fail(409, "Já existe um técnico com esse nome.");
    }
    person = { id: await admin.ensureUser(email), name, role };
    await conn.query(`INSERT INTO ${schema}.pessoas (id, email, name, role) VALUES ($1, $2, $3, $4)`, [person.id, email, name, role]);
  }
  return issueLink(conn, person, origin);
}

export async function acceptInvite(conn, admin, code, password) {
  const unavailable = "Link inválido, usado ou expirado. Peça um novo à gestão.";
  if (!admin) fail(503, "Autenticação indisponível.");
  if (typeof code !== "string" || !inviteCode.test(code)) fail(404, unavailable);
  if (typeof password !== "string" || password.length < 10 || Buffer.byteLength(password) > 72 || password.includes("\0")) {
    fail(400, "Use uma senha de 10 a 72 caracteres.");
  }
  const hash = digest(code);
  await conn.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["accept:" + hash]);
  const { rows } = await conn.query(`SELECT p.id, p.email FROM ${schema}.convites c
    JOIN ${schema}.pessoas p ON p.id = c.pessoa_id
    WHERE c.token_hash = $1 AND c.expires_at > now() AND p.active`, [hash]);
  if (!rows[0]) fail(404, unavailable);
  await admin.setPassword(rows[0].id, password);
  await conn.query(`DELETE FROM ${schema}.convites WHERE token_hash = $1`, [hash]);
  await conn.query(`DELETE FROM ${schema}.sessoes WHERE pessoa_id = $1`, [rows[0].id]);
  return rows[0];
}

// Só técnicos ativos. A visita vincula o técnico pelo nome, então os dois mudam juntos.
export async function updateTechnician(conn, input) {
  const { id, action } = input ?? {};
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
    || !["rename", "deactivate"].includes(action)) fail(400, "Alteração inválida.");
  const person = (await conn.query(`SELECT name FROM ${schema}.pessoas
    WHERE id = $1 AND active AND role = 'tech' FOR UPDATE`, [id])).rows[0];
  if (!person) fail(404, "Técnico não encontrado.");
  if (action === "rename") {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 120 || name.includes("\0")) fail(400, "Informe o nome.");
    const same = await conn.query(`SELECT 1 FROM ${schema}.pessoas WHERE name = $1 AND role = 'tech' AND id <> $2`, [name, id]);
    if (same.rows.length) fail(409, "Já existe um técnico com esse nome.");
    await conn.query(`UPDATE ${schema}.pessoas SET name = $2 WHERE id = $1`, [id, name]);
    await conn.query(`UPDATE ${schema}.visitas SET data = jsonb_set(data, '{tech}', to_jsonb($2::text)), revision = revision + 1
      WHERE data->>'tech' = $1 AND data->>'tech' <> $2`, [person.name, name]);
    return { nameReserved: false };
  }
  // Sem visitas, o nome é liberado para um novo cadastro. Com visitas ele fica
  // reservado, para que outra pessoa não herde o histórico.
  const used = (await conn.query(`SELECT 1 FROM ${schema}.visitas WHERE data->>'tech' = $1 LIMIT 1`, [person.name])).rows.length > 0;
  const name = used ? person.name : `${person.name.slice(0, 90)} (desativado ${id.slice(0, 8)})`;
  await conn.query(`UPDATE ${schema}.pessoas SET active = false, name = $2 WHERE id = $1`, [id, name]);
  await conn.query(`DELETE FROM ${schema}.convites WHERE pessoa_id = $1`, [id]);
  await conn.query(`DELETE FROM ${schema}.sessoes WHERE pessoa_id = $1`, [id]);
  return { nameReserved: used };
}
