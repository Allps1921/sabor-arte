import { useCallback, createContext, useContext, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { ApiError, InviteForm, ManageTechnician, RenewLink, SetPassword, SignIn, demo, request, useOperation, type Operation } from "./operacao";
import { Apresentacao, Cortina, Selo, apresentacaoVista, useQuadros, type Quadro } from "./quadros";
import { currentPosition, formatCep, formatCnpj, proximity, stampPlace, useLocationGate, type CheckinPlace } from "./local";
import { DIAS_DE_VALIDADE, avisosDe, diasParaVencer, useAvisos } from "./avisos";
import { useArrasteParaFechar } from "./arraste";
import { DOCUMENTOS, Documento } from "./textos";
import { Foto, FotosContext, criarFotos } from "./fotos";
import { refazer } from "./reenvio";
import { ThemeChoice, ThemeToggle } from "./tema";
import defaultChecklist from "../shared/checklist.json";
import logo from "./assets/sabor-e-arte-logo.png";

type IconName =
  | "dashboard"
  | "route"
  | "clients"
  | "team"
  | "product"
  | "report"
  | "bell"
  | "search"
  | "filter"
  | "plus"
  | "chevron"
  | "calendar"
  | "map"
  | "clock"
  | "alert"
  | "check"
  | "more"
  | "wifi"
  | "camera"
  | "download"
  | "close"
  | "edit"
  | "box"
  | "chart"
  | "menu"
  | "arrow"
  | "phone"
  | "thermo"
  | "store"
  | "clipboard";
type VisitReport = {
  sentAt: string;
  temperature: string;
  coldNote: string;
  clean: string;
  stockIssue: string;
  lot: string;
  expiry: string;
  production: string[];
  evidenceCount: number;
  photos?: string[];
  feedback?: string;
  checks?: { question: string; answer: string; note?: string; photo?: string; photos?: string[] }[];
  confirmation: { name: string; role: string; punctual: string; stayed: string; satisfied: string };
};
type ChecklistQuestion = [string, string];
type ChecklistConfig = Record<number, ChecklistQuestion[]>;

const productionChecks = [
  "Tempo de fermentação respeitado",
  "Frequência de assamento adequada",
  "Corte e telagem padronizados",
  "Vitrine abastecida e organizada",
];

const fieldChecks: ChecklistConfig = Object.fromEntries(
  Object.entries(defaultChecklist).map(([id, questions]) => [
    id, questions.map(([question, guidance]): ChecklistQuestion => [question, guidance]),
  ]),
);
const visitDateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});
const dateTime = (timestamp: string) => visitDateTime.format(new Date(timestamp));

const visitModules = [
  { id: 5, title: "Qualidade do produto", detail: "Confira a embalagem, a identificação e a validade antes de produzir." },
  { id: 2, title: "Produção", detail: "Registre o lote e acompanhe o preparo." },
  { id: 1, title: "Equipamentos e temperatura", detail: "Confira a conservação, a limpeza e a temperatura do freezer." },
  { id: 3, title: "Preço, exposição e qualidade final", detail: "Confira o preço, a vitrine e o padrão do produto pronto." },
  { id: 4, title: "Encerramento técnico", detail: "Registre o responsável presente e os encaminhamentos observados na visita." },
  { id: 6, title: "Fotos para auditoria", detail: "Fotografe a exposição final e envie a visita para revisão." },
];

type FieldAnswer = { answer: string; note?: string; photo?: string; photos?: string[] };

async function compactEvidence(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 640 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Imagem indisponível");
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", .65);
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Visit = {
  id: number;
  client: string;
  code: string;
  city: string;
  tech: string;
  date: string;
  period?: { label: string; start: string; end: string };
  time: string;
  kind: string;
  status: string;
  alert?: string;
  need?: string;
  report?: VisitReport;
  modules?: { id: number; savedAt: string }[];
  draft?: VisitReport;
  checklistSnapshot?: ChecklistConfig;
  addenda?: { correctionId: number; moduleId: number; authorId: string; at: string; reason: string; report: VisitReport }[];
  checkedIn?: boolean;
  checkinPlace?: CheckinPlace;
  correction?: { visitId: number; moduleId: number; usedAt?: string };
  waitingReason?: string;
  guidance?: string;
  survey?: { token: string; createdAt: string; stars?: number; feedback?: string; answers?: Record<string, string> };
  movements?: { from: string; to: string; at: string; reason?: string }[];
  occurrence?: {
    title: string;
    source: string;
    reporter: string;
    createdAt: string;
    visitId?: number;
    intervention?: { action: string; outcome: string };
  };
};

// Valores vigentes: o último adendo autorizado substitui o relatório original nos números.
// A data continua a do envio, para a visita não mudar de período.
function currentReport(visit: Visit): VisitReport | undefined {
  const latest = visit.addenda?.slice(-1)[0]?.report;
  return visit.report && latest ? { ...latest, sentAt: visit.report.sentAt } : visit.report;
}
const SURVEY_DAYS = 7;
const surveyExpired = (survey: NonNullable<Visit["survey"]>) => !survey.stars
  && !(Date.parse(survey.createdAt) >= Date.now() - SURVEY_DAYS * 86_400_000);

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const p: Record<IconName, React.ReactNode> = {
    dashboard: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="2" />
        <rect x="14" y="3" width="7" height="7" rx="2" />
        <rect x="3" y="14" width="7" height="7" rx="2" />
        <rect x="14" y="14" width="7" height="7" rx="2" />
      </>
    ),
    route: (
      <>
        <circle cx="6" cy="19" r="2" />
        <circle cx="18" cy="5" r="2" />
        <path d="M8 19h3a3 3 0 0 0 3-3V8a3 3 0 0 1 3-3h1" />
      </>
    ),
    clients: (
      <>
        <path d="M3 21V8l9-5 9 5v13M8 21v-5h8v5M8 10h.01M12 10h.01M16 10h.01" />
      </>
    ),
    team: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="8.5" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.2a4 4 0 0 1 0 7.6" />
      </>
    ),
    product: (
      <>
        <path d="m21 8-9 5-9-5 9-5 9 5Z" />
        <path d="m3 8 9 5v9l-9-5V8ZM21 8l-9 5v9l9-5V8Z" />
      </>
    ),
    report: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    filter: <path d="M4 5h16M7 12h10M10 19h4" />,
    plus: <path d="M12 5v14M5 12h14" />,
    chevron: <path d="m9 18 6-6-6-6" />,
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    map: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    alert: (
      <>
        <path d="M12 3 2 21h20L12 3Z" />
        <path d="M12 9v5M12 18h.01" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    more: (
      <>
        <circle cx="5" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="19" cy="12" r="1" />
      </>
    ),
    wifi: (
      <>
        <path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01" />
      </>
    ),
    camera: (
      <>
        <path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10H2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="4" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 21h16" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    edit: (
      <>
        <path d="m4 16-1 5 5-1L19 9l-4-4L4 16ZM13 7l4 4" />
      </>
    ),
    box: (
      <>
        <path d="M4 7h16v13H4zM2 4h20v3H2M12 7v13" />
      </>
    ),
    chart: (
      <>
        <path d="M3 3v18h18" />
        <path d="m6 16 4-5 4 3 5-7" />
      </>
    ),
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    arrow: <path d="m5 12 6 6 8-12" />,
    phone: (
      <>
        <rect x="6" y="2" width="12" height="20" rx="2" />
        <path d="M10 18h4" />
      </>
    ),
    thermo: (
      <>
        <path d="M10 14.8V5a2 2 0 1 1 4 0v9.8a4 4 0 1 1-4 0Z" />
        <path d="M12 11v7" />
      </>
    ),
    store: (
      <>
        <path d="M3 10h18M5 10v11h14V10M3 10l2-6h14l2 6M9 21v-6h6v6" />
      </>
    ),
    clipboard: (
      <>
        <rect x="5" y="4" width="14" height="17" rx="2" />
        <path d="M9 4V2h6v2M9 9h6M9 13h6M9 17h3" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {p[name]}
    </svg>
  );
}

const clients = [
  {
    id: 1,
    name: "Supermercado Avenida",
    code: "CLI-00421",
    cnpj: "45.118.762/0001-09",
    address: "Av. Francisco Glicério, 1432 · Centro, Campinas",
    status: "Em conformidade",
    contract: "Ativo",
    freezers: 3,
    cep: "",
    geo: "-22.9056, -47.0608",
    loss: [5.8, 4.9, 4.2, 3.7, 3.1, 2.8],
  },
  {
    id: 2,
    name: "Hiper Mais",
    code: "CLI-00387",
    cnpj: "08.762.991/0001-40",
    address: "Av. Ruy Rodrigues, 1820 · Ouro Verde, Campinas",
    status: "Visita em andamento",
    contract: "Ativo",
    freezers: 5,
    cep: "",
    geo: "-22.9461, -47.1120",
    loss: [6.1, 6.8, 5.4, 4.8, 4.1, 3.9],
  },
  {
    id: 3,
    name: "Super Rede Norte",
    code: "CLI-00298",
    cnpj: "21.457.006/0001-72",
    address: "R. Maria Tereza Dias, 880 · Barão Geraldo, Campinas",
    status: "Alerta crítico",
    contract: "Ativo",
    freezers: 4,
    cep: "",
    geo: "-22.8243, -47.0779",
    loss: [3.2, 4.1, 5.8, 7.4, 6.9, 8.2],
  },
  {
    id: 4,
    name: "Padaria Imperial",
    code: "CLI-00512",
    cnpj: "39.502.118/0001-14",
    address: "R. São Salvador, 241 · Nova Europa, Campinas",
    status: "Pendente de análise",
    contract: "Renovação",
    freezers: 2,
    cep: "",
    geo: "-22.9239, -47.0422",
    loss: [4.4, 3.9, 4.8, 6.2, 5.7, 6.4],
  },
  {
    id: 5,
    name: "Rede Bom Vizinho",
    code: "CLI-00176",
    cnpj: "12.901.378/0001-68",
    address: "R. Paula Bueno, 765 · Taquaral, Campinas",
    status: "Em conformidade",
    contract: "Ativo",
    freezers: 2,
    cep: "",
    geo: "-22.8828, -47.0556",
    loss: [5.2, 4.7, 4.1, 3.8, 3.5, 3.0],
  },
];
const staff = [
  {
    id: 1,
    name: "Bruno Lima",
    initial: "BL",
    role: "Técnico de Produção",
    status: "Em rota",
    region: "Campinas Norte",
    punctuality: 96,
    visits: 38,
  },
  {
    id: 2,
    name: "Mariana Souza",
    initial: "MS",
    role: "Promotora / Trade",
    status: "Em atendimento",
    region: "Campinas Sul",
    punctuality: 92,
    visits: 34,
  },
  {
    id: 3,
    name: "Paulo Reis",
    initial: "PR",
    role: "Técnico de Produção",
    status: "Disponível",
    region: "Campinas Centro",
    punctuality: 89,
    visits: 41,
  },
  {
    id: 4,
    name: "Camila Torres",
    initial: "CT",
    role: "Promotora / Trade",
    status: "Offline",
    region: "Região Metropolitana",
    punctuality: 94,
    visits: 29,
  },
];
const initialVisits: Visit[] = [
  {
    id: 1,
    client: "Supermercado Avenida",
    code: "CLI-00421",
    city: "Centro · Campinas",
    tech: "Bruno Lima",
    date: "18 Jun",
    time: "13:30",
    kind: "Rotina",
    status: "planned",
  },
  {
    id: 2,
    client: "Rede Bom Vizinho",
    code: "CLI-00176",
    city: "Taquaral · Campinas",
    tech: "Mariana Souza",
    date: "19 Jun",
    time: "08:00",
    kind: "Ação Trade",
    status: "planned",
  },
  {
    id: 3,
    client: "Mercado São Lucas",
    code: "CLI-00405",
    city: "Jd. Flamboyant · Campinas",
    tech: "Paulo Reis",
    date: "Hoje",
    time: "09:30",
    kind: "Rotina",
    status: "route",
  },
  {
    id: 4,
    client: "Empório do Bairro",
    code: "CLI-00311",
    city: "Cambuí · Campinas",
    tech: "Bruno Lima",
    date: "Hoje",
    time: "11:00",
    kind: "Técnica",
    status: "route",
  },
  {
    id: 5,
    client: "Hiper Mais",
    code: "CLI-00387",
    city: "Ouro Verde · Campinas",
    tech: "Mariana Souza",
    date: "Hoje",
    time: "08:42",
    kind: "Trade",
    status: "progress",
    need: "Revisar layout da ação quinzenal",
  },
  {
    id: 6,
    client: "Super Rede Norte",
    code: "CLI-00298",
    city: "Barão Geraldo · Campinas",
    tech: "Paulo Reis",
    date: "Hoje",
    time: "07:55",
    kind: "Rotina",
    status: "analysis",
    alert: "Freezer 02 em -11°C",
    need: "Manutenção urgente do equipamento",
  },
  {
    id: 7,
    client: "Padaria Imperial",
    code: "CLI-00512",
    city: "Nova Europa · Campinas",
    tech: "Mariana Souza",
    date: "Ontem",
    time: "16:20",
    kind: "Rotina",
    status: "analysis",
    alert: "Perdas acima de 8%",
  },
  {
    id: 8,
    client: "Supermercado Família",
    code: "CLI-00363",
    city: "Swift · Campinas",
    tech: "Bruno Lima",
    date: "Hoje",
    time: "07:30",
    kind: "Auditoria",
    status: "done",
  },
];
// O MVP inicia vazio para apresentação e cadastro de dados reais.
const EMPTY_MVP = true;
if (EMPTY_MVP) {
  clients.length = 0;
  staff.length = 0;
  initialVisits.length = 0;
}
const columns = [
  { id: "planned", title: "A fazer", color: "var(--stage-planned)" },
  { id: "progress", title: "Em andamento", color: "var(--stage-progress)" },
  { id: "waiting", title: "Aguardando", color: "var(--stage-waiting)" },
  { id: "analysis", title: "Em revisão", color: "var(--stage-analysis)" },
  { id: "done", title: "Concluído", color: "var(--stage-done)" },
];

const StaffContext = createContext(staff);
const ClientContext = createContext(clients);
type OperationState = Operation<Visit, ChecklistConfig>;
const localId = () => Array.from(crypto.getRandomValues(new Uint8Array(6))).reduce((id, byte) => id * 256 + byte, 1);
type OperationChange = {
  visits?: { data: Visit; revision: number }[];
  checklist?: { data: ChecklistConfig; revision: number };
  catalog?: { kind: "clientes" | "produtos"; data: unknown[]; revision: number };
};

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return hash;
}

function RemoteSurvey({ token }: { token: string }) {
  const [status, setStatus] = useState<"loading" | "open" | "answered" | "unavailable">("loading");
  useEffect(() => {
    let active = true;
    request<{ answered: boolean }>("pesquisa", { token })
      .then(({ answered }) => { if (active) setStatus(answered ? "answered" : "open"); })
      .catch(() => { if (active) setStatus("unavailable"); });
    return () => { active = false; };
  }, [token]);
  if (status === "loading" || status === "answered") return <main className="public-survey">
    <div className="public-survey-card"><h1>{status === "loading" ? "Carregando pesquisa…" : "Avaliação registrada"}</h1></div>
  </main>;
  return <PublicSurvey available={status === "open"} onSubmit={async (stars, feedback, answers) => {
    await request("pesquisa", { token, rating: { stars, feedback, answers } });
  }} />;
}

function App() {
  const hash = useHash();
  const token = hash.startsWith("#pesquisa/") ? hash.slice("#pesquisa/".length) : "";
  const invite = hash.startsWith("#convite=") ? hash.slice("#convite=".length) : "";
  const auth = useOperation<Visit, ChecklistConfig>(!demo && !token && !invite);
  // E-mail de quem acabou de criar a senha, só em memória, para adiantar o login.
  const [newAccess, setNewAccess] = useState("");
  if (!demo && invite) return <SetPassword key={invite} code={invite} onEnter={(email) => {
    setNewAccess(email);
    // Tira o código usado da barra e do histórico, sem recarregar a página.
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }} />;
  if (!demo && token) return <RemoteSurvey key={token} token={token} />;
  if (!demo && !auth.operation) return <SignIn loading={auth.loading} busy={auth.busy} error={auth.error} onSubmit={auth.login} email={newAccess} />;
  // A área de trabalho continua montada e oculta enquanto a sessão está bloqueada,
  // para não perder o que ainda não foi confirmado. A chave pela pessoa recria a
  // árvore quando outra conta entra.
  return <>
    {auth.locked && auth.operation && <SignIn loading={false} busy={auth.busy} error={auth.error} onSubmit={auth.login}
      resume={{ name: auth.operation.person.name }} onDiscard={() => void auth.discard()} />}
    <div className="contents" hidden={auth.locked} inert={auth.locked}>
      <Workspace key={auth.operation?.person.id ?? "demo"} operation={auth.operation} token={token}
        onUpdate={auth.setOperation} session={auth.session} onSessionLost={() => auth.expire()} onLogout={auth.logout}
        authError={auth.locked ? "" : auth.error} />
    </div>
    {auth.entries > 0 && !auth.locked && <Cortina key={auth.entries} />}
  </>;
}

// Na demonstração, as fotos ficam só em memória. O armazenamento do navegador
// guarda a estrutura da visita, nunca a imagem da evidência.
function withoutEvidence(visit: Visit): Visit {
  const strip = (report?: VisitReport) => report && {
    ...report,
    photos: report.photos?.map(() => ""),
    checks: report.checks?.map(({ photo: _photo, photos: _photos, ...check }) => check),
  };
  return {
    ...visit, report: strip(visit.report), draft: strip(visit.draft),
    addenda: visit.addenda?.map((entry) => ({ ...entry, report: strip(entry.report)! })),
  };
}

