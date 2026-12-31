import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { Duplex } from "node:stream";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createApp, database, verifyDatabaseRole } from "./app.mjs";
import { validarVisita } from "./regras.mjs";
import checklist from "../shared/checklist.json" with { type: "json" };

const migrations = new URL("../supabase/migrations/", import.meta.url);
const privileges = new URL("../supabase/tests/privilegios.sql", import.meta.url);
const origin = "https://operacao.example.test";
const manager = { id: randomUUID(), email: "gestor@example.test", name: "Gestor", role: "manager" };
const tech = { id: randomUUID(), email: "tecnico@example.test", name: "Técnico Um", role: "tech" };
const other = { id: randomUUID(), email: "outro@example.test", name: "Técnico Dois", role: "tech" };
const plainJpeg = "data:image/jpeg;base64,/9j/4P/Z";
function stamped(text) {
  const comment = Buffer.from(text, "latin1");
  return "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0, comment.length + 2]),
    comment, Buffer.from([0xff, 0xe0, 0xff, 0xd9])]).toString("base64");
}
const jpeg = stamped("sa-geo:-22.905600,-47.060800,20");

// Entrega bytes HTTP ao servidor Node sem abrir uma porta ou acessar a rede.
function request(server, method, path, headers, body = "") {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new Duplex({
      read() {},
      write(chunk, _encoding, callback) {
        chunks.push(chunk);
        callback();
      },
    });
    socket.remoteAddress = "127.0.0.1";
    socket.on("error", reject);
    socket.on("finish", () => {
      socket.destroy();
      const raw = Buffer.concat(chunks).toString();
      const boundary = raw.indexOf("\r\n\r\n");
      const [statusLine, ...lines] = raw.slice(0, boundary).split("\r\n");
      const responseHeaders = new Map(lines.map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
      }));
      resolve({
        status: Number(statusLine.split(" ")[1]),
        headers: responseHeaders,
        json: async () => JSON.parse(raw.slice(boundary + 4)),
      });
    });
    server.emit("connection", socket);
    const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`).join("");
    socket.push(`${method} ${path} HTTP/1.1\r\nHost: example.test\r\nConnection: close\r\n${lines}Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  });
}

