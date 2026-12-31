// Emite um link pelo terminal. Necessário para o primeiro gestor, que ainda não tem login.
// Uso: node --env-file=.env.local server/convite.mjs email "Nome completo" manager|tech
import { database, verifyDatabaseRole } from "./app.mjs";
import { authAdmin, createInvite } from "./convites.mjs";

const [email, name, role] = process.argv.slice(2);
const env = process.env;
const db = database(env);
let conn;
try {
  await verifyDatabaseRole(db);
  conn = await db.connect();
  await conn.query("BEGIN");
  const admin = authAdmin({ authUrl: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });
  const invite = await createInvite(conn, admin, { email, name, role }, env.APP_ORIGIN);
  await conn.query("INSERT INTO sabor_arte.auditoria (pessoa_id, evento, alvo) VALUES (NULL, 'convite_criado', $1)", [invite.id]);
  await conn.query("COMMIT");
  console.log(`${invite.name} (${invite.role}): ${invite.link}`);
} catch (error) {
  await conn?.query("ROLLBACK");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  conn?.release();
  await db.end();
}
