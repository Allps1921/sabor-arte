import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PGlite } from '@electric-sql/pglite';
import express from 'express';
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import checklist from '../shared/checklist.json' with { type: 'json' };
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.mjs';
const db = new PGlite();
const server = createServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  const manager = [randomUUID(), 'gestor@example.test', 'Gestor', 'manager'];
  const technician = [randomUUID(), 'tecnico@example.test', 'Técnica', 'tech'];
  for (const person of [manager, technician]) await db.query("INSERT INTO sabor_arte.pessoas (id,email,name,role) VALUES ($1,$2,$3,$4)", person);
  await db.exec("SET ROLE sabor_app");
  let tail = Promise.resolve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const app = createApp({
    db: { connect: async () => {
      const previous = tail;
      let release;
      tail = new Promise((resolve) => { release = resolve; });
      await previous;
      return { query: db.query.bind(db), release };
    } },
    origin, secure: false, authUrl: 'https://auth.example.test', authKey: 'fixture', auditSecret: randomUUID(), adminKey: 'sb_secret_fixture',
    authFetch: async (url, init) => {
      if (url.pathname.startsWith('/auth/v1/admin/')) return Response.json({ id: randomUUID() });
      const { email } = JSON.parse(init.body);
      const person = [manager, technician].find((candidate) => candidate[1] === email);
      return person ? Response.json({ user: { id: person[0], email: person[1], email_confirmed_at: new Date().toISOString() } }) : Response.json({}, { status: 400 });
    },
  });
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
  server.on('request', app);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.setDefaultTimeout(15000);
  await page.emulateMedia({ colorScheme: 'dark' });
  page.on('pageerror', (error) => errors.push(error.message));
  const login = async (email) => {
    await page.goto(origin);
    await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
    await page.getByLabel('Senha').fill('fixture');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Sair', exact: true }).waitFor();
  };
  await login(manager[1]);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  const period = page.getByRole('combobox', { name: 'PERÍODO' });
  assert.equal(await period.inputValue(), 'Mês atual');
  await period.selectOption('Mês anterior');
  assert.equal(await period.inputValue(), 'Mês anterior');
  await period.selectOption('Mês atual');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#manager-sidebar')).visibility === 'hidden');
  await page.getByRole('button',{name:'Abrir menu'}).click();
  assert.equal(await page.locator('#manager-sidebar').evaluate((node) => getComputedStyle(node).visibility), 'visible');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('button', { name: 'Equipe', exact: true }).click();
  await page.getByRole('button', { name: 'Convidar pessoa' }).click();
  const invitation = page.getByRole('dialog', { name: 'Convidar pessoa' });
  await invitation.locator('[name=name]').fill('Convidada de Teste');
  await invitation.locator('[name=email]').fill('convidada@example.test');
  await invitation.getByRole('button', { name: 'Gerar link' }).click();
  const link = await invitation.locator('input[readonly]').inputValue();
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  guest.on('pageerror', (error) => errors.push(error.message));
  await guest.goto(link);
  await guest.getByLabel('Nova senha').fill('senha-comprida-1');
  await guest.getByLabel('Repita a senha').fill('senha-comprida-1');
  await guest.getByRole('button', { name: 'Salvar senha' }).click();
  await guest.getByRole('button', { name: 'Entrar' }).click();
  await guest.getByRole('textbox', { name: 'E-mail' }).waitFor();
  await guest.close();
  await page.keyboard.press('Escape');
  await invitation.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /Técnica.*Ver perfil/ }).click();
  await page.getByRole('button', { name: 'Gerar novo link' }).click();
  assert.match(await page.locator('input[readonly]').inputValue(), /#convite=[\w-]{22}$/);
  await page.getByRole('button', { name: 'Fechar perfil' }).click();
  const openGuest = () => page.getByRole('button', { name: /Convidada.*Ver perfil/ }).click();
  await openGuest();
  await page.locator('.drawer [name=name]').fill('Convidada Corrigida');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await openGuest();
  await page.getByRole('button', { name: 'Desativar cadastro' }).click();
  await page.getByRole('button', { name: 'Confirmar desativação' }).click();
  await page.getByRole('button', { name: /Convidada.*Ver perfil/ }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Clientes', exact: true }).click();
  await page.getByRole('button', { name: /novo cliente/i }).click();
  await page.locator('input[name="name"]').fill('Padaria de Teste');
  await page.locator('input[name="cnpj"]').fill('00.000.000/0001-00');
  await page.locator('input[name="address"]').fill('Rua Um, Campinas');
  await page.locator('form').getByRole('button', { name: /salvar|cadastrar/i }).click();
  await page.getByText('Padaria de Teste', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'Operações', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar atividade' }).click();
  await page.locator('select[name="client"]').selectOption({ label: 'Padaria de Teste' });
  await page.locator('select[name="tech"]').selectOption({ label: 'Técnica' });
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  await page.locator('input[name="date"]').fill(today);
  await page.locator('input[name="time"]').fill('10:30');
  await page.locator('form').getByRole('button', { name: /salvar|criar/i }).click();
  await page.getByText('Padaria de Teste', { exact: true }).first().waitFor();
  let releaseRefresh, capturedRefresh;
  const released = new Promise((resolve) => { releaseRefresh=resolve; });
  const captured = new Promise((resolve) => { capturedRefresh=resolve; });
  await page.route('**/api/operacao', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    capturedRefresh();
    await released;
    await route.fulfill({response});
  });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await Promise.race([captured,new Promise((_,reject)=>setTimeout(()=>reject(new Error('refresh não iniciado')),5000))]);
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
  releaseRefresh();
  await page.waitForTimeout(200);
  assert(await page.getByRole('button',{name:'Entrar',exact:true}).isVisible());
  await page.unroute('**/api/operacao');

  await page.setViewportSize({ width: 390, height: 844 });
  await login(technician[1]);
  await page.setViewportSize({width:320,height:750});
  const targets = await page.getByRole('group',{name:'Dias da semana'}).getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  assert(targets.length === 7 && targets.every((width) => width >= 44));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button', { name: 'Abrir atendimento' }).click();
  await page.getByRole('button', { name: /iniciar visita e registrar check-in/i }).click();
  await page.getByText(/Check-in registrado pelo servidor/).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.reload();
  await page.getByRole('button', { name: 'Retomar atendimento' }).waitFor();
  await page.getByRole('button', { name: 'Retomar atendimento' }).click();
  await page.getByText(/Check-in registrado pelo servidor/).waitFor();
  await page.getByRole('button',{name:'Registrar ocorrência'}).click();
  const dialog = page.getByRole('dialog',{name:'Registrar ocorrência'});
  await dialog.locator('[name=title]').fill('Forno parou');
  await dialog.locator('[name=description]').fill('O forno parou durante a visita.');
  await dialog.locator('select').last().selectOption('no');
  const occurrenceKeys = [];
  await page.route('**/api/operacao', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    occurrenceKeys.push(route.request().headers()['idempotency-key']);
    return occurrenceKeys.length === 1 ? route.abort('failed') : route.continue();
  });
  await dialog.getByRole('button',{name:/salvar ocorrência/i}).click();
  await page.getByRole('alert').getByRole('button',{name:'Tentar novamente'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(occurrenceKeys.length,2);
  assert.equal(occurrenceKeys[0],occurrenceKeys[1]);
  await page.unroute('**/api/operacao');
  const occurrences = await db.query("select count(*)::int as total from sabor_arte.visitas where data->>'kind'='Ocorrência'");
  assert.equal(occurrences.rows[0].total,1);
  const photo = fileURLToPath(new URL('../src/assets/sabor-e-arte-logo.png', import.meta.url));
  const stages = ['Qualidade do produto','Produção','Equipamentos e temperatura','Preço, exposição e qualidade final','Encerramento técnico','Fotos para auditoria'];
  for (const [index, name] of stages.entries()) {
    await page.locator('.visit-module-card[data-state="next"]').filter({ hasText: name }).click();
    if (index === 1 || index === 2) {
      if (index === 1) {
        await page.getByLabel('Lote do produto').fill('LOTE-TESTE');
        const expiry = new Date();
        expiry.setUTCDate(expiry.getUTCDate() + 30);
        await page.getByLabel('Validade').fill(expiry.toISOString().slice(0, 10));
      } else await page.locator('input[type="number"]').fill('-18');
      await page.getByRole('button', { name: /continuar para a foto/i }).click();
      await page.locator('input[type="file"]').setInputFiles(photo);
      await page.getByRole('button', { name: /continuar/i }).last().click();
    }
    if (index >= 0 && index <= 3) {
      const answers = page.getByRole('button', { name: /^Conforme/ });
      const questions = checklist[[5, 2, 1, 3][index]].length;
      for (let step=0;step<questions;step++) await answers.click();
    }
    if (index === 4) {
      await page.getByLabel('Nome do responsável').fill('Responsável de teste');
      await page.getByLabel('Cargo').fill('Liderança');
    }
    if (index === 5) {
      await page.locator('input[type="file"]').setInputFiles(photo);
      const keys = [];
      await page.route('**/api/operacao', async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        keys.push(route.request().headers()['idempotency-key']);
        return keys.length === 1 ? route.abort('failed') : route.continue();
      });
      await page.getByRole('button', { name: 'Enviar para revisão' }).click();
      await page.getByRole('alert').getByRole('button', { name: 'Tentar novamente' }).click();
      await page.getByText(/Relatório recebido em/).first().waitFor();
      assert.equal(keys.length, 2);
      assert.equal(keys[0], keys[1]);
      await page.unroute('**/api/operacao');
      break;
    }
    await page.getByRole('button', { name: 'Salvar atividade' }).click();
    const saved = page.locator('.visit-module-card[data-state="saved"]').filter({hasText:name});
    await saved.waitFor();
    if (index === 0) {
      await saved.click();
      const answers = page.getByRole('button',{name:/^Conforme/});
      for (let step = 0; step < checklist[5].length; step++) await answers.click();
      await page.getByRole('button',{name:'Salvar atividade'}).click();
      await saved.waitFor();
    }
  }
  const visits = await db.query("select data->>'status' as status, jsonb_array_length(data->'modules') as modules from sabor_arte.visitas where data->>'kind' <> 'Ocorrência'");
  assert.deepEqual(visits.rows, [{ status:'analysis',modules:6 }]);
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(manager[1]);
  await page.getByRole('button', { name: 'Operações', exact: true }).click();
  await page.locator('.kanban .column[data-stage=analysis]').getByText('Padaria de Teste', {exact:true}).click();
  const approval = page.waitForResponse((response) => response.url().endsWith('/api/operacao') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Aprovar visita' }).click();
  assert.equal((await approval).status(), 200);
  const approved = await db.query("select data->>'status' as status from sabor_arte.visitas where data->>'kind' <> 'Ocorrência'");
  assert.deepEqual(approved.rows, [{status:'done'}]);
  assert.deepEqual(errors, []);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('sabor-e-arte.')).length), 0);
  console.log('Chromium: gestor agenda; técnico faz check-in, retoma e envia seis atividades e fotos com repetição idempotente; gestor aprova.');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  await db.close();
}