test("PostgreSQL e API protegem a operação e preservam o relatório", async (t) => {
  const sql = new PGlite();
  t.after(() => sql.close());
  await sql.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  for (const file of (await readdir(migrations)).sort()) await sql.exec(await readFile(new URL(file, migrations), "utf8"));
  await sql.exec(await readFile(privileges, "utf8"));
  await assert.rejects(verifyDatabaseRole(sql), /sabor_app/);
  await sql.exec("SET SESSION AUTHORIZATION sabor_app");
  await verifyDatabaseRole(sql);
  await sql.exec("SET SESSION AUTHORIZATION postgres");
  await sql.exec("ALTER TABLE sabor_arte.visitas DISABLE ROW LEVEL SECURITY; SET SESSION AUTHORIZATION sabor_app");
  await assert.rejects(verifyDatabaseRole(sql), /RLS/);
  await sql.exec("SET SESSION AUTHORIZATION postgres; ALTER TABLE sabor_arte.visitas ENABLE ROW LEVEL SECURITY; CREATE ROLE sabor_sem_grant");
  for (const role of ["sabor_sem_grant", "anon", "authenticated", "service_role"]) {
    await sql.query("SELECT set_config('role', $1, false)", [role]);
    await assert.rejects(sql.query("SELECT data FROM sabor_arte.visitas"), { code: "42501" });
  }
  await sql.exec("RESET ROLE");
  for (const person of [manager, tech, other]) {
    await sql.query("INSERT INTO sabor_arte.pessoas (id,email,name,role) VALUES ($1,$2,$3,$4)", Object.values(person));
  }
  await sql.exec("SET ROLE sabor_app");
  let operationTime = "2026-12-03T02:59:59.000Z";
  let authCalls = 0;
  const accounts = new Map();
  let authEmailOverride;
  let authStatusOverride;
  let pendingConnection = Promise.resolve();
  const db = { connect: async () => {
    const previous = pendingConnection;
    let release;
    pendingConnection = new Promise((resolve) => { release = resolve; });
    await previous;
    return { query: sql.query.bind(sql), release };
  } };
  const app = createApp({
    db, now: () => new Date(operationTime),
    origin, authUrl: "https://auth.example.test", authKey: "fixture",
    auditSecret: randomUUID(), adminKey: "sb_secret_fixture",
    authFetch: async (url, init) => {
      if (url.pathname.startsWith("/auth/v1/admin/")) {
        assert.equal(init.headers.apikey, "sb_secret_fixture");
        const body = JSON.parse(init.body);
        if (init.method === "POST") {
          const id = randomUUID();
          accounts.set(id, { email: body.email });
          return Response.json({ id });
        }
        accounts.get(url.pathname.split("/").pop()).password = body.password;
        return Response.json({});
      }
      authCalls++;
      if (authStatusOverride) return Response.json({}, { status: authStatusOverride });
      const { email, password } = JSON.parse(init.body);
      const person = [manager, tech, other].find((record) => record.email === email);
      return person && password === "fixture-pass"
        ? Response.json({ user: { id: person.id, email: authEmailOverride ?? person.email, email_confirmed_at: new Date().toISOString() } })
        : Response.json({}, { status: 400 });
    },
  });
  const server = createServer(app);
  const route = (path, { cookie, data, raw, source = origin, key = randomUUID(), headers = {} } = {}) => {
    const post = data !== undefined || raw !== undefined;
    return request(server, post ? "POST" : "GET", "/api/" + path, {
      ...(cookie ? { cookie } : {}),
      ...(post ? { origin: source, "content-type": "application/json", "idempotency-key": key } : {}),
      ...headers,
    }, raw ?? (post ? JSON.stringify(data) : ""));
  };
  async function login(person) {
    const response = await route("login", { data: { email: person.email, password: "fixture-pass" } });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie");
    assert.match(cookie, /^__Host-sabor-sessao=/);
    assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
    return cookie.split(";")[0];
  }

  const noSession = await route("operacao");
  assert.equal(noSession.status, 401);
  assert.equal(noSession.headers.get("cache-control"), "no-store");
  assert.match(noSession.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal((await route("login", { source: "https://other.example.test", data: {} })).status, 403);
  authStatusOverride = 401;
  assert.equal((await route("login", { data: { email: tech.email, password: "fixture-pass" } })).status, 503);
  authStatusOverride = undefined;
  authEmailOverride = other.email;
  assert.equal((await route("login", { data: { email: tech.email, password: "fixture-pass" } })).status, 401);
  authEmailOverride = undefined;
  const managerCookie = await login(manager);
  const techCookie = await login(tech);
  const otherCookie = await login(other);
  const badJson = { raw: "{" };
  assert.equal((await route("operacao", badJson)).status, 401);
  assert.equal((await route("operacao", { ...badJson, cookie: techCookie })).status, 400);
  assert.equal((await route("operacao", { cookie: techCookie, data: {}, headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  const write = (cookie, data, key) => route("operacao", { cookie, data, key });
  const snapshot = async (cookie) => {
    const response = await route("operacao", { cookie });
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await route("operacao", { cookie: "__Host-sabor-sessao=" + "a".repeat(43) })).status, 401);

  const client = { id: 1, code: "CLI-001", name: "Padaria", cnpj: "00000000000100", address: "Rua Um", geo: "", contract: "Ativo" };
  const register = { catalog: { kind: "clientes", data: [client], revision: 0 } };
  assert.equal((await write(techCookie, register)).status, 403);
  assert.equal((await write(managerCookie, register)).status, 200);
  const initial = {
    id: 100, client: client.name, code: client.code, city: client.address, tech: tech.name,
    date: "02/12/2026", time: "09:30", kind: "Acompanhamento de rotina", status: "planned",
  };
  const create = { visits: [{ data: initial, revision: 0 }] };
  const key = randomUUID();
  assert.equal((await write(techCookie, create)).status, 403);
  const repeated = await Promise.all([write(managerCookie, create, key), write(managerCookie, create, key.toUpperCase())]);
  assert.deepEqual(repeated.map((response) => response.status), [200, 200]);
  assert.equal((await write(managerCookie, { visits: [{ data: { ...initial, time: "09:45" }, revision: 0 }] }, key)).status, 409);
  assert.deepEqual((await snapshot(otherCookie)).visits, []);
  for (const id of [initial.id, 999]) {
    const denied = await write(otherCookie, { visits: [{ data: { ...initial, id, tech: other.name }, revision: 73 }] });
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), { error: "Esta atividade está fora do seu escopo." });
  }

  async function update(cookie, change, id = initial.id) {
    const current = (await snapshot(cookie)).visits.find((record) => record.data.id === id);
    const response = await write(cookie, { visits: [{ revision: current.revision, data: { ...current.data, ...change } }] });
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload).slice(0, 200));
    return payload.visits.find((record) => record.data.id === id).data;
  }
  assert.equal((await write(otherCookie, { visits: [{ data: { ...initial, status: "progress", checkedIn: true }, revision: 1 }] })).status, 403);
  operationTime = "2026-12-03T03:00:00.000Z";
  assert.equal((await write(techCookie, { visits: [{ data: { ...initial, status: "progress", checkedIn: true }, revision: 1 }] })).status, 409);
  operationTime = "2026-12-03T02:59:59.000Z";
  const forgedChecklist = { ...checklist, 5: [["Pergunta nova", "Orientação nova"]] };
  const opened = await update(techCookie, { status: "progress", checkedIn: true, checklistSnapshot: forgedChecklist });
  assert.equal(opened.movements[0].at, operationTime);
  assert.deepEqual(opened.checklistSnapshot, checklist);
  await assert.rejects(sql.query(
    "UPDATE sabor_arte.visitas SET data = data - 'checklistSnapshot' WHERE id = $1", [initial.id],
  ), { code: "23514" });
  assert.equal((await write(techCookie, { checklist: { data: forgedChecklist, revision: 0 } })).status, 403);
  assert.equal((await write(managerCookie, { checklist: { data: forgedChecklist, revision: 0 } })).status, 200);
  assert.equal((await write(managerCookie, { visits: [{ data: { ...opened, status: "waiting", waitingReason: "Manutenção" }, revision: 1 }] })).status, 409);
  const waiting = await update(managerCookie, { status: "waiting", waitingReason: "Manutenção" });
  assert.equal(waiting.movements.at(-1).reason, "Manutenção");
  await update(managerCookie, { status: "progress", waitingReason: undefined });
  const report = {
    sentAt: "forged", temperature: "-18", coldNote: "", clean: "", stockIssue: "", lot: "LOTE-1",
    expiry: "2027-01-01", production: [], evidenceCount: 3, photos: [jpeg, jpeg, jpeg], feedback: "",
    checks: [],
    confirmation: { name: "Responsável", role: "Encarregado", punctual: "", stayed: "", satisfied: "" },
  };
  const draftFor = (ids) => ({
    ...report,
    checks: ids.filter((id) => [1, 2, 3, 5].includes(id))
      .flatMap((id) => checklist[id].map(([question]) => ({ question, answer: "Conforme" }))),
  });
  async function rejectPatch(change, status = 400) {
    const [current] = (await snapshot(techCookie)).visits;
    const response = await write(techCookie, { visits: [{ ...current, data: { ...current.data, ...change } }] });
    assert.equal(response.status, status);
    assert.deepEqual((await snapshot(techCookie)).visits[0], current);
  }
  await rejectPatch({ modules: [{ id: 1 }], draft: report });
  await rejectPatch({ modules: [{ id: 5 }, { id: 2 }], draft: draftFor([5, 2]) }, 409);
  await rejectPatch({ modules: [{ id: 5 }], draft: report });
  await rejectPatch({ modules: [{ id: 5 }], draft: draftFor([5, 2]) });
  const draft5 = draftFor([5]);
  await rejectPatch({ modules: [{ id: 5 }], draft: {
    ...draft5, checks: [{ question: "Pergunta nova", answer: "Conforme" }, ...draft5.checks.slice(1)],
  } });
  await rejectPatch({ modules: [{ id: 5 }], draft: {
    ...draft5, checks: [...draft5.checks, draft5.checks[0]],
  } });
  // A regra de localização vale no servidor, inclusive com maiúsculas no tipo e coordenada impossível.
  for (const photo of [plainJpeg, plainJpeg.replace("jpeg", "JPEG"), stamped("sa-geo:-122.905600,-47.060800,20")]) {
    await rejectPatch({ modules: [{ id: 5 }], draft: {
      ...draft5, checks: [{ ...draft5.checks[0], answer: "Desvio", note: "Observação", photo, photos: [photo] }, ...draft5.checks.slice(1)],
    } });
  }
  const deviation = { ...draft5.checks[0], answer: "Desvio" };
  for (const evidence of [{}, { note: "  ", photo: jpeg }, { note: "Observação", photo: "data:image/jpeg;base64,YWJjZA==" }]) {
    await rejectPatch({ modules: [{ id: 5 }], draft: {
      ...draft5, checks: [{ ...deviation, ...evidence }, ...draft5.checks.slice(1)],
    } });
  }
  const acceptedDeviation = { ...deviation, note: "Observação", photo: jpeg, photos: [jpeg] };
  const firstSave = await update(techCookie, { modules: [{ id: 5, savedAt: "forged" }], draft: {
    ...draft5, checks: [acceptedDeviation, ...draft5.checks.slice(1)],
  } });
  assert.equal(firstSave.modules[0].savedAt, operationTime);
  const firstTwo = [...firstSave.modules, { id: 2 }];
  await rejectPatch({ modules: firstTwo, draft: {
    ...draftFor([5, 2]), photos: [jpeg, "", jpeg], evidenceCount: 2,
  } });
  await rejectPatch({ modules: firstTwo, draft: { ...draftFor([5, 2]), expiry: "2027-02-30" } });
  const modules = [...firstSave.modules];
  for (const id of [2, 1, 3, 4, 6]) {
    modules.push({ id, savedAt: "forged" });
    if (id !== 6) {
      const draft = draftFor(modules.map((module) => module.id));
      if (id === 1) {
        await rejectPatch({ modules, draft: { ...draft, temperature: "" } });
        await rejectPatch({ modules, draft: { ...draft, photos: ["", jpeg, jpeg], evidenceCount: 2 } });
      }
      if (id === 4) await rejectPatch({ modules, draft: { ...draft, confirmation: { ...draft.confirmation, name: "" } } });
      const saved = await update(techCookie, { modules, draft });
      modules.splice(0, modules.length, ...saved.modules);
    }
  }
  await rejectPatch({ modules, draft: draftFor([5, 2, 1, 3]) });
  await rejectPatch({ status: "analysis", modules, report, draft: undefined });
  const finalReport = draftFor([5, 2, 1, 3]);
  await rejectPatch({ status: "analysis", modules, report: { ...finalReport, photos: [jpeg, jpeg, ""], evidenceCount: 2 }, draft: undefined });
  const submitted = await update(techCookie, { status: "analysis", modules, report: finalReport, draft: undefined });
  assert.notEqual(submitted.report.sentAt, "forged");
  const withSurvey = await update(managerCookie, { survey: { token: "client-placeholder" } });
  assert.match(withSurvey.survey.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await snapshot(techCookie)).visits[0].data.survey, undefined);
  assert.equal((await update(managerCookie, { status: "done" })).report.lot, "LOTE-1");
  const survey = { token: withSurvey.survey.token };
  assert.deepEqual(await (await route("pesquisa", { data: survey })).json(), { answered: false });
  const rating = { stars: 4.5, feedback: "Tudo certo", answers: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i, "Sim"])) };
  assert.equal((await route("pesquisa", { data: { ...survey, rating } })).status, 200);
  assert.equal((await route("pesquisa", { data: { ...survey, rating } })).status, 200);
  assert.equal((await route("pesquisa", { data: { ...survey, rating: { ...rating, stars: 1 } } })).status, 409);
  const correction = {
    ...initial, id: 101, kind: "Pedido de edição", status: "analysis", need: "Corrigir leitura transcrita",
    correction: { visitId: initial.id, moduleId: 1 },
    occurrence: { title: "Pedido de edição", source: "Técnico", reporter: tech.name, visitId: initial.id },
  };
  assert.equal((await write(techCookie, { visits: [{ data: correction, revision: 0 }] })).status, 200);
  assert.equal((await write(techCookie, { visits: [{ data: { ...correction, id: 102 }, revision: 0 }] })).status, 409);
  await update(managerCookie, { status: "done" }, correction.id);
  const records = (await snapshot(techCookie)).visits;
  const revision = records.find((record) => record.data.id === correction.id);
  const original = records.find((record) => record.data.id === initial.id);
  const consume = { ...revision, data: { ...revision.data, correction: { ...revision.data.correction, usedAt: "forged" } } };
  assert.equal((await write(techCookie, { visits: [consume] })).status, 409);
  const addendum = { ...original, data: { ...original.data, status: "analysis", report: { ...original.data.report, temperature: "-17" } } };
  assert.equal((await write(techCookie, { visits: [addendum] })).status, 403);
  const noChange = { ...addendum, data: { ...addendum.data, report: {
    ...original.data.report, sentAt: "forged", checks: [...original.data.report.checks].reverse(),
    photos: [...original.data.report.photos, ""],
  } } };
  assert.equal((await write(techCookie, { visits: [consume, noChange] })).status, 400);
  const invalidAddendum = { ...addendum, data: { ...addendum.data, report: { ...addendum.data.report, lot: "OUTRO" } } };
  assert.equal((await write(techCookie, { visits: [consume, invalidAddendum] })).status, 403);
  const correctionKey = randomUUID();
  assert.equal((await write(techCookie, { visits: [{ ...consume, revision: consume.revision - 1 }, addendum] }, correctionKey)).status, 409);
  assert.deepEqual((await snapshot(techCookie)).visits, records);
  assert.equal((await write(techCookie, { visits: [consume, addendum] }, correctionKey)).status, 200);
  assert.equal((await write(techCookie, { visits: [consume, addendum] }, correctionKey)).status, 200);
  assert.equal((await write(techCookie, { visits: [consume, addendum] })).status, 409);
  const afterAddendum = (await snapshot(techCookie)).visits;
  const revised = afterAddendum.find((record) => record.data.id === initial.id).data;
  assert.deepEqual(revised.report, original.data.report);
  assert.equal(revised.addenda.length, 1);
  assert.deepEqual(revised.addenda[0], {
    correctionId: correction.id, moduleId: 1, authorId: tech.id, at: operationTime, reason: correction.need,
    report: { ...original.data.report, temperature: "-17", sentAt: operationTime },
  });
  assert.equal(afterAddendum.find((record) => record.data.id === correction.id).data.correction.usedAt, operationTime);

  // Uma nova autorização compara a edição com o último adendo, inclusive para voltar ao valor original.
  const secondCorrection = { ...correction, id: 102 };
  assert.equal((await write(techCookie, { visits: [{ data: secondCorrection, revision: 0 }] })).status, 200);
  await update(managerCookie, { status: "done" }, secondCorrection.id);
  const latest = (await snapshot(techCookie)).visits;
  const secondRequest = latest.find(({ data }) => data.id === secondCorrection.id);
  const currentVisit = latest.find(({ data }) => data.id === initial.id);
  const secondConsume = { ...secondRequest, data: { ...secondRequest.data, correction: {
    ...secondRequest.data.correction, usedAt: "client",
  } } };
  const tamperedHistory = { ...currentVisit, data: { ...currentVisit.data, addenda: [] } };
  assert.equal((await write(techCookie, { visits: [secondConsume, tamperedHistory] })).status, 403);
  operationTime = "2026-12-03T03:00:00.000Z";
  assert.equal((await write(techCookie, { visits: [secondConsume, currentVisit] })).status, 200);
  const finalVisit = (await snapshot(techCookie)).visits.find(({ data }) => data.id === initial.id).data;
  assert.deepEqual(finalVisit.report, original.data.report);
  assert.deepEqual(finalVisit.addenda.map(({ report: value }) => value.temperature), ["-17", "-18"]);
  assert.equal(finalVisit.addenda[1].at, operationTime);

  const replacement = await route("login", { cookie: techCookie, data: { email: tech.email, password: "fixture-pass" } });
  const replacementCookie = replacement.headers.get("set-cookie").split(";")[0];
  assert.equal(replacement.status, 200);
  assert.equal((await route("operacao", { cookie: techCookie })).status, 401);
  assert.equal((await route("operacao", { cookie: replacementCookie })).status, 200);
  assert.equal((await route("logout", { cookie: replacementCookie, data: {} })).status, 204);
  assert.equal((await route("operacao", { cookie: replacementCookie })).status, 401);
  const invite = (cookie, data) => route("convites", { cookie, data });
  const newcomer = { email: "Nova@Example.test", name: "Técnica Nova", role: "tech" };
  const setPassword = (link, password) => route("senha", { data: { code: link.split("#convite=")[1], password } });
  assert.equal((await invite(undefined, newcomer)).status, 401);
  assert.equal((await invite(otherCookie, newcomer)).status, 403);
  assert.equal((await invite(managerCookie, { ...newcomer, role: "admin" })).status, 400);
  assert.equal((await invite(managerCookie, { ...newcomer, name: tech.name })).status, 409);
  const first = await (await invite(managerCookie, newcomer)).json();
  assert.match(first.link, /^https:\/\/operacao\.example\.test\/#convite=[A-Za-z0-9_-]{22}$/);
  const second = await (await invite(managerCookie, newcomer)).json();
  assert.equal(second.id, first.id);
  assert.equal(accounts.size, 1);
  assert.equal((await setPassword(first.link, "senha-comprida-1")).status, 404);
  assert.equal((await setPassword(second.link, "curta")).status, 400);
  assert.deepEqual(await (await setPassword(second.link, "senha-comprida-1")).json(), { email: "nova@example.test" });
  assert.equal(accounts.get(first.id).password, "senha-comprida-1");
  assert.equal((await setPassword(second.link, "senha-comprida-2")).status, 404);
  const expired = await (await invite(managerCookie, newcomer)).json();
  await sql.exec("RESET ROLE");
  await sql.exec("UPDATE sabor_arte.convites SET expires_at = now() - interval '1 second'");
  await sql.exec("SET ROLE sabor_app");
  assert.equal((await setPassword(expired.link, "senha-comprida-3")).status, 404);
  assert.equal((await invite(otherCookie, { id: first.id })).status, 403);
  assert.equal((await invite(managerCookie, { id: "x" })).status, 400);
  assert.equal((await invite(managerCookie, { id: randomUUID() })).status, 404);
  const renewed = await (await invite(managerCookie, { id: first.id })).json();
  assert.equal(renewed.role, "tech");
  assert.equal((await setPassword(renewed.link, "senha-comprida-4")).status, 200);
  const manage = (cookie, data) => route("pessoas", { cookie, data });
  const visitsOf = async (name) => (await sql.query("SELECT count(*)::int AS n FROM sabor_arte.visitas WHERE data->>'tech' = $1", [name])).rows[0].n;
  const owned = await visitsOf(tech.name);
  assert(owned > 0);
  assert.equal((await manage(otherCookie, { id: first.id, action: "deactivate" })).status, 403);
  assert.equal((await manage(managerCookie, { id: manager.id, action: "deactivate" })).status, 404);
  assert.equal((await manage(managerCookie, { id: tech.id, action: "rename", name: other.name })).status, 409);
  assert.equal((await manage(managerCookie, { id: tech.id, action: "rename", name: "Técnico Corrigido" })).status, 200);
  assert.equal(await visitsOf("Técnico Corrigido"), owned);
  assert.equal(await visitsOf(tech.name), 0);
  assert.equal((await manage(managerCookie, { id: tech.id, action: "rename", name: tech.name })).status, 200);
  const pending = await (await invite(managerCookie, { id: first.id })).json();
  assert.deepEqual(await (await manage(managerCookie, { id: first.id, action: "deactivate" })).json(), { nameReserved: false });
  assert.equal((await setPassword(pending.link, "senha-comprida-5")).status, 404);
  assert.equal((await invite(managerCookie, newcomer)).status, 409);
  assert.equal((await invite(managerCookie, { ...newcomer, email: "certa@example.test" })).status, 200);
  const idleCookie = await login(tech);
  const sessionHash = (value) => createHash("sha256").update(value.split("=")[1]).digest("hex");
  assert.equal((await route("logout", { cookie: techCookie, data: {} })).status, 204);
  await sql.exec("RESET ROLE");
  const { rows: storedSessions } = await sql.query("SELECT token_hash FROM sabor_arte.sessoes");
  assert(storedSessions.some(({ token_hash }) => token_hash === sessionHash(idleCookie)));
  assert(storedSessions.every(({ token_hash }) => /^[a-f0-9]{64}$/.test(token_hash)));
  await sql.query("UPDATE sabor_arte.sessoes SET last_seen_at = now() - interval '31 minutes' WHERE pessoa_id = $1", [tech.id]);
  await sql.query("UPDATE sabor_arte.sessoes SET expires_at = now() - interval '1 second' WHERE pessoa_id = $1", [manager.id]);
  await sql.exec("SET ROLE sabor_app");
  assert.equal((await route("operacao", { cookie: idleCookie })).status, 401);
  assert.equal((await route("operacao", { cookie: managerCookie })).status, 401);
  await sql.exec("RESET ROLE");
  await sql.query("UPDATE sabor_arte.pessoas SET active = false WHERE id = $1", [other.id]);
  await sql.exec("SET ROLE sabor_app");
  assert.equal((await route("operacao", { cookie: otherCookie })).status, 401);
  const callsBeforeFailures = authCalls;
  // O acesso correto anterior não consome o limite: só as cinco falhas contam.
  for (let count = 0; count < 5; count++) {
    assert.equal((await route("login", { data: { email: other.email, password: "erro" } })).status, 401);
  }
  assert.equal((await route("login", { data: { email: other.email, password: "erro" } })).status, 429);
  assert.equal(authCalls - callsBeforeFailures, 5);
  const runtimeLogs = await sql.query("SELECT DISTINCT evento FROM sabor_arte.auditoria");
  assert.deepEqual(runtimeLogs.rows, [{ evento: "login_tentativa" }]);
  await sql.exec("RESET ROLE");
  const logs = (await sql.query("SELECT evento, pessoa_id, alvo FROM sabor_arte.auditoria")).rows;
  for (const event of ["login_tentativa", "login_recusado", "login_bloqueado", "sessao_invalida", "acao_negada"]) {
    const matches = logs.filter(({ evento }) => evento === event);
    assert(matches.length > 0, event);
    assert(matches.every(({ alvo }) => /^[a-f0-9]{64}$/.test(alvo)), event);
  }
  for (const [event, target, total] of [
    ["visita_checkin", initial.id, 1], ["visita_enviada", initial.id, 1], ["adendo_registrado", initial.id, 2],
    ["edicao_consumida", correction.id, 1], ["edicao_consumida", secondCorrection.id, 1],
  ]) {
    assert.equal(logs.filter(({ evento, pessoa_id, alvo }) =>
      evento === event && pessoa_id === tech.id && alvo === String(target)).length, total, event);
  }
});