function useDemoList<T>(key: string, initial: T[]) {
  const [items, setItems] = useState<T[]>(() => {
    if (!demo) return initial;
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      return Array.isArray(saved) ? saved : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => { if (demo) localStorage.setItem(key, JSON.stringify(items)); }, [key, items]);
  return [items, setItems] as const;
}

function Workspace({ operation, token: publicSurveyToken, onUpdate, session, onSessionLost, onLogout, authError }: {
  operation: OperationState | null;
  token: string;
  onUpdate: (data: OperationState | null) => void;
  session: { current: number };
  onSessionLost: () => void;
  onLogout: () => void;
  authError: string;
}) {
  const [managerProfiles, setManagerProfiles] = useDemoList("sabor-e-arte.manager-profile", [{ name: "", role: "" }]);
  const manager = operation ? { name: operation.person.name, role: "Gestor" } : managerProfiles[0] ?? { name: "", role: "" };
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pending, setPending] = useState<"" | "save" | "refresh">("");
  const saving = useRef(false);
  const snapshotRequest = useRef(0);
  // Horário da última leitura confirmada pelo servidor, exibido no painel.
  const [photos] = useState(criarFotos);
  const [lastSync, setLastSync] = useState(() => operation ? new Date().toISOString() : "");
  const accept = (state: OperationState) => { onUpdate(state); setLastSync(new Date().toISOString()); };
  const [saveError, setSaveError] = useState("");
  const [retry, setRetry] = useState<{ change: OperationChange; key: string; message?: string; confirm?: () => void } | null>(null);
  const [fieldConflict, setFieldConflict] = useState(false);
  // Resolve true só quando o servidor devolve o estado gravado. A nova tentativa
  // reutiliza a mesma chave de idempotência: se a primeira gravou, o servidor
  // devolve a leitura atual sem gravar de novo.
  async function persist(intended: OperationChange, retryKey?: string, message = "Alteração salva", confirm?: () => void): Promise<boolean> {
    if (saving.current) return false;
    const generation = session.current;
    let change = intended;
    let key = retryKey ?? crypto.randomUUID();
    let rebased = false;
    saving.current = true;
    snapshotRequest.current++;
    setPending("save");
    setSaveError("");
    setRetry(null);
    try {
      let state: OperationState | undefined;
      while (!state) {
        // Uma nova tentativa repete o mesmo corpo, porque a chave de idempotência é ligada a ele.
        if (!retryKey && intended.visits) change = await photos.aliviar(change, operation?.visits.filter(({ data }) => change.visits?.some((entry) => entry.data.id === data.id)));
        if (generation !== session.current) return false;
        if (new TextEncoder().encode(JSON.stringify(change)).length > 12 * 1024 * 1024) {
          setSaveError("O envio ultrapassa o limite. Remova fotos desta atividade e tente novamente.");
          return false;
        }
        try {
          state = await request<OperationState>("operacao", change, key);
        } catch (failure) {
          if (!(failure instanceof ApiError) || failure.status !== 409 || operation?.person.role !== "tech" || !intended.visits) throw failure;
          const latest = await request<OperationState>("operacao");
          if (generation !== session.current) return false;
          const result = refazer(intended.visits, operation.visits, latest.visits, latest.person.name);
          if (result.situacao === "conflito") { setFieldConflict(true); throw failure; }
          accept(latest);
          if (result.situacao === "ausente") throw new ApiError(409, "Esta visita não está mais na sua rota. Fale com a gestão.");
          if (result.situacao === "pausada") throw new ApiError(409, "A gestão pausou esta visita. Suas respostas continuam nesta tela: salve de novo depois da retomada.");
          if (result.situacao !== "pronta" || rebased) throw failure;
          rebased = true;
          change = { ...intended, visits: result.visits };
          key = crypto.randomUUID();
          retryKey = undefined;
        }
      }
      if (generation !== session.current) return false;
      // O que o próprio gestor moveu não volta como aviso.
      const changed = new Set((change.visits ?? []).map((item) => item.data.id));
      avisos.ignorar((state.visits ?? []).map((row) => row.data).filter((visit) => changed.has(visit.id)));
      accept(state);
      confirm?.();
      notify(message);
      return true;
    } catch (failure) {
      if (generation !== session.current) return false;
      if (failure instanceof ApiError && failure.status === 401) {
        setSaveError("A sessão expirou antes da confirmação. Depois de entrar, toque em Tentar novamente.");
        setRetry({ change, key, message, confirm });
        onSessionLost();
      } else {
        setSaveError(failure instanceof ApiError ? failure.message : "Sem confirmação do servidor. Verifique a conexão; os dados continuam nesta tela.");
        if (failure instanceof ApiError && failure.status === 409) {
          if (operation?.person.role !== "tech") {
            try {
              const updated = await request<OperationState>("operacao");
              if (generation === session.current) accept(updated);
            } catch { /* O aviso permite recarregar. */ }
          }
        } else if (!(failure instanceof ApiError) || failure.status >= 500) setRetry({ change, key, message, confirm });
      }
      return false;
    } finally {
      setPending("");
      saving.current = false;
    }
  }
  const [settingsSection, setSettingsSection] = useState("overview");
  const [demoPeople, setPeople] = useDemoList("sabor-e-arte.staff", staff);
  const people = operation ? operation.people.map((person, index) => ({
    id: index + 1, accountId: person.id, name: person.name, initial: person.name.slice(0, 2).toUpperCase(),
    role: "Técnico", status: "Ativo", region: "", punctuality: 0, visits: 0,
  })) : demoPeople;
  const [demoClients, setDemoClients] = useDemoList("sabor-e-arte.clients", clients);
  const [demoCatalog, setDemoCatalog] = useDemoList<string[]>("sabor-e-arte.products", demoProducts);
  const clientRecords = operation ? (operation.catalog.clientes?.data ?? []) as typeof clients : demoClients;
  const products = operation ? (operation.catalog.produtos?.data ?? []) as string[][] : demoCatalog;
  const [demoChecklist, setDemoChecklist] = useState<ChecklistConfig>(() => {
    if (!demo) return fieldChecks;
    try {
      const saved = JSON.parse(localStorage.getItem("sabor-e-arte.checklist-config") ?? "null");
      if (!saved || typeof saved !== "object") return fieldChecks;
      const merged = Object.fromEntries(Object.entries(fieldChecks).map(([id, defaults]) => {
        const current = Array.isArray(saved[id]) ? saved[id] as ChecklistQuestion[] : [];
        return [id, [...current, ...defaults.filter((item) => !current.some((savedItem) => savedItem[0] === item[0]))]];
      }));
      return { ...merged, 4: [] };
    } catch { return fieldChecks; }
  });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [kanbanTarget, setKanbanTarget] = useState<number | null>(null);
  const [mode, setMode] = useState<"manager" | "tech">(operation?.person.role ?? "manager");
  const [activeVisitId, setActiveVisitId] = useState<number | null>(null);
  // Visita cujo envio o servidor acabou de confirmar, para mostrar o recibo nas rotas.
  const [sentVisitId, setSentVisitId] = useState<number | null>(null);
  const [techSection, setTechSection] = useState<TechSection>("rotas");
  const [active, setActive] = useState(() => {
    const page = window.location.hash.replace("#", "");
    return ["Dashboard", "Operações", "Clientes", "Equipe", "Produtos", "Relatórios"].includes(page)
      ? page
      : "Dashboard";
  });
  const [period, setPeriod] = useState("Mês atual");
  const [region, setRegion] = useState("Todas as regiões");
  const [technician, setTechnician] = useState("Todos os técnicos");
  const [demoVisits, setDemoVisits] = useState<Visit[]>(() => {
    if (!demo) return [];
    try {
      const saved = localStorage.getItem("sabor-e-arte.visits");
      const records: Visit[] = saved ? JSON.parse(saved) : initialVisits;
      return records.map((visit) => visit.status === "route" ? { ...visit, status: "planned" } : visit);
    } catch {
      return initialVisits;
    }
  });
  const visits = operation ? operation.visits.map(({ data }) => data) : demoVisits;
  const checklistConfig = operation ? operation.checklist?.data ?? fieldChecks : demoChecklist;
  function setVisits(update: SetStateAction<Visit[]>, message?: string, confirm?: () => void): Promise<boolean> {
    if (!operation) { setDemoVisits(update); if (message) notify(message); confirm?.(); return Promise.resolve(true); }
    const current = new Map(operation.visits.map((record) => [record.data.id, record]));
    const changes = (typeof update === "function" ? update(visits) : update)
      .filter((data) => current.get(data.id)?.data !== data)
      .map((data) => ({ data, revision: current.get(data.id)?.revision ?? 0 }));
    return changes.length ? persist({ visits: changes }, undefined, message, confirm) : Promise.resolve(false);
  }
  function setChecklistConfig(data: ChecklistConfig): Promise<boolean> {
    if (!operation) { setDemoChecklist(data); notify("Perguntas do checklist atualizadas"); return Promise.resolve(true); }
    return persist({ checklist: { data, revision: operation.checklist?.revision ?? 0 } }, undefined, "Perguntas do checklist atualizadas");
  }
  // A leitura silenciosa (ao voltar para a aba) não bloqueia a tela nem mostra erro:
  // só traz o que outra pessoa gravou. A leitura manual mostra o resultado.
  async function refresh(silent = false, background = false) {
    if (!operation || saving.current || (silent && (pending || operation.person.role === "tech"))) return;
    const requestId = ++snapshotRequest.current;
    const generation = session.current;
    if (!silent) { setPending("refresh"); setSaveError(""); }
    try {
      const state = await request<OperationState>("operacao", undefined, undefined, background);
      if (generation !== session.current || requestId !== snapshotRequest.current) return;
      accept(state);
      if (!silent) notify("Dados atualizados");
    } catch (failure) {
      if (generation !== session.current || requestId !== snapshotRequest.current) return;
      if (failure instanceof ApiError && failure.status === 401) onSessionLost();
      else if (!silent) setSaveError("Não foi possível atualizar a operação. Verifique a conexão e tente novamente.");
    } finally { if (!silent) setPending((value) => value === "refresh" ? "" : value); }
  }
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (!operation) return;
    const onVisible = () => { if (document.visibilityState === "visible") void refreshRef.current(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [!!operation]);
  function saveClients(update: SetStateAction<typeof clients>, message = "Cliente cadastrado", confirm?: () => void): Promise<boolean> {
    const data = typeof update === "function" ? update(clientRecords) : update;
    if (!operation) { setDemoClients(data); notify(message); confirm?.(); return Promise.resolve(true); }
    return persist({ catalog: { kind: "clientes", data, revision: operation.catalog.clientes?.revision ?? 0 } }, undefined, message, confirm);
  }
  function saveProducts(update: SetStateAction<string[][]>, message = "Ficha técnica cadastrada"): Promise<boolean> {
    const data = typeof update === "function" ? update(products) : update;
    if (!operation) { setDemoCatalog(data); notify(message); return Promise.resolve(true); }
    return persist({ catalog: { kind: "produtos", data, revision: operation.catalog.produtos?.revision ?? 0 } }, undefined, message);
  }
  const [alertOnly, setAlertOnly] = useState(false);
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = (s: string) => {
    setToast(s);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  };
  useEffect(() => {
    if (window.location.hash.startsWith("#pesquisa/")) return;
    window.history.replaceState(null, "", `#${active}`);
  }, [active]);
  useEffect(() => { if (demo) localStorage.setItem("sabor-e-arte.visits", JSON.stringify(demoVisits.map(withoutEvidence))); }, [demoVisits]);
  useEffect(() => { if (demo) localStorage.setItem("sabor-e-arte.checklist-config", JSON.stringify(demoChecklist)); }, [demoChecklist]);
  const avisos = useAvisos(visits, operation?.person.role === "manager",
    (id) => visitModules.find((module) => module.id === id)?.title ?? "atividade",
    (idle) => { if (!pending && !retry) void refresh(true, idle); }, notify);
  const operationStatus = <>
    {operation?.person.role === "manager" && <Permissoes personId={operation.person.id} />}
    {pending && <div className="toast" role="status">{pending === "refresh" ? "Atualizando dados do servidor…" : "Salvando no servidor…"}</div>}
    {(saveError || authError) && <div className="operation-error" role="alert">
      <p>{saveError || authError}</p>
      {retry && <button className="secondary" onClick={() => void persist(retry.change, retry.key, retry.message, retry.confirm)}>Tentar novamente</button>}
      {fieldConflict
        ? <button className="secondary" onClick={() => {
            if (window.confirm("Descartar a edição local e carregar a versão mais recente?")) window.location.reload();
          }}>Recarregar versão do servidor</button>
        : <button className="secondary" onClick={() => { setSaveError(""); setRetry(null); }}>Fechar</button>}
    </div>}
  </>;
  if (publicSurveyToken) {
    const surveyVisit = visits.find((visit) => visit.survey?.token === publicSurveyToken);
    return <PublicSurvey visit={surveyVisit} onSubmit={(stars, feedback, answers) => {
      if (!surveyVisit) return;
      setVisits((current) => current.map((visit) => visit.id === surveyVisit.id ? { ...visit, survey: { ...visit.survey!, stars, feedback, answers } } : visit));
    }} />;
  }
  const goAlerts = () => {
    setKanbanTarget(null);
    setAlertOnly(true);
    setActive("Operações");
  };
  const openInKanban = (visit: Visit) => {
    setNotificationsOpen(false);
    setAlertOnly(false);
    setKanbanTarget(visit.id);
    setActive("Operações");
  };
  const activeVisit = visits.find((record) => record.id === activeVisitId);
  if (mode === "tech")
    return <FotosContext.Provider value={photos}><div className="tech-status">{operationStatus}</div><div inert={!!pending || !!retry || fieldConflict}>
      <ClientContext.Provider value={clientRecords}>
      <TechnicianApp
        personId={operation?.person.id ?? "demonstracao"}
        sentVisitId={sentVisitId}
        section={techSection}
        setSection={setTechSection}
        key={activeVisit?.id ?? "routes"}
        visits={visits}
        people={people}
        visit={activeVisit}
        openVisit={(record) => { setSentVisitId(null); setActiveVisitId(record.id); }}
        returnToRoutes={(sent) => { setSentVisitId(sent ? activeVisitId : null); setActiveVisitId(null); window.scrollTo(0, 0); }}
        onExit={operation?.person.role === "tech" ? onLogout : () => setMode("manager")}
        exitLabel={operation?.person.role === "tech" ? "Sair" : "Painel do gestor"}
        onRefresh={operation ? () => void refresh() : undefined}
        remote={!!operation}
        notify={notify}
        checklistConfig={activeVisit?.checklistSnapshot ?? checklistConfig}
        toast={toast}
        onOccurrence={(record, message = "Ocorrência registrada no quadro de operações", confirm) =>
          setVisits((current) => [...current, record], message, confirm)}
        updateVisit={(patch, followUp, correctionId, message, confirm) => setVisits((current) => {
            if (correctionId && !current.some((record) => record.id === correctionId && record.status === "done" && record.correction?.visitId === activeVisit?.id && !record.correction?.usedAt)) return current;
            const updated = current.map((v) => {
              if (v.id === activeVisit?.id) return { ...v, ...patch };
              if (v.id === correctionId && v.correction) return { ...v, correction: { ...v.correction, usedAt: new Date().toISOString() } };
              return v;
            });
            if (!followUp) return updated;
            const existing = current.find((record) => record.kind === "Solicitação da loja" && record.occurrence?.visitId === activeVisit?.id);
            if (!existing) return [...updated, followUp];
            if (existing.need === followUp.need && existing.occurrence?.reporter === followUp.occurrence?.reporter) return updated;
            return updated.map((record) => record.id === existing.id ? {
              ...record, need: followUp.need, occurrence: followUp.occurrence, status: "analysis",
            } : record);
          }, message, confirm)}
      />
      </ClientContext.Provider>
    </div></FotosContext.Provider>;
  const alerts = visits.filter((visit) => visit.status !== "done" && (visit.alert || visit.need));
  // Regiões vêm do cadastro da equipe. No cadastro de acesso atual não há região,
  // então o filtro só aparece quando houver valores reais para escolher.
  const regions = [...new Set(people.map((person) => person.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const regionFilter = regions.includes(region) ? region : "Todas as regiões";
  const technicianFilter = people.some((person) => person.name === technician) ? technician : "Todos os técnicos";
  return (
    <FotosContext.Provider value={photos}>
    <StaffContext.Provider value={people}>
    <ClientContext.Provider value={clientRecords}>
    {operationStatus}
    <div className="app" inert={!!pending || !!retry}>
      <Sidebar active={active} onChange={(page) => { setKanbanTarget(null); setActive(page); }} open={menu} close={closeMenu} manager={manager}
        remote={!!operation} lastSync={lastSync} onSettings={(section) => {
        setMenu(false);
        setSettingsSection(section);
        setSettingsOpen(true);
      }} />
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <main className="manager-main">
        <header className="topbar">
          <button type="button" className="mobile-menu" onClick={() => setMenu(true)} aria-label="Abrir menu" aria-expanded={menu} aria-controls="manager-sidebar">
            <Icon name="menu" />
          </button>
          <div className="context-title">
            <span>+GESTÃO</span>
            <b>{active}</b>
          </div>
          {active === "Dashboard" && <div className="global-filters">
            <label>
              <small>PERÍODO</small>
              <select className="period-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
                <option>Esta semana</option>
                <option>Quinzena atual</option>
                <option>Mês atual</option>
                <option>Mês anterior</option>
              </select>
            </label>
            {regions.length > 0 && <label>
              <small>REGIÃO</small>
              <select value={regionFilter} onChange={(e) => setRegion(e.target.value)}>
                <option>Todas as regiões</option>
                {regions.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>}
            <label>
              <small>TÉCNICO</small>
              <select value={technicianFilter} onChange={(e) => setTechnician(e.target.value)}>
                <option>Todos os técnicos</option>
                {people.map((s) => (
                  <option key={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
          </div>}
          <button
            type="button"
            className={`notify ${notificationsOpen ? "is-open" : ""}`}
            aria-label={`Notificações (${alerts.length + avisos.unread.length})`}
            aria-haspopup="dialog"
            aria-expanded={notificationsOpen}
            onClick={() => setNotificationsOpen((open) => !open)}
          >
            <Icon name="bell" />
            {!!(alerts.length + avisos.unread.length) && <i>{alerts.length + avisos.unread.length}</i>}
          </button>
          <ThemeToggle className="topbar-theme" />
          {operation ? <>
            <button type="button" className="mode-switch" onClick={() => void refresh()}>Atualizar</button>
            <button type="button" className="mode-switch" onClick={onLogout}>Sair</button>
          </> : <button className="mode-switch" onClick={() => setMode("tech")}>
            <Icon name="phone" />
            PWA do técnico
          </button>}
        </header>
        <section className="workspace" data-page={active}>
          {active === "Dashboard" && (
              <Dashboard
                visits={visits}
                openVisit={openInKanban}
                goReports={() => setActive("Relatórios")}
              period={period}
              region={regionFilter}
              technician={technicianFilter}
              goAlerts={goAlerts}
              goOps={() => setActive("Operações")}
            />
          )}
          {active === "Clientes" && <Clients visits={visits} clientRecords={clientRecords} setClientRecords={saveClients} />}
          {active === "Equipe" && <Team editable={!operation} onPeopleChanged={() => void refresh(true)} visits={visits} openVisit={openInKanban} savePerson={(person, previous) => {
            setPeople((current) => previous ? current.map((item) => item.id === person.id ? person : item) : [...current, person]);
            if (previous && previous.name !== person.name) {
              setVisits((current) => current.map((visit) => visit.tech === previous.name ? { ...visit, tech: person.name } : visit));
            }
            notify(previous ? "Colaborador atualizado" : "Colaborador cadastrado");
          }} />}
          {active === "Operações" && (
            <Kanban
              targetId={kanbanTarget}
              clearTarget={() => setKanbanTarget(null)}
              visits={visits}
              setVisits={setVisits}
              alertOnly={alertOnly}
              setAlertOnly={setAlertOnly}
              notify={notify}
            />
          )}
          {active === "Relatórios" && <Reports visits={visits} notify={notify} />}
          {active === "Produtos" && <Products products={products} setProducts={saveProducts} />}
        </section>
      </main>
      {settingsOpen && <Modal key={settingsSection} blurBackdrop title={settingsSection === "overview" ? "Gerenciamento" : settingsSection === "profile" ? "Editar perfil" : settingsSection === "appearance" ? "Aparência" : settingsSection} close={() => setSettingsOpen(false)}>
        {settingsSection === "overview" ? (
          <div className="manager-settings">
            <section>
              <div className="manager-settings-links">
                {[
                  ["Operações", "Criar visitas e acompanhar tarefas no Kanban"],
                  ["Equipe", "Cadastrar colaboradores e editar perfis e regiões"],
                  ["Clientes", "Consultar empresas, equipamentos e histórico"],
                  ["Produtos", "Cadastrar e consultar fichas técnicas"],
                  ["Relatórios", "Filtrar e exportar registros de campo"],
                  ["checklist", "Editar perguntas, orientações e evidências obrigatórias"],
                ].map(([page, description]) => (
                  <button className="secondary" key={page} onClick={() => {
                    setKanbanTarget(null);
                    setAlertOnly(false);
                    setActive(page);
                    setSettingsOpen(false);
                  }}><b>{page}</b><span>{description}</span></button>
                ))}
              </div>
            </section>
          </div>
        ) : settingsSection === "appearance" ? <div className="manager-settings">
          <p>Escolha o tema deste navegador. Em “Sistema”, a interface acompanha a configuração do dispositivo.</p>
          <ThemeChoice />
        </div> : settingsSection === "checklist" ? <ChecklistSettings config={checklistConfig} close={() => setSettingsOpen(false)}
          save={async (config) => { if (await setChecklistConfig(config)) setSettingsOpen(false); }} />
        : settingsSection === "profile" && operation ? <p>Perfil vinculado ao cadastro de acesso.</p> : settingsSection === "profile" ? <form onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const name = String(fields.get("name") ?? "").trim();
          const role = String(fields.get("role") ?? "").trim();
          if (!name || !role) return;
          setManagerProfiles([{ name, role }]);
          setSettingsOpen(false);
          notify("Perfil do gestor atualizado");
        }}>
          <p className="mb-4">Edite o nome e o cargo exibidos no painel deste navegador.</p>
          <div className="form-grid">
            <label className="full">Nome<input name="name" defaultValue={manager.name} required pattern=".*\S.*" maxLength={80} /></label>
            <label className="full">Cargo<input name="role" defaultValue={manager.role} required pattern=".*\S.*" maxLength={80} /></label>
          </div>
          <div className="modal-actions">
            <button type="button" onClick={() => setSettingsOpen(false)}>Cancelar</button>
            <button className="primary" type="submit">Salvar perfil</button>
          </div>
        </form> : (
          <Documento nome={settingsSection} />
        )}
      </Modal>}
      {notificationsOpen && <Modal title="Notificações" close={() => { avisos.markRead(); setNotificationsOpen(false); }}>
        <div className="notification-panel">
          <p className="notification-intro">Acompanhe alertas e solicitações que precisam de atenção no quadro de operações.</p>
          {alerts.length ? <ul className="notification-list">{alerts.map((visit) => (
            <li key={visit.id}><button type="button" className="secondary" onClick={() => openInKanban(visit)}>
              <span className="notification-dot" aria-hidden="true"><Icon name={visit.alert ? "alert" : "bell"} /></span>
              <span><b>{visit.occurrence?.title ?? visit.client}</b><small>{visit.alert ?? visit.need}</small><em>Abrir no Kanban →</em></span>
            </button></li>
          ))}</ul> : <div className="notification-empty"><Icon name="check" /><b>Tudo em dia</b><span>Nenhuma pendência aberta no momento.</span></div>}
          {avisos.permission === "default" && <button type="button" className="secondary" onClick={() => void avisos.askPermission()}>Ativar avisos do navegador</button>}
          {!!avisos.list.length && <>
            <h3>Atividade recente</h3>
            <ul className="notification-list">{avisos.list.slice(0, 30).map((aviso) => {
              const visit = visits.find((item) => item.id === aviso.visitId);
              return <li key={aviso.key} data-unread={avisos.unread.includes(aviso.key)}>
                <button type="button" className="secondary" onClick={() => { avisos.markRead(); if (visit) openInKanban(visit); }}>
                  <span className="notification-dot" aria-hidden="true"><Icon name={aviso.urgente ? "alert" : "bell"} /></span>
                  <span><b>{aviso.title}</b><small>{aviso.text}</small><em>{new Date(aviso.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}</em></span>
                </button>
              </li>;
            })}</ul>
          </>}
        </div>
      </Modal>}
      {toast && (
        <div className="toast">
          <Icon name="check" />
          {toast}
        </div>
      )}
    </div>
    </ClientContext.Provider>
    </StaffContext.Provider>
    </FotosContext.Provider>
  );
}

const clientSurveyQuestions = [
  ["O técnico chegou no horário combinado?", "Pontualidade do atendimento"],
  ["O atendimento realizado correspondeu ao que foi combinado?", "Cumprimento do atendimento"],
  ["O processo de produção foi seguido conforme as orientações técnicas?", "Execução do processo"],
  ["A qualidade dos produtos produzidos ficou dentro do padrão esperado?", "Qualidade do produto"],
  ["O técnico explicou os procedimentos de forma clara?", "Clareza das orientações"],
  ["As necessidades da empresa foram atendidas durante a visita?", "Necessidades da empresa"],
  ["Você ficou satisfeito com o atendimento técnico?", "Satisfação geral"],
] as const;

function PublicSurvey({ visit, available, onSubmit }: {
  visit?: Visit;
  available?: boolean;
  onSubmit: (stars: number, feedback: string, answers: Record<string, string>) => void | Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [stars, setStars] = useState(visit?.survey?.stars ?? 0);
  const [feedback, setFeedback] = useState(visit?.survey?.feedback ?? "");
  const [answers, setAnswers] = useState<Record<string, string>>(visit?.survey?.answers ?? {});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [sent, setSent] = useState(false);
  const starsRef = useRef<HTMLDivElement>(null);
  const setStarsFromPointer = (clientX: number) => {
    const box = starsRef.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    setStars(Math.round(ratio * 10) / 2);
  };
  if (!available && !visit?.survey) return <main className="public-survey public-survey-error"><div className="public-survey-card"><span className="public-survey-brand">SABOR E ARTE · +GESTÃO</span><h1>Pesquisa indisponível</h1><p>Este link não foi encontrado ou já não está disponível.</p></div></main>;
  if (sent) return <main className="public-survey"><div className="public-survey-card public-survey-success"><span className="public-survey-check"><Icon name="check" /></span><h1>Obrigado pela sua avaliação</h1><p>Seu feedback foi registrado e será analisado pela equipe Sabor e Arte.</p></div></main>;
  return <main className="public-survey"><div className="public-survey-card">
    <span className="public-survey-brand">SABOR E ARTE · +GESTÃO</span>
    <h1>Como foi o atendimento?</h1>
    <p className="public-survey-lead">{visit ? <>Avalie a visita técnica realizada em <b>{visit.client}</b>.</> : "Avalie o atendimento da visita técnica."}</p>
    {questionIndex < clientSurveyQuestions.length ? <section className="public-survey-questions" aria-label="Pergunta sobre a visita">
      <div className="public-survey-progress"><span>Pergunta {questionIndex + 1} de {clientSurveyQuestions.length}</span><i><em style={{ width: `${((questionIndex + 1) / clientSurveyQuestions.length) * 100}%` }} /></i></div>
      {(() => { const [question, label] = clientSurveyQuestions[questionIndex]; return <fieldset>
        <legend>{question}</legend>
        <div className="public-survey-options">
          {["Sim", "Não"].map((answer) => <button type="button" key={answer} className={answers[question] === answer ? "selected" : ""} aria-pressed={answers[question] === answer} onClick={() => { setAnswers((current) => ({ ...current, [question]: answer })); setQuestionIndex((index) => Math.min(clientSurveyQuestions.length, index + 1)); }}>{answer}</button>)}
        </div>
        <small>{label}</small>
      </fieldset>; })()}
      {questionIndex > 0 && <button type="button" className="public-survey-back" onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))}>Voltar à pergunta anterior</button>}
    </section> : <>
    <section className="public-survey-questions"><div className="public-survey-progress"><span>Perguntas concluídas</span><i><em style={{ width: "100%" }} /></i></div></section>
    <label className="public-survey-label">Sua avaliação geral</label>
    <div ref={starsRef} className="public-survey-stars" role="slider" aria-label="Avaliação de 0 a 5 estrelas" aria-valuemin={0} aria-valuemax={5} aria-valuenow={stars} tabIndex={0}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setStarsFromPointer(event.clientX); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) setStarsFromPointer(event.clientX); }}
      onKeyDown={(event) => { if (event.key === "ArrowRight") setStars((value) => Math.min(5, value + 0.5)); if (event.key === "ArrowLeft") setStars((value) => Math.max(0, value - 0.5)); }}>
      {[1, 2, 3, 4, 5].map((star) => <button type="button" key={star} className={star <= stars ? "selected" : stars === star - 0.5 ? "half" : ""} onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); setStars(event.clientX - box.left < box.width / 2 ? star - 0.5 : star); }} aria-label={`${star} estrelas; metade esquerda para ${star - 0.5}`}>★</button>)}
    </div>
    <small className="public-survey-score">{stars ? `${stars} ${stars === 1 ? "estrela" : "estrelas"}` : "Toque nas estrelas para avaliar"}</small>
    <label className="public-survey-label" htmlFor="survey-feedback">Conte um pouco mais <span>(opcional)</span></label>
    <textarea id="survey-feedback" value={feedback} maxLength={2000} onChange={(event) => setFeedback(event.target.value)} placeholder="Compartilhe sua percepção sobre o atendimento..." />
    <button className="primary public-survey-submit" disabled={sending || !stars || Object.keys(answers).length < clientSurveyQuestions.length} onClick={async () => {
      setSending(true);
      setError("");
      try { await onSubmit(stars, feedback.trim(), answers); setSent(true); }
      catch { setError("Não foi possível confirmar o envio. Tente novamente."); }
      finally { setSending(false); }
    }}>{sending ? "Enviando…" : "Enviar avaliação"}</button>{error && <p role="alert">{error}</p>}</>}
  </div></main>;
}

