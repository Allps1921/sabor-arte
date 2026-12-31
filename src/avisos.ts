// Avisos do gestor, calculados a partir do que o servidor já grava em cada visita:
// movimentações do quadro, atividades salvas, novos registros do técnico e atraso.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Visita = {
  id: number; client: string; tech: string; date: string; time: string; status: string; checkedIn?: boolean;
  period?: { start: string; end: string };
  movements?: { from: string; to: string; at: string }[];
  modules?: { id: number; savedAt: string }[];
  occurrence?: { title: string; createdAt: string };
  checkinPlace?: { status: string; meters?: number; reason?: string };
  draft?: Lote; report?: Lote; addenda?: { report: Lote }[];
};
type Lote = { lot?: string; expiry?: string; sentAt?: string };

export type Aviso = { key: string; visitId: number; at: string; title: string; text: string; urgente?: "atraso" | "validade" | "local" };

const ETAPAS: Record<string, string> = { planned: "A fazer", progress: "Em andamento", waiting: "Aguardando", analysis: "Em revisão", done: "Concluído" };
export const TOLERANCIA_MINUTOS = 15;
export const DIAS_DE_VALIDADE = 7;

const diaEmSaoPaulo = (value: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(value);
const diasEntre = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export const diasParaVencer = (expiry: string, filledAt = new Date()) => diasEntre(diaEmSaoPaulo(filledAt), expiry);

/** Lote que, na data do preenchimento, estava vencido ou a até 7 dias de vencer. */
function validadeProxima(visit: Visita, now: Date) {
  const data = visit.addenda?.[visit.addenda.length - 1]?.report ?? visit.report ?? visit.draft;
  const at = visit.modules?.find((item) => item.id === 2)?.savedAt ?? data?.sentAt;
  if (!data?.expiry || !/^\d{4}-\d{2}-\d{2}$/.test(data.expiry) || !at || Number.isNaN(Date.parse(at))) return null;
  const days = diasParaVencer(data.expiry, new Date(at));
  // Depois de aprovada e com o lote já vencido, não há mais o que acompanhar.
  if (days > DIAS_DE_VALIDADE || (visit.status === "done" && data.expiry < diaEmSaoPaulo(now))) return null;
  const date = data.expiry.split("-").reverse().join("/");
  const when = days < 0 ? `venceu em ${date}` : days === 0 ? `vence no dia do preenchimento (${date})` : `vence em ${date}, ${days} ${days === 1 ? "dia" : "dias"} após o preenchimento`;
  return { at, expiry: data.expiry, text: `Lote ${data.lot || "sem número"} ${when}. Informado por ${visit.tech}.` };
}

/** Sem check-in 15 min após o horário (ou, em agenda por período, depois do último dia). */
function inicioDoAtraso(visit: Visita): Date | null {
  if (visit.status !== "planned" || visit.checkedIn || visit.occurrence) return null;
  // O Brasil não usa horário de verão desde 2019: São Paulo fica em UTC−3.
  if (visit.period && visit.period.start !== visit.period.end) return new Date(`${visit.period.end}T23:59:00-03:00`);
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(visit.date);
  if (!parts) return null;
  const at = new Date(`${parts[3]}-${parts[2]}-${parts[1]}T${visit.time}:00-03:00`);
  return Number.isNaN(at.valueOf()) ? null : new Date(at.valueOf() + TOLERANCIA_MINUTOS * 60_000);
}

export function avisosDe(visits: Visita[], now: Date, atividade: (id: number) => string): Aviso[] {
  const list: Aviso[] = [];
  for (const visit of visits) {
    const add = (suffix: string, at: string, title: string, text: string, urgente?: Aviso["urgente"]) =>
      list.push({ key: `${visit.id}:${suffix}`, visitId: visit.id, at, title, text, urgente });
    for (const move of visit.movements ?? []) {
      const opening = move.from === "planned" && move.to === "progress" && !visit.occurrence;
      add(`mov:${move.at}`, move.at, opening ? `Atendimento iniciado: ${visit.client}` : `${visit.client}: ${ETAPAS[move.to] ?? move.to}`,
        opening ? `${visit.tech} fez o check-in.` : `Cartão movido de ${ETAPAS[move.from] ?? move.from} para ${ETAPAS[move.to] ?? move.to}.`);
    }
    for (const [index, item] of (visit.modules ?? []).entries()) {
      add(`mod:${item.id}`, item.savedAt, `${visit.client}: atividade salva`, `${visit.tech} salvou “${atividade(item.id)}” (${index + 1} de 6).`);
    }
    if (visit.occurrence) add("novo", visit.occurrence.createdAt, `Novo registro: ${visit.client}`, `${visit.occurrence.title} (${visit.tech})`);
    const late = inicioDoAtraso(visit);
    if (late && late <= now) add("atraso", late.toISOString(), `Atraso: ${visit.client}`, `${visit.tech} ainda não fez o check-in (previsto ${visit.date} ${visit.time}).`, "atraso");
    const where = visit.checkinPlace;
    const startedAt = visit.movements?.find((move) => move.from === "planned" && move.to === "progress")?.at;
    if (where && where.status !== "perto" && startedAt && visit.status !== "done") {
      const far = where.meters === undefined ? "" : where.meters < 1000 ? `${where.meters} m` : `${(where.meters / 1000).toFixed(1).replace(".", ",")} km`;
      if (where.status === "sem-ponto") add("local", startedAt, `Distância não conferida: ${visit.client}`, "O cadastro da loja não tem o ponto do CEP. Edite e salve o cliente.");
      else add("local", startedAt, `Check-in fora da loja: ${visit.client}`,
        `${visit.tech} ${where.status === "longe" ? `estava a cerca de ${far} do CEP` : where.status === "imprecisa" ? "estava com localização imprecisa" : "estava sem localização"}. Motivo: ${where.reason}`, "local");
    }
    const expiring = validadeProxima(visit, now);
    if (expiring) add(`validade:${expiring.expiry}`, expiring.at, `Validade próxima: ${visit.client}`, expiring.text, "validade");
  }
  return list.sort((a, b) => b.at.localeCompare(a.at));
}

const podeAvisarNoSistema = () => typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;

async function avisarNoSistema(aviso: Aviso) {
  if (!podeAvisarNoSistema() || Notification.permission !== "granted" || document.visibilityState === "visible") return;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(aviso.title, { body: aviso.text, tag: aviso.key, icon: "/favicon.png" });
  } catch { /* Sem suporte: o aviso continua no sino do app. */ }
}

