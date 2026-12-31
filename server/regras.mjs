import { isDeepStrictEqual } from "node:util";
import { fotosDe } from "./fotos.mjs";
import defaultChecklist from "../shared/checklist.json" with { type: "json" };

const states = ["planned", "progress", "waiting", "analysis", "done"];
const moduleOrder = [5, 2, 1, 3, 4, 6];
const checklistModules = [1, 2, 3, 5];
const confirmationFields = ["punctual", "stayed", "satisfied"];
const agendaDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
const reportModuleFields = {
  1: ["temperature", "coldNote"],
  2: ["lot", "expiry"],
  3: [],
  4: ["confirmation", "feedback"],
  5: [],
  6: [],
};
const visitKinds = new Set([
  "Acompanhamento de rotina", "Rotina", "Correção de problema", "Treinamento",
  "Implantação de produto", "Ação de Trade (Festival)", "Ocorrência", "Solicitação da loja", "Pedido de edição",
]);
const linkedKinds = new Set(["Ocorrência", "Solicitação da loja", "Pedido de edição"]);
const managementFields = ["tech", "date", "period", "time", "status", "waitingReason", "guidance", "survey", "movements"];
const fieldFields = ["status", "checkedIn", "checkinPlace", "draft", "report", "modules", "waitingReason", "movements"];
const visitFields = [
  "id", "client", "code", "city", "kind", "alert", "need", "occurrence", "correction", "addenda",
  ...managementFields, ...fieldFields,
];
const reportFields = [
  "sentAt", "temperature", "coldNote", "clean", "stockIssue", "lot", "expiry", "production", "evidenceCount",
  "photos", "feedback", "checks", "confirmation",
];