function Sidebar({
  manager,
  onSettings,
  active,
  onChange,
  open,
  close,
  remote,
  lastSync,
}: {
  manager: { name: string; role: string };
  onSettings: (section: string) => void;
  active: string;
  onChange: (s: string) => void;
  open: boolean;
  close: () => void;
  remote: boolean;
  lastSync: string;
}) {
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const online = useOnline();
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open, close]);
  const panel = useRef<HTMLElement>(null);
  useArrasteParaFechar(panel, open, close);
  const settingsAnchor = useRef<HTMLDivElement>(null);
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!settingsMenuOpen) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !settingsAnchor.current?.contains(event.target)) setSettingsMenuOpen(false);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSettingsMenuOpen(false);
      settingsTrigger.current?.focus();
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [settingsMenuOpen]);
  const items: [string, IconName, string?][] = [
    ["Dashboard", "dashboard"],
    ["Operações", "route"],
    ["Clientes", "clients"],
    ["Equipe", "team"],
    ["Produtos", "product"],
    ["Relatórios", "report"],
  ];
  return (
    <aside ref={panel} id="manager-sidebar" className={`sidebar ${open ? "open" : ""}`} aria-label="Menu do gestor">
      <button type="button" className="side-close" onClick={close} aria-label="Fechar menu">
        <Icon name="close" />
      </button>
      <div className="brand">
        <img src={logo} alt="Sabor e Arte" />
      </div>
      <span className="side-label">PAINEL DO GESTOR</span>
      <nav>
        {items.map(([l, i, b]) => (
          <button
            type="button"
            key={l}
            className={active === l ? "active" : ""}
            aria-current={active === l ? "page" : undefined}
            onClick={() => {
              onChange(l);
              close();
            }}
          >
            <Icon name={i} />
            <span>{l}</span>
            {b && <b>{b}</b>}
          </button>
        ))}
      </nav>
      <div className="side-status" role="status" data-offline={remote && !online}>
        <span>
          <i></i>{!remote ? "Demonstração local" : online ? "Conectado ao servidor" : "Sem conexão"}
        </span>
        <small>{remote && lastSync ? `Dados lidos às ${new Date(lastSync).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}` : "Dados salvos neste navegador"}</small>
      </div>
      <div className="manager-settings-anchor" ref={settingsAnchor}>
      <button className="user" ref={settingsTrigger} type="button" onClick={() => setSettingsMenuOpen(!settingsMenuOpen)} aria-label="Configurações do gestor" aria-expanded={settingsMenuOpen} aria-controls="manager-settings-options">
        <span className="avatar">{manager.name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("")}</span>
        <span className="user-profile">
          <b>{manager.name}</b>
          <small>{manager.role}</small>
        </span>
        <Icon name="more" />
      </button>
      <div id="manager-settings-options" data-origin="bottom-center" className={`manager-settings-menu t-dropdown ${settingsMenuOpen ? "is-open" : ""}`} inert={!settingsMenuOpen}>
        {[
          ["profile", "Editar perfil"],
          ["appearance", "Aparência"],
          ["checklist", "Perguntas do checklist"],
          ["Política de privacidade", "Política de privacidade"],
          ["Termos de uso", "Termos de uso"],
          ["Política de armazenamento local", "Política de armazenamento local"],
        ].map(([section, label]) => (
          <button type="button" key={section} onClick={() => {
            setSettingsMenuOpen(false);
            onSettings(section);
          }}>{label}</button>
        ))}
      </div>
      </div>
    </aside>
  );
}

function Head({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
      </div>
      {children && <div className="head-actions">{children}</div>}
    </div>
  );
}

function Dashboard({
  openVisit,
  visits,
  goReports,
  period,
  region,
  technician,
  goAlerts,
  goOps,
}: {
  openVisit: (visit: Visit) => void;
  visits: Visit[];
  goReports: () => void;
  period: string;
  region: string;
  technician: string;
  goAlerts: () => void;
  goOps: () => void;
}) {
  const staff = useContext(StaffContext);
  const today = fieldDate(new Date());
  const recent = new Date(`${today}T12:00:00Z`);
  recent.setUTCDate(0);
  const periodDate = period === "Mês anterior" ? recent.toISOString().slice(0, 10) : today;
  const selectedPeriod = visitPeriod(periodDate, period === "Esta semana" ? "Semana" : period === "Quinzena atual" ? "Quinzena" : "Mês");
  const operation = visits.filter((visit) =>
    (technician === "Todos os técnicos" || technician === visit.tech) &&
    (region === "Todas as regiões" || staff.some((person) => person.name === visit.tech && person.region === region)),
  );
  const scheduled = operation.filter((visit) => !visit.occurrence);
  const todayVisits = scheduled.filter((visit) => {
    const day = scheduledDay(visit.date, today);
    return visit.period ? visit.period.start <= today && today <= visit.period.end : day === today;
  }).sort((a, b) => a.time.localeCompare(b.time));
  const inPeriod = (date: string) => date >= selectedPeriod.start && date <= selectedPeriod.end;
  const scheduledInPeriod = scheduled.filter((visit) => visit.period
    ? visit.period.start <= selectedPeriod.end && visit.period.end >= selectedPeriod.start
    : inPeriod(scheduledDay(visit.date, today)));
  const completed = scheduledInPeriod.filter((visit) => visit.report || visit.status === "done");
  const reportsInPeriod = scheduled.filter((visit) => visit.report && inPeriod(fieldDate(visit.report.sentAt)));
  const checks = reportsInPeriod.flatMap((visit) => currentReport(visit)?.checks ?? [])
    .filter(({ answer }) => answer === "Conforme" || answer === "Desvio");
  const surveys = reportsInPeriod.flatMap(({ survey }) => survey?.stars ? [survey.stars] : []);
  const deviations = checks.filter(({ answer }) => answer === "Desvio");
  const pending = operation.filter((visit) => visit.status !== "done" && (visit.alert || visit.need));
  const percent = (part: number, total: number) => total
    ? `${new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(part / total)}`
    : "—";
  const stageTitle = (visit: Visit) => columns.find((column) => column.id === visit.status)?.title ?? visit.status;
  const late = avisosDe(operation, new Date(), () => "").filter((item) => item.urgente);
  const byId = new Map(operation.map((visit) => [visit.id, visit]));
  const review = operation.filter((visit) => visit.status === "analysis");
  const todayStatuses = [
    { label: "Visitas hoje", count: todayVisits.length, tone: "blue", action: goOps },
    { label: "Em andamento", count: scheduled.filter((visit) => visit.status === "progress" && !visit.report).length, tone: "gold", action: goOps },
    { label: "Para aprovar", count: review.length, tone: "green", action: goOps },
    { label: "Atrasadas", count: late.filter((item) => item.urgente === "atraso").length, tone: "red", action: goOps },
  ];
  // O que pede ação, do mais urgente ao menos urgente.
  const attention = [
    ...late.map((item) => ({ key: item.key, visit: byId.get(item.visitId)!, tone: "red", title: item.title, text: item.text, order: item.urgente === "validade" ? 0 : 1 })),
    ...review.map((visit) => {
      const found = currentReport(visit)?.checks?.filter((check) => check.answer === "Desvio").length ?? 0;
      return { key: `${visit.id}:revisao`, visit, tone: found ? "gold" : "green", title: `Aprovar: ${visit.client}`,
        text: `${visit.tech}${found ? ` · ${found} ${found === 1 ? "desvio" : "desvios"}` : " · sem desvios"}`, order: found ? 2 : 4 };
    }),
    ...pending.filter((visit) => visit.status !== "analysis").map((visit) => ({ key: `${visit.id}:pendencia`, visit, tone: "gold",
      title: visit.occurrence?.title ?? visit.client, text: visit.alert ?? visit.need ?? "", order: 3 })),
  ].sort((a, b) => a.order - b.order);
  const occurrences = operation.filter((visit) => visit.occurrence && visit.status !== "done").length;
  const now = new Date();
  const weekday = now.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "America/Sao_Paulo" });
  const dayLabel = now.toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
  const lossChecked = reportsInPeriod.filter((visit) => currentReport(visit)?.checks?.some((check) => lossPattern.test(check.question)));
  const lossFound = lossChecked.filter((visit) => currentReport(visit)?.checks?.some((check) => lossPattern.test(check.question) && check.answer === "Desvio"));
  return (
    <>
      <div className="dash-head">
        <div>
          <h1>Hoje</h1>
          <p>{weekday}, {dayLabel}</p>
        </div>
        <button type="button" className="primary" onClick={goOps}>Abrir Operações <Icon name="chevron" size={16} /></button>
      </div>
      <div className="dash-stats" role="group" aria-label="Situação das visitas">
        {todayStatuses.map(({ label, count, tone, action }) => (
          <button type="button" key={label} className="card dash-stat" data-tone={tone} data-zero={!count} onClick={action}>
            <strong>{count}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="dash-grid">
        <section className="card dash-panel" aria-label="Precisa da sua atenção">
          <CardHead title="Precisa da sua atenção" />
          {attention.slice(0, 6).map((item) => (
            <button type="button" key={item.key} className="dash-row" data-tone={item.tone} onClick={() => openVisit(item.visit)}>
              <i aria-hidden="true" />
              <span><b>{item.title}</b><small>{item.text}</small></span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
          {!attention.length && <p className="dash-empty">Nada pendente agora.</p>}
          {attention.length > 6 && <button type="button" className="link-btn" onClick={goOps}>Mais {attention.length - 6} no quadro <Icon name="chevron" size={14} /></button>}
          <button type="button" className="link-btn" onClick={goReports}>Relatórios de campo{occurrences ? ` · ${occurrences} ${occurrences === 1 ? "ocorrência aberta" : "ocorrências abertas"}` : ""} <Icon name="chevron" size={14} /></button>
        </section>
        <section className="card dash-panel" aria-label="Visitas de hoje">
          <CardHead title="Visitas de hoje" />
          {todayVisits.map((visit) => {
            const done = visit.report ? 6 : visit.modules?.length ?? 0;
            return <button type="button" key={visit.id} className="dash-row dash-visit" onClick={() => openVisit(visit)} aria-label={`${visit.time} · ${visit.client} · ${visit.tech} · ${stageTitle(visit)} · ${done} de 6 atividades`}>
              <time>{visit.time}</time>
              <span><b>{visit.client}</b><small>{visit.tech} · {stageTitle(visit)}</small>
                <span className="dash-progress" aria-hidden="true"><span style={{ width: `${(done / 6) * 100}%` }} /></span></span>
              <em>{done}/6</em>
            </button>;
          })}
          {!todayVisits.length && <p className="dash-empty">Nenhuma visita para hoje neste filtro.</p>}
        </section>
      </div>
      <div className="today-section-head">
        <h2>Indicadores do período</h2>
        <p>{displayPeriod(selectedPeriod)}</p>
      </div>
      <div className="kpis">
        <Kpi icon="check" label="Conformidade do checklist" value={percent(checks.length - deviations.length, checks.length)}
          note={checks.length ? `${deviations.length} ${deviations.length === 1 ? "desvio" : "desvios"} em ${checks.length} ${checks.length === 1 ? "resposta" : "respostas"}` : "Aguardando respostas de campo"} tone="green" />
        <Kpi icon="route" label="Visitas realizadas" value={percent(completed.length, scheduledInPeriod.length)}
          note={`${completed.length} de ${scheduledInPeriod.length} agendadas`} tone="blue" />
        <Kpi icon="chart" label="Visitas com perda informada" value={percent(lossFound.length, lossChecked.length)}
          note="Perda por processo ou excesso de produção" tone="gold" />
        <Kpi icon="check" label="Satisfação dos clientes"
          value={surveys.length ? `${(surveys.reduce((sum, stars) => sum + stars * 2, 0) / surveys.length).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/10` : "—"}
          note={surveys.length ? `${surveys.length} respostas de pesquisa` : "Aguardando pesquisas"} tone="green" />
      </div>
    </>
  );
}

function fieldDate(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.valueOf()) ? "" : new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(date);
}

function Kpi({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: IconName;
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (
    <div className="kpi card">
      <span className={`kpi-icon ${tone}`}>
        <Icon name={icon} />
      </span>
      <small>{label}</small>
      <strong>{value}</strong>
      <p>{note}</p>
    </div>
  );
}
function CardHead({ title, sub, action }: { title: string; sub?: string; action?: string }) {
  return (
    <div className="card-head">
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action && <span>{action}</span>}
    </div>
  );
}

type ClientRecord = (typeof clients)[number];
const lossPattern = /erro de processo|excesso de produção/i;
const recordDate = (visit: Visit) => visit.report?.sentAt ?? visit.occurrence?.createdAt ?? "";

function Clients({ visits, clientRecords, setClientRecords }: {
  visits: Visit[];
  clientRecords: ClientRecord[];
  setClientRecords: (update: SetStateAction<ClientRecord[]>, message?: string, confirm?: () => void) => Promise<boolean>;
}) {
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("Todos"),
    [selectedId, setSelectedId] = useState<number | null>(null),
    [tab, setTab] = useState("Dados cadastrais"),
    [newOpen, setNewOpen] = useState(false),
    [editing, setEditing] = useState(false);
  const term = q.trim().toLowerCase();
  const list = clientRecords.filter(
    (c) =>
      `${c.name} ${c.code} ${c.cnpj}`.toLowerCase().includes(term) &&
      (filter === "Todos" || c.contract === filter),
  );
  const selected = clientRecords.find((client) => client.id === selectedId);
  return (
    <>
      <Head
        title="Supermercados e padarias"
      >
        <button type="button" className="primary" onClick={() => setNewOpen(true)}>
          <Icon name="plus" />
          Novo cliente
        </button>
      </Head>
      <section className="card table-card">
        <div className="table-tools">
          <div className="search">
            <Icon name="search" />
            <input
              aria-label="Buscar clientes"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nome, código ou CNPJ"
            />
          </div>
          <select aria-label="Situação do contrato" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>Todos</option>
            <option>Ativo</option>
            <option>Em negociação</option>
            <option>Inativo</option>
          </select>
          <span role="status">{list.length} {list.length === 1 ? "cliente" : "clientes"}</span>
        </div>
        <div className="advanced-table client-table">
          <div className="tr th" aria-hidden="true">
            <span>Cliente</span>
            <span>CNPJ</span>
            <span>Endereço</span>
            <span>Atendimento</span>
            <span></span>
          </div>
          {list.map((c) => (
            <button
              type="button"
              className="tr"
              key={c.id}
              aria-haspopup="dialog"
              onClick={() => {
                setSelectedId(c.id);
                setTab("Dados cadastrais");
              }}
            >
              <span>
                <b>{c.name}</b>
                <small>{c.code}</small>
              </span>
              <span>{formatCnpj(c.cnpj)}</span>
              <span>{c.address}</span>
              <span>
                <em className={c.status.includes("Alerta") ? "danger" : c.status.includes("Pendente") || c.contract !== "Ativo" ? "warning" : "ok"}>
                  {c.status}
                </em>
              </span>
              <Icon name="chevron" />
            </button>
          ))}
          {!list.length && <div className="empty-state">
            {clientRecords.length ? <>
              <b>Nenhum cliente neste filtro</b>
              <p>Altere a busca ou a situação do contrato.</p>
              <button type="button" className="secondary" onClick={() => { setQ(""); setFilter("Todos"); }}>Limpar filtros</button>
            </> : <>
              <b>Nenhum cliente cadastrado</b>
              <p>Cadastre o primeiro cliente para agendar visitas.</p>
            </>}
          </div>}
        </div>
      </section>
      <button type="button" className="floating-add" onClick={() => setNewOpen(true)}>
        <Icon name="plus" />
        Novo cliente
      </button>
      {selected && (
        <ClientDrawer
          client={selected}
          visits={visits.filter((visit) => visit.code === selected.code)}
          tab={tab}
          setTab={setTab}
          close={() => setSelectedId(null)}
          edit={() => setEditing(true)}
        />
      )}
      {/* A chave recomeça o formulário se outra pessoa alterar este cliente antes de salvar. */}
      {selected && editing && <ClientModal key={JSON.stringify(selected)} client={selected} existing={clientRecords} close={() => setEditing(false)}
        save={(client, message) => setClientRecords((current) => current.map((item) => item.id === client.id ? client : item), message, () => setEditing(false))} />}
      {newOpen && <ClientModal existing={clientRecords} close={() => setNewOpen(false)}
        save={(client, message) => setClientRecords((current) => [...current, client], message)} />}
    </>
  );
}

function ClientDrawer({
  client,
  visits,
  tab,
  setTab,
  close,
  edit,
}: {
  edit: () => void;
  client: ClientRecord;
  visits: Visit[];
  tab: string;
  setTab: (s: string) => void;
  close: () => void;
}) {
  const [closing, requestClose] = useSurfaceClose(close, "--drawer-close-duration");
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector(".modal[role=dialog]")) requestClose(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  });
  const records = visits.filter((visit) => recordDate(visit)).sort((a, b) => recordDate(b).localeCompare(recordDate(a)));
  const reports = records.filter((visit) => visit.report);
  const lossReports = reports.filter((visit) => currentReport(visit)?.checks?.some((check) => lossPattern.test(check.question)));
  const withLoss = lossReports.filter((visit) => currentReport(visit)?.checks?.some((check) => lossPattern.test(check.question) && check.answer === "Desvio"));
  const shortDate = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <>
      <div className="overlay motion-backdrop" data-closing={closing} onClick={requestClose} />
      <aside className="drawer motion-drawer" data-closing={closing} inert={closing} role="dialog" aria-modal="true" aria-label={`Cliente ${client.name}`}>
        <div className="drawer-head">
          <div>
            <small>{client.code}</small>
            <h2>{client.name}</h2>
            <span className={client.status.includes("Alerta") ? "danger" : "ok"}>
              {client.status}
            </span>
          </div>
          <button type="button" onClick={requestClose} aria-label="Fechar cliente" autoFocus>
            <Icon name="close" />
          </button>
        </div>
        <div className="tabs" role="group" aria-label="Seções do cliente">
          {["Dados cadastrais", "Histórico de registros", "Evolução de desperdícios"].map((t) => (
            <button type="button" className={tab === t ? "active" : ""} aria-pressed={tab === t} onClick={() => setTab(t)} key={t}>
              {t}
            </button>
          ))}
        </div>
        <div className="drawer-body">
          {tab === "Dados cadastrais" && (
            <>
              <div className="section-title">
                <h3>Dados cadastrais</h3>
                <button type="button" onClick={edit}>Editar cadastro</button>
              </div>
              <div className="info-grid">
                <Info l="CNPJ" v={formatCnpj(client.cnpj)} />
                <Info l="Contrato" v={client.contract} />
                <Info l="Endereço" v={client.address} />
                <Info l="CEP" v={client.cep || "Não informado"} />
                <Info l="Ponto do CEP para conferir fotos" v={client.geo ? "Registrado" : "Não obtido. Edite o cadastro para buscar de novo."} />
              </div>
              <div className="section-title">
                <h3>Equipamentos em comodato</h3>
              </div>
              {client.freezers > 0 ? Array.from({ length: client.freezers }).map((_, i) => (
                <div className="equipment" key={i}>
                  <span>
                    <Icon name="box" />
                  </span>
                  <div>
                    <b>Freezer {String(i + 1).padStart(2, "0")}</b>
                    <small>Registro do cadastro de demonstração</small>
                  </div>
                </div>
              )) : <p className="empty-note">O cadastro de equipamentos ainda não está disponível nesta versão.</p>}
            </>
          )}
          {tab === "Histórico de registros" && (
            <>
              <div className="section-title">
                <h3>Checklists e ocorrências</h3>
                <small>{records.length} {records.length === 1 ? "registro" : "registros"}</small>
              </div>
              {!records.length && <p className="empty-note">Nenhum checklist enviado ou ocorrência registrada para este cliente.</p>}
              {records.map((visit) => {
                const checks = currentReport(visit)?.checks ?? [];
                const deviations = checks.filter((check) => check.answer === "Desvio").length;
                const photos = (currentReport(visit)?.photos?.filter(Boolean).length ?? 0) + checks.reduce((sum, check) => sum + (check.photos?.length ?? (check.photo ? 1 : 0)), 0);
                return <div className="history" key={visit.id}>
                  <span className={deviations || visit.occurrence ? "warn" : ""}>
                    <Icon name={visit.occurrence ? "alert" : "clipboard"} />
                  </span>
                  <div>
                    <b>{visit.occurrence?.title ?? visit.kind}</b>
                    <small>{shortDate(recordDate(visit))} · {visit.tech} · {columns.find((column) => column.id === visit.status)?.title ?? visit.status}</small>
                    {visit.report && <small>{photos} {photos === 1 ? "foto" : "fotos"} · {visit.addenda?.length ? `${visit.addenda.length} adendo(s)` : "sem adendos"}</small>}
                  </div>
                  {visit.report && <strong>{checks.length ? `${checks.length - deviations}/${checks.length} conformes` : "Sem respostas"}</strong>}
                </div>;
              })}
            </>
          )}
          {tab === "Evolução de desperdícios" && (
            <>
              <div className="loss-summary">
                <div>
                  <small>Visitas com perda informada</small>
                  <b>{lossReports.length ? `${withLoss.length} de ${lossReports.length}` : "—"}</b>
                  <span>Perda por erro de processo ou excesso de produção</span>
                </div>
              </div>
              {!lossReports.length && <p className="empty-note">Ainda não há checklists com perguntas de perda para este cliente.</p>}
              {!!lossReports.length && <ul className="loss-history">
                {lossReports.map((visit) => {
                  const losses = currentReport(visit)?.checks?.filter((check) => lossPattern.test(check.question) && check.answer === "Desvio") ?? [];
                  return <li key={visit.id}>
                    <time dateTime={visit.report?.sentAt}>{shortDate(visit.report?.sentAt ?? "")}</time>
                    <span>{losses.length ? losses.map((check) => check.question).join(" · ") : "Sem perda informada"}</span>
                  </li>;
                })}
              </ul>}
              <p className="empty-note">Percentuais e metas de perda dependem de uma medição que o checklist atual não registra.</p>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
function Info({ l, v }: { l: string; v: string }) {
  return (
    <div className="info">
      <small>{l}</small>
      <b>{v}</b>
    </div>
  );
}
function ClientModal({ client, existing, close, save }: {
  client?: ClientRecord;
  existing: ClientRecord[];
  close: () => void;
  save: (client: ClientRecord, message: string) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const digits = (value: string) => value.replace(/[^0-9a-z]/gi, "").toUpperCase();
  // Mesmo id e código entre tentativas; o modal fecha quando o cliente aparece no cadastro.
  const pending = useRef<{ id: number; code: string } | null>(null);
  const savedId = pending.current && existing.some((client) => client.id === pending.current?.id) ? pending.current.id : null;
  useEffect(() => { if (savedId !== null) close(); }, [savedId]);
  // Uma consulta por CEP digitado; o envio do formulário reaproveita a que já está em andamento.
  const search = useRef<{ cep: string; result: Promise<{ geo: string; address: string }> } | null>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const filled = useRef("");
  const [cepStatus, setCepStatus] = useState("");
  const locate = (cep: string) => {
    if (search.current?.cep !== cep) {
      search.current = { cep, result: fetch(`/api/cep/${cep.replace("-", "")}`).then((reply) => reply.ok ? reply.json() : null)
        .catch(() => null).then((body) => ({ geo: String(body?.geo ?? ""), address: String(body?.address ?? "") })) };
    }
    return search.current.result;
  };
  const lookup = async (cep: string) => {
    if (cep.length !== 9) { setCepStatus(""); return; }
    setCepStatus("Buscando CEP…");
    const found = await locate(cep);
    if (search.current?.cep !== cep) return;
    const field = addressField.current;
    // Não apaga o que foi digitado à mão: só preenche campo vazio ou preenchido pela busca.
    if (field && found.address && (!field.value.trim() || field.value === filled.current)) {
      field.value = filled.current = found.address;
    }
    if (!found.geo && !found.address) search.current = null;
    setCepStatus(found.address
      ? `Localizado: ${found.address}. Confira o endereço e acrescente o número.${found.geo ? "" : " Sem ponto no mapa para este CEP."}`
      : found.geo ? "CEP localizado." : "Não foi possível localizar este CEP. Confira os números ou preencha o endereço.");
  };
  return (
    <Modal title={client ? "Editar cliente" : "Cadastrar novo cliente"} close={() => { if (!busy) close(); }}>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get("name") ?? "").trim();
        const cnpj = String(fields.get("cnpj") ?? "").trim();
        const address = String(fields.get("address") ?? "").trim();
        if (!name || !cnpj || !address) return;
        const cep = String(fields.get("cep") ?? "").trim();
        const contract = String(fields.get("contract") ?? "Ativo");
        setBusy(true);
        if (!client) pending.current ??= { id: localId(), code: `CLI-${String(localId()).slice(-6)}` };
        const identity = client ?? pending.current!;
        // Sem o ponto do CEP o cadastro é salvo; só a distância das fotos fica indisponível.
        const geo = !cep ? "" : client?.geo && client.cep === cep ? client.geo : (await locate(cep)).geo;
        await save({ id: identity.id, code: identity.code, name, cnpj, address, cep, status: contract, contract, freezers: client?.freezers ?? 0, geo, loss: client?.loss ?? [] },
          geo ? client ? "Cliente atualizado" : "Cliente cadastrado" : "Cliente salvo sem o ponto do CEP. As fotos ficam sem conferência de distância.");
        setBusy(false);
      }}>
      <div className="form-grid">
        <label>
          Nome fantasia
          <input name="name" defaultValue={client?.name} placeholder="Ex.: Supermercado Central" required maxLength={160} />
        </label>
        <label>
          CNPJ
          <input name="cnpj" defaultValue={client && formatCnpj(client.cnpj)} placeholder="00.000.000/0000-00" required maxLength={18} autoCapitalize="characters" autoComplete="off"
            pattern="[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}/[0-9A-Z]{4}-\d{2}" title="CNPJ com 14 posições" onInput={(event) => {
            const field = event.currentTarget;
            const typed = field.value.slice(0, field.selectionStart ?? field.value.length).replace(/[^0-9a-z]/gi, "").length;
            field.value = formatCnpj(field.value);
            // Mantém o cursor depois do mesmo caractere ao editar no meio.
            let caret = 0;
            for (let seen = 0; caret < field.value.length && seen < typed; caret++) if (/[0-9A-Z]/.test(field.value[caret])) seen++;
            field.setSelectionRange(caret, caret);
            field.setCustomValidity(existing.some((item) => item.id !== (client ?? pending.current)?.id && digits(item.cnpj) && digits(item.cnpj) === digits(field.value)) ? "Já existe um cliente com esse CNPJ." : "");
          }} />
        </label>
        <label>
          Código
          <input placeholder="Gerado automaticamente" defaultValue={client?.code} disabled />
        </label>
        <label>
          Status do contrato
          <select name="contract" defaultValue={client?.contract ?? "Ativo"}>
            <option>Ativo</option>
            <option>Em negociação</option>
            {client && <option>Inativo</option>}
          </select>
        </label>
        <label>
          CEP
          <input name="cep" defaultValue={client?.cep} placeholder="00000-000" required={!client || !!client.cep} inputMode="numeric" autoComplete="off" pattern="\d{5}-\d{3}"
            onInput={(event) => { event.currentTarget.value = formatCep(event.currentTarget.value); void lookup(event.currentTarget.value); }} />
        </label>
        <p className="full activity-period-help" role="status">{cepStatus}</p>
        <label className="full">
          Endereço
          <input ref={addressField} name="address" defaultValue={client?.address} placeholder="Rua, número, bairro, cidade" required maxLength={300} />
        </label>
        {client && <p className="full activity-period-help">Visitas já agendadas mantêm o nome e o endereço do dia em que foram criadas.</p>}
      </div>
      <div className="modal-actions">
        <button type="button" onClick={close} disabled={busy}>Cancelar</button>
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "Salvando…" : "Salvar cliente"}
        </button>
      </div>
      </form>
    </Modal>
  );
}

function Team({ editable, onPeopleChanged, visits, openVisit, savePerson }: {
  editable: boolean;
  onPeopleChanged: () => void;
  visits: Visit[];
  openVisit: (visit: Visit) => void;
  savePerson: (person: (typeof staff)[number], previous?: (typeof staff)[number]) => void;
}) {
  const people = useContext(StaffContext);
  const [selected, setSelected] = useState<(typeof staff)[number] | null>(null);
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [agendaOnly, setAgendaOnly] = useState(false);
  const assigned = visits.filter((visit) => !visit.occurrence && visit.tech === selected?.name);
  const routes = assigned.filter((visit) => visit.status !== "done" && !visit.report);
  const history = assigned.filter((visit) => visit.report);
  const close = () => { setSelected(null); setEditing(false); setAgendaOnly(false); setShowHistory(false); };
  const [closing, requestClose] = useSurfaceClose(close, "--drawer-close-duration");
  const openRecord = (visit: Visit) => { close(); openVisit(visit); };
  const profileForm = editable && editing && (
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get("name") ?? "").trim();
        if (!name) return;
        const person = {
          id: selected?.id ?? Math.max(0, ...people.map((item) => item.id)) + 1,
          name, initial: name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join(""),
          role: String(fields.get("role")), region: String(fields.get("region")), status: String(fields.get("status")),
          punctuality: selected?.punctuality ?? 0, visits: selected?.visits ?? 0,
        };
        savePerson(person, selected ?? undefined);
        if (selected) setSelected(person);
        setEditing(false);
      }}>
        <div className="form-grid">
          <label className="full">Nome<input name="name" required defaultValue={selected?.name} onInput={(event) => {
            const field = event.currentTarget;
            field.setCustomValidity(!field.value.trim() ? "Informe o nome." : people.some((person) => person.id !== selected?.id && person.name.toLowerCase() === field.value.trim().toLowerCase()) ? "Já existe um colaborador com esse nome." : "");
          }} /></label>
          <label>Cargo<select name="role" defaultValue={selected?.role}>{Array.from(new Set(staff.map((person) => person.role))).map((role) => <option key={role}>{role}</option>)}</select></label>
          <label>Região<select name="region" defaultValue={selected?.region}>{Array.from(new Set(staff.map((person) => person.region))).map((region) => <option key={region}>{region}</option>)}</select></label>
          <label>Status<select name="status" defaultValue={selected?.status ?? "Disponível"}>{Array.from(new Set([...staff.map((person) => person.status), "Disponível"])).map((status) => <option key={status}>{status}</option>)}</select></label>
        </div>
        <div className="modal-actions"><button type="button" onClick={() => setEditing(false)}>Cancelar</button><button className="primary" type="submit">Salvar colaborador</button></div>
      </form>
  );
  return (
    <>
      <Head title="Técnicos e promotores">
        {editable
          ? <button className="primary" onClick={() => setEditing(true)}><Icon name="plus" />Novo colaborador</button>
          : <button className="primary" onClick={() => setInviting(true)}><Icon name="plus" />Convidar pessoa</button>}
      </Head>
      {!people.length && <div className="card empty-state" role="status">
        <b>Nenhum técnico ativo</b>
        <p>{editable ? "Cadastre um colaborador para atribuir visitas." : "Use Convidar pessoa para liberar o acesso de um técnico."}</p>
      </div>}
      <div className="team-grid">
        {people.map((person) => (
          <button type="button" className="person-card card" key={person.id} onClick={() => setSelected(person)} aria-haspopup="dialog">
            <div className="person-top"><div className="avatar">{person.initial}</div><em>{person.status}</em></div>
            <h3>{person.name}</h3><p>{person.role}</p>
            <div className="person-meta"><span><Icon name="map" />{person.region || "Região não informada"}</span></div>
            <div className="person-foot"><span>Ver perfil</span><Icon name="chevron" /></div>
          </button>
        ))}
      </div>
      {inviting && <Modal title="Convidar pessoa" close={() => setInviting(false)}><InviteForm onInvited={onPeopleChanged} /></Modal>}
      {editing && !selected && <Modal title="Novo colaborador" close={() => setEditing(false)}>{profileForm}</Modal>}
      {selected && (
        <>
          <div className="overlay motion-backdrop" data-closing={closing} onClick={requestClose} />
          <aside className="drawer team-drawer motion-drawer" data-closing={closing} inert={closing} aria-label={`Perfil de ${selected.name}`}>
            <div className="drawer-head">
              <div className="profile-title"><div className="avatar">{selected.initial}</div><div><small>{selected.role}</small><h2>{selected.name}</h2><span className="ok">{selected.status}</span></div></div>
              <button onClick={requestClose} aria-label="Fechar perfil"><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              {editing ? <section className="board-edit-fields team-inline-edit" aria-label="Editar perfil e região">
                <h3>Editar perfil e região</h3>
                {profileForm}
              </section> : <>
              {!editable && "accountId" in selected && <RenewLink key={String(selected.accountId)} id={String(selected.accountId)} />}
              <div className="section-title"><h3>Próximas rotas</h3><button onClick={() => setAgendaOnly(!agendaOnly)}>{agendaOnly ? "Voltar ao perfil" : "Editar agenda"}</button></div>
              {agendaOnly && <p>Escolha uma visita para editar o responsável, o horário limite ou a orientação.</p>}
              {routes.length === 0 && <p>Nenhuma visita pendente para este colaborador.</p>}
              {routes.map((visit) => <button className="agenda-item" key={visit.id} onClick={() => openRecord(visit)}>
                <span><Icon name="calendar" /></span><div><b>{visit.client}</b><small>{visit.date} · {visit.time} · {visit.kind}</small></div><Icon name="chevron" />
              </button>)}
              {!agendaOnly && <>
                <div className="section-title"><h3>Histórico de checklists</h3>{history.length > 0 && <button aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>{showHistory ? "Recolher histórico" : `Ver todos (${history.length})`}</button>}</div>
                {!history.length && <p>Nenhum checklist enviado por este colaborador.</p>}
                {(showHistory ? history : history.slice(0, 3)).map((visit) => <button className="audit-item" key={visit.id} onClick={() => openRecord(visit)}>
                  <Icon name="clipboard" /><div><b>{visit.client}</b><small>{columns.find((column) => column.id === visit.status)?.title}</small></div><Icon name="chevron" />
                </button>)}
                {editable && <button className="wide-secondary" onClick={() => setEditing(true)}><Icon name="edit" />Editar perfil e região</button>}
                {!editable && "accountId" in selected && <ManageTechnician key={String(selected.accountId)} id={String(selected.accountId)} name={selected.name} openVisits={routes.length}
                  onChanged={() => { close(); onPeopleChanged(); }} />}
              </>}
              </>}
            </div>
          </aside>
        </>
      )}
    </>
  );
}