test("Fotos por referência, reatribuição, cadastro e prazos seguem as regras no servidor", async (t) => {
  const sql = new PGlite();
  t.after(() => sql.close());
  await sql.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  for (const file of (await readdir(migrations)).sort()) await sql.exec(await readFile(new URL(file, migrations), "utf8"));
  for (const person of [manager, tech, other]) {
    await sql.query("INSERT INTO sabor_arte.pessoas (id,email,name,role) VALUES ($1,$2,$3,$4)", Object.values(person));
  }
  await sql.exec("SET ROLE sabor_app");
  let clock = "2026-12-02T15:00:00.000Z";
  let pending = Promise.resolve();
  const server = createServer(createApp({
    db: { connect: async () => {
      const previous = pending;
      let release;
      pending = new Promise((resolve) => { release = resolve; });
      await previous;
      return { query: sql.query.bind(sql), release };
    } },
    now: () => new Date(clock), origin, authUrl: "https://auth.example.test", authKey: "fixture",
    auditSecret: randomUUID(), adminKey: "sb_secret_fixture",
    authFetch: async (_url, init) => {
      const person = [manager, tech, other].find(({ email }) => email === JSON.parse(init.body).email);
      return Response.json({ user: { id: person.id, email: person.email, email_confirmed_at: clock } });
    },
  }));
  const call = async (path, { cookie, data, light = true } = {}) => {
    const response = await request(server, data ? "POST" : "GET", "/api/" + path, {
      ...(cookie ? { cookie } : {}), ...(light ? { "x-sabor-fotos": "referencia" } : {}),
      ...(data ? { origin, "content-type": "application/json", "idempotency-key": randomUUID() } : {}),
    }, data ? JSON.stringify(data) : "");
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
  };
  const login = (person) => call("login", { data: { email: person.email, password: "x" } });
  // Seis acessos corretos seguidos não bloqueiam a conta.
  for (let count = 0; count < 6; count++) assert.equal((await login(manager)).status, 200);
  const managerCookie = (await login(manager)).cookie;
  const techCookie = (await login(tech)).cookie;
  const otherCookie = (await login(other)).cookie;

  const client = { id: 1, code: "CLI-001", name: "Padaria", cnpj: "00.000.000/0001-00", address: "Rua Um", geo: "", contract: "Ativo" };
  const catalog = (data, revision) => call("operacao", { cookie: managerCookie, data: { catalog: { kind: "clientes", data, revision } } });
  assert.equal((await catalog([{ ...client, cnpj: "xx" }], 0)).status, 400);
  assert.equal((await catalog([client], 0)).status, 200);
  assert.equal((await catalog([{ ...client, code: "CLI-002" }], 1)).status, 409);
  await sql.exec("UPDATE sabor_arte.catalogo SET data = jsonb_set(data, '{0,cnpj}', '\"legado\"')");
  assert.equal((await catalog([{ ...client, cnpj: "legado", contract: "Inativo", cep: "13010-000" }], 1)).status, 200);
  assert.equal((await catalog([{ ...client, geo: "-22.9, -47.0" }], 2)).status, 200);

  const visit = (id, change) => ({ id, client: client.name, code: client.code, city: client.address, tech: tech.name,
    date: "02/12/2026", time: "09:30", kind: "Rotina", status: "planned", ...change });
  const create = (data) => call("operacao", { cookie: managerCookie, data: { visits: [{ data, revision: 0 }] } });
  assert.equal((await create(visit(1, { date: "01/12/2026" }))).status, 400);
  assert.equal((await create(visit(1, { date: "01/12/2026", period: { label: "Semana", start: "2026-11-30", end: "2026-12-06" } }))).status, 200);
  assert.equal((await create(visit(2))).status, 200);
  const update = async (cookie, id, change, light = true) => {
    const { body } = await call("operacao", { cookie, light });
    const { data, revision } = body.visits.find((record) => record.data.id === id);
    const response = await call("operacao", { cookie, light, data: { visits: [{ revision, data: { ...data, ...change } }] } });
    return { ...response, data: response.body.visits?.find((record) => record.data.id === id)?.data };
  };
  await update(techCookie, 1, { status: "progress", checkedIn: true });
  await update(techCookie, 2, { status: "progress", checkedIn: true });

  // Texto livre que imita uma foto não pode corromper o JSON nem virar referência.
  const note = `Citação "${jpeg}" e barra \\`;
  const answers = (ids) => ids.flatMap((id) => checklist[id].map(([question]) => ({ question, answer: "Conforme" })));
  const draft = { sentAt: "", temperature: "", coldNote: "", clean: "", stockIssue: "", lot: "", expiry: "", production: [],
    evidenceCount: 0, photos: ["", "", ""], feedback: "", confirmation: { name: "", role: "", punctual: "", stayed: "", satisfied: "" },
    checks: answers([5]).map((check, index) => index ? check : { ...check, answer: "Desvio", note, photo: jpeg, photos: [jpeg] }) };
  const saved = await update(techCookie, 1, { modules: [{ id: 5 }], draft });
  assert.equal(saved.status, 200);
  const reference = "foto:" + createHash("sha256").update(jpeg).digest("hex");
  assert.equal(saved.data.draft.checks[0].photo, reference);
  assert.deepEqual(saved.data.draft.checks[0].photos, [reference]);
  assert.equal(saved.data.draft.checks[0].note, note);
  const stored = async (id) => (await sql.query("SELECT data FROM sabor_arte.visitas WHERE id = $1", [id])).rows[0].data;
  assert.equal((await stored(1)).draft.checks[0].photo, jpeg);
  // Um cliente antigo, sem o cabeçalho, continua com as imagens no próprio registro.
  assert.equal((await call("operacao", { cookie: techCookie, light: false })).body.visits[0].data.draft.checks[0].photo, jpeg);
  // A leitura em memória acompanha a linha mesmo sem nova revisão, e uma foto repetida não muda de referência.
  await sql.query("UPDATE sabor_arte.visitas SET data = data || '{\"guidance\":\"direto\"}' WHERE id = 1");
  assert.equal((await call("operacao", { cookie: techCookie })).body.visits[0].data.guidance, "direto");
  assert.deepEqual((await call("fotos/1", { cookie: techCookie })).body, { fotos: { [reference]: jpeg } });
  assert.equal((await call("fotos/1", { cookie: managerCookie })).status, 200);
  assert.equal((await call("fotos/1", { cookie: otherCookie })).status, 404);
  assert.equal((await call("fotos/1")).status, 401);
  // A referência volta como foto na gravação seguinte. Uma desconhecida é recusada.
  const next = { ...saved.data.draft, lot: "L1", expiry: "2027-01-01", photos: ["", reference, ""], evidenceCount: 1,
    checks: [...saved.data.draft.checks, ...answers([2])] };
  const modules = [...saved.data.modules, { id: 2 }];
  assert.equal((await update(techCookie, 1, { modules, draft: { ...next, photos: ["", "foto:" + "0".repeat(64), ""] } })).status, 400);
  assert.equal((await update(techCookie, 1, { modules, draft: next })).status, 200);
  assert.equal((await stored(1)).draft.photos[1], jpeg);
  assert.equal((await update(managerCookie, 1, { guidance: "Olhar o forno" })).status, 200);
  assert.equal((await stored(1)).draft.checks[0].photo, jpeg);

  // Nome corrigido durante a visita: a tela aberta ainda envia o nome antigo.
  assert.equal((await call("pessoas", { cookie: managerCookie, data: { id: tech.id, action: "rename", name: "Nome Novo" } })).status, 200);
  assert.equal((await update(techCookie, 1, { tech: tech.name, modules, draft: next })).status, 200);
  assert.equal((await stored(1)).tech, "Nome Novo");

  // Visita iniciada só muda de responsável quando o anterior foi desativado.
  assert.equal((await update(managerCookie, 1, { tech: other.name })).status, 403);
  const deactivated = await call("pessoas", { cookie: managerCookie, data: { id: tech.id, action: "deactivate" } });
  assert.deepEqual(deactivated.body, { nameReserved: true });
  assert.equal((await update(managerCookie, 1, { tech: "Ninguém" })).status, 400);
  assert.equal((await update(managerCookie, 1, { tech: other.name })).status, 200);
  assert.equal((await update(otherCookie, 1, { modules, draft: next })).status, 200);

  // Pesquisa sem resposta: só depois do prazo um novo link substitui o anterior.
  const report = { ...next, sentAt: clock, temperature: "-18" };
  await sql.query("UPDATE sabor_arte.visitas SET data = data || $1 WHERE id = 2", [JSON.stringify({ status: "analysis", report })]);
  const first = (await update(managerCookie, 2, { survey: { token: "novo" } })).data.survey;
  assert.equal((await update(managerCookie, 2, { survey: { token: "outro" } })).status, 403);
  clock = "2026-12-10T15:00:00.000Z";
  assert.equal((await call("pesquisa", { data: { token: first.token } })).status, 404);
  const second = (await update(managerCookie, 2, { survey: { token: "outro" } })).data.survey;
  assert.notEqual(second.token, first.token);
  assert.match(second.token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual((await call("pesquisa", { data: { token: second.token } })).body, { answered: false });
});

test("A conexão rejeita papel administrativo e parâmetros de TLS na URL", () => {
  assert.throws(() => database({ DATABASE_URL: "postgresql://postgres@example.test/db" }), /sabor_app/);
  assert.throws(() => database({ DATABASE_URL: "postgresql://sabor_app@example.test/db?sslmode=disable" }), /TLS/);
});

test("Check-in usa as duas pontas do período em São Paulo", () => {
  const visit = {
    id: 1, client: "Padaria", code: "01", city: "Rua Um", tech: tech.name, kind: "Rotina",
    status: "planned", date: "02/12/2026", time: "08:00", period: { label: "Semana", start: "2026-12-01", end: "2026-12-07" },
  };
  const start = { ...visit, status: "progress", checkedIn: true };
  for (const timestamp of ["2026-12-01T03:00:00Z", "2026-12-08T02:59:59Z"]) {
    assert.equal(validarVisita(start, visit, tech, { now: new Date(timestamp) }).checkedIn, true);
  }
  for (const timestamp of ["2026-12-01T02:59:59Z", "2026-12-08T03:00:00Z"]) {
    assert.throws(() => validarVisita(start, visit, tech, { now: new Date(timestamp) }), { status: 409 });
  }
});