function requireRule(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const shape = (value, fields) => record(value) && Object.keys(value).every((key) => fields.includes(key));
const text = (value, max = 250) => typeof value === "string" && value.length <= max && !value.includes("\0");
const required = (value, max) => text(value, max) && Boolean(value.trim());
const optional = (value, max) => value === undefined || text(value, max);
const idNumber = (value) => Number.isSafeInteger(value) && value > 0;
const answered = (value) => ["", "Sim", "Não"].includes(value);

// As fotos novas trazem o local num segmento de comentário logo no início do JPEG.
// É um indício registrado pelo aparelho, não uma prova: quem controla o cliente pode forjá-lo.
function hasPlace(value) {
  const comment = Buffer.from(value.slice(value.indexOf(",") + 1).slice(0, 160), "base64").toString("latin1");
  const found = /^\xff\xd8\xff\xfe..sa-geo:(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+),\d+(?!\d)/s.exec(comment);
  return Boolean(found && Math.abs(Number(found[1])) <= 90 && Math.abs(Number(found[2])) <= 180);
}

export function pesquisaVencida(survey, now) {
  return !survey.stars && !(Date.parse(survey.createdAt) >= new Date(now).getTime() - 7 * 86400000);
}

function photo(value) {
  if (!text(value, 400_000) || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const encoded = value.slice(value.indexOf(",") + 1);
  const bytes = Buffer.from(encoded, "base64");
  return bytes.length >= 6 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    && bytes.readUInt16BE(bytes.length - 2) === 0xffd9 && bytes.toString("base64") === encoded;
}

function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function ensureUnchanged(next, old, allowed) {
  const keys = new Set([...Object.keys(next), ...Object.keys(old)]);
  requireRule([...keys].every((key) => allowed.includes(key) || isDeepStrictEqual(next[key], old[key])),
    "A operação altera campos protegidos.", 403);
}

function validateReport(report) {
  requireRule(shape(report, reportFields), "Estrutura do relatório inválida.");
  for (const key of ["sentAt", "coldNote", "clean", "stockIssue", "lot", "expiry", "feedback"]) {
    requireRule(optional(report[key], 2000), "Campos do relatório inválidos.");
  }
  requireRule(text(report.temperature, 32) && (report.temperature === ""
    || (/^-?\d+(?:[.,]\d+)?$/.test(report.temperature) && Number.isFinite(Number(report.temperature.replace(",", "."))))),
  "Informe uma temperatura numérica.");
  requireRule(!report.expiry || date(report.expiry), "Validade do lote inválida.");
  requireRule(Array.isArray(report.production) && report.production.length <= 100
    && report.production.every((item) => text(item)), "Registros de produção inválidos.");
  const photos = report.photos === undefined ? [] : report.photos;
  requireRule(Array.isArray(photos) && photos.length <= 10 && photos.every((value) => value === "" || photo(value))
    && report.evidenceCount === photos.filter(Boolean).length, "Evidências inválidas.");
  const checks = report.checks === undefined ? [] : report.checks;
  requireRule(Array.isArray(checks) && checks.length <= 150, "Respostas do checklist inválidas.");
  const seen = new Set();
  for (const check of checks) {
    requireRule(shape(check, ["question", "answer", "note", "photo", "photos"]) && required(check.question)
      && !seen.has(check.question) && ["Conforme", "Desvio"].includes(check.answer) && optional(check.note, 2000)
      && (check.photo === undefined || check.photo === "" || photo(check.photo))
      && (check.photos === undefined || (Array.isArray(check.photos) && check.photos.length <= 10 && check.photos.every(photo))),
    "Resposta ou evidência de checklist inválida.");
    seen.add(check.question);
  }
  const confirmation = report.confirmation;
  requireRule(shape(confirmation, ["name", "role", "punctual", "stayed", "satisfied"])
    && text(confirmation.name) && text(confirmation.role)
    && confirmationFields.every((field) => answered(confirmation[field])),
  "Confirmação da loja inválida.");
}

function moduleQuestions(checklist, moduleId) {
  // O formulário ativo usa confirmação estruturada no módulo 4. Os rótulos
  // originais ainda podem aparecer nas respostas de relatórios anteriores.
  return moduleId === 4 ? defaultChecklist[4] : checklist[moduleId] ?? [];
}

function validateModule(report, moduleId, checklist) {
  const checks = new Map((report.checks ?? []).map((check) => [check.question, check]));
  for (const [index, [label]] of moduleQuestions(checklist, moduleId).entries()) {
    const check = checks.get(label);
    if (moduleId !== 4) requireRule(check, "Responda a todas as perguntas da atividade.");
    const confirmation = moduleId === 4 ? report.confirmation[confirmationFields[index]] : "";
    if (check && confirmation) {
      requireRule(confirmation === (check.answer === "Conforme" ? "Sim" : "Não"), "Confirmação da loja inconsistente.");
    }
    if (check?.answer === "Desvio") {
      requireRule(required(check.note, 2000) && (check.photo || check.photos?.length),
        "Descreva o desvio e anexe a evidência fotográfica.");
    }
  }
  const photos = report.photos ?? [];
  if (moduleId === 1) requireRule(report.temperature !== "" && photos[0], "Registre a temperatura e a foto do freezer.");
  if (moduleId === 2) requireRule(required(report.lot) && date(report.expiry) && photos[1], "Registre o lote, a validade e a foto do produto em processo.");
  if (moduleId === 4) requireRule(required(report.confirmation.name) && required(report.confirmation.role), "Identifique o responsável da loja.");
  if (moduleId === 6) requireRule(photos.slice(2).some(Boolean), "Anexe ao menos uma foto da exposição final para auditoria.");
}

function validateCompletedModules(report, modules, checklist) {
  validateReport(report);
  const allowedQuestions = new Set(modules.flatMap(({ id }) => moduleQuestions(checklist, id).map(([label]) => label)));
  requireRule((report.checks ?? []).every(({ question }) => allowedQuestions.has(question)),
    "O relatório contém perguntas fora das atividades liberadas.");
  for (const { id } of modules) validateModule(report, id, checklist);
}

function visitDate(value) {
  if (typeof value !== "string") return false;
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return Boolean(parts && date(`${parts[3]}-${parts[2]}-${parts[1]}`));
}

function validateVisitShape(visit) {
  requireRule(shape(visit, visitFields) && idNumber(visit.id), "Atividade inválida.");
  requireRule(["client", "code", "city", "tech"].every((key) => required(visit[key]))
    && visitKinds.has(visit.kind) && states.includes(visit.status)
    && visitDate(visit.date) && typeof visit.time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(visit.time),
  "Identificação, agenda ou etapa da atividade inválida.");
  requireRule(["alert", "need", "waitingReason", "guidance"].every((field) => optional(visit[field], 2000)),
    "Descrição ou orientação inválida.");
  requireRule(visit.status !== "waiting" || required(visit.waitingReason, 2000), "Informe o motivo da espera.");
  requireRule(visit.checkedIn === undefined || typeof visit.checkedIn === "boolean", "Check-in inválido.");
  if (visit.checkinPlace !== undefined) {
    const value = visit.checkinPlace;
    requireRule(shape(value, ["status", "meters", "reason"])
      && ["perto", "longe", "imprecisa", "sem-localizacao", "sem-ponto"].includes(value.status)
      && (value.meters === undefined || (Number.isInteger(value.meters) && value.meters >= 0))
      && optional(value.reason, 500), "Localização do check-in inválida.");
    requireRule(["perto", "sem-ponto"].includes(value.status) || required(value.reason, 500),
      "Informe por que o check-in está sendo feito fora da loja.");
  }
  if (visit.period !== undefined) {
    const { period } = visit;
    const day = visit.date.split("/").reverse().join("-");
    requireRule(shape(period, ["label", "start", "end"]) && ["Dia", "Semana", "Quinzena", "Mês"].includes(period.label)
      && date(period.start) && date(period.end) && period.start <= day && day <= period.end, "Período de agenda inválido.");
  }
  if (visit.occurrence !== undefined) {
    const value = visit.occurrence;
    requireRule(shape(value, ["title", "source", "reporter", "createdAt", "visitId", "intervention"])
      && required(value.title) && required(value.source) && text(value.reporter) && optional(value.createdAt, 40)
      && idNumber(value.visitId), "Ocorrência inválida.");
    if (value.intervention !== undefined) requireRule(shape(value.intervention, ["action", "outcome"])
      && required(value.intervention.action, 2000) && required(value.intervention.outcome, 2000), "Intervenção inválida.");
  }
  if (visit.correction !== undefined) {
    requireRule(shape(visit.correction, ["visitId", "moduleId", "usedAt"]) && idNumber(visit.correction.visitId)
      && moduleOrder.includes(visit.correction.moduleId) && optional(visit.correction.usedAt, 40)
      && visit.kind === "Pedido de edição" && visit.occurrence?.visitId === visit.correction.visitId,
    "Pedido de edição inválido.");
  }
  requireRule(visit.kind !== "Pedido de edição" || visit.correction, "Informe a atividade a editar.");
  if (visit.modules !== undefined) {
    requireRule(Array.isArray(visit.modules) && visit.modules.length <= moduleOrder.length
      && visit.modules.every((entry, index) => shape(entry, ["id", "savedAt"]) && entry.id === moduleOrder[index]
        && optional(entry.savedAt, 40)), "As atividades do checklist devem seguir a sequência da visita.");
  }
  if (visit.survey !== undefined) {
    requireRule(shape(visit.survey, ["token", "createdAt", "stars", "feedback", "answers"])
      && optional(visit.survey.token, 180) && optional(visit.survey.createdAt, 40), "Pesquisa inválida.");
  }
}

function validateLink(next, linkedVisit) {
  requireRule(linkedVisit && !linkedVisit.occurrence && next.occurrence?.visitId === linkedVisit.id
    && next.id !== linkedVisit.id && ["client", "code", "city", "tech"].every((key) => next[key] === linkedVisit[key]),
  "A atividade deve estar vinculada à visita de origem.", 403);
}

function validateFutureDate(visit, now) {
  const end = visit.period?.end ?? visit.date.split("/").reverse().join("-");
  requireRule(end >= agendaDay.format(new Date(now)), "A data da visita já passou. Escolha hoje ou uma data futura.");
}

function validateCreation(next, person, linkedVisit, now) {
  requireRule(next.report === undefined && next.draft === undefined && !next.checkedIn && !next.checkinPlace && !next.modules?.length
    && (next.movements === undefined || (Array.isArray(next.movements) && !next.movements.length))
    && next.addenda === undefined && !next.survey && !next.alert && !next.waitingReason,
  "Uma atividade nova não pode trazer dados de execução.");
  if (person.role === "manager") {
    requireRule(next.status === "planned" && !next.occurrence && !next.correction && !next.need,
      "A atividade deve começar em A fazer.");
    validateFutureDate(next, now);
    return;
  }
  requireRule(linkedKinds.has(next.kind) && required(next.need, 2000) && !next.correction?.usedAt,
    "O técnico só pode registrar ocorrências e solicitações vinculadas.", 403);
  validateLink(next, linkedVisit);
  if (next.kind === "Ocorrência") {
    requireRule(next.status === "planned" && linkedVisit.status === "progress" && linkedVisit.checkedIn
      && ["Verificação do técnico", "Relato do mercado"].includes(next.occurrence.source)
      && (next.occurrence.source !== "Relato do mercado" || required(next.occurrence.reporter)) && next.occurrence.intervention,
    "Registre a ocorrência durante uma visita iniciada.");
  } else if (next.kind === "Solicitação da loja") {
    requireRule(next.status === "analysis" && linkedVisit.checkedIn && ["progress", "analysis", "done"].includes(linkedVisit.status)
      && required(next.occurrence.reporter), "Solicitação da loja inválida.");
  } else {
    requireRule(next.status === "analysis" && linkedVisit.report && ["analysis", "done"].includes(linkedVisit.status)
      && linkedVisit.modules?.some((item) => item.id === next.correction.moduleId),
    "Só é possível solicitar edição de atividades enviadas para revisão.");
  }
}

function validateManager(next, previous, context, now) {
  ensureUnchanged(next, previous, managementFields);
  if (previous.checkedIn || previous.report || previous.occurrence) {
    // Sem isso, uma visita iniciada por quem foi desativado não teria como ser concluída.
    const orphan = context.technicianInactive && !previous.report && !previous.occurrence;
    ensureUnchanged(next, previous, ["status", "waitingReason", "guidance", "survey", "movements", ...(orphan ? ["tech"] : [])]);
  }
  if (next.date !== previous.date || !isDeepStrictEqual(next.period, previous.period)) validateFutureDate(next, now);
  const renewal = previous.survey && next.survey && next.survey.token !== previous.survey.token
    && pesquisaVencida(previous.survey, now);
  if (previous.survey && !renewal) {
    requireRule(isDeepStrictEqual(next.survey, previous.survey), "A resposta da pesquisa é preservada.", 403);
  } else if (next.survey) {
    requireRule(previous.report && ["analysis", "done"].includes(next.status)
      && next.survey.stars === undefined && next.survey.feedback === undefined && next.survey.answers === undefined,
    "A pesquisa só pode ser emitida após o envio da visita.");
  }
  if (next.status === previous.status) return;
  const waitingFrom = previous.movements?.at(-1);
  const resumeStatus = waitingFrom?.to === "waiting" && states.includes(waitingFrom.from)
    ? waitingFrom.from : previous.report ? "analysis" : previous.checkedIn ? "progress" : "planned";
  const allowed = (next.status === "waiting" && previous.status !== "done")
    || (previous.status === "waiting" && next.status === resumeStatus)
    || (previous.status === "analysis" && next.status === "done" && (previous.report || previous.occurrence))
    || (previous.kind === "Ocorrência" && ((previous.status === "planned" && next.status === "progress")
      || (["planned", "progress"].includes(previous.status) && next.status === "analysis")));
  requireRule(allowed, "Movimentação não permitida para esta atividade.", 409);
}

function validateAddendum(next, previous, moduleId, checklist) {
  const fields = reportModuleFields[moduleId];
  ensureUnchanged(next, previous, ["sentAt", "photos", "evidenceCount", "checks", ...fields]);
  const beforePhotos = previous.photos ?? [];
  const afterPhotos = next.photos ?? [];
  const changedPhotos = Array.from({ length: Math.max(beforePhotos.length, afterPhotos.length) }, (_, index) => index)
    .filter((index) => (beforePhotos[index] || "") !== (afterPhotos[index] || ""));
  requireRule(changedPhotos.every((index) => moduleId === 6 ? index >= 2 : [1, 2].includes(moduleId) && index === moduleId - 1),
    "O adendo contém fotos de outra atividade.", 403);

  const labels = new Set(moduleQuestions(checklist, moduleId).map(([label]) => label));
  const before = new Map((previous.checks ?? []).map((answer) => [answer.question, answer]));
  const after = new Map((next.checks ?? []).map((answer) => [answer.question, answer]));
  const changedQuestions = [...new Set([...before.keys(), ...after.keys()])]
    .filter((label) => !isDeepStrictEqual(before.get(label), after.get(label)));
  requireRule(changedQuestions.every((label) => labels.has(label)), "O adendo contém respostas de outra atividade.", 403);
  requireRule(changedPhotos.length || changedQuestions.length || fields.some((field) => !isDeepStrictEqual(next[field], previous[field])),
    "Informe uma alteração para o adendo.");
  validateModule(next, moduleId, checklist);
}

function validateTechnician(next, previous, context, person, now) {
  if (previous.correction) {
    ensureUnchanged(next, previous, ["correction"]);
    const { linkedVisit, approvedCorrection } = context;
    requireRule(previous.status === "done" && !previous.correction.usedAt && next.correction?.usedAt
      && approvedCorrection?.id === previous.id && isDeepStrictEqual(next.correction.visitId, previous.correction.visitId)
      && next.correction.moduleId === previous.correction.moduleId && linkedVisit?.id === previous.correction.visitId
      && linkedVisit.report && linkedVisit.modules?.some((item) => item.id === previous.correction.moduleId),
    "O pedido só pode ser consumido com o adendo correspondente.", 409);
    return { ...next, correction: { ...previous.correction, usedAt: now } };
  }
  if (previous.kind === "Solicitação da loja") {
    ensureUnchanged(next, previous, ["need", "occurrence", "status"]);
    validateLink(next, context.linkedVisit);
    ensureUnchanged(next.occurrence, previous.occurrence, ["reporter", "createdAt"]);
    requireRule(next.status === "analysis" && ["analysis", "done"].includes(previous.status)
      && required(next.need, 2000) && required(next.occurrence.reporter), "Solicitação da loja inválida.", 409);
    return { ...next, occurrence: { ...next.occurrence, createdAt: previous.occurrence.createdAt } };
  }
  requireRule(!previous.occurrence, "Somente a gestão pode movimentar uma ocorrência.", 403);
  ensureUnchanged(next, previous, fieldFields);
  if (previous.report) {
    const approval = context.approvedCorrection;
    const details = approval?.correction;
    requireRule(approval?.status === "done" && approval.tech === person.name && !details?.usedAt
      && details?.visitId === previous.id && ["analysis", "done"].includes(previous.status) && next.status === "analysis"
      && next.report && next.checkedIn === previous.checkedIn && isDeepStrictEqual(next.draft, previous.draft)
      && isDeepStrictEqual(next.checkinPlace, previous.checkinPlace)
      && next.modules?.length === previous.modules?.length
      && next.modules?.every((item, index) => item.id === details.moduleId || isDeepStrictEqual(item, previous.modules[index])),
    "A visita enviada é imutável. Solicite autorização para registrar um adendo.", 403);
    validateReport(next.report);
    const lastReport = previous.addenda?.at(-1)?.report ?? previous.report;
    validateAddendum(next.report, lastReport, details.moduleId, context.checklist);
    return { ...next, report: previous.report, modules: previous.modules, addenda: [...(previous.addenda ?? []), {
      correctionId: approval.id, moduleId: details.moduleId, authorId: person.id, at: now,
      reason: approval.need, report: { ...next.report, sentAt: now },
    }] };
  }
  if (previous.status === "planned") {
    requireRule(next.status === "progress" && next.checkedIn && !next.draft && !next.report && !next.modules?.length,
      "Faça o check-in para iniciar a visita.", 409);
    const today = agendaDay.format(new Date(now));
    const start = previous.period?.start ?? previous.date.split("/").reverse().join("-");
    const end = previous.period?.end ?? start;
    requireRule(start <= today && today <= end, "O check-in deve ocorrer na data ou no período agendado.", 409);
    return next;
  }
  // A localização é registrada uma única vez, no check-in.
  requireRule(isDeepStrictEqual(next.checkinPlace, previous.checkinPlace), "A localização do check-in não pode ser alterada.", 403);
  requireRule(previous.status === "progress" && previous.checkedIn && next.checkedIn
    && ["progress", "analysis"].includes(next.status), "A visita não está disponível para execução.", 409);
  const previousModules = previous.modules ?? [];
  const modules = next.modules ?? [];
  requireRule(modules.length >= previousModules.length && modules.length <= previousModules.length + 1,
    "Salve uma atividade por vez.", 409);
  if (next.status === "analysis") {
    requireRule(next.report && !next.draft && modules.length === moduleOrder.length && previousModules.length >= moduleOrder.length - 1,
      "Conclua as atividades para enviar a visita.", 409);
    validateCompletedModules(next.report, modules, context.checklist);
    return { ...next, report: { ...next.report, sentAt: now }, modules: stampModules(modules, previousModules, now) };
  }
  requireRule(!next.report && next.draft && modules.length > 0 && modules.length < moduleOrder.length, "Salve as respostas como rascunho.");
  validateCompletedModules(next.draft, modules, context.checklist);
  return { ...next, draft: { ...next.draft, sentAt: now }, modules: stampModules(modules, previousModules, now) };
}

function stampModules(modules, previousModules, now) {
  return modules.map((item, index) => previousModules[index] ?? { id: item.id, savedAt: now });
}

export function validarVisita(next, previous, person, context = {}) {
  requireRule(person && ["manager", "tech"].includes(person.role) && idNumber(next?.id), "Operação sem autorização.", 403);
  if (person.role === "tech") {
    requireRule(next.tech === person.name && (!previous || previous.tech === person.name),
      "Esta atividade está fora do seu escopo.", 403);
  }
  validateVisitShape(next);
  const now = (context.now ?? new Date()).toISOString();
  context = { checklist: defaultChecklist, ...context };
  if (!previous) {
    validateCreation(next, person, context.linkedVisit, now);
    return next.occurrence ? { ...next, occurrence: { ...next.occurrence, createdAt: now } } : next;
  }
  requireRule(previous.id === next.id, "Atividade inválida.");
  let data = next;
  if (person.role === "manager") validateManager(next, previous, context, now);
  else {
    data = validateTechnician(next, previous, context, person, now);
    const known = fotosDe(previous);
    requireRule([...fotosDe(next)].every(([key, value]) => known.has(key) || hasPlace(value)),
      "Foto sem localização. Atualize o aplicativo, permita a localização e tire a foto novamente.");
  }

  // A etapa é a intenção do cliente. O histórico e os horários são do servidor.
  const movements = previous.movements ?? [];
  if (previous.status !== data.status) {
    requireRule(movements.length < 500, "A atividade atingiu o limite de movimentações.", 409);
    data = { ...data, movements: [...movements, {
      from: previous.status, to: data.status, at: now,
      ...(data.status === "waiting" ? { reason: data.waitingReason.trim() } : {}),
    }] };
  } else {
    data = { ...data, movements };
  }
  if (data.status !== "waiting") delete data.waitingReason;
  return data;
}

export function validarChecklist(config) {
  requireRule(shape(config, ["1", "2", "3", "4", "5"]), "Módulos do checklist inválidos.");
  const unique = new Set();
  for (const key of ["1", "2", "3", "4", "5"]) {
    const questions = config[key];
    requireRule(Array.isArray(questions) && questions.length <= 25, "Quantidade de perguntas inválida.");
    for (const question of questions) {
      requireRule(Array.isArray(question) && question.length === 2 && required(question[0])
        && required(question[1], 1500) && !unique.has(question[0].trim())
        && !Object.hasOwn(Object.prototype, question[0].trim())
        && (!checklistModules.includes(Number(key)) || !defaultChecklist[4].some(([label]) => label === question[0].trim())),
      "Pergunta repetida ou inválida.");
      unique.add(question[0].trim());
    }
  }
}