function Kanban({
  targetId,
  clearTarget,
  visits,
  setVisits,
  alertOnly,
  setAlertOnly,
  notify,
}: {
  targetId: number | null;
  clearTarget: () => void;
  visits: Visit[];
  setVisits: (v: Visit[], message?: string, confirm?: () => void) => Promise<boolean>;
  alertOnly: boolean;
  setAlertOnly: (v: boolean) => void;
  notify: (s: string) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null),
    [selected, setSelected] = useState<Visit | null>(null),
    [selectedStatus, setSelectedStatus] = useState<string | undefined>(),
    [creatingBusy, setCreatingBusy] = useState(false),
    [query, setQuery] = useState(""),
    [creating, setCreating] = useState(false),
    [stage, setStage] = useState("planned"),
    [filterOpen, setFilterOpen] = useState(false),
    [periodFilter, setPeriodFilter] = useState("Todos");
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const staff = useContext(StaffContext);
  const clients = useContext(ClientContext);
  useEffect(() => {
    if (!filterOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !filterPanelRef.current?.contains(event.target) && !filterButtonRef.current?.contains(event.target)) setFilterOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setFilterOpen(false);
      filterButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [filterOpen]);
  const activeClients = clients.filter((client) => client.contract !== "Inativo");
  // O id da nova atividade é mantido entre tentativas: se a primeira gravou e a
  // resposta se perdeu, a repetição esbarra na revisão e não duplica o cartão.
  const pendingCreate = useRef<number | null>(null);
  const closeCreate = () => { pendingCreate.current = null; setCreating(false); };
  const createdId = pendingCreate.current !== null && visits.some((visit) => visit.id === pendingCreate.current) ? pendingCreate.current : null;
  useEffect(() => {
    if (createdId === null) return;
    closeCreate();
    setAlertOnly(false);
    setQuery("");
    setPeriodFilter("Todos");
    setStage("planned");
  }, [createdId]);
  const target = visits.find((visit) => visit.id === targetId);
  const [canDragCards, setCanDragCards] = useState(false);
  useEffect(() => {
    const pointer = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 1101px)");
    const sync = () => setCanDragCards(pointer.matches);
    sync();
    pointer.addEventListener("change", sync);
    return () => pointer.removeEventListener("change", sync);
  }, []);
  const targetStatus = target?.status;
  useEffect(() => {
    if (targetId === null || !targetStatus) return;
    setQuery("");
    setStage(targetStatus);
  }, [targetId, targetStatus]);
  const currentCard = target ?? visits.find((visit) => visit.id === selected?.id);
  const closeCard = () => {
    setSelected(null);
    setSelectedStatus(undefined);
    clearTarget();
  };
  const visibleVisits = visits.filter((v) =>
    (!alertOnly || (v.status !== "done" && (v.alert || v.need))) &&
    (periodFilter === "Todos" || (v.period?.label ?? "Dia") === periodFilter) &&
    `${v.client} ${v.tech} ${v.occurrence?.title ?? ""}`.toLowerCase().includes(query.toLowerCase())
  );
  // O servidor carimba a movimentação; na demonstração ela é registrada aqui.
  const saveCard = (previous: Visit, updated: Visit, message: string) => {
    const record = !demo || previous.status === updated.status ? updated : {
      ...updated,
      movements: [...(previous.movements ?? []), {
        from: previous.status,
        to: updated.status,
        at: new Date().toISOString(),
        reason: updated.status === "waiting" ? updated.waitingReason : undefined,
      }],
    };
    return setVisits(visits.map((visit) => visit.id === record.id ? record : visit), message);
  };
  const stageLabel = (status: string) => columns.find((column) => column.id === status)?.title ?? status;
  const drop = (status: string) => {
    if (drag === null) return;
    const visit = visits.find((item) => item.id === drag);
    setDrag(null);
    if (!visit || visit.status === status) return;
    if (status === "waiting") {
      if (!canMoveVisit(visit, status)) { notify("Atividades concluídas não podem voltar para Aguardando."); return; }
      setSelected(visit);
      setSelectedStatus("waiting");
      return;
    }
    if (status === "done") {
      notify("Abra o cartão em revisão para aprová-lo");
      return;
    }
    if (!demo && !canMoveVisit(visit, status)) {
      notify(`Este cartão não pode ir de ${stageLabel(visit.status)} para ${stageLabel(status)}.`);
      return;
    }
    void saveCard(visit, { ...visit, status }, `Cartão movido para ${stageLabel(status)}`);
  };
  return (
    <section className="operations-board" aria-label="Quadro de operações">
      <Head
        title="Operações e rotas"
      >
        <button className="primary" onClick={() => setCreating(true)}>
          <Icon name="plus" />
          Nova atividade
        </button>
      </Head>
      <div className="board-overview" aria-label="Resumo do quadro">
        <div><span>Cartões no recorte</span><b>{visibleVisits.length}</b></div>
        <div><span>Em andamento</span><b>{visibleVisits.filter((visit) => visit.status === "progress").length}</b></div>
        <div className="board-overview-review"><span>Aguardando revisão</span><b>{visibleVisits.filter((visit) => visit.status === "analysis").length}</b></div>
      </div>
      <div className="kanban-tools">
        <div className="search">
          <Icon name="search" />
          <input aria-label="Buscar cartões" placeholder="Buscar cliente, técnico ou ocorrência" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button ref={filterButtonRef} type="button" aria-expanded={filterOpen} aria-controls="kanban-filter-panel" className={filterOpen || alertOnly || periodFilter !== "Todos" ? "active" : ""} onClick={() => setFilterOpen((open) => !open)}>
          <Icon name="filter" />
          <span>Filtro</span>
          {(alertOnly || periodFilter !== "Todos") && <b>{visibleVisits.length}</b>}
        </button>
        <span>{canDragCards ? "Arraste ou abra um cartão para mudar a etapa" : "Abra um cartão para mudar a etapa"}</span>
      </div>
      {filterOpen && <div ref={filterPanelRef} id="kanban-filter-panel" className="kanban-filter-panel">
        <label>Período<select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}><option>Todos</option><option>Dia</option><option>Semana</option><option>Quinzena</option><option>Mês</option></select></label>
        <label className="kanban-filter-check"><input type="checkbox" checked={alertOnly} onChange={(event) => setAlertOnly(event.target.checked)} />Só com alerta ou solicitação</label>
        <button type="button" className="secondary" onClick={() => { setPeriodFilter("Todos"); setAlertOnly(false); setQuery(""); }}>Limpar filtros</button>
      </div>}
      {(alertOnly || periodFilter !== "Todos" || query) && <p className="kanban-filter-summary" role="status">
        {visibleVisits.length} de {visits.length} cartões no recorte
        {alertOnly && " · só com alerta ou solicitação"}{periodFilter !== "Todos" && ` · período: ${periodFilter}`}{query && ` · busca: “${query}”`}
        <button type="button" className="link-btn" onClick={() => { setPeriodFilter("Todos"); setAlertOnly(false); setQuery(""); }}>Limpar</button>
      </p>}
      <div className="kanban-stage" role="group" aria-label="Etapa do quadro">
        {columns.map((column) => (
          <button type="button" key={column.id} aria-label={`Filtrar por ${column.title}`} title={column.title} aria-pressed={stage === column.id} onClick={() => setStage(column.id)}>
            <i style={{ background: column.color }} aria-hidden="true" /><span>{column.title}</span><b>{visibleVisits.filter((visit) => visit.status === column.id).length}</b>
          </button>
        ))}
      </div>
      <div className="kanban">
        {columns.map((col) => (
          <div
            className={`column ${col.id === stage ? "selected-stage" : ""}`}
            data-stage={col.id}
            data-drop-ready={drag !== null && col.id !== "done"}
            key={col.id}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => drop(col.id)}
          >
            <div className="column-head">
              <i style={{ background: col.color }}></i>
              <b>{col.title}</b>
              <span>
                {visibleVisits.filter((v) => v.status === col.id).length}
              </span>
            </div>
            <div className="column-list">
              {visibleVisits
                .filter((v) => v.status === col.id)
                .map((v) => (
                  <button
                    draggable={canDragCards}
                    onDragStart={() => setDrag(v.id)}
                    onDragEnd={() => setDrag(null)}
                    onClick={() => setSelected(v)}
                    aria-haspopup="dialog"
                    aria-label={`${v.occurrence?.title ?? v.client}, ${v.kind}, ${stageLabel(v.status)}, ${v.tech}`}
                    className={`visit-card ${v.alert ? "has-alert" : ""}`}
                    data-correction={!!v.correction}
                    key={v.id}
                  >
                    <div>
                      <em>{v.kind}</em>
                      <span className="board-card-open">Abrir <Icon name="chevron" size={16} /></span>
                    </div>
                    <h3>{v.occurrence?.title ?? v.client}</h3>
                    <p>{v.occurrence ? v.client : v.code}</p>
                    {!!v.modules?.length && <p className="board-card-progress">{v.modules.length} de {visitModules.length} atividades salvas</p>}
                    <span>
                      <Icon name="map" />
                      {v.city}
                    </span>
                    {v.alert && (
                      <strong>
                        <Icon name="alert" />
                        {v.alert}
                      </strong>
                    )}
                    {v.need && (
                      <strong className="need">
                        <Icon name="bell" />
                        {v.need}
                      </strong>
                    )}
                    <footer>
                      <div className="avatar">
                        {v.tech
                          .split(" ")
                          .map((x) => x[0])
                          .join("")}
                      </div>
                      <small>{v.tech}{v.status !== "done" && !staff.some((person) => person.name === v.tech) && " (inativo)"}</small>
                      <time>
                        {v.period ? displayPeriod(v.period) : v.date}
                        <b>{v.time}</b>
                      </time>
                    </footer>
                  </button>
                ))}
              {!visibleVisits.some((visit) => visit.status === col.id) && <p className="column-empty">{visibleVisits.length ? "Nenhum cartão nesta etapa. Selecione outra etapa para ver os demais." : "Nenhum cartão corresponde aos filtros."}</p>}
              {!alertOnly && col.id === "planned" && (
                <button type="button" className="add-visit" onClick={() => setCreating(true)}>
                  <Icon name="plus" />
                  Adicionar atividade
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {creating && <Modal title="Nova atividade" mobileBoard close={() => { if (!creatingBusy) closeCreate(); }}>
        {!activeClients.length || !staff.length ? <div className="empty-state" role="status">
          <b>Não é possível criar atividades ainda</b>
          <p>{!activeClients.length ? "Cadastre um cliente ativo em Clientes. " : ""}{!staff.length ? "Nenhum técnico ativo foi encontrado no cadastro de acesso." : ""}</p>
          <div className="modal-actions"><button type="button" onClick={closeCreate}>Fechar</button></div>
        </div> : <form onSubmit={async (event) => {
          event.preventDefault();
          if (creatingBusy) return;
          const fields = new FormData(event.currentTarget);
          const client = activeClients.find((item) => item.code === fields.get("client"));
          if (!client) return;
          const date = String(fields.get("date"));
          const period = visitPeriod(date, String(fields.get("period")));
          setCreatingBusy(true);
          // O formulário só fecha quando o cartão aparece nos dados do servidor.
          pendingCreate.current ??= localId();
          await setVisits([...visits, {
            id: pendingCreate.current,
            client: client.name, code: client.code, city: client.address,
            tech: String(fields.get("tech")), date: date.split("-").reverse().join("/"), period,
            time: String(fields.get("time")), kind: String(fields.get("kind")), guidance: String(fields.get("guidance") ?? "").trim(), status: "planned",
          }], "Atividade criada em A fazer");
          setCreatingBusy(false);
        }}>
          <div className="form-grid">
            <label className="full">Empresa parceira<select name="client" required>{activeClients.map((client) => <option key={client.code} value={client.code}>{client.name}</option>)}</select></label>
            <label>Responsável<select name="tech" required>{staff.map((person) => <option key={person.id}>{person.name}</option>)}</select></label>
            <label>Motivo da visita<select name="kind" aria-label="Motivo da visita" defaultValue="Acompanhamento de rotina" required><option>Acompanhamento de rotina</option><option>Correção de problema</option><option>Treinamento</option><option>Implantação de produto</option><option>Ação de Trade (Festival)</option></select></label>
            <label className="full">Quando esta atividade deve acontecer?<select name="period"><option>Dia</option><option>Semana</option><option>Quinzena</option><option>Mês</option></select></label>
            <p className="full activity-period-help">A atividade será criada no Kanban para o período escolhido. Use “Dia” quando houver uma data específica.</p>
            <label>Data de referência<input name="date" type="date" min={fieldDate(new Date())} required /></label>
            <label>Horário previsto<input name="time" type="time" required /></label>
            <label className="full">Orientação para a execução<textarea name="guidance" placeholder="Descreva o que precisa ser verificado ou realizado no local." /></label>
          </div>
          <div className="modal-actions"><button type="button" disabled={creatingBusy} onClick={closeCreate}>Cancelar</button><button className="primary" type="submit" disabled={creatingBusy}>{creatingBusy ? "Criando…" : "Criar atividade"}</button></div>
        </form>}
      </Modal>}
      {currentCard && (
        <VisitModal
          // Se outra pessoa mudar a etapa, o formulário recomeça com o estado do servidor.
          key={`${currentCard.id}-${currentCard.status}-${currentCard.movements?.length ?? 0}`}
          visit={currentCard}
          initialStatus={selectedStatus}
          close={closeCard}
          save={async (updated, keepOpen) => {
            const message = updated.survey && updated.survey.token !== currentCard.survey?.token ? "Link da pesquisa gerado"
              : updated.status === "done" && currentCard.status !== "done" ? updated.occurrence ? "Cartão concluído" : "Visita aprovada"
                : updated.status !== currentCard.status ? `Cartão movido para ${stageLabel(updated.status)}` : "Cartão atualizado";
            const saved = await saveCard(currentCard, updated, message);
            if (saved && !keepOpen) {
              setStage(updated.status);
              closeCard();
            }
            return saved;
          }}
        />
      )}
    </section>
  );
}
function canMoveVisit(visit: Visit, status: string) {
  if (status === visit.status) return true;
  if (status === "waiting") return visit.status !== "done";
  if (visit.status === "waiting") {
    const history = visit.movements ?? [];
    const last = history[history.length - 1];
    return status === (last?.to === "waiting" ? last.from : visit.report ? "analysis" : visit.checkedIn ? "progress" : "planned");
  }
  if (status === "done") return visit.status === "analysis" && Boolean(visit.report || visit.occurrence);
  return visit.kind === "Ocorrência" && ((visit.status === "planned" && status === "progress")
    || (["planned", "progress"].includes(visit.status) && status === "analysis"));
}

function VisitModal({
  visit,
  initialStatus,
  close,
  save,
}: {
  visit: Visit;
  initialStatus?: string;
  close: () => void;
  save: (v: Visit, keepOpen?: boolean) => Promise<boolean>;
}) {
  const [tech, setTech] = useState(visit.tech),
    [time, setTime] = useState(visit.time),
    [status, setStatus] = useState(initialStatus && canMoveVisit(visit, initialStatus) ? initialStatus : visit.status),
    [waitingReason, setWaitingReason] = useState(visit.waitingReason ?? ""),
    [guidance, setGuidance] = useState(visit.guidance ?? "");
  const [surveyShared, setSurveyShared] = useState(false);
  const staff = useContext(StaffContext);
  const locked = !demo && Boolean(visit.checkedIn || visit.report || visit.occurrence);
  // Uma visita sem responsável ativo pode mudar de mãos até o envio, mesmo depois do check-in.
  const orphan = !staff.some((person) => person.name === visit.tech);
  const techLocked = locked && !(orphan && !visit.report && !visit.occurrence);
  // Se outra pessoa mudar o cartão com o formulário aberto, o campo intocado acompanha
  // o servidor e o campo editado aqui pede uma decisão antes de salvar.
  const server = { tech: visit.tech, time: visit.time, guidance: visit.guidance ?? "", waitingReason: visit.waitingReason ?? "" };
  const [base, setBase] = useState(server);
  const local = { tech, time, guidance, waitingReason };
  const setters = { tech: setTech, time: setTime, guidance: setGuidance, waitingReason: setWaitingReason };
  const moved = (Object.keys(server) as (keyof typeof server)[]).filter((field) => server[field] !== base[field]);
  const disputed = moved.filter((field) => local[field] !== base[field] && local[field].trim() !== server[field]);
  const adoptServer = () => { moved.forEach((field) => setters[field](server[field])); setBase(server); };
  useEffect(() => { if (moved.length && !disputed.length) adoptServer(); }, [moved.join(), disputed.join()]);
  const changed = status !== visit.status || tech !== visit.tech || time !== visit.time
    || guidance.trim() !== (visit.guidance ?? "") || (status === "waiting" && waitingReason.trim() !== (visit.waitingReason ?? ""));
  const saveChanges = (nextStatus: string) => {
    if (nextStatus === "waiting" && !waitingReason.trim()) return;
    void save({
      ...visit, tech, time, status: nextStatus,
      waitingReason: nextStatus === "waiting" ? waitingReason.trim() : undefined,
      guidance: guidance.trim(),
    });
  };
  return (
    <Modal title={visit.correction ? "Pedido de edição" : visit.occurrence ? "Detalhes da ocorrência" : "Resumo da visita"} mobileBoard close={close}>
      <div className="visit-modal-head">
        <span>
          <Icon name="store" />
        </span>
        <div>
          <small>
            {visit.code} · {visit.kind}
          </small>
          <h3>{visit.client}</h3>
          <p>
            <Icon name="map" />
            {visit.city}
          </p>
        </div>
        <em className="board-visit-status">
          {columns.find((column) => column.id === visit.status)?.title ?? visit.status}
        </em>
      </div>
      {visit.alert && (
        <div className="modal-alert">
          <Icon name="alert" />
          <div>
            <b>Alerta de não-conformidade</b>
            <p>{visit.alert}</p>
          </div>
        </div>
      )}
      {visit.need && (
        <div className="modal-need">
          <Icon name="bell" />
          <div>
            <b>{visit.occurrence ? "Descrição da ocorrência" : "Nova necessidade aberta no local"}</b>
            <p>{visit.need}</p>
          </div>
        </div>
      )}
      {visit.occurrence && (
        <div className="info-grid">
          <Info l="Ocorrência" v={visit.occurrence.title} />
          <Info l="Origem" v={visit.occurrence.source} />
          <Info l="Relatado por" v={visit.occurrence.reporter || visit.tech} />
          <Info l="Registrado em" v={new Date(visit.occurrence.createdAt).toLocaleString("pt-BR")} />
          {visit.occurrence.visitId && <Info l="Visita vinculada" v={String(visit.occurrence.visitId)} />}
          {visit.occurrence.intervention && <>
            <Info l="Intervenção realizada" v={visit.occurrence.intervention.action} />
            <Info l="Estado após a intervenção" v={visit.occurrence.intervention.outcome} />
          </>}
        </div>
      )}
      {visit.period && <p><b>Período da visita</b> · {visit.period.label} · {displayPeriod(visit.period)}</p>}
      {!!visit.modules?.length && <details className="board-record">
        <summary><span>Progresso do atendimento</span><small>{visit.modules.length} de {visitModules.length} atividades</small><Icon name="chevron" size={16} /></summary>
        <ul className="board-module-history">{visit.modules.map((module) => (
          <li key={module.id}>
            <b>{visitModules.find((item) => item.id === module.id)?.title}</b>
            <time dateTime={module.savedAt}>{new Date(module.savedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}</time>
          </li>
        ))}</ul>
      </details>}
      {["analysis", "done"].includes(visit.status) && visit.report && !visit.occurrence && (
        <section className="survey-manager-card">
          <div><h3>Pesquisa do cliente</h3></div>
          {visit.survey && surveyExpired(visit.survey) ? <p>O link anterior venceu sem resposta.</p> : null}
          {visit.survey && !surveyExpired(visit.survey) ? (() => { const link = `${window.location.origin}#pesquisa/${visit.survey.token}`; return <div className="survey-link-box">{visit.survey.stars && <strong>Resposta recebida: {visit.survey.stars} {visit.survey.stars === 1 ? "estrela" : "estrelas"} · nota interna {visit.survey.stars * 2}/10</strong>}<button type="button" className="secondary survey-share-button" onClick={() => { setSurveyShared(true); void navigator.clipboard?.writeText(link); }}> <Icon name="arrow" /> {surveyShared ? "Link copiado" : "Compartilhar pesquisa"}</button>{surveyShared && <><small>Link da pesquisa copiado para a área de transferência.</small><code>{link}</code><a className="survey-open-link" href={link}>Abrir pesquisa pública</a></>}</div>; })() : <button type="button" className="primary" onClick={() => void save({ ...visit, survey: { token: crypto.randomUUID(), createdAt: new Date().toISOString() } }, true)}>{visit.survey ? "Gerar novo link" : "Gerar link para o cliente"}</button>}
        </section>
      )}
      <section className="board-edit-fields" aria-label="Gerenciar cartão">
      <h3>Gerenciar cartão</h3>
      <div className="form-grid">
        <label className="full">Mover para a etapa
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-describedby="stage-help">
            {columns.filter((column) => (column.id !== "done" || visit.status === "done")
              && (demo || canMoveVisit(visit, column.id))).map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}
          </select>
        </label>
        <p id="stage-help" className="full activity-period-help">Só aparecem as etapas permitidas agora. A aprovação fica disponível quando o cartão está em revisão.</p>
        {status === "waiting" && (
          <label className="full">Motivo da espera (obrigatório)
            <textarea value={waitingReason} maxLength={2000} required autoFocus={initialStatus === "waiting"} onChange={(event) => setWaitingReason(event.target.value)} placeholder="Ex.: aguardando retorno da manutenção do mercado" />
          </label>
        )}
        <label>
          Técnico responsável
          <select disabled={techLocked} value={tech} onChange={(e) => setTech(e.target.value)} aria-describedby={techLocked ? "locked-help" : undefined}>
            {orphan && <option value={visit.tech}>{visit.tech} (inativo)</option>}
            {staff.map((s) => (
              <option key={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label>
          Horário previsto
          <input type="time" disabled={locked} value={time} onChange={(e) => setTime(e.target.value)} aria-describedby={locked ? "locked-help" : undefined} />
        </label>
        {locked && <p id="locked-help" className="full activity-period-help">{techLocked ? "Técnico e horário ficam fixos depois do check-in ou do registro."
          : "O responsável foi desativado. Escolha outro técnico para continuar a visita de onde parou."}</p>}
        <label className="full">
          Observação para o técnico
          <textarea value={guidance} maxLength={2000} disabled={locked && !!visit.report} onChange={(event) => setGuidance(event.target.value)} placeholder="Adicione uma orientação para o atendimento" />
        </label>
      </div>
      {!!disputed.length && <div className="edit-conflict" role="alert">
        <p>Outra pessoa alterou este cartão enquanto você editava. Agora consta: {disputed.map((field) => `${{ tech: "técnico", time: "horário", guidance: "observação", waitingReason: "motivo da espera" }[field]} “${server[field] || "vazio"}”`).join("; ")}.</p>
        <button type="button" className="secondary" onClick={adoptServer}>Usar a versão atual</button>
        <button type="button" className="secondary" onClick={() => setBase(server)}>Manter o que escrevi</button>
      </div>}
      <div className="modal-actions">
        <button type="button" onClick={close}>Cancelar</button>
        {!disputed.length && visit.status === "analysis" && status === "analysis" && canMoveVisit(visit, "done") && <button type="button" onClick={() => saveChanges("done")}>{visit.correction || visit.kind === "Solicitação da loja" ? "Aprovar solicitação" : visit.occurrence ? "Concluir ocorrência" : "Aprovar visita"}</button>}
        <button type="button" className="primary" disabled={!changed || !!disputed.length || (status === "waiting" && !waitingReason.trim())} onClick={() => saveChanges(status)}>
          Salvar alterações
        </button>
      </div>
      </section>
      {visit.report ? <VisitReportSummary visitId={visit.id} stars={visit.survey?.stars} code={visit.code} report={visit.report} collapsed /> :
        visit.draft && <VisitReportSummary visitId={visit.id} code={visit.code} report={visit.draft} collapsed partial />}
      {visit.addenda?.map((entry) => <details className="board-record" key={entry.correctionId}>
        <summary>Adendo · {dateTime(entry.at)}</summary>
        <p>{entry.reason}</p>
        <VisitReportSummary visitId={visit.id} code={visit.code} report={entry.report} />
      </details>)}
      {!!visit.movements?.length && (
        <section className="board-history" aria-label="Movimentações do gestor">
          <header className="board-history-heading">
            <Icon name="clock" />
            <div><h3>Movimentações do gestor</h3><p>Mais recentes primeiro</p></div>
            <b>{visit.movements.length}</b>
          </header>
          <ol>
            {[...visit.movements].reverse().map((movement, index) => (
              <li key={`${movement.at}-${index}`}>
                <time dateTime={movement.at}>{new Date(movement.at).toLocaleString("pt-BR", {
                  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
                })}</time>
                <div className="board-history-route">
                  <span>{columns.find((column) => column.id === movement.from)?.title ?? movement.from}</span>
                  <span aria-hidden="true">→</span>
                  <strong>{columns.find((column) => column.id === movement.to)?.title ?? movement.to}</strong>
                </div>
                {movement.reason && <p><b>Motivo da espera</b><br />{movement.reason}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </Modal>
  );
}

function VisitReportSummary({ visitId, stars, report, code, collapsed = false, partial = false, showClientEvaluation = true }: {
  visitId: number;
  stars?: number;
  code: string;
  report: VisitReport;
  collapsed?: boolean;
  partial?: boolean;
  showClientEvaluation?: boolean;
}) {
  const geo = useContext(ClientContext).find((client) => client.code === code)?.geo;
  return (
    <details className="board-record" open={collapsed ? undefined : true}>
      <summary><span>{partial ? "Registro parcial do técnico" : "Registro enviado pelo técnico"}</span><Icon name="chevron" size={16} /></summary>
      <div className="info-grid">
        <Info l={partial ? "Último salvamento" : "Enviado em"} v={new Date(report.sentAt).toLocaleString("pt-BR")} />
        {report.temperature && <Info l="Temperatura medida" v={`${report.temperature} °C`} />}
        {!report.checks && <Info l="Limpeza e conservação adequadas" v={report.clean} />}
        {report.coldNote && <Info l="Justificativa da temperatura" v={report.coldNote} />}
        {report.stockIssue && <Info l="Ocorrência no estoque" v={report.stockIssue} />}
        {report.lot && <Info l="Lote" v={report.lot} />}
        {report.expiry && <Info l="Validade" v={report.expiry.split("-").reverse().join("/")} />}
        {!report.checks && productionChecks.map((label, index) => <Info key={label} l={label} v={report.production[index] ?? "Sem resposta"} />)}
        {report.checks?.map((check) => (
          <div className="info" key={check.question}>
            <small>{check.question}</small>
            <b>{check.answer}</b>
            {check.answer === "Desvio" && <>
              <p>{check.note}</p>
              {(check.photos ?? (check.photo ? [check.photo] : [])).map((photo, index) =>
                <Foto key={index} visita={visitId} foto={photo} geo={geo} alt={`Evidência de desvio ${index + 1}: ${check.question}`} />)}
            </>}
          </div>
        ))}
        <Info l="Evidências" v={`${report.evidenceCount} fotos registradas`} />
        {report.feedback && <Info l="Relato da loja" v={report.feedback} />}
        {report.photos?.map((photo, index) => photo && <Foto key={index} visita={visitId} foto={photo} geo={geo} alt={["Freezer e armazenagem", "Produto em processo"][index] ?? "Produto final exposto"} />)}
        {showClientEvaluation && <>
          {report.confirmation.name && <Info l="Responsável na loja" v={`${report.confirmation.name} · ${report.confirmation.role}`} />}
          {report.confirmation.punctual && <Info l="Chegou no horário?" v={report.confirmation.punctual} />}
          {report.confirmation.stayed && <Info l="Permaneceu até o fim?" v={report.confirmation.stayed} />}
          {report.confirmation.satisfied && <Info l="Satisfeito com o atendimento?" v={report.confirmation.satisfied} />}
          {stars && <Info l="Nota do atendimento" v={`${stars} ${stars === 1 ? "estrela" : "estrelas"} · ${stars * 2}/10`} />}
        </>}
      </div>
    </details>
  );
}

function Reports({ visits, notify }: { visits: Visit[]; notify: (s: string) => void }) {
  const staff = useContext(StaffContext);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [technician, setTechnician] = useState("");
  const [kind, setKind] = useState("");
  const [client, setClient] = useState("");
  const reportClients = [...new Set(visits.map((visit) => visit.client))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  // Inclui técnicos que já não estão ativos, para não esconder registros antigos.
  const reportTechnicians = [...new Set([...staff.map((person) => person.name), ...visits.map((visit) => visit.tech)])]
    .filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtered = !!(start || end || technician || kind || client);
  const invalidDates = !!start && !!end && start > end;
  const records = visits.filter((visit) => {
    const timestamp = visit.report?.sentAt ?? visit.occurrence?.createdAt;
    if (!timestamp || invalidDates) return false;
    const date = fieldDate(timestamp);
    return !!date && (!client || visit.client === client) && (!start || date >= start) && (!end || date <= end) &&
      (!technician || visit.tech === technician) &&
      (!kind || kind === (visit.occurrence ? "occurrence" : "report"));
  });
  const rows = [
    ["ID", "Visita vinculada", "Tipo", "Loja", "Técnico responsável", "Etapa", "Data e hora", "Registro", "Estado inicial ou pendência", "Intervenção", "Resultado", "Temperatura (°C)", "Lote", "Validade", "Respostas", "Desvios", "Adendos", "Origem dos valores"],
    ...records.map((visit) => { const report = currentReport(visit); return [
      String(visit.id), String(visit.occurrence?.visitId ?? ""), visit.occurrence ? visit.kind : "Visita",
      visit.client, visit.tech,
      columns.find((column) => column.id === visit.status)?.title ?? visit.status,
      new Date(visit.report?.sentAt ?? visit.occurrence?.createdAt ?? "").toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      visit.occurrence?.title ?? "Checklist enviado",
      visit.need ?? "",
      visit.occurrence?.intervention?.action ?? "",
      visit.occurrence?.intervention?.outcome ?? "",
      report?.temperature ?? "",
      report?.lot ?? "",
      report?.expiry ?? "",
      String(report?.checks?.length ?? ""),
      report ? String(report.checks?.filter((check) => check.answer === "Desvio").length ?? 0) : "",
      report ? String(visit.addenda?.length ?? 0) : "",
      report ? visit.addenda?.length ? "Último adendo" : "Relatório original" : "",
    ]; }),
  ];
  const exportCsv = () => {
    const quote = (value: string) => {
      const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? "'" + value : value;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(quote).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "sabor-e-arte-registros.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const photos = useContext(FotosContext);
  const [printing, setPrinting] = useState(false);
  const auditRef = useRef<HTMLElement>(null);
  const print = async () => {
    setPrinting(true);
    try {
      await photos.garantir(records);
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
      await Promise.allSettled(Array.from(auditRef.current?.querySelectorAll("img") ?? [], (img) => img.decode()));
      window.print();
    } catch {
      notify("Não foi possível carregar todas as fotos para a impressão. Tente novamente.");
    } finally {
      setPrinting(false);
    }
  };
  return (
    <>
      <Head title="Relatórios de campo">
        <button type="button" className="secondary" disabled={!records.length} onClick={exportCsv}>Baixar CSV</button>
        <button type="button" className="primary" disabled={!records.length || printing} onClick={() => void print()}>{printing ? "Carregando fotos…" : "Imprimir / Salvar PDF"}</button>
      </Head>
      <section className="card report-filters" aria-label="Filtros de registros">
        <label>Data inicial<input type="date" value={start} max={end || undefined} aria-invalid={invalidDates} onChange={(event) => setStart(event.target.value)} /></label>
        <label>Data final<input type="date" value={end} min={start || undefined} aria-invalid={invalidDates} onChange={(event) => setEnd(event.target.value)} /></label>
        <label>Técnico
          <select value={technician} onChange={(event) => setTechnician(event.target.value)}>
            <option value="">Todos</option>
            {reportTechnicians.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>Cliente
          <select value={client} onChange={(event) => setClient(event.target.value)}>
            <option value="">Todos</option>
            {reportClients.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>Tipo de registro
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">Todos</option>
            <option value="report">Checklist de visita</option>
            <option value="occurrence">Ocorrências e solicitações</option>
          </select>
        </label>
        <p className="report-filter-summary" role="status">
          {records.length} {records.length === 1 ? "registro" : "registros"} no recorte
          {filtered && <button type="button" className="link-btn" onClick={() => { setStart(""); setEnd(""); setTechnician(""); setKind(""); setClient(""); }}>Limpar filtros</button>}
        </p>
      </section>
      {records.length ? <section className="audit-report" ref={auditRef}>
        <header className="audit-heading">
          <small>Sabor e Arte</small>
          <h2>Auditoria de campo</h2>
          <p>{records.length} registros · {client || "Todos os clientes"} · {technician || "Todos os técnicos"} · {kind === "report" ? "Checklists" : kind === "occurrence" ? "Ocorrências e solicitações" : "Todos os tipos"}</p>
          <p>{start ? `De ${start.split("-").reverse().join("/")}` : "Sem data inicial"} · {end ? `Até ${end.split("-").reverse().join("/")}` : "Sem data final"}</p>
        </header>
        {records.map((visit) => <AuditRecord key={visit.id} visit={visit} />)}
      </section> : <section className="card report-results">
        {invalidDates ? <p role="alert">A data final precisa ser igual ou posterior à data inicial.</p> :
          <p>{visits.some((visit) => recordDate(visit)) ? "Nenhum checklist enviado ou ocorrência encontrada neste recorte." : "Ainda não há checklists enviados nem ocorrências registradas."}</p>}
      </section>}
    </>
  );
}

function AuditRecord({ visit }: { visit: Visit }) {
  const geo = useContext(ClientContext).find((client) => client.code === visit.code)?.geo;
  const report = visit.report;
  const event = visit.occurrence;
  const checks = report?.checks ?? [];
  const timestamp = report?.sentAt ?? event?.createdAt;
  const dateTime = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const stageName = (status: string) => columns.find((column) => column.id === status)?.title ?? status;
  const fields = [
    ["Técnico responsável", visit.tech], ["Etapa atual", stageName(visit.status)],
    ["Registro", timestamp && dateTime(timestamp)], ["Visita vinculada", event?.visitId?.toString()],
    ["Origem", event?.source], ["Relatado por", event?.reporter],
    ["Temperatura", report?.temperature && `${report.temperature} °C`], ["Lote", report?.lot],
    ["Validade", report?.expiry?.split("-").reverse().join("/")],
    ["Responsável da loja", report?.confirmation.name && `${report.confirmation.name} · ${report.confirmation.role}`],
    ["Chegou no horário?", report?.confirmation.punctual],
    ["Permaneceu até o fim?", report?.confirmation.stayed],
    ["Satisfação da loja", report?.confirmation.satisfied],
  ];
  return (
    <article className="audit-record">
      <header><small>{visit.kind} · #{visit.id} · {visit.code}</small><h3>{visit.client}</h3>{event && <p>{event.title}</p>}</header>
      <dl className="audit-fields">{fields.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {(visit.alert || visit.need || event?.intervention || report?.feedback) && <section className="audit-notes">
        <h4>Fatos e providências</h4>
        {visit.alert && <p><b>Alerta</b> {visit.alert}</p>}
        {visit.need && <p><b>Registro</b> {visit.need}</p>}
        {event?.intervention && <><p><b>Intervenção</b> {event.intervention.action}</p><p><b>Resultado</b> {event.intervention.outcome}</p></>}
        {report?.feedback && <p><b>Relato da loja</b> {report.feedback}</p>}
      </section>}
      {report && <section className="audit-notes">
        <h4>Respostas e evidências</h4>
        {!checks.length && report.coldNote && <p><b>Desvio de temperatura</b> {report.coldNote}</p>}
        {!checks.length && report.stockIssue && <p><b>Estoque</b> {report.stockIssue}</p>}
        {checks.length ? [...checks].sort((a, b) => Number(b.answer === "Desvio") - Number(a.answer === "Desvio")).map((check) => (
          <div className="audit-check" key={check.question}>
            <p><b>{check.answer}</b> · {check.question}</p>
            {check.note && <p>{check.note}</p>}
            {(check.photos ?? (check.photo ? [check.photo] : [])).map((photo, index) =>
              <Foto key={index} visita={visit.id} foto={photo} geo={geo} alt={`Foto de evidência ${index + 1}: ${check.question}`} />)}
          </div>
        )) : <p>Sem respostas detalhadas no formato atual.</p>}
        {!checks.length && report.production.map((answer, index) => <p key={index}>{productionChecks[index]} · {answer}</p>)}
        <div className="audit-photos">{report.photos?.map((photo, index) => photo && <figure key={index}>
          <Foto visita={visit.id} foto={photo} geo={geo} alt={["Armazenagem", "Produção"][index] ?? "Produto final"} />
          <figcaption>{["Armazenagem", "Produção"][index] ?? "Produto final"}</figcaption>
        </figure>)}</div>
        {!report.photos?.some(Boolean) && report.evidenceCount > 0 && <p>O registro informa {report.evidenceCount} fotos selecionadas. Arquivos indisponíveis.</p>}
      </section>}
      {!!visit.addenda?.length && <section className="audit-notes">
        <h4>Adendos ao relatório original</h4>
        {visit.addenda.map((entry) => <div className="audit-check" key={entry.correctionId}>
          <p><b>{dateTime(entry.at)}</b> · {visitModules.find((item) => item.id === entry.moduleId)?.title ?? "Atividade"}</p>
          <p><b>Motivo</b> {entry.reason}</p>
          <p>Temperatura {entry.report.temperature || "—"} °C · Lote {entry.report.lot || "—"} · {entry.report.checks?.filter((check) => check.answer === "Desvio").length ?? 0} desvio(s)</p>
          {entry.report.checks?.filter((check) => check.answer === "Desvio").map((check) => <p key={check.question}>Desvio · {check.question}{check.note ? ` · ${check.note}` : ""}</p>)}
        </div>)}
      </section>}
      {!!visit.modules?.length && <section className="audit-notes">
        <h4>Atividades salvas</h4>
        <ol>{visit.modules.map((module) => <li key={module.id}>
          {visitModules.find((item) => item.id === module.id)?.title} · {dateTime(module.savedAt)}
        </li>)}</ol>
      </section>}
      {!!visit.movements?.length && <section className="audit-notes">
        <h4>Histórico do cartão</h4>
        <ol>{visit.movements.map((movement, index) => <li key={index}>
          {dateTime(movement.at)} · {stageName(movement.from)} → {stageName(movement.to)}{movement.reason && ` · ${movement.reason}`}
        </li>)}</ol>
      </section>}
    </article>
  );
}
const demoProducts = [
  ["Pão de queijo tradicional", "180°C · 28 min", "Congelado"],
  ["Pão francês pré-assado", "200°C · 12 min", "Fermentação: 40 min"],
  ["Croissant manteiga", "170°C · 22 min", "Fermentação: 60 min"],
  ["Baguete rústica", "190°C · 16 min", "Corte: 4 pestanas"],
];
if (EMPTY_MVP) demoProducts.length = 0;

function Products({ products, setProducts }: {
  products: string[][];
  setProducts: (update: SetStateAction<string[][]>, message?: string, confirm?: () => void) => Promise<boolean>;
}) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const pendingName = useRef("");
  const createdName = pendingName.current && products.some((product) => product[0] === pendingName.current) ? pendingName.current : "";
  useEffect(() => { if (createdName) { pendingName.current = ""; setCreating(false); } }, [createdName]);
  const [selected, setSelected] = useState<string[] | null>(null);
  return (
    <>
      <Head
        title="Produtos e parâmetros"
      >
        <button type="button" className="primary" onClick={() => setCreating(true)}>
          <Icon name="plus" />
          Nova ficha
        </button>
      </Head>
      {!products.length && <div className="card empty-state" role="status">
        <b>Nenhuma ficha técnica cadastrada</b>
        <p>Cadastre a primeira ficha para padronizar o preparo nas lojas.</p>
      </div>}
      <div className="product-grid">
        {products.map((p) => (
          <button type="button" className="card product-card" key={p[0]} onClick={() => setSelected(p)} aria-haspopup="dialog">
            <span>
              <Icon name="product" />
            </span>
            <div>
              <small>{p[2]}</small>
              <h3>{p[0]}</h3>
              <p>{p[1]}</p>
            </div>
            <Icon name="chevron" />
          </button>
        ))}
      </div>
      {selected && <Modal title={selected[0]} close={() => setSelected(null)}>
        <div className="info-grid"><Info l="Forneamento" v={selected[1]} /><Info l="Preparo" v={selected[2]} /></div>
      </Modal>}
      {creating && <Modal title="Nova ficha técnica" close={() => { if (!busy) setCreating(false); }}>
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const fields = new FormData(event.currentTarget);
          const name = String(fields.get("name") ?? "").trim();
          const notes = String(fields.get("notes") ?? "").trim();
          if (!name || !notes) return;
          setBusy(true);
          pendingName.current = name;
          await setProducts((current) => current.some((product) => product[0] === name) ? current
            : [...current, [name, `${fields.get("temperature")} °C · ${fields.get("minutes")} min`, notes]], "Ficha técnica cadastrada");
          setBusy(false);
        }}>
          <div className="form-grid">
            <label className="full">Produto<input name="name" required onInput={(event) => {
              const field = event.currentTarget;
              field.setCustomValidity(!field.value.trim() ? "Informe o produto." : products.some((product) => product[0].toLowerCase() === field.value.trim().toLowerCase() && product[0] !== pendingName.current) ? "Já existe uma ficha com esse nome." : "");
            }} /></label>
            <label>Temperatura (°C)<input name="temperature" type="number" min="1" required /></label>
            <label>Tempo (min)<input name="minutes" type="number" min="1" required /></label>
            <label className="full">Orientações de preparo<textarea name="notes" required onInput={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : "Informe o preparo.")} /></label>
          </div>
          <div className="modal-actions"><button type="button" disabled={busy} onClick={() => setCreating(false)}>Cancelar</button><button className="primary" type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar ficha"}</button></div>
        </form>
      </Modal>}
    </>
  );
}

function ChecklistSettings({ config, save, close }: { config: ChecklistConfig; save: (config: ChecklistConfig) => Promise<void>; close: () => void }) {
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(config)) as ChecklistConfig);
  const [activeModule, setActiveModule] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Módulos com perguntas na jornada do técnico. O encerramento (4) e as fotos (6)
  // não exibem perguntas; um módulo esvaziado continua editável.
  const modules = visitModules.filter((module) => [1, 2, 3, 5].includes(module.id));
  const changed = JSON.stringify(draft) !== JSON.stringify(config);
  // Versão que estava na tela ao começar a edição. Se outra pessoa salvar antes, a gestão decide.
  const [base, setBase] = useState(config);
  const disputed = JSON.stringify(base) !== JSON.stringify(config) && changed;
  return <form onSubmit={async (event) => {
    event.preventDefault();
    if (busy || !changed || disputed) return;
    setBusy(true);
    await save(draft);
    setBusy(false);
  }}>
    <p className="settings-help">Escreva cada pergunta de modo que “Conforme” seja sempre o resultado bom. Personalize as perguntas exibidas em campo. Use uma pergunta objetiva e uma orientação prática para reduzir respostas automáticas.</p>
    <div className="checklist-editor">
      {activeModule === null ? <div className="checklist-module-list">
        <p className="checklist-section-label">Selecione um módulo para editar suas perguntas</p>
        {modules.map((module) => <button type="button" className="checklist-module-option" key={module.id} onClick={() => setActiveModule(module.id)}>
          <span><b>{module.title}</b><small>{(draft[module.id] ?? []).length} perguntas configuradas</small></span><Icon name="chevron" size={18} />
        </button>)}
      </div> : <div className="checklist-module-detail">
        <button type="button" className="checklist-back" onClick={() => setActiveModule(null)}>← Voltar para módulos</button>
        <div className="checklist-detail-head"><div><h3>{modules.find((module) => module.id === activeModule)?.title}</h3></div><small>{(draft[activeModule] ?? []).length} perguntas</small></div>
        {(draft[activeModule] ?? []).map((question, index) => <fieldset key={`${activeModule}-${index}`}>
          <legend>Pergunta {index + 1}</legend>
          <div className="checklist-editor-row">
            <label>Pergunta direcionada ao profissional<textarea value={question[0]} onChange={(event) => setDraft((current) => ({ ...current, [activeModule]: current[activeModule].map((item, i) => i === index ? [event.target.value, item[1]] : item) }))} required /></label>
            <label>Texto de orientação<textarea value={question[1]} onChange={(event) => setDraft((current) => ({ ...current, [activeModule]: current[activeModule].map((item, i) => i === index ? [item[0], event.target.value] : item) }))} required /></label>
          </div>
          <button type="button" className="checklist-remove" onClick={() => setDraft((current) => ({ ...current, [activeModule]: current[activeModule].filter((_, i) => i !== index) }))}>Excluir pergunta</button>
        </fieldset>)}
        <button type="button" className="secondary checklist-add" onClick={() => setDraft((current) => ({ ...current, [activeModule]: [...(current[activeModule] ?? []), ["Nova pergunta", "Explique ao profissional o que deve ser observado no local."]] }))}><Icon name="plus" /> Adicionar pergunta</button>
      </div>}
    </div>
    {disputed && <div className="edit-conflict" role="alert">
      <p>Outra pessoa salvou o checklist enquanto você editava. Manter a sua edição substitui as perguntas dela.</p>
      <button type="button" className="secondary" onClick={() => { setDraft(JSON.parse(JSON.stringify(config))); setBase(config); }}>Usar a versão atual</button>
      <button type="button" className="secondary" onClick={() => setBase(config)}>Manter a minha edição</button>
    </div>}
    <div className="modal-actions"><button type="button" onClick={close} disabled={busy}>Cancelar</button><button className="primary" type="submit" disabled={busy || !changed || disputed}>{busy ? "Salvando…" : "Salvar perguntas"}</button></div>
  </form>;
}

function useSurfaceClose(close: () => void, durationVariable: string) {
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  const requestClose = () => {
    if (timer.current !== null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      close();
      return;
    }
    const duration = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(durationVariable));
    setClosing(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setClosing(false);
      close();
    }, Number.isFinite(duration) ? duration : 150);
  };

  return [closing, requestClose] as const;
}

function Modal({
  title,
  blurBackdrop = false,
  mobileBoard = false,
  close,
  children,
}: {
  title: string;
  blurBackdrop?: boolean;
  mobileBoard?: boolean;
  close: () => void;
  children: React.ReactNode;
}) {
  const [closing, requestClose] = useSurfaceClose(close, "--modal-close-duration");
  const dialog = useRef<HTMLDivElement>(null);
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  useEffect(() => {
    const node = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!node) return;
    const targets = () => Array.from(node.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]',
    )).filter((item) => item.getClientRects().length);
    const activeDialog = () => !node.closest("[inert]") && Array.from(document.querySelectorAll(".modal[role=dialog]")).slice(-1)[0] === node;
    targets()[0]?.focus();
    const onFocus = (event: FocusEvent) => {
      if (activeDialog() && event.target instanceof Node && !node.contains(event.target)) targets()[0]?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!activeDialog() || event.defaultPrevented) return;
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const items = targets();
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
      trigger?.focus();
    };
  }, []);
  return (
    <>
      <div className={`overlay modal-overlay motion-backdrop ${blurBackdrop ? "settings-backdrop" : ""}`} data-closing={closing} onClick={requestClose} />
      <div ref={dialog} className={`modal motion-modal ${mobileBoard ? "board-mobile-modal" : ""}`} data-closing={closing} inert={closing} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button onClick={requestClose} aria-label="Fechar janela">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </>
  );
}

function shiftCalendarDay(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function visitPeriod(date: string, label: string) {
  const month = date.slice(0, 7);
  const value = new Date(`${date}T12:00:00Z`);
  const lastDay = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  if (label === "Semana") {
    const start = shiftCalendarDay(date, -((value.getUTCDay() + 6) % 7));
    return { label, start, end: shiftCalendarDay(start, 6) };
  }
  if (label === "Quinzena") {
    const firstHalf = value.getUTCDate() <= 15;
    return { label, start: `${month}-${firstHalf ? "01" : "16"}`, end: firstHalf ? `${month}-15` : lastDay };
  }
  if (label === "Mês") return { label, start: `${month}-01`, end: lastDay };
  return { label: "Dia", start: date, end: date };
}

function displayPeriod(period: NonNullable<Visit["period"]>) {
  const format = (date: string) => date.split("-").reverse().join("/");
  return period.start === period.end ? format(period.start) : `${format(period.start)} a ${format(period.end)}`;
}

function scheduledDay(label: string, today: string) {
  if (label === "Hoje") return today;
  if (label === "Ontem") return shiftCalendarDay(today, -1);
  const numeric = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(label);
  if (numeric) return `${numeric[3]}-${numeric[2]}-${numeric[1]}`;
  const legacy = /^(\d{1,2}) (Jun)$/.exec(label);
  return legacy ? `${today.slice(0, 4)}-06-${legacy[1].padStart(2, "0")}` : label;
}

const moduleTitle = (id: number) => visitModules.find((module) => module.id === id)?.title ?? "Atividade";
const statusTitle = (status: string) => columns.find((column) => column.id === status)?.title ?? status;

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

function ConnectionState({ remote, className = "" }: { remote: boolean; className?: string }) {
  const online = useOnline();
  return <div className={`tech-sync ${className}`} data-offline={remote && !online} role="status">
    <i></i>
    {!remote ? "Demonstração" : online ? "Conectado" : "Sem conexão"}
  </div>;
}

/** Primeira entrada no aparelho: pede de uma vez o que o app vai usar. */
function Permissoes({ personId, tech = false }: { personId: string; tech?: boolean }) {
  const key = `sabor-e-arte.permissoes.${personId}`;
  const canNotify = "Notification" in window;
  const [open, setOpen] = useState(() => !localStorage.getItem(key) && (tech || (canNotify && Notification.permission === "default")));
  const done = () => { localStorage.setItem(key, "1"); setOpen(false); };
  if (!open) return null;
  return <Modal title="Permissões do app" close={done}>
    <div className="permissions">
      <p>Para funcionar neste aparelho, o app vai pedir:</p>
      <ul>
        {tech && <li><b>Localização</b> para conferir a chegada à loja e registrar onde as fotos foram tiradas.</li>}
        {canNotify && <li><b>Notificações</b> para os avisos do app.</li>}
      </ul>
      {tech && <p>A câmera é liberada pelo próprio celular na hora da foto.</p>}
      <button type="button" className="primary" onClick={() => {
        // Os dois pedidos partem do mesmo toque: o iPhone exige isso para notificações.
        if (canNotify && Notification.permission === "default") void Notification.requestPermission();
        if (tech) void currentPosition();
        done();
      }}>Permitir</button>
      <button type="button" className="secondary" onClick={done}>Agora não</button>
    </div>
  </Modal>;
}

function LocationNotice({ gate }: { gate: ReturnType<typeof useLocationGate> }) {
  if (gate.ready) return null;
  return <div className="location-notice" role="status">
    {gate.status === "checking" ? <p>Obtendo sua localização para liberar a câmera…</p> : <>
      <p><b>Localização necessária para fotografar.</b> Permita o acesso nas configurações do navegador para este site e ligue o GPS do aparelho.</p>
      <button type="button" className="secondary" onClick={() => void gate.check()}>Permitir localização</button>
    </>}
  </div>;
}

function EvidenceList({ visitId, photos, label, onRemove, disabled, geo }: {
  visitId: number;
  geo?: string;
  photos: string[];
  label: string;
  onRemove?: (index: number) => void;
  disabled?: boolean;
}) {
  if (!photos.length) return null;
  return <ul className="evidence-list" aria-label={label}>
    {photos.map((photo, index) => <li key={index}>
      <Foto visita={visitId} foto={photo} geo={geo} alt={`${label} ${index + 1}`} />
      {onRemove && <button type="button" className="secondary" disabled={disabled} onClick={() => onRemove(index)}
        aria-label={`Remover ${label.toLowerCase()} ${index + 1}`}>Remover</button>}
    </li>)}
  </ul>;
}

const ROUTE_SCENE: Quadro[] = [
  { alvo: ".tech-welcome, .route-calendar-bar", de: { opacity: 0, transform: "translateY(10px)" }, passo: 60, duracao: 320 },
  { alvo: ".route-calendar-visit", de: { opacity: 0, transform: "translateY(16px)" }, inicio: 120, passo: 60, duracao: 380 },
];

function RouteCalendar({ visits, people, remote, sentVisit, initialTechnician, onOpenVisit, onIntroduction }: {
  visits: Visit[];
  remote: boolean;
  sentVisit?: Visit;
  onIntroduction: () => void;
  people: typeof staff;
  initialTechnician?: string;
  onOpenVisit: (visit: Visit) => void;
}) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [day, setDay] = useState(today);
  const [technician, setTechnician] = useState(initialTechnician ?? people[0]?.name ?? "");
  const dates = Array.from({ length: 7 }, (_, index) => shiftCalendarDay(day, index - ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7)));
  const routes = visits.filter((visit) => !visit.occurrence && visit.tech === technician);
  const scheduledFor = (visit: Visit, date: string) => visit.period
    ? visit.period.start <= date && date <= visit.period.end
    : scheduledDay(visit.date, today) === date;
  const lastDay = (visit: Visit) => visit.period?.end ?? scheduledDay(visit.date, today);
  // Visitas iniciadas ficam no topo em qualquer data: é por aqui que o técnico retoma.
  const resume = routes.filter((visit) => visit.status === "progress" && !visit.report);
  const dayRoutes = routes.filter((visit) => scheduledFor(visit, day)).sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = routes.filter((visit) => ["planned", "progress"].includes(visit.status)).map((visit) => visit.period?.start ?? scheduledDay(visit.date, today))
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date > day).sort()[0];
  const fullDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });
  const openable = (visit: Visit) => !!visit.report || visit.status === "progress" || (visit.status === "planned" && scheduledFor(visit, today));

  const scene = useRef<HTMLElement>(null);
  useQuadros(scene, ROUTE_SCENE);
  const todayCount = routes.filter((visit) => scheduledFor(visit, today) && ["planned", "progress"].includes(visit.status)).length;
  const firstName = remote ? people[0]?.name.trim().split(/\s+/)[0] : "";

  const card = (visit: Visit) => {
    const saved = visit.modules?.length ?? 0;
    const next = visitModules.find((module) => !visit.modules?.some((item) => item.id === module.id));
    return <article className="card route-calendar-visit" key={visit.id} data-status={visit.status}>
      <div className="route-visit-top">
        <time><span className="sr-only">Horário previsto: </span>{visit.time}</time>
        <small>{statusTitle(visit.status)}</small>
      </div>
      <h3>{visit.client}</h3>
      <p>{clients.find((client) => client.code === visit.code)?.address ?? visit.city}</p>
      <p>{visit.kind}{visit.period && visit.period.start !== visit.period.end && <> · {visit.period.label}: {displayPeriod(visit.period)}</>}</p>
      {visit.status === "progress" && !visit.report && <p className="route-visit-state">
        <b>{saved} de {visitModules.length} atividades salvas</b>{next && <> · próxima: {next.title}</>}
      </p>}
      {visit.report && <p className="route-visit-state" data-tone="done">
        <Icon name="check" size={16} /> <span>Relatório recebido em {dateTime(visit.report.sentAt)}</span>
      </p>}
      {visit.status === "waiting" && <p className="route-visit-state" data-tone="waiting">
        <b>Pausada pela gestão</b>{visit.waitingReason && <> · {visit.waitingReason}</>}
      </p>}
      {visit.guidance && !visit.report && <p className="route-visit-guidance"><b>Orientação do gestor</b><span>{visit.guidance}</span></p>}
      {openable(visit) ? <button type="button" className={visit.report ? "secondary" : "tech-primary"} onClick={() => { window.scrollTo(0, 0); onOpenVisit(visit); }}>
        {visit.report ? "Consultar visita enviada" : visit.status === "progress" ? "Retomar atendimento" : "Abrir atendimento"}
      </button> : visit.status === "planned" && <p className="route-visit-hint">
        {lastDay(visit) < today ? "A data programada já passou. Fale com a gestão para reagendar." : "O atendimento fica disponível na data programada."}
      </p>}
    </article>;
  };

  return (
    <section className="route-calendar" aria-label="Calendário de rotas" ref={scene}>
      <div className="tech-welcome">
        <ConnectionState remote={remote} />
        <h1>{firstName ? `Olá, ${firstName}` : "Suas rotas"}</h1>
        <p>{todayCount ? `${todayCount} ${todayCount === 1 ? "visita" : "visitas"} para hoje.` : "Nenhuma visita pendente para hoje."}</p>
      </div>
      {sentVisit?.report && <section className="route-sent" role="status">
        <Selo />
        <div><h2>Visita enviada para revisão</h2><p><b>{sentVisit.client}</b> já aparece para a gestão em “Em revisão”.</p></div>
      </section>}
      {resume.length > 0 && <section className="route-resume" aria-labelledby="route-resume-title">
        <h2 id="route-resume-title">Em andamento</h2>
        {resume.map(card)}
      </section>}
      <div className="route-calendar-bar">
        {people.length > 1 && <label className="route-technician">Técnico
          <select value={technician} onChange={(event) => setTechnician(event.target.value)}>
            {people.map((person) => <option key={person.id}>{person.name}</option>)}
          </select>
        </label>}
        <div className="route-calendar-nav">
          <button type="button" className="secondary" onClick={() => setDay(shiftCalendarDay(day, -7))} aria-label="Semana anterior">‹</button>
          <button type="button" className="secondary" onClick={() => setDay(today)} aria-pressed={day === today}>Hoje</button>
          <input type="date" value={day} aria-label="Ir para a data" onChange={(event) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) setDay(event.target.value);
          }} />
          <button type="button" className="secondary" onClick={() => setDay(shiftCalendarDay(day, 7))} aria-label="Próxima semana">›</button>
        </div>
        <div className="route-calendar-week" role="group" aria-label="Dias da semana">
          {dates.map((date, index) => {
            const count = routes.filter((visit) => scheduledFor(visit, date)).length;
            return <button type="button" key={date} aria-pressed={date === day} aria-label={`${fullDate.format(new Date(`${date}T12:00:00Z`))}${date === today ? ", hoje" : ""}, ${count} ${count === 1 ? "visita" : "visitas"}`} onClick={() => setDay(date)} data-today={date === today}>
              <span>{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][index]}</span>
              <b>{Number(date.slice(-2))}</b>
              <small>{count || ""}</small>
            </button>;
          })}
        </div>
      </div>
      <h2 className="route-day" aria-live="polite">{fullDate.format(new Date(`${day}T12:00:00Z`))}</h2>
      {dayRoutes.length === 0 && <p className="route-visit-hint">Nenhuma visita programada para este dia.</p>}
      {dayRoutes.filter((visit) => !resume.includes(visit)).map(card)}
      {dayRoutes.some((visit) => resume.includes(visit)) && <p className="route-visit-hint">A visita iniciada neste dia está em “Em andamento”, no topo.</p>}
      {upcoming && <button type="button" className="secondary" onClick={() => setDay(upcoming)}>Ver próxima data com visitas</button>}
      <button type="button" className="route-intro" onClick={onIntroduction}>Como funciona o atendimento</button>
    </section>
  );
}

type TechSection = "rotas" | "historico";

/** Menu do técnico. Fecha no X, ao tocar fora, ao arrastar para a esquerda ou com Esc. */
function TechMenu({ section, exitLabel, close, onSection, onIntroduction, onDocument, onExit }: {
  section: TechSection;
  exitLabel: string;
  close: () => void;
  onSection: (section: TechSection) => void;
  onIntroduction: () => void;
  onDocument: (name: string) => void;
  onExit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useArrasteParaFechar(panel, true, close);
  const choose = (action: () => void) => () => { close(); action(); };
  return <dialog ref={dialog} className="tech-menu" aria-label="Menu do técnico" onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <nav ref={panel}>
      <button type="button" className="tech-menu-close" onClick={close} aria-label="Fechar menu"><Icon name="close" /></button>
      {([["rotas", "Rotas"], ["historico", "Histórico"]] as const).map(([value, label]) =>
        <button type="button" key={value} aria-current={section === value ? "page" : undefined} onClick={choose(() => onSection(value))}>{label}</button>)}
      <button type="button" onClick={choose(onIntroduction)}>Como funciona o atendimento</button>
      {DOCUMENTOS.map((name) => <button type="button" key={name} onClick={choose(() => onDocument(name))}>{name}</button>)}
      <button type="button" onClick={choose(onExit)}>{exitLabel}</button>
    </nav>
  </dialog>;
}

/** Visitas já enviadas pelo técnico, da mais recente para a mais antiga. */
function TechHistory({ visits, onOpenVisit }: { visits: Visit[]; onOpenVisit: (visit: Visit) => void }) {
  const sent = visits.filter((visit) => !visit.occurrence && visit.report)
    .sort((a, b) => b.report!.sentAt.localeCompare(a.report!.sentAt));
  return <section className="route-calendar" aria-label="Histórico de visitas">
    <div className="tech-welcome">
      <h1>Histórico</h1>
      <p>{sent.length ? `${sent.length} ${sent.length === 1 ? "visita enviada" : "visitas enviadas"}.` : "Nenhuma visita enviada ainda."}</p>
    </div>
    {sent.map((visit) => <article className="card route-calendar-visit" key={visit.id} data-status={visit.status}>
      <div className="route-visit-top">
        <time dateTime={visit.report!.sentAt}>{new Date(visit.report!.sentAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</time>
        <small>{statusTitle(visit.status)}</small>
      </div>
      <h3>{visit.client}</h3>
      <p>{visit.kind} · agendada para {visit.date}</p>
      <button type="button" className="secondary" onClick={() => { window.scrollTo(0, 0); onOpenVisit(visit); }}>Consultar visita enviada</button>
    </article>)}
  </section>;
}

type Submission = {
  kind: "checkin" | "module" | "final" | "addendum";
  status: "sending" | "failed";
};

const CHECKIN_SCENE: Quadro[] = [
  { alvo: ".visit-module-intro", de: { opacity: 0, transform: "translateY(14px)" }, inicio: 160, duracao: 340 },
  { alvo: ".visit-module-list > *", de: { opacity: 0, transform: "translateY(18px)" }, inicio: 220, passo: 60, duracao: 360 },
];
const SAVED_SCENE: Quadro[] = [
  { alvo: ".visit-module-card[data-state=next]", de: { opacity: 0, transform: "translateY(14px) scale(0.98)" }, inicio: 180, duracao: 380 },
];

function TechnicianApp({
  personId,
  sentVisitId,
  section,
  setSection,
  visits,
  people,
  visit,
  openVisit,
  returnToRoutes,
  onExit,
  exitLabel,
  onRefresh,
  remote,
  toast,
  updateVisit,
  onOccurrence,
  checklistConfig,
}: {
  personId: string;
  section: TechSection;
  setSection: (section: TechSection) => void;
  sentVisitId: number | null;
  visits: Visit[];
  people: typeof staff;
  visit: Visit | undefined;
  openVisit: (visit: Visit) => void;
  returnToRoutes: (sent?: boolean) => void;
  onExit: () => void;
  exitLabel: string;
  onRefresh?: () => void;
  remote: boolean;
  notify: (s: string) => void;
  toast: string;
  updateVisit: (patch: Partial<Visit>, followUp?: Visit, correctionId?: number, message?: string, confirm?: () => void) => Promise<boolean>;
  onOccurrence: (record: Visit, message?: string, confirm?: () => void) => Promise<boolean>;
  checklistConfig: ChecklistConfig;
}) {
  const geo = useContext(ClientContext).find((client) => client.code === visit?.code)?.geo;
  const [occurrenceOpen, setOccurrenceOpen] = useState(false);
  const [requestModule, setRequestModule] = useState<(typeof visitModules)[number] | null>(null);
  const [requestBusy, setRequestBusy] = useState(false);
  const [lockedModule, setLockedModule] = useState<number | null>(null);
  const previousRequest = visit && visits.find((record) => record.kind === "Solicitação da loja" && record.occurrence?.visitId === visit.id);
  const snapshot = visit?.draft ?? visit?.addenda?.slice(-1)[0]?.report ?? visit?.report;
  const checkInTime = visit?.movements?.find((item) => item.from === "planned" && item.to === "progress")?.at;
  const [step, setStep] = useState(0),
    [answers, setAnswers] = useState<Record<string, FieldAnswer>>(() => Object.fromEntries((snapshot?.checks ?? []).map((check) => [check.question, check]))),
    [questionIndex, setQuestionIndex] = useState(0),
    [movingBack, setMovingBack] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [photoError, setPhotoError] = useState(""),
    [temp, setTemp] = useState(snapshot?.temperature ?? ""),
    [justification, setJustification] = useState(snapshot?.coldNote ?? ""),
    [photos, setPhotos] = useState(snapshot?.photos ?? ["", "", ""]),
    [feedback, setFeedback] = useState(snapshot?.feedback ?? ""),
    [need, setNeed] = useState(!!previousRequest),
    [needText, setNeedText] = useState(previousRequest?.need ?? ""),
    [lot, setLot] = useState(snapshot?.lot ?? ""),
    [expiry, setExpiry] = useState(snapshot?.expiry ?? ""),
    [confirmation, setConfirmation] = useState(snapshot?.confirmation ?? { name: "", role: "", punctual: "", stayed: "", satisfied: "" });
  // Estado de envio: só sai de "enviando" quando o registro devolvido pelo servidor
  // mostra a gravação. Em falha, as respostas continuam na tela para nova tentativa.
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [techMenu, setTechMenu] = useState(false);
  const closeTechMenu = useCallback(() => setTechMenu(false), []);
  const [legal, setLegal] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const [justCheckedIn, setJustCheckedIn] = useState(false);
  // Check-in fora da loja: aguarda o motivo antes de iniciar.
  const [away, setAway] = useState<CheckinPlace | null>(null);
  const [awayReason, setAwayReason] = useState("");
  const [locating, setLocating] = useState(false);
  // Uma visita em andamento tem prioridade: a apresentação espera a próxima entrada.
  const [introduction, setIntroduction] = useState(() => !visit && !sentVisitId && !apresentacaoVista(personId)
    && !visits.some((record) => record.status === "progress" && !record.occurrence));
  const [dirty, setDirty] = useState(false);
  const sending = submission?.status === "sending";
  const failed = submission?.status === "failed";
  const touch = () => setDirty(true);
  const checkIn = (checkinPlace: CheckinPlace) =>
    void submit("checkin", (confirm) => updateVisit({ status: "progress", checkedIn: true, checkinPlace }, undefined, undefined, "", confirm));
  const locateAndCheckIn = async () => {
    setLocating(true);
    const found = proximity(geo ? await currentPosition() : null, geo);
    setLocating(false);
    if (found.status === "perto" || found.status === "sem-ponto") { setAway(null); checkIn(found); }
    else setAway(found);
  };
  const started = !!visit?.checkedIn;
  const completedModules = visit?.modules ?? [];
  // O encerramento técnico não é uma pesquisa de satisfação. A avaliação do cliente
  // será respondida por um link separado gerado pelo gestor após a finalização.
  const questions = step === 4 ? [] : checklistConfig[step] ?? [];
  const correctionRequests = visits.filter((record) => record.correction?.visitId === visit?.id && !!record.correction && !record.correction.usedAt);
  const approvedCorrection = correctionRequests.find((record) => record.correction?.moduleId === step && record.status === "done");
  const question = questions[questionIndex - 1];
  const response = question ? answers[question[0]] : undefined;
  const responsePhotos = response?.photos ?? (response?.photo ? [response.photo] : []);
  const auditPhotos = photos.slice(2).filter(Boolean);
  const introductory = questionIndex === 0;
  const evidenceStep = questionIndex === -1;
  const hasNextQuestion = questionIndex < questions.length;
  const reviewingModule = questions.length > 0 && questionIndex > questions.length;
  const stepContent = useRef<HTMLElement>(null);
  useQuadros(stepContent, justCheckedIn ? CHECKIN_SCENE : SAVED_SCENE, step === 0 && !visit?.report && (justCheckedIn || !!confirmed));
  useEffect(() => {
    if (step !== 0) stepContent.current?.focus({ preventScroll: true });
  }, [step, questionIndex]);
  const unsaved = dirty || submission !== null;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  async function submit(kind: Submission["kind"], run: (confirm: () => void) => Promise<boolean>) {
    if (!visit || sending) return;
    setConfirmed("");
    setSubmission({ kind, status: "sending" });
    const confirm = () => {
      setSubmission(null);
      setDirty(false);
      if (kind === "final") returnToRoutes(true);
      else if (kind === "checkin") { setJustCheckedIn(true); window.scrollTo(0, 0); }
      else {
        setConfirmed(kind === "addendum"
          ? `Correção de “${moduleTitle(step)}” recebida e enviada para revisão.`
          : `“${moduleTitle(step)}” salva no servidor.${step === 4 && need ? " A solicitação da loja foi enviada à gestão." : ""}`);
        changeStep(0);
      }
    };
    if (!(await run(confirm))) setSubmission((current) => current && { ...current, status: "failed" });
  }
  const setResponse = (value: FieldAnswer) => {
    touch();
    if (question) setAnswers((current) => ({ ...current, [question[0]]: value }));
  };
  const refusePhoto = () => {
    location.block();
    setPhotoError("A foto não foi anexada: permita o acesso à localização e tire a foto novamente.");
  };
  const attachEvidence = async (file: File | undefined, savePhoto: (photo: string) => void) => {
    setPhotoError("");
    if (!file) return;
    setPhotoBusy(true);
    try {
      const place = await currentPosition();
      if (!place) return refusePhoto();
      savePhoto(stampPlace(await compactEvidence(file), place));
      touch();
    } catch {
      setPhotoError("Não foi possível ler a foto. Tente fotografar novamente.");
    } finally {
      setPhotoBusy(false);
    }
  };
  const attachEvidenceFiles = async (files: FileList | null, capacity: number, savePhotos: (photos: string[]) => void) => {
    setPhotoError("");
    if (!files?.length) return;
    if (capacity <= 0) {
      setPhotoError("O limite de fotos foi atingido. Remova uma foto para anexar outra.");
      return;
    }
    const selected = Array.from(files).slice(0, capacity);
    setPhotoBusy(true);
    try {
      const place = await currentPosition();
      if (!place) return refusePhoto();
      const compacted = [];
      for (const file of selected) compacted.push(stampPlace(await compactEvidence(file), place));
      savePhotos(compacted);
      touch();
      if (files.length > capacity) setPhotoError(`Foram anexadas ${capacity} foto${capacity === 1 ? "" : "s"}. O limite da visita é de 10 fotos.`);
    } catch {
      setPhotoError("Não foi possível ler uma das fotos. Tente novamente.");
    } finally { setPhotoBusy(false); }
  };
  const setPhotoAt = (index: number, photo: string) => setPhotos((current) => {
    const next = [...current];
    while (next.length <= index) next.push("");
    next[index] = photo;
    return next;
  });
  // As duas primeiras posições pertencem às atividades de equipamentos e produção.
  // As fotos finais ocupam as posições seguintes, como o servidor espera no adendo.
  const setAuditPhotos = (update: (current: string[]) => string[]) => setPhotos((current) => {
    const extra = update(current.slice(2).filter(Boolean));
    return [current[0] ?? "", current[1] ?? "", ...(extra.length ? extra : [""])].slice(0, 10);
  });
  const pending = [
    [!started && "Faça o check-in"],
    [(!temp || !Number.isFinite(Number(temp))) && "Informe a temperatura medida"],
    [!lot.trim() && "Informe o lote", !expiry && "Informe a validade"],
    [],
    [(!confirmation.name.trim() || !confirmation.role.trim()) && "Identifique o responsável da loja",
      need && needText.trim().length <= 5 && "Descreva a necessidade"],
    [],
    [!auditPhotos.length && "Anexe ao menos uma foto da exposição final"],
  ][step];
  const missing = (question ? [
    !response?.answer && "Responda à pergunta",
    response?.answer === "Desvio" && !response.note?.trim() && "Descreva o que observou",
    response?.answer === "Desvio" && !responsePhotos.length && "Anexe a foto do desvio",
  ] : evidenceStep ? [!photos[step === 1 ? 0 : 1] && "Anexe a foto para continuar"] : pending).filter(Boolean);
  const canNext = !photoBusy && !sending && missing.length === 0;
  const location = useLocationGate(evidenceStep || (step === 6 && introductory) || response?.answer === "Desvio");
  const changeQuestion = (index: number, backwards = index < questionIndex) => {
    setMovingBack(backwards);
    setQuestionIndex(index);
    setPhotoError("");
    window.scrollTo(0, 0);
  };
  const changeStep = (target: number) => {
    setLockedModule(null);
    setStep(target);
    if (target !== 0) { setConfirmed(""); setJustCheckedIn(false); }
    changeQuestion(target === 3 || target === 5 ? 1 : 0);
  };
  const next = () => {
    if (!canNext || !visit || (!started && !visit.report) || step === 0 || (visit.report && !approvedCorrection)) return;
    if (introductory && (step === 1 || step === 2)) {
      changeQuestion(-1, false);
      return;
    }
    if (evidenceStep) {
      changeQuestion(1);
      return;
    }
    if (question || hasNextQuestion) {
      changeQuestion(questionIndex + 1);
      return;
    }
    const savedAt = new Date().toISOString();
    const existingModules = visit.modules ?? [];
    const modules = existingModules.some((module) => module.id === step)
      ? existingModules.map((module) => module.id === step ? { id: step, savedAt } : module)
      : [...existingModules, { id: step, savedAt }];
    const report: VisitReport = {
          sentAt: new Date().toISOString(),
          temperature: temp,
          coldNote: justification.trim(),
          clean: "",
          stockIssue: "",
          lot: lot.trim(),
          expiry,
          production: [],
          checks: [
            ...modules.flatMap(({ id }) => id === 4 ? fieldChecks[4] : checklistConfig[id] ?? []).filter(([label]) => answers[label]).map(([label]) => ({
              question: label,
              ...answers[label],
            })),
          ],
          evidenceCount: photos.filter(Boolean).length,
          photos,
          feedback: feedback.trim(),
          confirmation: {
            ...confirmation,
            name: confirmation.name.trim(),
            role: confirmation.role.trim(),
            punctual: confirmationLabel(0),
            stayed: confirmationLabel(1),
            satisfied: confirmationLabel(2),
          },
    };
    const followUp: Visit | undefined = step === 4 && need ? {
      id: localId(),
      client: visit.client, code: visit.code, city: visit.city, tech: visit.tech,
      date: visit.date, time: visit.time, kind: "Solicitação da loja", status: "analysis", need: needText.trim(),
      occurrence: { title: "Solicitação de mudança da loja", source: "Encaminhamento do atendimento", reporter: confirmation.name.trim(), createdAt: savedAt, visitId: visit.id },
    } : undefined;
    if (approvedCorrection) {
      void submit("addendum", (confirm) => updateVisit({ status: "analysis", modules, report, waitingReason: undefined }, followUp, approvedCorrection.id, "", confirm));
    } else if (step === 6) {
      void submit("final", (confirm) => updateVisit({ status: "analysis", modules, report, draft: undefined }, undefined, undefined, "", confirm));
    } else {
      void submit("module", (confirm) => updateVisit({ modules, draft: report }, followUp, undefined, "", confirm));
    }
  };
  function confirmationLabel(index: number) {
    const answer = answers[fieldChecks[4][index][0]]?.answer;
    return answer ? answer === "Conforme" ? "Sim" : "Não" : "";
  }
  const leaveVisit = () => {
    if (dirty && !window.confirm("Há respostas que ainda não foram salvas no servidor. Sair da visita e descartá-las?")) return;
    returnToRoutes();
  };
  const submissionNote = submission && <p className="step-pending submission-state" data-state={submission.status}
    role={failed ? "alert" : "status"}>
    {sending ? "Enviando ao servidor… aguarde a confirmação." : "Envio não confirmado. Os dados continuam nesta tela. Veja o aviso no topo e tente novamente."}
  </p>;
  const canReportOccurrence = started && step === 0 && !!visit && !visit.report && visit.status === "progress";
  const guidance = visit?.guidance && (step === 0
    ? <aside className="visit-guidance" aria-label="Orientação do gestor"><b>Orientação do gestor</b><p>{visit.guidance}</p></aside>
    : <details className="visit-guidance"><summary>Orientação do gestor <Icon name="chevron" size={16} /></summary><p>{visit.guidance}</p></details>);
  if (!visit)
    return (
      <div className="tech-app">
        <header>
          <button type="button" className="tech-menu-button" onClick={() => setTechMenu(true)} aria-label="Abrir menu" aria-haspopup="dialog">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <img src={logo} alt="Sabor e Arte" />
          <ThemeToggle className="tech-theme" />
          {onRefresh && <button type="button" className="tech-refresh" onClick={onRefresh} aria-label="Atualizar" title="Atualizar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" /></svg>
          </button>}
        </header>
        <main className="tech-home">
          {section === "historico"
            ? <TechHistory visits={remote ? visits : visits.filter((record) => record.tech === people[0]?.name)} onOpenVisit={openVisit} />
            : <RouteCalendar visits={visits} people={people} remote={remote} sentVisit={visits.find((record) => record.id === sentVisitId)}
              onOpenVisit={openVisit} onIntroduction={() => setIntroduction(true)} />}
        </main>
        {techMenu && <TechMenu section={section} exitLabel={exitLabel} onExit={onExit} close={closeTechMenu}
          onSection={(value) => { setSection(value); window.scrollTo(0, 0); }}
          onIntroduction={() => setIntroduction(true)} onDocument={setLegal} />}
        {legal && <Modal title={legal} close={() => setLegal("")}><Documento nome={legal} /></Modal>}
        {introduction && <Apresentacao pessoa={personId} fechar={() => setIntroduction(false)} />}
        {remote && !introduction && <Permissoes personId={personId} tech />}
        {toast && (
          <div className="toast" role="status">
            <Icon name="check" />
            {toast}
          </div>
        )}
      </div>
    );
  const nextModule = visitModules.find((module) => !completedModules.some((saved) => saved.id === module.id));
  const confirmedNote = confirmed && <p className="offline-note confirmed-note" role="status"><Selo /> <span>{confirmed}</span></p>;
  return (
    <div className="tech-app visit-flow">
      <header className="visit-top">
        {step === 0 && <button type="button" className="back" onClick={leaveVisit} aria-label="Voltar às rotas">‹</button>}
        <div className="visit-identity">
          <small>{visit.report ? "Visita enviada" : visit.status === "waiting" ? "Visita pausada" : started ? "Visita em andamento" : "Chegada à loja"}</small>
          <b>{visit?.client}</b>
        </div>
        <ConnectionState remote={remote} className="visit-demo" />
      </header>
      <div className={`tech-progress ${step !== 0 ? "tech-progress-module" : ""}`}>
        <div>
          {step === 0 ? <span>{completedModules.length} de {visitModules.length} atividades salvas</span> :
            <b>{moduleTitle(step)}</b>}
        </div>
        {step === 0 && <div aria-hidden="true">
          {visitModules.map((module) => (
            <i className={completedModules.some((saved) => saved.id === module.id) ? "active" : ""} key={module.id}></i>
          ))}
        </div>}
      </div>
      <main className="step-content technician-stage" key={`${step}-${questionIndex}`} ref={stepContent} tabIndex={-1} data-direction={movingBack ? "back" : "forward"}>
        {guidance}
        {step === 0 && visit.report && (
          <>
            {confirmedNote}
            <div className="visit-module-intro"><h1>Registro da visita</h1><p>Consulte as respostas e fotos. Para alterar uma atividade de rotina, solicite a aprovação do gestor.</p></div>
            <VisitReportSummary visitId={visit.id} code={visit.code} report={visit.report} showClientEvaluation={false} />
            {visit.addenda?.map((entry) => <details key={entry.correctionId}>
              <summary>Adendo · {dateTime(entry.at)}</summary>
              <p>{entry.reason}</p>
              <VisitReportSummary visitId={visit.id} code={visit.code} report={entry.report} showClientEvaluation={false} />
            </details>)}
            {["rotina", "acompanhamento de rotina"].includes(visit.kind.trim().toLowerCase()) && completedModules.map(({ id }) => {
              const module = visitModules.find((item) => item.id === id);
              if (!module) return null;
              const request = correctionRequests.find((record) => record.correction?.moduleId === id);
              return <div className="visit-module-card" key={id}>
                <h3>{module.title}</h3>
                {request?.status === "done" ? <button type="button" className="secondary" onClick={() => changeStep(id)}>Editar atividade autorizada</button> :
                  request ? <p>Aguardando aprovação do gestor</p> :
                    <button type="button" className="secondary" onClick={() => setRequestModule(module)}>Solicitar edição</button>}
              </div>;
            })}
          </>
        )}
        {step === 0 && started && !visit.report && (
          <>
            {checkInTime && !confirmed && <p className="offline-note confirmed-note" role="status">
              <Selo animar={justCheckedIn} /> <span>Check-in registrado pelo servidor · {dateTime(checkInTime)}</span>
            </p>}
            {confirmedNote}
            {visit.status === "waiting" ? <p className="offline-note" role="status">
              <Icon name="clock" /> <span><b>Visita pausada pela gestão.</b> {visit.waitingReason} As atividades ficam bloqueadas até a retomada.</span>
            </p> : <>
            <div className="visit-module-intro"><h1>Atividades da visita</h1><p>Faça na ordem. Cada uma só fica registrada depois da confirmação do servidor.</p></div>
            <div className="visit-module-list">
            {visitModules.map((module, index) => {
              const saved = completedModules.find((item) => item.id === module.id);
              const available = !!saved || module.id === nextModule?.id;
              return <div key={module.id}>
                <button type="button" className="visit-module-card" data-state={saved ? "saved" : available ? "next" : "waiting"}
                  aria-describedby={lockedModule === module.id ? "locked-module-message" : undefined}
                  onClick={() => available ? changeStep(module.id) : setLockedModule(module.id)}>
                  <span className="visit-module-mark" aria-hidden="true">{saved ? <Icon name="check" size={16} /> : index + 1}</span>
                  <span className="visit-module-title">{module.title}</span>
                  <small>{saved ? `Salva${saved.savedAt ? ` · ${dateTime(saved.savedAt)}` : ""}` : available ? "Próxima atividade" : "Bloqueada"}</small>
                  {available && !saved && <>
                    <span className="visit-module-description">{module.detail}</span>
                    <span className="visit-module-action">Preencher atividade <Icon name="chevron" size={16} /></span>
                  </>}
                  {saved && <span className="visit-module-review">Revisar</span>}
                </button>
                {lockedModule === module.id && <p id="locked-module-message" className="visit-module-lock-message" role="status">
                  Finalize a etapa anterior para liberar este módulo. A próxima atividade é <b>{nextModule?.title}</b>.
                </p>}
              </div>;
            })}
            </div>
            {canReportOccurrence && <button className="secondary visit-occurrence-trigger" type="button" onClick={() => setOccurrenceOpen(true)} aria-haspopup="dialog">
              <Icon name="alert" /> Registrar ocorrência
            </button>}
            </>}
          </>
        )}
        {step === 0 && !started && !visit.report && (
          <>
            <section className="visit-measurement checkin-card" data-sending={sending}>
              <span className="checkin-pin" aria-hidden="true"><Icon name="map" size={26} /></span>
              <StepHead title="Chegada ao cliente" text="Confirme sua chegada para iniciar a visita. O horário do check-in é registrado pelo servidor." />
              <dl className="checkin-info">
                <div><dt>Horário previsto</dt><dd>{visit.time}</dd></div>
                <div><dt>Endereço</dt><dd>{visit.city}</dd></div>
                <div><dt>Motivo</dt><dd>{visit.kind}</dd></div>
              </dl>
            {submissionNote}
            {away && <div className="checkin-away" role="alert">
              <p>{away.status === "longe" ? `Você está a cerca de ${(away.meters! / 1000).toFixed(1).replace(".", ",")} km do CEP da loja.`
                : away.status === "imprecisa" ? "A localização do aparelho está imprecisa."
                : "Não foi possível obter sua localização. Libere o acesso nas permissões do aparelho."}</p>
              <label>Por que está iniciando assim?
                <textarea value={awayReason} maxLength={500} onChange={(event) => setAwayReason(event.target.value)} />
              </label>
              <button type="button" className="secondary" disabled={sending || locating} onClick={() => void locateAndCheckIn()}>Verificar localização de novo</button>
            </div>}
            <button type="button" className="tech-primary" disabled={sending || locating || (!!away && !awayReason.trim())} data-sending={sending}
              onClick={() => { if (away) checkIn({ ...away, reason: awayReason.trim() }); else void locateAndCheckIn(); }}>
              {sending ? "Registrando check-in…" : locating ? "Conferindo sua localização…" : failed ? "Tentar registrar o check-in novamente"
                : away ? "Iniciar mesmo assim e avisar a gestão" : "Iniciar visita e registrar check-in"}
            </button>
            </section>
          </>
        )}
        {step === 1 && introductory && (
          <section className="visit-measurement">
            <StepHead
              title="Qual é a temperatura do freezer?"
              text="Leia o termômetro e registre o valor exibido."
            />
            <label className="temp-input">
              Temperatura medida no freezer
              <div>
                <input
                  type="number"
                  value={temp}
                  onChange={(e) => { touch(); setTemp(e.target.value); }}
                  step="any"
                  enterKeyHint="done"
                  aria-describedby="temp-help"
                />
                <span>°C</span>
              </div>
              <small id="temp-help">Registre o valor lido, com sinal negativo quando houver. O limite de referência aguarda validação técnica.</small>
            </label>
            <label className="full">Observação sobre a medição (opcional)
              <textarea value={justification} onChange={(e) => { touch(); setJustification(e.target.value); }} maxLength={500} />
            </label>
          </section>
        )}
        {step === 2 && introductory && (
          <section className="visit-measurement">
            <StepHead title="Qual lote foi usado nesta produção?" text="Copie o código e a data de validade do rótulo do lote observado." />
            <div className="form-grid">
              <label>Lote do produto<input value={lot} onChange={(e) => { touch(); setLot(e.target.value); }}
                autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={120} enterKeyHint="next" /></label>
              <label>Validade<input type="date" value={expiry} onChange={(e) => { touch(); setExpiry(e.target.value); }} /></label>
              {/^\d{4}-\d{2}-\d{2}$/.test(expiry) && diasParaVencer(expiry) <= DIAS_DE_VALIDADE && <p className="expiry-warning full" role="status">
                {diasParaVencer(expiry) < 0 ? "Este lote está vencido." : "Este lote vence em até 7 dias."} A gestão será avisada quando você salvar a atividade.
              </p>}
            </div>
          </section>
        )}
        {question && (
          <section className="field-question card" key={question[0]}>
            <div className="field-question-meter">
              <p className="field-question-progress">Pergunta {questionIndex} de {questions.length}</p>
              <div className="field-question-segments" aria-hidden="true">
                {questions.map(([label], index) => (
                  <span key={label} data-state={index + 1 === questionIndex ? "current" : answers[label]?.answer === "Desvio" ? "deviation" : answers[label] ? "done" : "waiting"} />
                ))}
              </div>
            </div>
            <StepHead title={question[0]} text={question[1]} />
            <div className="field-options" role="group" aria-label={`Resultado: ${question[0]}`}>
              {[
                ["Conforme", "Está como deveria estar"],
                ["Desvio", "Precisa de descrição e foto"],
              ].map(([answer, hint]) => (
                <button key={answer} type="button" data-answer={answer} disabled={photoBusy} aria-pressed={response?.answer === answer}
                  onClick={() => {
                    setResponse(answer === "Conforme" ? { answer } : { ...response, answer });
                    if (answer === "Conforme") changeQuestion(questionIndex + 1);
                  }}>
                  <span><b>{answer}</b><small>{hint}</small></span>
                  <Icon name="chevron" />
                </button>
              ))}
            </div>
            {response?.answer === "Desvio" && <div className="form-grid field-deviation">
              <label className="full">O que você observou?
                <textarea value={response.note ?? ""} placeholder="Informe onde, o que encontrou e a ação tomada." maxLength={2000}
                  onChange={(event) => setResponse({ ...response, note: event.target.value })} />
              </label>
              <div className="full"><LocationNotice gate={location} /></div>
              <label className={`photo-task full ${responsePhotos.length ? "added" : ""}`}>
                <span>{responsePhotos.length ? <Icon name="check" /> : <Icon name="camera" />}</span>
                <p>
                  <b>Foto do desvio (obrigatória)</b>
                  <small>{responsePhotos.length ? `${responsePhotos.length} foto${responsePhotos.length === 1 ? "" : "s"} anexada${responsePhotos.length === 1 ? "" : "s"}` : "Mostre o ponto observado"}</small>
                </p>
                <em>{responsePhotos.length ? "Adicionar" : "Fotografar"}</em>
                <input type="file" accept="image/*" capture="environment" multiple disabled={!location.ready || photoBusy || responsePhotos.length >= 10}
                  aria-label="Anexar foto do desvio"
                  onChange={(event) => {
                    const input = event.currentTarget;
                    void attachEvidenceFiles(input.files, 10 - responsePhotos.length, (added) => {
                      setAnswers((current) => {
                        const previous = current[question[0]];
                        const list = [...(previous?.photos ?? (previous?.photo ? [previous.photo] : [])), ...added].slice(0, 10);
                        return { ...current, [question[0]]: { ...previous, photo: list[0], photos: list } };
                      });
                    }).finally(() => { input.value = ""; });
                  }} />
              </label>
              <div className="full">
                <EvidenceList photos={responsePhotos} label="Foto do desvio" visitId={visit.id} geo={geo} disabled={photoBusy} onRemove={(index) => {
                  const list = responsePhotos.filter((_, position) => position !== index);
                  setResponse({ ...response, photo: list[0], photos: list });
                }} />
              </div>
            </div>}
          </section>
        )}
        {reviewingModule && (
          <section className="field-question card">
            <StepHead title="Respostas preenchidas" text="Salve a atividade para registrar as respostas no servidor ou volte para revisar a última resposta." />
            <p className="field-question-progress">{questions.length} de {questions.length} perguntas respondidas</p>
          </section>
        )}
        {(evidenceStep || (step === 6 && introductory)) && (
          <section className="visit-measurement">
            <StepHead
              title={step === 6 ? "Fotografe a exposição final" : "Registre uma foto"}
              text="Anexe uma imagem nítida para o gestor consultar."
            />
            <LocationNotice gate={location} />
            {[
              ["Freezers e armazenagem", "Enquadre os equipamentos e termômetros"],
              ["Produto em processo", "Registre fermentação, corte ou assamento"],
              ["Vitrine finalizada", "Mostre a exposição pronta para venda"],
            ].map((r, i) => {
              if ([1, 2, 6][i] !== step) return null;
              const added = step === 6 ? auditPhotos.length > 0 : !!photos[i];
              return <label className={`photo-task ${added ? "added" : ""}`} key={r[0]}>
                <span>{added ? <Icon name="check" /> : <Icon name="camera" />}</span>
                <p>
                  <b>{r[0]}</b>
                  <small>{added ? step === 6 ? `${auditPhotos.length} foto${auditPhotos.length === 1 ? "" : "s"} da exposição` : "Foto anexada" : r[1]}</small>
                </p>
                <em>{added ? step === 6 ? "Adicionar" : "Refazer" : "Fotografar"}</em>
                <input type="file" accept="image/*" capture="environment" multiple={step === 6}
                  disabled={!location.ready || photoBusy || (step === 6 && auditPhotos.length >= 8)} aria-label={`Anexar foto: ${r[0]}`} onChange={(e) => {
                    const input = e.currentTarget;
                    const done = step === 6
                      ? attachEvidenceFiles(input.files, 8 - auditPhotos.length, (list) => setAuditPhotos((current) => [...current, ...list]))
                      : attachEvidence(input.files?.[0], (photo) => setPhotoAt(i, photo));
                    void done.finally(() => { input.value = ""; });
                  }} />
              </label>;
            })}
            {step !== 6 && photos[step - 1] && <Foto visita={visit.id} foto={photos[step - 1]} geo={geo} alt={`Foto anexada: ${step === 1 ? "freezers e armazenagem" : "produto em processo"}`} />}
            {step === 6 && <>
              <EvidenceList photos={auditPhotos} label="Foto da exposição final" visitId={visit.id} geo={geo} disabled={photoBusy}
                onRemove={(index) => { touch(); setAuditPhotos((current) => current.filter((_, position) => position !== index)); }} />
              <p className="photo-limit">{photos.filter(Boolean).length}/10 fotos na visita · você pode selecionar várias imagens de uma vez.</p>
            </>}
          </section>
        )}
        {step === 4 && introductory && (
          <section className="visit-measurement">
            <StepHead
              title="Encerramento técnico"
              text="Registre quem acompanhou a visita na loja e os encaminhamentos combinados."
            />
            <div className="review">
              <p>
                <Icon name="check" />
                <span>
                  <b>Check-in</b>
                  <small>{checkInTime ? dateTime(checkInTime) : "Registrado"}</small>
                </span>
              </p>
              <p>
                <Icon name="clipboard" />
                <span>
                  <b>Atividades salvas</b>
                  <small>{completedModules.length} de {visitModules.length}</small>
                </span>
              </p>
              <p>
                <Icon name="camera" />
                <span>
                  <b>Fotos na visita</b>
                  <small>{photos.filter(Boolean).length} anexada{photos.filter(Boolean).length === 1 ? "" : "s"}</small>
                </span>
              </p>
            </div>
            <button type="button" className={`new-need ${need ? "active" : ""}`} aria-expanded={need} aria-controls="store-need"
              onClick={() => { touch(); setNeed(!need); }}>
              <Icon name="bell" />
              <p>
                <b>{need ? "Solicitação de mudança ativa" : "A loja pediu alguma mudança?"}</b>
                <span>Encaminhe o direcionamento para aprovação do gestor.</span>
              </p>
              <Icon name="chevron" />
            </button>
            {need && <label className="feedback" id="store-need">Descreva a necessidade<textarea value={needText} maxLength={2000}
              onChange={(e) => { touch(); setNeedText(e.target.value); }} placeholder="Informe a demanda e o suporte necessário" /></label>}
            <label className="feedback">
              Feedback do gerente do PDV
              <textarea value={feedback} maxLength={2000} onChange={(event) => { touch(); setFeedback(event.target.value); }} placeholder="Registre os principais pontos do alinhamento..." />
            </label>
            <div className="form-grid">
              <label>Nome do responsável<input value={confirmation.name} autoComplete="off" autoCapitalize="words" maxLength={250}
                onChange={(e) => { touch(); setConfirmation({ ...confirmation, name: e.target.value }); }} /></label>
              <label>Cargo<input value={confirmation.role} autoComplete="off" maxLength={250}
                onChange={(e) => { touch(); setConfirmation({ ...confirmation, role: e.target.value }); }} /></label>
            </div>
          </section>
        )}
      </main>
      {requestModule && <Modal title="Solicitar edição de atividade" close={() => { if (!requestBusy) setRequestModule(null); }}>
        <form onSubmit={async (event) => {
          event.preventDefault();
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (!reason || requestBusy || correctionRequests.some((record) => record.correction?.moduleId === requestModule.id)) return;
          const now = new Date();
          setRequestBusy(true);
          const saved = await onOccurrence({
            id: localId(), client: visit.client, code: visit.code, city: visit.city, tech: visit.tech,
            date: visit.date, time: visit.time, kind: "Pedido de edição", status: "analysis", need: reason,
            correction: { visitId: visit.id, moduleId: requestModule.id },
            occurrence: { title: `Editar ${requestModule.title}`, source: "Revisão da visita", reporter: visit.tech, createdAt: now.toISOString(), visitId: visit.id },
          }, "Pedido de edição enviado ao gestor", () => setRequestModule(null));
          setRequestBusy(false);
          if (saved) setRequestModule(null);
        }}>
          <p>{requestModule.title}</p>
          <div className="form-grid"><label className="full">Motivo da correção<textarea name="reason" required maxLength={2000} onInput={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : "Informe o motivo da correção.")} /></label></div>
          <div className="modal-actions"><button className="primary" type="submit" disabled={requestBusy}>{requestBusy ? "Enviando…" : "Enviar ao gestor"}</button></div>
        </form>
      </Modal>}
      {canReportOccurrence && occurrenceOpen && <OccurrenceForm
        store={visit}
        close={() => setOccurrenceOpen(false)}
        save={(record) => onOccurrence(record, undefined, () => setOccurrenceOpen(false))}
      />}
      {step !== 0 && <footer className="step-footer">
        {photoError && <p className="step-pending" role="alert">{photoError}</p>}
        {submissionNote}
        {(!question || response?.answer === "Desvio") && !canNext && !submission && <p className="step-pending" id="step-pending" role="status">{photoBusy ? "Preparando evidência…" : missing[0]}</p>}
        <button type="button" className="back-step" disabled={photoBusy || sending} onClick={() => {
          if (evidenceStep) changeQuestion(0, true);
          else if (questionIndex === 1 && (step === 1 || step === 2)) changeQuestion(-1, true);
          else if (questionIndex > 1 || (questionIndex === 1 && step === 4)) changeQuestion(questionIndex - 1);
          else {
            setSubmission(null);
            changeStep(0);
          }
        }}>
          Voltar
        </button>
        {(!question || response?.answer === "Desvio") && <button type="button" className="tech-primary" disabled={!canNext} data-sending={sending} aria-describedby={!canNext && !submission ? "step-pending" : undefined} onClick={next}>
          {sending ? "Enviando…" : step === 1 && introductory ? "Continuar para a foto" : step === 2 && introductory ? "Continuar para a foto" : question || hasNextQuestion ? "Continuar" : failed
            ? "Tentar novamente"
            : step === 6
              ? "Enviar para revisão"
              : approvedCorrection ? "Enviar correção" : "Salvar atividade"}
          <Icon name="chevron" />
        </button>}
      </footer>}
      {toast && (
        <div className="toast" role="status">
          <Icon name="check" />
          {toast}
        </div>
      )}
    </div>
  );
}
function OccurrenceForm({ store, close, save }: {
  store: Visit;
  close: () => void;
  save: (record: Visit) => Promise<boolean>;
}) {
  const [source, setSource] = useState("Verificação do técnico");
  const [intervention, setIntervention] = useState("");
  const [busy, setBusy] = useState(false);
  const reported = source === "Relato do mercado";
  return (
    <Modal title="Registrar ocorrência" close={() => { if (!busy) close(); }}>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const fields = new FormData(event.currentTarget);
        const title = String(fields.get("title") ?? "").trim();
        const description = String(fields.get("description") ?? "").trim();
        const reporter = String(fields.get("reporter") ?? "").trim();
        const action = String(fields.get("action") ?? "").trim();
        const outcome = String(fields.get("outcome") ?? "").trim();
        if (!title || !description || !intervention || (reported && !reporter)) return;
        if (intervention === "yes" && (!action || !outcome)) return;
        const now = new Date();
        setBusy(true);
        // O formulário continua aberto e preenchido até o servidor confirmar.
        await save({
          id: localId(),
          client: store.client,
          code: store.code,
          city: store.city,
          tech: store.tech,
          date: now.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
          time: now.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
          kind: "Ocorrência",
          status: "planned",
          need: description,
          occurrence: {
            title, source, reporter, createdAt: now.toISOString(), visitId: store.id,
            intervention: intervention === "yes" ? { action, outcome } : { action: "Nenhuma intervenção", outcome: "Não se aplica" },
          },
        });
        setBusy(false);
      }}>
        <p>Registre cada ajuste, teste ou correção que você fizer, mesmo quando resolver o problema na hora. Identifique o equipamento ou ponto afetado e descreva como ele estava antes e depois.</p>
        <div className="form-grid">
          <label className="full">Loja
            <input value={store.client} readOnly />
          </label>
          <label className="full">Origem
            <select value={source} onChange={(event) => setSource(event.target.value)}>
              <option>Verificação do técnico</option>
              <option>Relato do mercado</option>
            </select>
          </label>
          {reported && <label className="full">Quem relatou<input name="reporter" required pattern=".*\S.*" /></label>}
          <label className="full">O que aconteceu?<input name="title" placeholder="Ex.: forno parou durante o assamento" required pattern=".*\S.*" /></label>
          <label className="full">Estado inicial<textarea name="description" required placeholder="Ex.: forno 02 desligava ao iniciar o ciclo." onInput={(event) => {
            const field = event.currentTarget;
            field.setCustomValidity(field.value.trim() ? "" : "Descreva a ocorrência.");
          }} /></label>
          <label className="full">Você fez algum ajuste, teste ou correção?
            <select required value={intervention} onChange={(event) => setIntervention(event.target.value)}>
              <option value="">Selecione</option>
              <option value="yes">Sim</option>
              <option value="no">Não, apenas observei ou recebi o relato</option>
            </select>
          </label>
          {intervention === "yes" && <>
            <label className="full">O que você fez?<input name="action" required pattern=".*\S.*" placeholder="Ex.: reiniciei o forno 02 e rodei um ciclo de teste." /></label>
            <label className="full">Como ficou após o serviço?<input name="outcome" required pattern=".*\S.*" placeholder="Ex.: completou um ciclo; manutenção ainda pendente." /></label>
          </>}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={close} disabled={busy}>Cancelar</button>
          <button className="primary" type="submit" disabled={busy}>{busy ? "Enviando…" : "Salvar ocorrência"}</button>
        </div>
      </form>
    </Modal>
  );
}

function StepHead({ title, text }: { title: string; text: string }) {
  return (
    <div className="step-head">
      <h1>{title}</h1>
      <p>{text}</p>
    </div>
  );
}
export default App;
