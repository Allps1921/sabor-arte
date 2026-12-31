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
import { avisosDe } from '../src/avisos.ts';
import { proximity } from '../src/local.ts';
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
    cepFetch: async () => Response.json({ lat: '-22.9056', lng: '-47.0608', address: 'Rua Um', district: 'Centro', city: 'Campinas', state: 'SP' }),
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
  // Primeira entrada de cada pessoa no aparelho: o app pede as permissões.
  let asked = 0;
  const skipPermissions = (target) => target.addLocatorHandler(target.getByRole('dialog', { name: 'Permissões do app' }), async () => {
    asked += 1;
    await target.getByRole('button', { name: 'Agora não' }).click();
  });
  await skipPermissions(page);
  const login = async (email) => {
    await page.goto(origin);
    await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
    await page.getByLabel('Senha').fill('fixture');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: /^(Sair|Abrir menu)$/ }).first().waitFor();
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
  assert.equal(await guest.getByRole('textbox', { name: 'E-mail' }).inputValue(), 'convidada@example.test');
  assert.equal(guest.url(), origin + '/');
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
  await page.locator('input[name="cnpj"]').pressSequentially('00000000000100');
  assert.equal(await page.locator('input[name="cnpj"]').inputValue(), '00.000.000/0001-00');
  await page.locator('input[name="cep"]').pressSequentially('13010000');
  assert.equal(await page.locator('input[name="cep"]').inputValue(), '13010-000');
  await page.getByText(/^Localizado: Rua Um, Centro, Campinas - SP/).waitFor();
  assert.equal(await page.locator('input[name="address"]').inputValue(), 'Rua Um, Centro, Campinas - SP');
  assert.equal(await page.locator('input[name="latitude"], input[name="longitude"]').count(), 0);
  await page.locator('input[name="address"]').fill('Rua Um, Campinas');
  await page.locator('form').getByRole('button', { name: /salvar|cadastrar/i }).click();
  await page.getByText('Padaria de Teste', { exact: true }).first().waitFor();
  // O cadastro pode ser corrigido depois, sem perder o ponto do CEP.
  await page.getByRole('button', { name: /Padaria de Teste/ }).click();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  const editor = page.getByRole('dialog', { name: 'Editar cliente' });
  await editor.locator('input[name="address"]').fill('Rua Dois, Campinas');
  await editor.getByRole('button', { name: 'Salvar cliente' }).click();
  await editor.waitFor({ state: 'detached' });
  await page.locator('.drawer').getByText('Rua Dois, Campinas').waitFor();
  assert.deepEqual((await db.query("select data->0->>'geo' as geo from sabor_arte.catalogo where tipo='clientes'")).rows, [{ geo: '-22.9056, -47.0608' }]);
  await page.getByRole('button', { name: 'Fechar cliente' }).click();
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
  // Primeira entrada: apresentação curta, que pode ser pulada e não volta sozinha.
  const introduction = page.getByRole('dialog', { name: 'Sua rota do dia' });
  await introduction.waitFor();
  await introduction.getByRole('button', { name: 'Pular', exact: true }).click();
  await introduction.waitFor({ state: 'detached' });
  // Menu do técnico: fecha ao tocar fora e leva ao histórico e aos documentos.
  const menu = page.getByRole('dialog', { name: 'Menu do técnico' });
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.mouse.click(380, 400);
  await menu.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await menu.getByRole('button', { name: 'Política de privacidade' }).click();
  await page.getByText('Quem trata os dados').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await menu.getByRole('button', { name: 'Histórico' }).click();
  await page.getByText('Nenhuma visita enviada ainda.').waitFor();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await menu.getByRole('button', { name: 'Rotas' }).click();
  await page.getByRole('button', { name: 'Como funciona o atendimento' }).click();
  await page.getByRole('button', { name: 'Próximo', exact: true }).click();
  await page.getByRole('button', { name: 'Próximo', exact: true }).click();
  await page.getByRole('button', { name: 'Começar', exact: true }).click();
  await page.locator('.apresentacao').waitFor({ state: 'detached' });
  await page.setViewportSize({width:320,height:750});
  const targets = await page.getByRole('group',{name:'Dias da semana'}).getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  assert(targets.length === 7 && targets.every((width) => width >= 44));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button', { name: 'Abrir atendimento' }).click();
  // A confirmação (texto e selo) só pode aparecer depois da resposta do servidor.
  let releaseCheckin;
  const checkinHeld = new Promise((resolve) => { releaseCheckin = resolve; });
  await page.route('**/api/operacao', async (route) => { await checkinHeld; await route.continue(); });
  // Painel aberto em outro aparelho: deve se atualizar sozinho e avisar da abertura.
  const panel = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  panel.on('pageerror', (error) => errors.push(error.message));
  await skipPermissions(panel);
  await panel.goto(origin);
  await panel.getByRole('textbox', { name: 'E-mail' }).fill(manager[1]);
  await panel.getByLabel('Senha').fill('fixture');
  await panel.getByRole('button', { name: 'Entrar', exact: true }).click();
  await panel.getByRole('button', { name: /^Notificações/ }).waitFor();
  // Sem localização, o check-in pede o motivo antes de iniciar.
  await page.getByRole('button', { name: /iniciar visita e registrar check-in/i }).click();
  await page.getByLabel('Por que está iniciando assim?').fill('GPS desligado no teste');
  await page.getByRole('button', { name: 'Iniciar mesmo assim e avisar a gestão' }).click();
  await page.getByRole('button', { name: 'Registrando check-in…' }).waitFor();
  await page.waitForTimeout(700);
  assert.equal(await page.locator('.selo').count(), 0);
  assert.equal(await page.getByText(/Check-in registrado/).count(), 0);
  releaseCheckin();
  await page.getByText(/Check-in registrado pelo servidor/).waitFor();
  await page.unroute('**/api/operacao');
  await panel.getByText('2 novidades no quadro. Check-in fora da loja: Padaria de Teste.').waitFor({ timeout: 30000 });
  await panel.getByRole('button', { name: /^Notificações \([1-9]/ }).click();
  await panel.getByRole('dialog', { name: 'Notificações' }).getByText('Atendimento iniciado: Padaria de Teste').waitFor();
  await panel.getByRole('dialog', { name: 'Notificações' }).getByText('Check-in fora da loja: Padaria de Teste').waitFor();
  assert(asked >= 1);
  // A consulta automática não renova a sessão parada.
  const [seen] = (await db.query('select max(last_seen_at) as at from sabor_arte.sessoes where pessoa_id = $1', [manager[0]])).rows;
  await panel.evaluate(() => fetch('/api/operacao', { headers: { 'X-Sabor-Fundo': '1' } }));
  assert.deepEqual((await db.query('select max(last_seen_at) as at from sabor_arte.sessoes where pessoa_id = $1', [manager[0]])).rows, [seen]);
  await panel.close();
  // Atraso: 15 minutos depois do horário, só para visita sem check-in.
  const late = { id: 1, client: 'Loja', tech: 'Ana', date: '31/12/2026', time: '09:00', status: 'planned' };
  const titles = (visit, at) => avisosDe([visit], new Date(at), () => '').map((item) => item.title);
  assert.deepEqual(titles(late, '2026-12-31T09:14:00-03:00'), []);
  assert.deepEqual(titles(late, '2026-12-31T09:16:00-03:00'), ['Atraso: Loja']);
  assert.deepEqual(titles({ ...late, status: 'progress', checkedIn: true }, '2026-12-31T12:00:00-03:00'), []);
  // Distância no check-in: até 500 m do CEP é "perto".
  const point = '-22.9056, -47.0608';
  const at = (lat, accuracy = 20) => proximity({ lat, lng: -47.0608, accuracy }, point).status;
  assert.deepEqual([at(-22.9058), at(-22.9156), at(-22.9156, 900)], ['perto', 'longe', 'imprecisa']);
  assert.equal(proximity(null, point).status, 'sem-localizacao');
  assert.equal(proximity(null, '').status, 'sem-ponto');
  // Validade: avisa com 7 dias ou menos entre o preenchimento e o vencimento.
  const filled = { ...late, status: 'analysis', checkedIn: true, modules: [{ id: 2, savedAt: '2026-12-31T13:00:00Z' }] };
  const expiring = (expiry) => titles({ ...filled, report: { lot: 'L1', expiry, sentAt: '2026-12-31T14:00:00Z' } }, '2026-12-31T12:00:00-03:00')
    .includes('Validade próxima: Loja');
  assert.deepEqual(['2026-12-20', '2026-12-31', '2027-01-07', '2027-01-08'].map(expiring), [true, true, true, false]);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  // Com movimento reduzido, nenhuma animação roda e a jornada continua igual.
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.reload();
  await page.getByRole('button', { name: 'Retomar atendimento' }).waitFor();
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  assert.equal(await page.locator('.apresentacao').count(), 0);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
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
  const routine = "data->>'kind' = 'Acompanhamento de rotina'";
  // O que outra pessoa grava enquanto a tela do técnico está aberta.
  const meanwhile = (patch) => db.query(`update sabor_arte.visitas set data = data || $1, revision = revision + 1 where ${routine}`, [JSON.stringify(patch)]);
  const posted = [];
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/api/operacao')) posted.push(request.postData()); });
  for (const [index, name] of stages.entries()) {
    if (index === 5) {
      // Outro ponto da loja, para a foto final ser diferente das anteriores.
      await page.context().setGeolocation({ latitude: -22.9059, longitude: -47.0607, accuracy: 20 });
      // Retomada direto nas fotos finais: a câmera precisa liberar sem passar por outra etapa de foto.
      await page.reload();
      await page.getByRole('button', { name: 'Retomar atendimento' }).click();
    }
    await page.locator('.visit-module-card[data-state="next"]').filter({ hasText: name }).click();
    if (index === 1 || index === 2) {
      if (index === 1) {
        await page.getByLabel('Lote do produto').fill('LOTE-TESTE');
        const expiry = new Date();
        expiry.setUTCDate(expiry.getUTCDate() + 30);
        await page.getByLabel('Validade').fill(expiry.toISOString().slice(0, 10));
      } else await page.locator('input[type="number"]').fill('-18');
      await page.getByRole('button', { name: /continuar para a foto/i }).click();
      if (index === 1) {
        // Sem permissão de localização a câmera não abre.
        await page.getByText('Localização necessária para fotografar.').waitFor();
        assert(await page.locator('input[type="file"]').isDisabled());
        await page.context().grantPermissions(['geolocation'], { origin });
        await page.context().setGeolocation({ latitude: -22.9058, longitude: -47.0608, accuracy: 20 });
        await page.getByRole('button', { name: 'Permitir localização' }).click();
      }
      await page.locator('input[type="file"]:enabled').setInputFiles(photo);
      await page.getByText(/^Perto da loja/).waitFor();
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
      await page.locator('input[type="file"]:enabled').setInputFiles(photo);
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
    // Mudanças da gestão no meio do preenchimento não descartam as respostas do técnico.
    if (index === 1) await meanwhile({ guidance: 'Olhar o forno' });
    if (index === 2) {
      const { rows: [{ movements }] } = await db.query(`select data->'movements' as movements from sabor_arte.visitas where ${routine}`);
      await meanwhile({ status: 'waiting', waitingReason: 'Manutenção', movements: [...movements, { from: 'progress', to: 'waiting', at: new Date().toISOString() }] });
      await page.getByRole('button', { name: 'Salvar atividade' }).click();
      await page.getByText(/A gestão pausou esta visita/).waitFor();
      await db.query(`update sabor_arte.visitas set data = data - 'waitingReason' where ${routine}`);
      await meanwhile({ status: 'progress' });
    }
    if (index === 3) {
      // O papel da aplicação já tem permissão para corrigir o nome de um técnico.
      await db.query("update sabor_arte.pessoas set name = 'Técnica Corrigida' where id = $1", [technician[0]]);
      await db.query("update sabor_arte.visitas set data = jsonb_set(data, '{tech}', '\"Técnica Corrigida\"'), revision = revision + 1");
    }
    await page.getByRole('button', { name: /Salvar atividade|Tentar novamente/ }).click();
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
  // Uma foto já gravada volta ao servidor como referência, sem ser enviada de novo.
  assert(posted.at(-1).includes('"foto:') && posted.at(-1).split('data:image/jpeg').length === 2);
  assert.equal((await db.query(`select data->>'guidance' as guidance from sabor_arte.visitas where ${routine}`)).rows[0].guidance, 'Olhar o forno');
  const visits = await db.query("select data->>'status' as status, jsonb_array_length(data->'modules') as modules from sabor_arte.visitas where data->>'kind' <> 'Ocorrência'");
  assert.deepEqual(visits.rows, [{ status:'analysis',modules:6 }]);
  // A visita enviada aparece no histórico do técnico, e a saída fica no menu.
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('dialog', { name: 'Menu do técnico' }).getByRole('button', { name: 'Histórico' }).click();
  await page.getByRole('button', { name: 'Consultar visita enviada' }).waitFor();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('dialog', { name: 'Menu do técnico' }).getByRole('button', { name: 'Sair', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(manager[1]);
  await page.getByRole('button', { name: 'Operações', exact: true }).click();
  await page.locator('.kanban .column[data-stage=analysis]').getByText('Padaria de Teste', {exact:true}).click();
  // As imagens só são buscadas ao abrir o registro.
  await page.locator('.modal .board-record > summary').filter({ hasText: 'Registro enviado pelo técnico' }).click();
  await page.locator('.modal .photo-loading').first().scrollIntoViewIfNeeded();
  await page.locator('.modal img.field-evidence').nth(2).waitFor();
  assert.equal(await page.locator('.modal img.field-evidence').count(), 3);
  const approval = page.waitForResponse((response) => response.url().endsWith('/api/operacao') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Aprovar visita' }).click();
  assert.equal((await approval).status(), 200);
  const approved = await db.query("select data->>'status' as status from sabor_arte.visitas where data->>'kind' <> 'Ocorrência'");
  assert.deepEqual(approved.rows, [{status:'done'}]);
  // Edição simultânea do checklist: a gestão decide antes de substituir a versão da outra pessoa.
  await page.getByRole('button', { name: 'Configurações do gestor' }).click();
  await page.getByRole('button', { name: 'Perguntas do checklist' }).click();
  await page.locator('.checklist-module-option').first().click();
  await page.locator('.checklist-editor textarea').first().fill('Minha pergunta?');
  await db.query('insert into sabor_arte.checklist (id, data) values (true, $1)', [JSON.stringify({ ...checklist, 3: checklist[3].slice(1) })]);
  await page.getByRole('button', { name: 'Salvar perguntas' }).click();
  await page.getByText(/Outra pessoa salvou o checklist/).waitFor();
  assert(await page.getByRole('button', { name: 'Salvar perguntas' }).isDisabled());
  await page.getByRole('button', { name: 'Usar a versão atual' }).click();
  await page.getByText(/Outra pessoa salvou o checklist/).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Fechar janela' }).click();
  // Visita iniciada por quem foi desativado: o cartão mostra o nome real e aceita outro responsável.
  await db.query(`insert into sabor_arte.visitas (id, data) select 77, (data - 'report' - 'checklistSnapshot' - 'modules' - 'draft' - 'survey')
    || '{"id":77,"status":"progress","checkedIn":true,"modules":[],"client":"Loja Órfã"}' from sabor_arte.visitas where ${routine}`);
  await db.query('update sabor_arte.pessoas set active = false where id = $1', [technician[0]]);
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await page.locator('.kanban .visit-card').filter({ hasText: 'Loja Órfã' }).click();
  const owner = page.getByRole('combobox', { name: 'Técnico responsável' });
  assert.equal(await owner.evaluate((node) => node.selectedOptions[0].text), 'Técnica Corrigida (inativo)');
  assert(await owner.isEnabled());
  // Observação editada aqui e alterada por outra pessoa: o cartão pede uma decisão.
  await page.getByLabel('Observação para o técnico').fill('Minha observação');
  await db.query(`update sabor_arte.visitas set data = data || '{"guidance":"Observação da outra pessoa"}', revision = revision + 1 where id = 77`);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByText(/Outra pessoa alterou este cartão/).waitFor();
  await page.getByRole('button', { name: 'Usar a versão atual' }).click();
  assert.equal(await page.getByLabel('Observação para o técnico').inputValue(), 'Observação da outra pessoa');
  await page.getByRole('button', { name: 'Fechar janela' }).click();
  await page.getByRole('button', { name: 'Relatórios', exact: true }).click();
  await page.locator('.audit-photos').first().scrollIntoViewIfNeeded();
  await page.locator('.audit-photos img').nth(2).waitFor();
  assert.deepEqual(errors, []);
  // Nenhum dado da operação fica no navegador: só a marca de apresentação vista.
  assert.deepEqual(await page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith('sabor-e-arte.') && !key.startsWith('sabor-e-arte.permissoes.'))),
    [[`sabor-e-arte.apresentacao.${technician[0]}`, '1']]);
  console.log('Chromium: gestor agenda; técnico faz check-in, retoma e envia seis atividades e fotos com repetição idempotente; gestor aprova.');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  await db.close();
}