/**
 * `ler` busca a operação; recebe `true` quando ninguém mexeu na tela desde a última
 * leitura, para a consulta automática não manter a sessão aberta para sempre.
 */
export function useAvisos(visits: Visita[], enabled: boolean, atividade: (id: number) => string,
  ler: (ocioso: boolean) => void, anunciar: (text: string) => void) {
  const [now, setNow] = useState(() => new Date());
  const [unread, setUnread] = useState<string[]>([]);
  const [, setAsked] = useState("");
  const permission = podeAvisarNoSistema() ? Notification.permission : "unsupported";
  const known = useRef<Set<string> | null>(null);
  const touched = useRef(false);
  const callbacks = useRef({ ler, anunciar, atividade });
  callbacks.current = { ler, anunciar, atividade };

  const list = useMemo(() => enabled ? avisosDe(visits, now, callbacks.current.atividade) : [], [visits, now, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const mark = () => { touched.current = true; };
    document.addEventListener("pointerdown", mark);
    document.addEventListener("keydown", mark);
    const timer = window.setInterval(() => {
      setNow(new Date());
      if (navigator.onLine) { callbacks.current.ler(!touched.current); touched.current = false; }
    }, 20_000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("pointerdown", mark);
      document.removeEventListener("keydown", mark);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (!known.current) {
      // Primeira leitura: o que já aconteceu fica no histórico; só as pendências atuais (atraso e validade) contam como novas.
      known.current = new Set(list.map((item) => item.key));
      setUnread(list.filter((item) => item.urgente).map((item) => item.key));
      return;
    }
    const fresh = list.filter((item) => !known.current!.has(item.key));
    if (!fresh.length) return;
    for (const item of fresh) { known.current.add(item.key); void avisarNoSistema(item); }
    setUnread((current) => [...fresh.map((item) => item.key), ...current]);
    callbacks.current.anunciar(fresh.length === 1 ? `${fresh[0].title}. ${fresh[0].text}` : `${fresh.length} novidades no quadro. ${(fresh.find((item) => item.urgente) ?? fresh[0]).title}.`);
  }, [list, enabled]);

  /** Mudanças feitas pelo próprio gestor não viram aviso. */
  const ignorar = useCallback((changed: Visita[]) => {
    for (const item of avisosDe(changed, new Date(), callbacks.current.atividade)) if (item.urgente !== "atraso") known.current?.add(item.key);
  }, []);
  const pendentes = unread.filter((key) => list.some((item) => item.key === key));
  return {
    list, unread: pendentes, ignorar, permission,
    markRead: () => setUnread([]),
    askPermission: async () => { if (podeAvisarNoSistema()) setAsked(await Notification.requestPermission()); },
  };
}
