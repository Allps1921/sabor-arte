import { useEffect, useRef, useState, type FormEvent } from "react";
import logo from "./assets/sabor-e-arte-logo.png";
import { Selo, useQuadros, type Quadro } from "./quadros";
import { ThemeChoice } from "./tema";

export type Person = { id: string; email: string; name: string; role: "manager" | "tech" };
type Revision<T> = { data: T; revision: number };
export type Operation<V, C> = {
  person: Person;
  people: { id: string; name: string }[];
  visits: Revision<V>[];
  checklist: Revision<C> | null;
  catalog: { clientes?: Revision<unknown[]>; produtos?: Revision<unknown[]> };
};
export const demo = import.meta.env.DEV || import.meta.env.MODE === "demo";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function request<T>(route: string, data?: unknown, key?: string, background = false): Promise<T> {
  const response = await fetch("/api/" + route, {
    method: data === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: data === undefined ? { "X-Sabor-Fotos": "referencia", ...(background ? { "X-Sabor-Fundo": "1" } : {}) } : {
      "X-Sabor-Fotos": "referencia",
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) throw new ApiError(response.status, payload?.error ?? "Serviço indisponível.");
  return payload;
}

export function useOperation<V, C>(enabled: boolean) {
  const [operation, setOperation] = useState<Operation<V, C> | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Sessão encerrada no servidor ou por inatividade. A tela fica oculta e só volta
  // depois de um novo login. Se outra pessoa entrar, a área de trabalho é recriada
  // e o que estava só em memória é descartado.
  const [locked, setLocked] = useState(false);
  // Conta entradas confirmadas pelo servidor. Uma sessão retomada ao recarregar não conta.
  const [entries, setEntries] = useState(0);
  const session = useRef(0);

  function expire(message = "Sua sessão expirou. Entre novamente para continuar.") {
    session.current++;
    setLocked(true);
    setError(message);
  }

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const generation = session.current;
    request<Operation<V, C>>("operacao").then((state) => {
      if (active && generation === session.current) setOperation(state);
    }).catch((failure) => {
      if (active && failure.status !== 401) setError("Não foi possível carregar a operação.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [enabled]);

  useEffect(() => {
    if (!operation || locked) return;
    const expiration = window.setTimeout(() => {
      expire("Sua sessão expirou por inatividade. Entre novamente para continuar.");
    }, 30 * 60 * 1000);
    return () => window.clearTimeout(expiration);
  }, [operation, locked]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const generation = ++session.current;
    setBusy(true);
    setError("");
    try {
      await request("login", { email: fields.get("email"), password: fields.get("password") });
      const state = await request<Operation<V, C>>("operacao");
      if (generation !== session.current) return;
      setOperation(state);
      setLocked(false);
      setEntries((count) => count + 1);
      form.reset();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    const generation = ++session.current;
    try {
      await request("logout", {});
      if (generation !== session.current) return;
      session.current++;
      setOperation(null);
      setLocked(false);
      setError("");
    } catch {
      setError("Não foi possível encerrar a sessão. Verifique a conexão e tente novamente.");
    }
  }

  // Com a sessão já bloqueada, descartar limpa a memória mesmo sem rede. O cookie
  // restante não reabre nada: o servidor já recusa a sessão expirada.
  async function discard() {
    const generation = ++session.current;
    try { await request("logout", {}); } catch { /* A sessão já foi recusada pelo servidor. */ }
    if (generation !== session.current) return;
    session.current++;
    setOperation(null);
    setLocked(false);
    setError("");
  }

  return { operation, setOperation, loading, error, setError, busy, login, logout, locked, entries, expire, discard, session };
}

const ENTRY_SCENE: Quadro[] = [
  { alvo: ".entry-brand img", de: { opacity: 0, transform: "translateY(12px) scale(0.94)" }, duracao: 460 },
  { alvo: ".entry-card", de: { opacity: 0, transform: "translateY(18px)" }, inicio: 70, duracao: 420 },
];
const FORM_SCENE: Quadro[] = [
  { alvo: ":scope > *", de: { opacity: 0, transform: "translateY(10px)" }, inicio: 110, passo: 45, duracao: 300 },
];

export function SignIn({ loading, busy, error, onSubmit, resume, onDiscard, email = "" }: {
  loading: boolean; busy: boolean; error: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  resume?: { name: string }; onDiscard?: () => void; email?: string;
}) {
  const scene = useRef<HTMLElement>(null);
  const fields = useRef<HTMLFormElement>(null);
  useQuadros(scene, ENTRY_SCENE);
  useQuadros(fields, FORM_SCENE, !loading);
  return <main className="entry" ref={scene}>
    <section className="entry-brand" aria-label="Sabor e Arte +Gestão">
      <img src={logo} alt="Sabor e Arte" />
    </section>
    <section className="entry-panel">
      <ThemeChoice className="entry-theme" />
      <div className="entry-card">
        <h1>{resume ? "Sessão encerrada" : "Entrar"}</h1>
        {resume ? <p className="entry-lead">
          O que não foi confirmado pelo servidor continua só nesta tela. Entre novamente como <b>{resume.name}</b> para
          retomar. Outra conta descarta esse conteúdo.
        </p> : null}
        {loading ? <p className="entry-loading" role="status">Carregando operação…</p> : <form ref={fields} onSubmit={onSubmit} className="entry-form">
          <label>E-mail<input name="email" type="email" defaultValue={email} autoComplete="username" inputMode="email" autoCapitalize="none" required /></label>
          <label>Senha<input name="password" type="password" autoComplete="current-password" autoFocus={!!email} required /></label>
          {error && <p className="entry-error" role="alert">{error}</p>}
          <button className="primary" type="submit" disabled={busy} data-sending={busy}>{busy ? "Entrando…" : "Entrar"}</button>
          {onDiscard && <button className="secondary" type="button" disabled={busy} onClick={onDiscard}>Descartar e sair</button>}
        </form>}
      </div>
    </section>
  </main>;
}

const ACCESS_SCENE: Quadro[] = [
  { alvo: ":scope > :not(.selo)", de: { opacity: 0, transform: "translateY(10px)" }, inicio: 180, passo: 70, duracao: 320 },
];

export function SetPassword({ code, onEnter }: { code: string; onEnter: (email: string) => void }) {
  const scene = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  useQuadros(scene, ENTRY_SCENE);
  useQuadros(card, ACCESS_SCENE, !!email);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = fields.get("password");
    if (password !== fields.get("confirm")) return setError("As senhas não são iguais.");
    setBusy(true);
    setError("");
    try {
      setEmail((await request<{ email: string }>("senha", { code, password })).email);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Não foi possível salvar a senha.");
    } finally {
      setBusy(false);
    }
  }
  return <main className="entry" ref={scene}>
    <section className="entry-brand" aria-label="Sabor e Arte +Gestão">
      <img src={logo} alt="Sabor e Arte" />
    </section>
    <section className="entry-panel">
      <ThemeChoice className="entry-theme" />
      <div className="entry-card" ref={card}>
        {email && <Selo />}
        <h1>{email ? "Senha criada" : "Crie sua senha"}</h1>
        {email ? <>
          <p className="entry-lead">Entre com o e-mail <b>{email}</b> e a senha que você criou.</p>
          <div className="entry-form"><button className="primary" type="button" onClick={() => onEnter(email)}>Entrar</button></div>
        </> : <form onSubmit={submit} className="entry-form">
          <label>Nova senha<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required /></label>
          <label>Repita a senha<input name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={72} required /></label>
          {error && <p className="entry-error" role="alert">{error}</p>}
          <button className="primary" type="submit" disabled={busy} data-sending={busy}>{busy ? "Salvando…" : "Salvar senha"}</button>
        </form>}
      </div>
    </section>
  </main>;
}

export function InviteForm({ onInvited }: { onInvited: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const invite = await request<{ link: string }>("convites", Object.fromEntries(fields));
      setLink(invite.link);
      setCopied(false);
      onInvited();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Não foi possível criar o convite.");
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={submit}>
    <div className="form-grid">
      <label className="full">Nome<input name="name" required maxLength={120} autoComplete="off" /></label>
      <label className="full">E-mail<input name="email" type="email" required maxLength={254} autoComplete="off" autoCapitalize="none" /></label>
      <label className="full">Perfil<select name="role" defaultValue="tech"><option value="tech">Técnico</option><option value="manager">Gestor (acesso total)</option></select></label>
      {link && <label className="full">Link de uso único, válido por 72 horas<input readOnly value={link} onFocus={(event) => event.target.select()} /></label>}
    </div>
    <p role="status">{copied ? "Link copiado." : link ? "Envie somente para a própria pessoa." : "Para quem já tem acesso, gera um link para trocar a senha."}</p>
    {error && <p className="entry-error" role="alert">{error}</p>}
    <div className="modal-actions">
      {link && <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setError("Selecione o link e copie."))}>Copiar link</button>}
      <button className="primary" type="submit" disabled={busy}>{busy ? "Gerando…" : "Gerar link"}</button>
    </div>
  </form>;
}

export function RenewLink({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  async function renew() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setLink((await request<{ link: string }>("convites", { id })).link);
      setCopied(false);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Não foi possível gerar o link.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="board-edit-fields" aria-label="Acesso">
    <h3>Acesso</h3>
    <p>Para senha esquecida ou link perdido ou vencido. O link anterior deixa de valer.</p>
    {link && <div className="form-grid">
      <label className="full">Link de uso único, válido por 72 horas<input readOnly value={link} onFocus={(event) => event.target.select()} /></label>
    </div>}
    <p role="status">{copied ? "Link copiado." : link ? "Envie somente para a própria pessoa." : ""}</p>
    {error && <p className="entry-error" role="alert">{error}</p>}
    <div className="modal-actions">
      {link && <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setError("Selecione o link e copie."))}>Copiar link</button>}
      <button className="primary" type="button" disabled={busy} onClick={renew}>{busy ? "Gerando…" : "Gerar novo link"}</button>
    </div>
  </section>;
}

export function ManageTechnician({ id, name, openVisits, onChanged }: { id: string; name: string; openVisits: number; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  async function send(change: { action: "rename"; name: string } | { action: "deactivate" }) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request("pessoas", { id, ...change });
      onChanged();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Não foi possível alterar o cadastro.");
      setBusy(false);
    }
  }
  return <section className="board-edit-fields" aria-label="Cadastro">
    <h3>Cadastro</h3>
    <form onSubmit={(event) => {
      event.preventDefault();
      void send({ action: "rename", name: String(new FormData(event.currentTarget).get("name")) });
    }}>
      <div className="form-grid">
        <label className="full">Nome<input name="name" required maxLength={120} defaultValue={name} autoComplete="off" /></label>
      </div>
      <div className="modal-actions"><button className="primary" type="submit" disabled={busy}>Salvar nome</button></div>
    </form>
    <p>{confirming
      ? `Desativar ${name}? O acesso é encerrado agora e não há como reativar por aqui.${openVisits
        ? ` ${openVisits === 1 ? "Há 1 visita em aberto" : `Há ${openVisits} visitas em aberto`}: depois, escolha outro responsável em Operações.` : ""}`
      : "E-mail errado? Desative este cadastro e convide novamente com o e-mail certo."}</p>
    {error && <p className="entry-error" role="alert">{error}</p>}
    <div className="modal-actions">
      {confirming && <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button>}
      <button type="button" disabled={busy} onClick={() => confirming ? void send({ action: "deactivate" }) : setConfirming(true)}>
        {confirming ? "Confirmar desativação" : "Desativar cadastro"}
      </button>
    </div>
  </section>;
}
