import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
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
  satisfactionStars?: number;
  checks?: { question: string; answer: string; note?: string; photo?: string }[];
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

const fieldChecks: ChecklistConfig = {
  1: [
    ["As superfícies de contato estão limpas antes do uso?", "Observe bancadas, bandejas e utensílios. Procure restos de alimentos, gordura ou sujeira visível."],
    ["Os produtos armazenados estão protegidos?", "Verifique se os recipientes estão fechados e se há embalagens abertas, rasgadas ou vazando."],
    ["Os produtos abertos ou fracionados estão identificados?", "Confira se é possível ler o nome, a data de abertura ou fracionamento e a validade após a abertura."],
    ["Os produtos inspecionados estão dentro da validade?", "Confira a data no rótulo de cada lote inspecionado e identifique produtos vencidos."],
    ["O lote que vence primeiro é usado primeiro? (PVPS)", "Compare as datas dos lotes do mesmo produto e verifique qual está separado para uso."],
    ["Entre lotes com a mesma validade, o que chegou primeiro é usado primeiro? (FIFO)", "Compare as datas de recebimento ou as etiquetas de entrada dos lotes."],
  ],
  2: [
    ["A equipe higieniza as mãos antes de manipular alimentos?", "Observe o início da atividade e a retomada após tocar lixo, embalagens externas ou outros materiais sujos."],
    ["A área de preparo separa produtos crus dos prontos?", "Observe bancadas, utensílios e recipientes. Verifique se há contato direto ou uso compartilhado sem higienização."],
    ["O assamento segue a ficha técnica do produto?", "Compare o tempo e a temperatura registrados no ciclo observado com a ficha adotada pela unidade."],
    ["O corte e a disposição nas telas seguem a ficha técnica?", "Compare uma bandeja preparada com o padrão de tamanho, corte e espaçamento do produto."],
  ],
  3: [
    ["A fermentação segue o tempo indicado na ficha técnica?", "Compare os horários de início e fim com a orientação da ficha do produto."],
    ["A vitrine protege os produtos prontos para consumo?", "Observe se as barreiras estão íntegras e se os utensílios de serviço estão limpos."],
  ],
  4: [
    ["O técnico chegou no horário combinado?", "Peça ao responsável da loja para confirmar o horário de chegada."],
    ["O técnico permaneceu até o fim do atendimento?", "Peça ao responsável para confirmar se o acompanhamento foi concluído."],
    ["O atendimento resolveu o que a loja precisava?", "Peça ao responsável para avaliar o atendimento e indicar o que ficou pendente."],
  ],
};
fieldChecks[5] = fieldChecks[1].slice(1);
fieldChecks[1] = [
  fieldChecks[1][0],
  ["Os equipamentos estão íntegros e em condições de uso?", "Observe cabos, proteções e superfícies. Registre danos, vazamentos ou falhas identificadas."],
];
fieldChecks[3].push(
  ["O preço exposto corresponde ao preço cadastrado?", "Compare a etiqueta da vitrine com o valor consultado no sistema da loja."],
  ["O produto pronto corresponde ao padrão da ficha técnica?", "Compare a aparência, o acabamento e a integridade do produto com a referência adotada pela loja."],
);
fieldChecks[1].push(
  ["Os equipamentos em comodato são utilizados de forma adequada?", "Verifique se o equipamento está sendo usado conforme orientação e sem adaptações ou sobrecarga."],
  ["Existem produtos abertos e fora da embalagem original?", "Procure produtos sem proteção, identificação ou acondicionamento adequado."],
  ["Existem produtos vencidos ou próximos do vencimento?", "Confira as datas dos produtos e sinalize os que precisam de ação imediata."],
);
fieldChecks[2].push(
  ["A loja pratica produção diária no modelo D-1?", "Confirme se a produção do dia anterior é planejada e identificada para atender à demanda."],
  ["O processo de produção segue procedimentos higiênicos e sanitários?", "Observe higiene das mãos, utensílios, superfícies, organização e prevenção de contaminação cruzada."],
  ["Existem perdas de produto por erro de processo?", "Converse com a equipe e compare os registros de produção, descarte e desvios observados."],
  ["Existem perdas por excesso de produção?", "Compare a quantidade produzida com a venda e os descartes do período observado."],
);
fieldChecks[3].push(
  ["Os produtos estão dentro do padrão técnico e despertam o desejo de compra?", "Avalie aparência, acabamento, volume, exposição e integridade do produto pronto."],
);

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
  checkedIn?: boolean;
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
  { id: "planned", title: "A fazer", color: "#81776d" },
  { id: "progress", title: "Em andamento", color: "#c98c28" },
  { id: "waiting", title: "Aguardando", color: "#3e77a6" },
  { id: "analysis", title: "Em revisão", color: "#c65347" },
  { id: "done", title: "Concluído", color: "#4d8a70" },
];

const StaffContext = createContext(staff);

function useDemoList<T>(key: string, initial: T[]) {
  const [items, setItems] = useState<T[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      return Array.isArray(saved) ? saved : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(items)); }, [key, items]);
  return [items, setItems] as const;
}

function App() {
  useState(() => {
    ["sabor-e-arte.manager-profile", "sabor-e-arte.staff", "sabor-e-arte.visits", "sabor-e-arte.products"].forEach((key) => localStorage.removeItem(key));
    return true;
  });
  const [managerProfiles, setManagerProfiles] = useDemoList("sabor-e-arte.manager-profile", [
    { name: "", role: "" },
  ]);
  const manager = managerProfiles[0] ?? { name: "", role: "" };
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [currentHash, setCurrentHash] = useState(() => window.location.hash);
  const [settingsSection, setSettingsSection] = useState("overview");
  const [people, setPeople] = useDemoList("sabor-e-arte.staff", staff);
  const [checklistConfig, setChecklistConfig] = useState<ChecklistConfig>(() => {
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
  const [mode, setMode] = useState<"manager" | "tech">("manager");
  const [activeVisitId, setActiveVisitId] = useState<number | null>(null);
  const [active, setActive] = useState(() => {
    const page = window.location.hash.replace("#", "");
    return ["Dashboard", "Operações", "Clientes", "Equipe", "Produtos", "Relatórios"].includes(page)
      ? page
      : "Dashboard";
  });
  const [period, setPeriod] = useState("Mês atual");
  const [region, setRegion] = useState("Todas as regiões");
  const [technician, setTechnician] = useState("Todos os técnicos");
  const [visits, setVisits] = useState<Visit[]>(() => {
    try {
      const saved = localStorage.getItem("sabor-e-arte.visits");
      const records: Visit[] = saved ? JSON.parse(saved) : initialVisits;
      return records.map((visit) => visit.status === "route" ? { ...visit, status: "planned" } : visit);
    } catch {
      return initialVisits;
    }
  });
  const [alertOnly, setAlertOnly] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState("");
  const notify = (s: string) => {
    setToast(s);
    setTimeout(() => setToast(""), 2600);
  };
  useEffect(() => {
    if (window.location.hash.startsWith("#pesquisa/")) return;
    window.history.replaceState(null, "", `#${active}`);
  }, [active]);
  useEffect(() => {
    const updateHash = () => setCurrentHash(window.location.hash);
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, []);
  useEffect(() => {
    localStorage.setItem("sabor-e-arte.visits", JSON.stringify(visits));
  }, [visits]);
  useEffect(() => {
    localStorage.setItem("sabor-e-arte.checklist-config", JSON.stringify(checklistConfig));
  }, [checklistConfig]);
  const publicSurveyToken = currentHash.startsWith("#pesquisa/") ? currentHash.slice("#pesquisa/".length) : "";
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
  const activeVisit = visits.find((record) => record.id === activeVisitId)
    ?? visits.find((record) => record.checkedIn && !record.report);
  if (mode === "tech")
    return (
              <TechnicianApp
        key={activeVisit?.id ?? "routes"}
        visits={visits}
        people={people}
        visit={activeVisit}
        openVisit={(record) => setActiveVisitId(record.id)}
        returnToRoutes={() => setActiveVisitId(null)}
        onExit={() => setMode("manager")}
        notify={notify}
        checklistConfig={checklistConfig}
        toast={toast}
        onOccurrence={(record) => {
          setVisits((current) => [...current, record]);
          notify("Ocorrência registrada no quadro de operações");
        }}
        updateVisit={(patch, followUp, correctionId) => {
          setVisits((current) => {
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
          });
        }}
      />
    );
  const alerts = visits.filter((visit) => visit.status !== "done" && (visit.alert || visit.need));
  return (
    <StaffContext.Provider value={people}>
    <div className="app">
      <Sidebar active={active} onChange={(page) => { setKanbanTarget(null); setActive(page); }} open={menu} close={() => setMenu(false)} manager={manager} onSettings={(section) => {
        setMenu(false);
        setSettingsSection(section);
        setSettingsOpen(true);
      }} />
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <main className="manager-main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMenu(true)}>
            <Icon name="menu" />
          </button>
          <div className="context-title">
            <span>+GESTÃO</span>
            <b>{active}</b>
          </div>
          {active === "Dashboard" && <div className="global-filters">
            <label>
              <small>PERÍODO</small>
              <select value={period} onChange={(e) => setPeriod(e.target.value)}>
                <option>Esta semana</option>
                <option>Quinzena atual</option>
                <option>Mês atual</option>
                <option>Comparativo entre meses</option>
              </select>
            </label>
            <label>
              <small>REGIÃO</small>
              <select value={region} onChange={(e) => setRegion(e.target.value)}>
                <option>Todas as regiões</option>
                <option>Campinas Norte</option>
                <option>Campinas Sul</option>
                <option>Campinas Centro</option>
              </select>
            </label>
            <label>
              <small>TÉCNICO</small>
              <select value={technician} onChange={(e) => setTechnician(e.target.value)}>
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
            aria-label={`Notificações (${alerts.length})`}
            aria-haspopup="dialog"
            aria-expanded={notificationsOpen}
            onClick={() => setNotificationsOpen((open) => !open)}
          >
            <Icon name="bell" />
            {!!alerts.length && <i>{alerts.length}</i>}
          </button>
          <button className="mode-switch" onClick={() => setMode("tech")}>
            <Icon name="phone" />
            PWA do técnico
          </button>
        </header>
        <section className="workspace" data-page={active}>
          {active === "Dashboard" && (
              <Dashboard
                visits={visits}
                openVisit={openInKanban}
                goReports={() => setActive("Relatórios")}
              period={period}
              region={region}
              technician={technician}
              goAlerts={goAlerts}
              goOps={() => setActive("Operações")}
            />
          )}
          {active === "Clientes" && <Clients notify={notify} />}
          {active === "Equipe" && <Team visits={visits} openVisit={openInKanban} savePerson={(person, previous) => {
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
          {active === "Produtos" && <Products notify={notify} />}
        </section>
      </main>
      {settingsOpen && <Modal key={settingsSection} blurBackdrop title={settingsSection === "overview" ? "Gerenciamento" : settingsSection === "profile" ? "Editar perfil" : settingsSection} close={() => setSettingsOpen(false)}>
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
        ) : settingsSection === "checklist" ? <ChecklistSettings config={checklistConfig} save={(config) => { setChecklistConfig(config); setSettingsOpen(false); notify("Perguntas do checklist atualizadas"); }} />
        : settingsSection === "profile" ? <form onSubmit={(event) => {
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
            <label className="full">Nome<input name="name" defaultValue={manager.name} required pattern=".*\\S.*" maxLength={80} /></label>
            <label className="full">Cargo<input name="role" defaultValue={manager.role} required pattern=".*\\S.*" maxLength={80} /></label>
          </div>
          <div className="modal-actions">
            <button type="button" onClick={() => setSettingsOpen(false)}>Cancelar</button>
            <button className="primary" type="submit">Salvar perfil</button>
          </div>
        </form> : (
          <section className="manager-settings">
            <p>Em construção. O documento será disponibilizado após revisão e aprovação pela Sabor e Arte.</p>
          </section>
        )}
      </Modal>}
      {notificationsOpen && <Modal title="Notificações" close={() => setNotificationsOpen(false)}>
        <div className="notification-panel">
          <p className="notification-intro">Acompanhe alertas e solicitações que precisam de atenção no quadro de operações.</p>
          {alerts.length ? <ul className="notification-list">{alerts.map((visit) => (
            <li key={visit.id}><button type="button" className="secondary" onClick={() => openInKanban(visit)}>
              <span className="notification-dot" aria-hidden="true"><Icon name={visit.alert ? "alert" : "bell"} /></span>
              <span><b>{visit.occurrence?.title ?? visit.client}</b><small>{visit.alert ?? visit.need}</small><em>Abrir no Kanban →</em></span>
            </button></li>
          ))}</ul> : <div className="notification-empty"><Icon name="check" /><b>Tudo em dia</b><span>Nenhuma pendência aberta no momento.</span></div>}
        </div>
      </Modal>}
      {toast && (
        <div className="toast">
          <Icon name="check" />
          {toast}
        </div>
      )}
    </div>
    </StaffContext.Provider>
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

function PublicSurvey({ visit, onSubmit }: { visit: Visit | undefined; onSubmit: (stars: number, feedback: string, answers: Record<string, string>) => void }) {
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
  if (!visit?.survey) return <main className="public-survey public-survey-error"><div className="public-survey-card"><span className="public-survey-brand">SABOR E ARTE · +GESTÃO</span><h1>Pesquisa indisponível</h1><p>Este link não foi encontrado ou já não está disponível.</p></div></main>;
  if (sent) return <main className="public-survey"><div className="public-survey-card public-survey-success"><span className="public-survey-check"><Icon name="check" /></span><h1>Obrigado pela sua avaliação</h1><p>Seu feedback foi registrado e será analisado pela equipe Sabor e Arte.</p></div></main>;
  return <main className="public-survey"><div className="public-survey-card">
    <span className="public-survey-brand">SABOR E ARTE · +GESTÃO</span>
    <h1>Como foi o atendimento?</h1>
    <p className="public-survey-lead">Avalie a visita técnica realizada em <b>{visit.client}</b>.</p>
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
    <textarea id="survey-feedback" value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Compartilhe sua percepção sobre o atendimento..." />
    <button className="primary public-survey-submit" disabled={!stars || Object.keys(answers).length < clientSurveyQuestions.length} onClick={() => { onSubmit(stars, feedback.trim(), answers); setSent(true); }}>Enviar avaliação</button></>}
  </div></main>;
}

function Sidebar({
  manager,
  onSettings,
  active,
  onChange,
  open,
  close,
}: {
  manager: { name: string; role: string };
  onSettings: (section: string) => void;
  active: string;
  onChange: (s: string) => void;
  open: boolean;
  close: () => void;
}) {
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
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
    ["Operações", "route", "8"],
    ["Clientes", "clients"],
    ["Equipe", "team"],
    ["Produtos", "product"],
    ["Relatórios", "report"],
  ];
  return (
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <button className="side-close" onClick={close}>
        <Icon name="close" />
      </button>
      <div className="brand">
        <img src={logo} alt="Sabor e Arte" />
      </div>
      <span className="side-label">PAINEL DO GESTOR</span>
      <nav>
        {items.map(([l, i, b]) => (
          <button
            key={l}
            className={active === l ? "active" : ""}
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
      <div className="side-status">
        <span>
          <i></i>Operação online
        </span>
        <small>Última atualização agora</small>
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
  kicker,
  title,
  text,
  children,
}: {
  kicker: string;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <span>{kicker}</span>
        <h1>{title}</h1>
        <p>{text}</p>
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
  const operation = visits.filter((visit) =>
    (technician === "Todos os técnicos" || technician === visit.tech) &&
    (region === "Todas as regiões" || staff.some((person) => person.name === visit.tech && person.region === region)),
  );
  const answeredChecks = operation.flatMap((visit) => visit.report?.checks ?? []);
  const conformingChecks = answeredChecks.filter((check) => check.answer === "Conforme").length;
  const qaRate = answeredChecks.length ? Math.round((conformingChecks / answeredChecks.length) * 100) : 0;
  const processLosses = answeredChecks.filter((check) => /erro de processo/i.test(check.question) && check.answer === "Desvio").length;
  const excessLosses = answeredChecks.filter((check) => /excesso de produção/i.test(check.question) && check.answer === "Desvio").length;
  const surveyResponses = operation.filter((visit) => visit.survey?.stars);
  const averageSatisfaction = surveyResponses.length ? surveyResponses.reduce((sum, visit) => sum + (visit.survey?.stars ?? 0) * 2, 0) / surveyResponses.length : 0;
  return (
    <>
      <Head
        kicker="VISÃO EXECUTIVA"
        title="Dashboard geral"
        text={`Indicadores de ${period.toLowerCase()} · ${region} · ${technician}`}
      />
      <section className="card visits-today" aria-label="Quadro operacional atual">
        <CardHead title="Quadro operacional atual" sub="Contagem do Kanban neste navegador, por região e técnico, sem recorte de período" />
        <div className="visit-statuses">
          {[
            ["Visitas em andamento", operation.filter((visit) => !visit.occurrence && visit.status === "progress").length, "gold"],
            ["Visitas em revisão", operation.filter((visit) => !visit.occurrence && visit.status === "analysis").length, "blue"],
            ["Visitas concluídas", operation.filter((visit) => !visit.occurrence && visit.status === "done").length, "green"],
            ["Ocorrências abertas", operation.filter((visit) => visit.occurrence && visit.status !== "done").length, "red"],
          ].map(([label, count, tone]) => (
            <button key={label} onClick={goOps}>
              <i className={String(tone)} /><strong>{count}</strong><span>{label}</span><Icon name="chevron" />
            </button>
          ))}
        </div>
      </section>
      <h2 className="mt-6 mb-3 text-sm font-semibold">Indicadores ilustrativos</h2>
      <div className="kpis">
        <Kpi
          icon="arrow"
          label="Conformidade geral de QA"
          value={`${qaRate ? qaRate.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "91,4"}%`}
          note={answeredChecks.length ? `${answeredChecks.length} respostas consolidadas` : "Aguardando respostas de campo"}
          tone="green"
        />
        <Kpi
          icon="chart"
          label="Desperdício médio"
          value="4,7%"
          note="-0,9% no período"
          tone="gold"
        />
        <Kpi
          icon="route"
          label="Visitas realizadas"
          value="87%"
          note="21 de 24 previstas"
          tone="blue"
        />
        <Kpi
          icon="check"
          label="Satisfação dos clientes"
          value={averageSatisfaction ? `${averageSatisfaction.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/10` : "—"}
          note={surveyResponses.length ? `${surveyResponses.length} pesquisa${surveyResponses.length === 1 ? "" : "s"} respondida${surveyResponses.length === 1 ? "" : "s"}` : "Aguardando pesquisas"}
          tone="green"
        />
        <button className="kpi alert-card" onClick={goAlerts}>
          <span className="kpi-icon red">
            <Icon name="alert" />
          </span>
          <small>Não-conformidades críticas</small>
          <strong>{answeredChecks.filter((check) => check.answer === "Desvio").length || 3}</strong>
          <p>
            Ver pendências no Kanban <Icon name="chevron" size={13} />
          </p>
        </button>
      </div>
      <div className="dash-row">
        <section className="card waste-card">
          <CardHead
            title="Comparativo mensal de desperdícios"
            sub="Erro de processo x excesso de produção"
            action="Últimos 6 meses"
          />
          <div className="legend">
            <span>
              <i className="process"></i>Erro de processo
            </span>
            <span>
              <i className="excess"></i>Excesso de produção
            </span>
          </div>
          <div className="bars">
            {[
              ["Jan", 48, 35], ["Fev", 57, 31], ["Mar", 44, 40], ["Abr", 39, 28], ["Mai", 35, 24],
              ["Jun", processLosses ? Math.min(90, processLosses * 12) : 29, excessLosses ? Math.min(90, excessLosses * 12) : 18],
            ].map(([m, a, b]) => (
              <div className="bar-set" key={m}>
                <div>
                  <i className="process" style={{ height: `${a}%` }}></i>
                  <i className="excess" style={{ height: `${b}%` }}></i>
                </div>
                <span>{m}</span>
              </div>
            ))}
          </div>
          <div className="chart-insight">
            <Icon name="arrow" />
            <p>
              <b>Redução de 18% nas perdas</b>
              <span>desde janeiro, com maior ganho em excesso de produção.</span>
            </p>
          </div>
        </section>
        <section className="card qa-card">
          <CardHead title="Conformidade de QA" sub="Por área de inspeção" action="91,4%" />
          {[
            ["Cadeia de frio", 96],
            ["Ordem de uso e integridade dos produtos", 93],
            ["Processo produtivo", 89],
            ["Vitrine e trade", 84],
          ].map(([n, v]) => (
            <div className="qa-row" key={n}>
              <div>
                <span>{n}</span>
                <b>{v}%</b>
              </div>
              <i>
                <em style={{ width: `${v}%` }}></em>
              </i>
            </div>
          ))}
          <button className="link-btn" onClick={goReports}>
            Abrir relatório de qualidade <Icon name="chevron" size={14} />
          </button>
        </section>
      </div>
      <section className="card visits-today">
        <CardHead
          title="Visitas de hoje"
          sub="Atualização em tempo real da operação"
          action="18 de junho"
        />
        <div className="visit-statuses">
          {[
            ["Agendadas", "5", "blue"],
            ["Em andamento", "2", "gold"],
            ["Concluídas", "8", "green"],
            ["Com alerta", "2", "red"],
          ].map(([l, v, c]) => (
            <button key={l} onClick={c === "red" ? goAlerts : goOps}>
              <i className={c}></i>
              <strong>{v}</strong>
              <span>{l}</span>
              <Icon name="chevron" />
            </button>
          ))}
        </div>
        <div className="timeline">
          {operation.filter((visit) => visit.date === "Hoje" && !visit.occurrence).sort((a, b) => a.time.localeCompare(b.time)).map((visit) => (
            <button key={visit.id} onClick={() => openVisit(visit)}>
              <time>{visit.time}</time><span className="pulse gold" />
              <p><b>{visit.client}</b><small>{visit.alert ?? visit.tech}</small></p>
              <em className="tag gold">{columns.find((column) => column.id === visit.status)?.title}</em>
            </button>
          ))}
          {!operation.some((visit) => visit.date === "Hoje" && !visit.occurrence) && <p>Nenhuma visita do dia para estes filtros.</p>}
        </div>
      </section>
    </>
  );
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
function CardHead({ title, sub, action }: { title: string; sub: string; action?: string }) {
  return (
    <div className="card-head">
      <div>
        <h2>{title}</h2>
        <p>{sub}</p>
      </div>
      {action && <span>{action}</span>}
    </div>
  );
}

function Clients({ notify }: { notify: (s: string) => void }) {
  const [clientRecords, setClientRecords] = useDemoList("sabor-e-arte.clients", clients);
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("Todos"),
    [selected, setSelected] = useState<(typeof clients)[number] | null>(null),
    [tab, setTab] = useState("Dados cadastrais"),
    [newOpen, setNewOpen] = useState(false);
  const list = clientRecords.filter(
    (c) =>
      (c.name + c.code + c.cnpj).toLowerCase().includes(q.toLowerCase()) &&
      (filter === "Todos" || c.contract === filter),
  );
  return (
    <>
      <Head
        kicker="BASE DE CLIENTES"
        title="Supermercados e padarias"
        text="Cadastros, equipamentos, histórico técnico e evolução de perdas."
      >
        <button className="primary" onClick={() => setNewOpen(true)}>
          <Icon name="plus" />
          Novo cliente
        </button>
      </Head>
      <section className="card table-card">
        <div className="table-tools">
          <div className="search">
            <Icon name="search" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nome, código ou CNPJ"
            />
          </div>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>Todos</option>
            <option>Ativo</option>
            <option>Renovação</option>
          </select>
          <button>
            <Icon name="filter" />
            Mais filtros
          </button>
          <span>{list.length} clientes</span>
        </div>
        <div className="advanced-table client-table">
          <div className="tr th">
            <span>Cliente</span>
            <span>CNPJ</span>
            <span>Endereço</span>
            <span>Atendimento</span>
            <span></span>
          </div>
          {list.map((c) => (
            <button
              className="tr"
              key={c.id}
              onClick={() => {
                setSelected(c);
                setTab("Dados cadastrais");
              }}
            >
              <span>
                <b>{c.name}</b>
                <small>{c.code}</small>
              </span>
              <span>{c.cnpj}</span>
              <span>{c.address}</span>
              <span>
                <em
                  className={
                    c.status.includes("Alerta")
                      ? "danger"
                      : c.status.includes("Pendente")
                        ? "warning"
                        : "ok"
                  }
                >
                  {c.status}
                </em>
              </span>
              <Icon name="chevron" />
            </button>
          ))}
        </div>
      </section>
      <button className="floating-add" onClick={() => setNewOpen(true)}>
        <Icon name="plus" />
        Novo cliente
      </button>
      {selected && (
        <ClientDrawer
          client={selected}
          tab={tab}
          setTab={setTab}
          close={() => setSelected(null)}
          notify={notify}
        />
      )}
      {newOpen && <NewClientModal close={() => setNewOpen(false)} save={(client) => { setClientRecords((current) => [...current, client]); setNewOpen(false); notify("Cliente cadastrado"); }} />}
    </>
  );
}

function ClientDrawer({
  client,
  tab,
  setTab,
  close,
  notify,
}: {
  client: (typeof clients)[number];
  tab: string;
  setTab: (s: string) => void;
  close: () => void;
  notify: (s: string) => void;
}) {
  const [closing, requestClose] = useSurfaceClose(close, "--drawer-close-duration");
  return (
    <>
      <div className="overlay motion-backdrop" data-closing={closing} onClick={requestClose} />
      <aside className="drawer motion-drawer" data-closing={closing} inert={closing}>
        <div className="drawer-head">
          <div>
            <small>{client.code}</small>
            <h2>{client.name}</h2>
            <span className={client.status.includes("Alerta") ? "danger" : "ok"}>
              {client.status}
            </span>
          </div>
          <button onClick={requestClose} aria-label="Fechar cliente">
            <Icon name="close" />
          </button>
        </div>
        <div className="tabs">
          {["Dados cadastrais", "Histórico de registros", "Evolução de desperdícios"].map((t) => (
            <button className={tab === t ? "active" : ""} onClick={() => setTab(t)} key={t}>
              {t}
            </button>
          ))}
        </div>
        <div className="drawer-body">
          {tab === "Dados cadastrais" && (
            <>
              <div className="section-title">
                <h3>Dados cadastrais</h3>
          <button type="button" disabled title="Edição cadastral será habilitada na próxima etapa">
                  <Icon name="edit" />
                  Editar
                </button>
              </div>
              <div className="info-grid">
                <Info l="CNPJ" v={client.cnpj} />
                <Info l="Contrato" v={client.contract} />
                <Info l="Endereço" v={client.address} />
                <Info l="Geolocalização" v={client.geo} />
              </div>
              <div className="section-title">
                <h3>Equipamentos em comodato</h3>
                <button type="button" disabled title="Cadastro de equipamentos será habilitado na próxima etapa">
                  <Icon name="plus" />
                  Adicionar
                </button>
              </div>
              {Array.from({ length: client.freezers }).map((_, i) => (
                <div className="equipment" key={i}>
                  <span>
                    <Icon name="box" />
                  </span>
                  <div>
                    <b>Freezer horizontal {String(i + 1).padStart(2, "0")}</b>
                    <small>
                      Patrimônio SA-{client.id}0{i + 1} · Em operação
                    </small>
                  </div>
                  <em>−18°C</em>
                  <Icon name="chevron" />
                </div>
              ))}
            </>
          )}
          {tab === "Histórico de registros" && (
            <>
              <div className="section-title">
                <h3>Checklists e evidências</h3>
                <select>
                  <option>Todos os registros</option>
                </select>
              </div>
              {[
                ["18 Jun", "Checklist de rotina", "91%", "Bruno Lima"],
                ["03 Jun", "Ação de trade", "96%", "Mariana Souza"],
                ["20 Mai", "Auditoria técnica", "88%", "Paulo Reis"],
              ].map((r, i) => (
                <div className="history" key={r[0]}>
                  <span className={i === 2 ? "warn" : ""}>
                    <Icon name="clipboard" />
                  </span>
                  <div>
                    <b>{r[1]}</b>
                    <small>
                      {r[0]} · {r[3]}
                    </small>
                    <div className="photo-strip">
                      <i>
                        <Icon name="camera" size={13} />
                      </i>
                      <i>
                        <Icon name="camera" size={13} />
                      </i>
                      <i>
                        <Icon name="camera" size={13} />
                      </i>
                      <em>3 fotos</em>
                    </div>
                  </div>
                  <strong>{r[2]}</strong>
                </div>
              ))}
            </>
          )}
          {tab === "Evolução de desperdícios" && (
            <>
              <div className="loss-summary">
                <div>
                  <small>Perda média atual</small>
                  <b>{client.loss.at(-1)}%</b>
                  <span>-1,2% vs. período anterior</span>
                </div>
                <div>
                  <small>Meta do programa</small>
                  <b>≤ 3,0%</b>
                  <span>Excelência +Gestão</span>
                </div>
              </div>
              <h3>Evolução nas últimas quinzenas</h3>
              <div className="line-chart">
                {client.loss.map((v, i) => (
                  <div key={i}>
                    <i style={{ height: `${v * 8}px` }}>
                      <b>{v}%</b>
                    </i>
                    <span>
                      {i % 2 ? "2ª" : "1ª"} Q{i < 2 ? " Abr" : i < 4 ? " Mai" : " Jun"}
                    </span>
                  </div>
                ))}
              </div>
              <div className="breakdown">
                <h3>Composição das perdas</h3>
                <p>
                  <span>Erro de processo</span>
                  <b>64%</b>
                </p>
                <p>
                  <span>Excesso de produção</span>
                  <b>36%</b>
                </p>
              </div>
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
function NewClientModal({ close, save }: { close: () => void; save: (client: (typeof clients)[number]) => void }) {
  return (
    <Modal title="Cadastrar novo cliente" close={close}>
      <form onSubmit={(event) => { event.preventDefault(); const fields = new FormData(event.currentTarget); const name = String(fields.get("name") ?? "").trim(); const cnpj = String(fields.get("cnpj") ?? "").trim(); const address = String(fields.get("address") ?? "").trim(); if (!name || !cnpj || !address) return; save({ id: Date.now(), name, code: `CLI-${String(Date.now()).slice(-5)}`, cnpj, address, status: String(fields.get("contract") ?? "Ativo"), contract: String(fields.get("contract") ?? "Ativo"), freezers: 0, geo: `${fields.get("latitude") || ""}, ${fields.get("longitude") || ""}`, loss: [] }); }}>
      <div className="form-grid">
        <label>
          Nome fantasia
          <input name="name" placeholder="Ex.: Supermercado Central" required />
        </label>
        <label>
          CNPJ
          <input name="cnpj" placeholder="00.000.000/0000-00" required />
        </label>
        <label>
          Código
          <input placeholder="Gerado automaticamente" disabled />
        </label>
        <label>
          Status do contrato
          <select name="contract">
            <option>Ativo</option>
            <option>Em negociação</option>
          </select>
        </label>
        <label className="full">
          Endereço
          <input name="address" placeholder="Rua, número, bairro, cidade" required />
        </label>
        <label>
          Latitude
          <input name="latitude" placeholder="-22.0000" />
        </label>
        <label>
          Longitude
          <input name="longitude" placeholder="-47.0000" />
        </label>
      </div>
      <div className="modal-actions">
        <button onClick={close}>Cancelar</button>
        <button className="primary" type="submit">
          Salvar cliente
        </button>
      </div>
      </form>
    </Modal>
  );
}

function Team({ visits, openVisit, savePerson }: {
  visits: Visit[];
  openVisit: (visit: Visit) => void;
  savePerson: (person: (typeof staff)[number], previous?: (typeof staff)[number]) => void;
}) {
  const people = useContext(StaffContext);
  const [selected, setSelected] = useState<(typeof staff)[number] | null>(null);
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [agendaOnly, setAgendaOnly] = useState(false);
  const assigned = visits.filter((visit) => !visit.occurrence && visit.tech === selected?.name);
  const routes = assigned.filter((visit) => visit.status !== "done" && !visit.report);
  const history = assigned.filter((visit) => visit.report);
  const close = () => { setSelected(null); setEditing(false); setAgendaOnly(false); setShowHistory(false); };
  const [closing, requestClose] = useSurfaceClose(close, "--drawer-close-duration");
  const openRecord = (visit: Visit) => { close(); openVisit(visit); };
  const profileForm = editing && (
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
      <Head kicker="GESTÃO DE EQUIPE" title="Técnicos e promotores" text="Perfis, regiões de atuação e registros de campo.">
        <button className="primary" onClick={() => setEditing(true)}><Icon name="plus" />Novo colaborador</button>
      </Head>
      <div className="team-grid">
        {people.map((person) => (
          <button className="person-card card" key={person.id} onClick={() => setSelected(person)}>
            <div className="person-top"><div className="avatar">{person.initial}</div><em>{person.status}</em></div>
            <h3>{person.name}</h3><p>{person.role}</p>
            <div className="person-meta"><span><Icon name="map" />{person.region}</span></div>
            <div className="person-foot"><span>Ver perfil</span><Icon name="chevron" /></div>
          </button>
        ))}
      </div>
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
                <button className="wide-secondary" onClick={() => setEditing(true)}><Icon name="edit" />Editar perfil e região</button>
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
  setVisits: (v: Visit[]) => void;
  alertOnly: boolean;
  setAlertOnly: (v: boolean) => void;
  notify: (s: string) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null),
    [selected, setSelected] = useState<Visit | null>(null),
    [query, setQuery] = useState(""),
    [creating, setCreating] = useState(false),
    [stage, setStage] = useState("planned"),
    [filterOpen, setFilterOpen] = useState(false),
    [periodFilter, setPeriodFilter] = useState("Todos");
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const staff = useContext(StaffContext);
  useEffect(() => {
    if (!filterOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !filterPanelRef.current?.contains(event.target) && !filterButtonRef.current?.contains(event.target)) setFilterOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [filterOpen]);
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
  const currentCard = target ?? selected;
  const closeCard = () => {
    setSelected(null);
    clearTarget();
  };
  const visibleVisits = visits.filter((v) =>
    (!alertOnly || (v.status !== "done" && (v.alert || v.need))) &&
    (periodFilter === "Todos" || (v.period?.label ?? "Dia") === periodFilter) &&
    `${v.client} ${v.tech} ${v.occurrence?.title ?? ""}`.toLowerCase().includes(query.toLowerCase())
  );
  const saveCard = (previous: Visit, updated: Visit) => {
    const record = previous.status === updated.status ? updated : {
      ...updated,
      movements: [...(previous.movements ?? []), {
        from: previous.status,
        to: updated.status,
        at: new Date().toISOString(),
        reason: updated.status === "waiting" ? updated.waitingReason : undefined,
      }],
    };
    setVisits(visits.map((visit) => visit.id === record.id ? record : visit));
  };
  const drop = (status: string) => {
    if (drag === null) return;
    const visit = visits.find((item) => item.id === drag);
    setDrag(null);
    if (!visit || visit.status === status) return;
    if (status === "waiting") {
      setSelected(visit);
      notify("Selecione Aguardando e informe o motivo");
      return;
    }
    if (status === "done") {
      notify("Abra a visita em revisão para aprová-la");
      return;
    }
    saveCard(visit, { ...visit, status });
    notify("Etapa da visita atualizada neste navegador");
  };
  return (
    <section className="operations-board" aria-label="Quadro de operações">
      <Head
        kicker="CENTRO DE OPERAÇÕES"
        title="Operações e rotas"
        text="Alocação de rotas regulares, ações quinzenais e auditoria de desvios."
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
        <button ref={filterButtonRef} type="button" aria-expanded={filterOpen} className={filterOpen || alertOnly || periodFilter !== "Todos" ? "active" : ""} onClick={() => setFilterOpen((open) => !open)}>
          <Icon name="filter" />
          <span>Filtro</span>
          {(alertOnly || periodFilter !== "Todos") && <b>{visibleVisits.length}</b>}
        </button>
        <span>{canDragCards ? "Arraste ou abra um cartão para mudar a etapa" : "Abra um cartão para mudar a etapa"}</span>
      </div>
      {filterOpen && <div ref={filterPanelRef} className="kanban-filter-panel">
        <label>Período<select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}><option>Todos</option><option>Dia</option><option>Semana</option><option>Quinzena</option><option>Mês</option></select></label>
        <button type="button" className="secondary" onClick={() => { setPeriodFilter("Todos"); setAlertOnly(false); }}>Limpar filtros</button>
      </div>}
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
                      <small>{v.tech}</small>
                      <time>
                        {v.period ? displayPeriod(v.period) : v.date}
                        <b>{v.time}</b>
                      </time>
                    </footer>
                  </button>
                ))}
              {!visibleVisits.some((visit) => visit.status === col.id) && <p className="column-empty">{visibleVisits.length ? "Nenhum cartão nesta etapa. Selecione outra etapa para ver os demais." : "Nenhum cartão corresponde aos filtros."}</p>}
              {!alertOnly && col.id === "planned" && (
                <button className="add-visit" onClick={() => setCreating(true)}>
                  <Icon name="plus" />
                  Adicionar atividade
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {creating && <Modal title="Nova atividade" mobileBoard close={() => setCreating(false)}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const client = clients.find((item) => item.code === fields.get("client"));
          if (!client) return;
          const date = String(fields.get("date"));
          const period = visitPeriod(date, String(fields.get("period")));
          setVisits([...visits, {
            id: Math.max(0, ...visits.map((visit) => visit.id)) + 1,
            client: client.name, code: client.code, city: client.address,
            tech: String(fields.get("tech")), date: date.split("-").reverse().join("/"), period,
            time: String(fields.get("time")), kind: String(fields.get("kind")), guidance: String(fields.get("guidance") ?? "").trim(), status: "planned",
          }]);
          setCreating(false);
          setAlertOnly(false);
          setQuery("");
          setStage("planned");
            notify("Atividade criada em A fazer");
        }}>
          <div className="form-grid">
            <label className="full">Empresa parceira<select name="client" required>{clients.map((client) => <option key={client.code} value={client.code}>{client.name}</option>)}</select></label>
            <label>Responsável<select name="tech" required>{staff.map((person) => <option key={person.id}>{person.name}</option>)}</select></label>
            <label>Motivo da visita<select name="kind" aria-label="Motivo da visita" defaultValue="Acompanhamento de rotina" required><option>Acompanhamento de rotina</option><option>Correção de problema</option><option>Treinamento</option><option>Implantação de produto</option><option>Ação de Trade (Festival)</option></select></label>
            <label className="full">Quando esta atividade deve acontecer?<select name="period"><option>Dia</option><option>Semana</option><option>Quinzena</option><option>Mês</option></select></label>
            <p className="full activity-period-help">A atividade será criada no Kanban para o período escolhido. Use “Dia” quando houver uma data específica.</p>
            <label>Data de referência<input name="date" type="date" required /></label>
            <label>Horário limite<input name="time" type="time" required /></label>
            <label className="full">Orientação para a execução<textarea name="guidance" placeholder="Descreva o que precisa ser verificado ou realizado no local." /></label>
          </div>
          <div className="modal-actions"><button type="button" onClick={() => setCreating(false)}>Cancelar</button><button className="primary" type="submit">Criar atividade</button></div>
        </form>
      </Modal>}
      {currentCard && (
        <VisitModal
          key={currentCard.id}
          visit={currentCard}
          close={closeCard}
          save={(updated) => {
            saveCard(currentCard, updated);
            setStage(updated.status);
            closeCard();
            notify(updated.status === "done"
              ? updated.occurrence ? "Ocorrência concluída" : "Visita aprovada"
              : "Cartão atualizado neste navegador");
          }}
        />
      )}
    </section>
  );
}
function VisitModal({
  visit,
  close,
  save,
}: {
  visit: Visit;
  close: () => void;
  save: (v: Visit) => void;
}) {
  const [tech, setTech] = useState(visit.tech),
    [time, setTime] = useState(visit.time),
    [status, setStatus] = useState(visit.status),
    [waitingReason, setWaitingReason] = useState(visit.waitingReason ?? ""),
    [guidance, setGuidance] = useState(visit.guidance ?? "");
  const [surveyShared, setSurveyShared] = useState(false);
  const staff = useContext(StaffContext);
  const saveChanges = (nextStatus: string) => {
    if (nextStatus === "waiting" && !waitingReason.trim()) return;
    save({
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
          <div><span className="eyebrow">PÓS-VISITA</span><h3>Pesquisa do cliente</h3><p>Gere um link separado para o gestor do mercado responder. O técnico não participa desta avaliação.</p></div>
          {visit.survey ? (() => { const link = `${window.location.origin}#pesquisa/${visit.survey.token}`; return <div className="survey-link-box">{visit.survey.stars && <strong>Resposta recebida: {visit.survey.stars} {visit.survey.stars === 1 ? "estrela" : "estrelas"} · nota interna {visit.survey.stars * 2}/10</strong>}<button type="button" className="secondary survey-share-button" onClick={() => { setSurveyShared(true); void navigator.clipboard?.writeText(link); }}> <Icon name="arrow" /> {surveyShared ? "Link copiado" : "Compartilhar pesquisa"}</button>{surveyShared && <><small>Link da pesquisa copiado para a área de transferência.</small><code>{link}</code><a className="survey-open-link" href={link}>Abrir pesquisa pública</a></>}</div>; })() : <button type="button" className="primary" onClick={() => save({ ...visit, survey: { token: Math.random().toString(36).slice(2, 10), createdAt: new Date().toISOString() } })}>Gerar link para o cliente</button>}
        </section>
      )}
      <section className="board-edit-fields" aria-label="Gerenciar cartão">
      <h3>Gerenciar cartão</h3>
      <div className="form-grid">
        <label className="full">Mover para a etapa
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {columns.filter((column) => column.id !== "done" || visit.status === "done").map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}
          </select>
        </label>
        {status === "waiting" && (
          <label className="full">Motivo da espera (obrigatório)
            <textarea value={waitingReason} onChange={(event) => setWaitingReason(event.target.value)} placeholder="Ex.: aguardando retorno da manutenção do mercado" />
          </label>
        )}
        <label>
          Técnico responsável
          <select value={tech} onChange={(e) => setTech(e.target.value)}>
            {staff.map((s) => (
              <option key={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label>
          Horário limite
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label className="full">
          Observação para o técnico
          <textarea value={guidance} onChange={(event) => setGuidance(event.target.value)} placeholder="Adicione uma orientação para o atendimento" />
        </label>
      </div>
      <div className="modal-actions">
        <button onClick={close}>Cancelar</button>
        {visit.status === "analysis" && status === "analysis" && <button onClick={() => saveChanges("done")}>{visit.correction || visit.kind === "Solicitação da loja" ? "Aprovar solicitação" : visit.occurrence ? "Concluir ocorrência" : "Aprovar visita"}</button>}
        <button className="primary" disabled={status === "waiting" && !waitingReason.trim()} onClick={() => saveChanges(status)}>
          Salvar alterações
        </button>
      </div>
      </section>
      {visit.report ? <VisitReportSummary report={visit.report} collapsed /> :
        visit.draft && <VisitReportSummary report={visit.draft} collapsed partial />}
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

function VisitReportSummary({ report, collapsed = false, partial = false, showClientEvaluation = true }: {
  report: VisitReport;
  collapsed?: boolean;
  partial?: boolean;
  showClientEvaluation?: boolean;
}) {
  return (
    <details className="board-record" open={collapsed ? undefined : true}>
      <summary><span>{partial ? "Registro parcial do técnico" : "Registro enviado pelo técnico"}</span><Icon name="chevron" size={16} /></summary>
      <div className="info-grid">
        <Info l={partial ? "Último salvamento" : "Enviado em"} v={new Date(report.sentAt).toLocaleString("pt-BR")} />
        <Info l="Temperatura medida" v={`${report.temperature} °C`} />
        {!report.checks && <Info l="Limpeza e conservação adequadas" v={report.clean} />}
        {report.coldNote && <Info l="Justificativa da temperatura" v={report.coldNote} />}
        {report.stockIssue && <Info l="Ocorrência no estoque" v={report.stockIssue} />}
        <Info l="Lote" v={report.lot} />
        <Info l="Validade" v={report.expiry.split("-").reverse().join("/")} />
        {!report.checks && productionChecks.map((label, index) => <Info key={label} l={label} v={report.production[index] ?? "Sem resposta"} />)}
        {report.checks?.map((check) => (
          <div className="info" key={check.question}>
            <small>{check.question}</small>
            <b>{check.answer}</b>
            {check.answer === "Desvio" && <>
              <p>{check.note}</p>
              {check.photo && <img className="field-evidence" src={check.photo} alt={`Evidência de desvio: ${check.question}`} />}
            </>}
          </div>
        ))}
        <Info l="Evidências" v={`${report.evidenceCount} de 3 selecionadas na demonstração`} />
        {report.feedback && <Info l="Relato da loja" v={report.feedback} />}
        {report.photos?.map((photo, index) => photo && <img key={index} className="field-evidence" src={photo} alt={["Freezer e armazenagem", "Produto em processo", "Produto final exposto"][index]} />)}
        {showClientEvaluation && <>
          <Info l="Responsável na loja" v={`${report.confirmation.name} · ${report.confirmation.role}`} />
          <Info l="Chegou no horário?" v={report.confirmation.punctual} />
          <Info l="Permaneceu até o fim?" v={report.confirmation.stayed} />
          <Info l="Satisfeito com o atendimento?" v={report.confirmation.satisfied} />
          <Info l="Nota do atendimento" v={report.satisfactionStars ? `${report.satisfactionStars} estrelas · ${report.satisfactionStars * 2}/10` : "Não informada"} />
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
  const invalidDates = !!start && !!end && start > end;
  const records = visits.filter((visit) => {
    const timestamp = visit.report?.sentAt ?? visit.occurrence?.createdAt;
    if (!timestamp || invalidDates) return false;
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(timestamp));
    return (!start || date >= start) && (!end || date <= end) &&
      (!technician || visit.tech === technician) &&
      (!kind || kind === (visit.occurrence ? "occurrence" : "report"));
  });
  const rows = [
    ["ID", "Visita vinculada", "Tipo", "Loja", "Técnico responsável", "Etapa", "Data e hora", "Registro", "Estado inicial ou pendência", "Intervenção", "Resultado", "Temperatura (°C)", "Lote", "Validade"],
    ...records.map((visit) => [
      String(visit.id), String(visit.occurrence?.visitId ?? ""), visit.occurrence ? visit.kind : "Visita",
      visit.client, visit.tech,
      columns.find((column) => column.id === visit.status)?.title ?? visit.status,
      new Date(visit.report?.sentAt ?? visit.occurrence?.createdAt ?? "").toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      visit.occurrence?.title ?? "Checklist enviado",
      visit.need ?? "",
      visit.occurrence?.intervention?.action ?? "",
      visit.occurrence?.intervention?.outcome ?? "",
      visit.report?.temperature ?? "",
      visit.report?.lot ?? "",
      visit.report?.expiry ?? "",
    ]),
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
  const [printing, setPrinting] = useState(false);
  const auditRef = useRef<HTMLElement>(null);
  const print = async () => {
    setPrinting(true);
    try {
      await Promise.allSettled(Array.from(auditRef.current?.querySelectorAll("img") ?? [], (img) => img.decode()));
      window.print();
    } catch {
      notify("Não foi possível abrir a impressão.");
    } finally {
      setPrinting(false);
    }
  };
  return (
    <>
      <Head kicker="QUALIDADE E OPERAÇÕES" title="Relatórios de campo" text="Filtre os registros e consulte os detalhes da auditoria.">
        <button className="secondary" disabled={!records.length} onClick={exportCsv}>Baixar CSV</button>
        <button className="primary" disabled={!records.length || printing} onClick={() => void print()}>Imprimir / Salvar PDF</button>
      </Head>
      <section className="card report-filters" aria-label="Filtros de registros">
        <label>Data inicial<input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>Data final<input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <label>Técnico
          <select value={technician} onChange={(event) => setTechnician(event.target.value)}>
            <option value="">Todos</option>
            {staff.map((person) => <option key={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label>Tipo de registro
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">Todos</option>
            <option value="report">Checklist de visita</option>
            <option value="occurrence">Ocorrência</option>
          </select>
        </label>
      </section>
      {records.length ? <section className="audit-report" ref={auditRef}>
        <header className="audit-heading">
          <small>Sabor e Arte</small>
          <h2>Auditoria de campo</h2>
          <p>{records.length} registros · {technician || "Todos os técnicos"} · {kind === "report" ? "Checklists" : kind === "occurrence" ? "Ocorrências e solicitações" : "Todos os tipos"}</p>
          <p>{start ? `De ${start.split("-").reverse().join("/")}` : "Sem data inicial"} · {end ? `Até ${end.split("-").reverse().join("/")}` : "Sem data final"}</p>
        </header>
        {records.map((visit) => <AuditRecord key={visit.id} visit={visit} />)}
      </section> : <section className="card report-results">
        {invalidDates ? <p role="alert">A data final precisa ser igual ou posterior à data inicial.</p> :
          <p>Nenhum checklist enviado ou ocorrência encontrada neste recorte.</p>}
      </section>}
    </>
  );
}

function AuditRecord({ visit }: { visit: Visit }) {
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
            {check.photo && <img className="field-evidence" src={check.photo} alt={`Foto de evidência: ${check.question}`} />}
          </div>
        )) : <p>Sem respostas detalhadas no formato atual.</p>}
        {!checks.length && report.production.map((answer, index) => <p key={index}>{productionChecks[index]} · {answer}</p>)}
        <div className="audit-photos">{report.photos?.map((photo, index) => photo && <figure key={index}>
          <img className="field-evidence" src={photo} alt={["Armazenagem", "Produção", "Produto final"][index]} />
          <figcaption>{["Armazenagem", "Produção", "Produto final"][index]}</figcaption>
        </figure>)}</div>
        {!report.photos?.some(Boolean) && report.evidenceCount > 0 && <p>O registro informa {report.evidenceCount} fotos selecionadas. Arquivos indisponíveis.</p>}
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

function Products({ notify }: { notify: (s: string) => void }) {
  const [products, setProducts] = useDemoList("sabor-e-arte.products", demoProducts);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string[] | null>(null);
  return (
    <>
      <Head
        kicker="FICHAS TÉCNICAS"
        title="Produtos e parâmetros"
        text="Padronização de fermentação, corte, telagem e forneamento."
      >
        <button className="primary" onClick={() => setCreating(true)}>
          <Icon name="plus" />
          Nova ficha
        </button>
      </Head>
      <div className="product-grid">
        {products.map((p) => (
          <button className="card product-card" key={p[0]} onClick={() => setSelected(p)}>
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
      {creating && <Modal title="Nova ficha técnica" close={() => setCreating(false)}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const name = String(fields.get("name") ?? "").trim();
          const notes = String(fields.get("notes") ?? "").trim();
          if (!name || !notes) return;
          setProducts((current) => [...current, [name, `${fields.get("temperature")} °C · ${fields.get("minutes")} min`, notes]]);
          setCreating(false);
          notify("Ficha técnica cadastrada");
        }}>
          <div className="form-grid">
            <label className="full">Produto<input name="name" required onInput={(event) => {
              const field = event.currentTarget;
              field.setCustomValidity(!field.value.trim() ? "Informe o produto." : products.some((product) => product[0].toLowerCase() === field.value.trim().toLowerCase()) ? "Já existe uma ficha com esse nome." : "");
            }} /></label>
            <label>Temperatura (°C)<input name="temperature" type="number" min="1" required /></label>
            <label>Tempo (min)<input name="minutes" type="number" min="1" required /></label>
            <label className="full">Orientações de preparo<textarea name="notes" required onInput={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : "Informe o preparo.")} /></label>
          </div>
          <div className="modal-actions"><button type="button" onClick={() => setCreating(false)}>Cancelar</button><button className="primary" type="submit">Salvar ficha</button></div>
        </form>
      </Modal>}
    </>
  );
}

function ChecklistSettings({ config, save }: { config: ChecklistConfig; save: (config: ChecklistConfig) => void }) {
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(config)) as ChecklistConfig);
  const [activeModule, setActiveModule] = useState<number | null>(null);
  const modules = visitModules.filter((module) => (draft[module.id] ?? []).length);
  return <form onSubmit={(event) => { event.preventDefault(); save(draft); }}>
    <p className="settings-help">Personalize as perguntas exibidas em campo. Use uma pergunta objetiva e uma orientação prática para reduzir respostas automáticas.</p>
    <div className="checklist-editor">
      {activeModule === null ? <div className="checklist-module-list">
        <p className="checklist-section-label">Selecione um módulo para editar suas perguntas</p>
        {modules.map((module) => <button type="button" className="checklist-module-option" key={module.id} onClick={() => setActiveModule(module.id)}>
          <span><b>{module.title}</b><small>{(draft[module.id] ?? []).length} perguntas configuradas</small></span><Icon name="chevron" size={18} />
        </button>)}
      </div> : <div className="checklist-module-detail">
        <button type="button" className="checklist-back" onClick={() => setActiveModule(null)}>← Voltar para módulos</button>
        <div className="checklist-detail-head"><div><span className="eyebrow">MÓDULO</span><h3>{modules.find((module) => module.id === activeModule)?.title}</h3></div><small>{(draft[activeModule] ?? []).length} perguntas</small></div>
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
    <div className="modal-actions"><button type="button" onClick={() => save(config)}>Cancelar</button><button className="primary" type="submit">Salvar perguntas</button></div>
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
  return (
    <>
      <div className={`overlay modal-overlay motion-backdrop ${blurBackdrop ? "settings-backdrop" : ""}`} data-closing={closing} onClick={requestClose} />
      <div className={`modal motion-modal ${mobileBoard ? "board-mobile-modal" : ""}`} data-closing={closing} inert={closing} role="dialog" aria-modal="true" aria-label={title}
        onKeyDown={(event) => {
          if (event.key === "Escape") requestClose();
        }}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button onClick={requestClose} aria-label="Fechar janela" autoFocus>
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

function RouteCalendar({ visits, people, initialTechnician, onOpenVisit }: {
  visits: Visit[];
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
  const dayRoutes = routes.filter((visit) => scheduledFor(visit, day)).sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = routes.filter((visit) => ["planned", "progress"].includes(visit.status)).map((visit) => visit.period?.start ?? scheduledDay(visit.date, today))
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date > day).sort()[0];
  const fullDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });

  return (
    <section className="route-calendar" aria-label="Calendário de rotas">
      <div className="tech-welcome"><h1>Calendário de rotas</h1><p>Veja onde você vai e o que precisa fazer em cada visita.</p></div>
      <div className="route-calendar-filters form-grid">
        <label>Técnico na demonstração
          <select value={technician} onChange={(event) => setTechnician(event.target.value)}>
            {people.map((person) => <option key={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label>Ir para a data<input type="date" value={day} onChange={(event) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) setDay(event.target.value);
        }} /></label>
      </div>
      <div className="route-calendar-nav">
        <button type="button" className="secondary" onClick={() => setDay(shiftCalendarDay(day, -7))} aria-label="Semana anterior">‹</button>
        <button type="button" className="secondary" onClick={() => setDay(today)}>Hoje</button>
        <button type="button" className="secondary" onClick={() => setDay(shiftCalendarDay(day, 7))} aria-label="Próxima semana">›</button>
      </div>
      <div className="route-calendar-week" role="group" aria-label="Dias da semana">
        {dates.map((date, index) => {
          const count = routes.filter((visit) => scheduledFor(visit, date)).length;
          return <button type="button" key={date} aria-pressed={date === day} aria-label={`${fullDate.format(new Date(`${date}T12:00:00Z`))}, ${count} visitas`} onClick={() => setDay(date)}>
            <span>{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][index]}</span>
            <b>{Number(date.slice(-2))}</b>
            <small>{count ? `${count} visita${count === 1 ? "" : "s"}` : "—"}</small>
          </button>;
        })}
      </div>
      <h2>{fullDate.format(new Date(`${day}T12:00:00Z`))}</h2>
      {dayRoutes.length === 0 && <p>Nenhuma visita programada para este dia.</p>}
      {upcoming && <button type="button" className="secondary" onClick={() => setDay(upcoming)}>Ver próxima data com visitas</button>}
      {dayRoutes.map((visit) => (
        <article className="card route-calendar-visit" key={visit.id}>
          <small>{visit.kind} · {columns.find((column) => column.id === visit.status)?.title ?? visit.status}</small>
          <h3>{visit.client}</h3>
          <p>{clients.find((client) => client.code === visit.code)?.address ?? visit.city}</p>
          <p><b>Horário limite</b> · {visit.time}</p>
          <p><b>Orientação do gestor</b> · {visit.guidance || "Nenhuma orientação adicional registrada."}</p>
          {visit.period && <p><b>{visit.period.label}</b> · {displayPeriod(visit.period)}</p>}
          {(visit.report || (day === today && ["planned", "progress"].includes(visit.status))) && <button type="button" className="tech-primary" onClick={() => { window.scrollTo(0, 0); onOpenVisit(visit); }}>{visit.report ? "Consultar visita finalizada" : "Abrir atendimento"}</button>}
        </article>
      ))}
    </section>
  );
}

function TechnicianApp({
  visits,
  people,
  visit,
  openVisit,
  returnToRoutes,
  onExit,
  notify,
  toast,
  updateVisit,
  onOccurrence,
  checklistConfig,
}: {
  visits: Visit[];
  people: typeof staff;
  visit: Visit | undefined;
  openVisit: (visit: Visit) => void;
  returnToRoutes: () => void;
  onExit: () => void;
  notify: (s: string) => void;
  toast: string;
  updateVisit: (patch: Partial<Visit>, followUp?: Visit, correctionId?: number) => void;
  onOccurrence: (record: Visit) => void;
  checklistConfig: ChecklistConfig;
}) {
  const [occurrenceOpen, setOccurrenceOpen] = useState(false);
  const [requestModule, setRequestModule] = useState<(typeof visitModules)[number] | null>(null);
  const [lockedModule, setLockedModule] = useState<number | null>(null);
  const previousRequest = visit && visits.find((record) => record.kind === "Solicitação da loja" && record.occurrence?.visitId === visit.id);
  const snapshot = visit?.draft ?? visit?.report;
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
    [coldPhoto, setColdPhoto] = useState(snapshot?.checks?.find((check) => check.question === "Temperatura do freezer")?.photo ?? ""),
    [lot, setLot] = useState(snapshot?.lot ?? ""),
    [expiry, setExpiry] = useState(snapshot?.expiry ?? ""),
    [confirmation, setConfirmation] = useState(snapshot?.confirmation ?? { name: "", role: "", punctual: "", stayed: "", satisfied: "" }),
    [started, setStarted] = useState(!!visit?.checkedIn);
  const invalidTemp = temp !== "" && (Number(temp) > -15 || Number(temp) < -25);
  // O encerramento técnico não é uma pesquisa de satisfação. A avaliação do cliente
  // será respondida por um link separado gerado pelo gestor após a finalização.
  const questions = step === 4 ? [] : checklistConfig[step] ?? [];
  const correctionRequests = visits.filter((record) => record.correction?.visitId === visit?.id && !!record.correction && !record.correction.usedAt);
  const approvedCorrection = correctionRequests.find((record) => record.correction?.moduleId === step && record.status === "done");
  const question = questions[questionIndex - 1];
  const response = question ? answers[question[0]] : undefined;
  const introductory = questionIndex === 0;
  const evidenceStep = questionIndex === -1;
  const hasNextQuestion = questionIndex < questions.length;
  const reviewingModule = questions.length > 0 && questionIndex > questions.length;
  const stepContent = useRef<HTMLElement>(null);
  useEffect(() => {
    if (step !== 0) stepContent.current?.focus({ preventScroll: true });
  }, [step, questionIndex]);
  const setResponse = (value: FieldAnswer) => {
    if (question) setAnswers((current) => ({ ...current, [question[0]]: value }));
  };
  const attachEvidence = async (file: File | undefined, savePhoto: (photo: string) => void) => {
    setPhotoError("");
    if (!file) return;
    setPhotoBusy(true);
    try {
      savePhoto(await compactEvidence(file));
    } catch {
      setPhotoError("Não foi possível ler a foto. Selecione outra imagem.");
    } finally {
      setPhotoBusy(false);
    }
  };
  const attachEvidenceFiles = async (files: FileList | null, savePhotos: (photos: string[]) => void) => {
    setPhotoError("");
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, 10);
    setPhotoBusy(true);
    try {
      const compacted = [];
      for (const file of selected) compacted.push(await compactEvidence(file));
      savePhotos(compacted);
      if (files.length > 10) setPhotoError("As 10 primeiras fotos foram anexadas. O limite é de 10 arquivos.");
    } catch {
      setPhotoError("Não foi possível ler uma das fotos. Selecione os arquivos novamente.");
    } finally { setPhotoBusy(false); }
  };
  const pending = [
    [!started && "Faça o check-in"],
    [!temp && "Informe a temperatura", invalidTemp && justification.trim().length <= 5 && "Descreva o desvio de temperatura",
      invalidTemp && !coldPhoto && "Fotografe o equipamento com desvio"],
    [!lot.trim() && "Informe o lote", !expiry && "Informe a validade"],
    [],
    [(!confirmation.name.trim() || !confirmation.role.trim()) && "Identifique o responsável da loja",
      need && needText.trim().length <= 5 && "Descreva a necessidade"],
    [],
    [!photos.some(Boolean) && "Anexe ao menos uma foto para auditoria"],
  ][step];
  const missing = (question ? [
    !response?.answer && "Responda à pergunta",
    response?.answer === "Desvio" && !response.note?.trim() && "Descreva o que observou",
    response?.answer === "Desvio" && !response.photo && "Anexe a evidência do desvio",
  ] : evidenceStep ? [!photos[step === 1 ? 0 : 1] && "Anexe a foto para continuar"] : pending).filter(Boolean);
  const canNext = !photoBusy && missing.length === 0;
  const changeQuestion = (index: number, backwards = index < questionIndex) => {
    setMovingBack(backwards);
    setQuestionIndex(index);
    setPhotoError("");
    window.scrollTo(0, 0);
  };
  const changeStep = (target: number) => {
    setLockedModule(null);
    setStep(target);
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
          coldNote: invalidTemp ? justification.trim() : "",
          clean: "",
          stockIssue: "",
          lot: lot.trim(),
          expiry,
          production: [],
          checks: [
            ...(invalidTemp ? [{ question: "Temperatura do freezer", answer: "Desvio", note: justification.trim(), photo: coldPhoto }] : []),
            ...Object.values(fieldChecks).flat().filter(([label]) => answers[label]).map(([label]) => ({
              question: label,
              ...answers[label],
            })),
          ],
          evidenceCount: photos.filter(Boolean).length,
          photos,
          feedback: feedback.trim(),
          confirmation: {
            ...confirmation,
            punctual: confirmationLabel(0),
            stayed: confirmationLabel(1),
            satisfied: confirmationLabel(2),
          },
    };
    const followUp: Visit | undefined = step === 4 && need ? {
      id: Date.now(),
      client: visit.client, code: visit.code, city: visit.city, tech: visit.tech,
      date: visit.date, time: visit.time, kind: "Solicitação da loja", status: "analysis", need: needText.trim(),
      occurrence: { title: "Solicitação de mudança da loja", source: "Encaminhamento do atendimento", reporter: confirmation.name.trim(), createdAt: savedAt, visitId: visit.id },
    } : undefined;
    if (approvedCorrection) {
      updateVisit({ status: "analysis", modules, report, waitingReason: undefined }, followUp, approvedCorrection.id);
      notify("Correção salva e encaminhada para revisão");
      changeStep(0);
    } else if (step === 6) {
      updateVisit({ status: "analysis", modules, report, draft: undefined });
      notify("Visita encaminhada para revisão nesta demonstração");
      returnToRoutes();
    } else {
      updateVisit({ modules, draft: report }, followUp);
      notify(followUp ? "Atividade salva e solicitação enviada ao gestor" : "Atividade salva na visita");
      changeStep(0);
    }
  };
  function confirmationLabel(index: number) {
    const answer = answers[fieldChecks[4][index][0]]?.answer;
    return answer ? answer === "Conforme" ? "Sim" : "Não" : "";
  }
  const occurrenceAction = started && step === 0 && visit && !visit.report && (
    <>
      <button className="visit-occurrence-trigger" type="button" onClick={() => setOccurrenceOpen(true)} aria-label="Registrar ocorrência" title="Registrar ocorrência" aria-haspopup="dialog">
        <Icon name="plus" />
      </button>
      {occurrenceOpen && <OccurrenceForm
        store={visit}
        close={() => setOccurrenceOpen(false)}
        save={(record) => {
          onOccurrence(record);
          setOccurrenceOpen(false);
        }}
      />}
    </>
  );
  const guidance = visit?.guidance && (
    <aside className="offline-note" aria-label="Orientação do gestor">
      <Icon name="clipboard" />
      <p>
        <b>Orientação do gestor</b>
        <span style={{ whiteSpace: "pre-wrap" }}>{visit.guidance}</span>
      </p>
    </aside>
  );
  if (!visit)
    return (
      <div className="tech-app">
        <header>
          <img src={logo} />
          <div className="tech-sync">
            <i></i>
            <Icon name="wifi" />
            Demonstração
          </div>
          <button onClick={onExit}>Painel do gestor</button>
        </header>
        <main className="tech-home">
          <RouteCalendar visits={visits} people={people} onOpenVisit={openVisit} />
        </main>
        {toast && (
          <div className="toast">
            <Icon name="check" />
            {toast}
          </div>
        )}
      </div>
    );
  const completedModules = visit?.modules ?? [];
  const nextModule = visitModules.find((module) => !completedModules.some((saved) => saved.id === module.id));
  return (
    <div className="tech-app visit-flow">
      <header className="visit-top">
        {(!started || (visit.report && step === 0)) && <button className="back" onClick={returnToRoutes} aria-label="Voltar às rotas">‹</button>}
        <div className="visit-identity">
          <small>{visit.report ? "Visita finalizada" : started ? "Visita em andamento" : "Chegada à loja"}</small>
          <b>{visit?.client}</b>
        </div>
        <div className="tech-sync visit-demo">
          <i></i>
          <Icon name="wifi" />
          Demonstração
        </div>
        {occurrenceAction}
      </header>
      <div className={`tech-progress ${step !== 0 ? "tech-progress-module" : ""}`}>
        <div>
          {step === 0 ? <span>{completedModules.length} de {visitModules.length} atividades salvas</span> :
            <b>{visitModules.find((module) => module.id === step)?.title}</b>}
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
            <div className="visit-module-intro"><h1>Registro da visita</h1><p>Consulte as respostas e fotos. Para alterar uma atividade de rotina, solicite a aprovação do gestor.</p></div>
            <VisitReportSummary report={visit.report} showClientEvaluation={false} />
            {visit.kind.trim().toLowerCase() === "rotina" && completedModules.map(({ id }) => {
              const module = visitModules.find((item) => item.id === id);
              if (!module) return null;
              const request = correctionRequests.find((record) => record.correction?.moduleId === id);
              return <div className="visit-module-card" key={id}>
                <h3>{module.title}</h3>
                {request?.status === "done" ? <button className="secondary" onClick={() => changeStep(id)}>Editar atividade autorizada</button> :
                  request ? <p>Aguardando aprovação do gestor</p> :
                    <button className="secondary" onClick={() => setRequestModule(module)}>Solicitar edição</button>}
              </div>;
            })}
          </>
        )}
        {step === 0 && started && !visit.report && (
          <>
            <div className="visit-module-intro"><h1>Atividades da visita</h1><p>Seu progresso é salvo no cartão da loja.</p></div>
            <div className="visit-module-list">
            {visitModules.map((module) => {
              const saved = completedModules.some((item) => item.id === module.id);
              const available = saved || module.id === nextModule?.id;
              return <div key={module.id}>
                <button type="button" className="visit-module-card" data-state={saved ? "saved" : available ? "next" : "waiting"}
                  aria-describedby={lockedModule === module.id ? "locked-module-message" : undefined}
                  onClick={() => available ? changeStep(module.id) : setLockedModule(module.id)}>
                  <small>{saved ? "Salva" : available ? "Próxima atividade" : "Bloqueada"}</small>
                  <span className="visit-module-title">{module.title}</span>
                  <span className="visit-module-description">{module.detail}</span>
                  <span className="visit-module-action">{saved ? "Editar atividade" : available ? "Preencher atividade" : "Ver o que falta"} <Icon name={available ? "chevron" : "clock"} size={16} /></span>
                </button>
                {lockedModule === module.id && <p id="locked-module-message" className="visit-module-lock-message" role="status">
                  Finalize a etapa anterior para liberar este módulo. A próxima atividade é <b>{nextModule?.title}</b>.
                </p>}
              </div>;
            })}
            </div>
          </>
        )}
        {step === 0 && !started && !visit.report && (
          <>
            <StepHead
              icon="map"
              title="Chegada ao cliente"
              text="Confirme sua chegada para iniciar a auditoria."
            />
            {!started ? (
              <>
                <div className="map-placeholder">
                  <Icon name="map" size={34} />
                  <span>Localização identificada</span>
                  <b>-22.9056, -47.0608</b>
                </div>
                <div className="checkin-info">
                  <p>
                    <span>Horário previsto</span>
                    <b>{visit.time}</b>
                  </p>
                  <p>
                    <span>Horário limite</span>
                    <b>{visit?.time ?? "09:30"}</b>
                  </p>
                  <p>
                    <span>Distância do PDV</span>
                    <b>18 metros</b>
                  </p>
                </div>
                <button
                  className="tech-primary"
                  onClick={() => {
                    setStarted(true);
                    updateVisit({ status: "progress", checkedIn: true });
                    notify("Check-in registrado às 09:34");
                  }}
                >
                  <Icon name="map" />
                  Iniciar visita e registrar check-in
                </button>
              </>
            ) : (
              <div className="success-block">
                <Icon name="check" size={34} />
                <h3>Check-in realizado</h3>
                <p>
                  09:34 · Localização registrada
                  <br />O Kanban do gestor foi atualizado.
                </p>
              </div>
            )}
          </>
        )}
        {step === 1 && introductory && (
          <section className="visit-measurement">
            <StepHead
              icon="thermo"
              title="Qual é a temperatura do freezer?"
              text="Leia o termômetro e registre o valor exibido."
            />
            <label className="temp-input">
              Freezer horizontal 01
              <div>
                <input
                  type="number"
                  value={temp}
                  onChange={(e) => setTemp(e.target.value)}
                  placeholder="-18"
                />
                <span>°C</span>
              </div>
              <small>Faixa usada na demonstração: -25°C a -15°C</small>
            </label>
            {invalidTemp && (
              <div className="critical-form">
                <div>
                  <Icon name="alert" />
                  <p>
                    <b>Temperatura fora do padrão</b>
                    <span>Justificativa e evidência são obrigatórias.</span>
                  </p>
                </div>
                <textarea
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Descreva a causa identificada..."
                />
                <label>Foto do equipamento <input type="file" accept="image/*" capture="environment" disabled={photoBusy} onChange={(e) => void attachEvidence(e.target.files?.[0], setColdPhoto)} /></label>
              </div>
            )}
          </section>
        )}
        {step === 2 && introductory && (
          <>
            <StepHead icon="product" title="Qual lote foi usado nesta produção?" text="Copie o código e a data de validade do rótulo do lote observado." />
            <div className="form-grid">
              <label>Lote do produto<input value={lot} onChange={(e) => setLot(e.target.value)} /></label>
              <label>Validade<input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
            </div>
          </>
        )}
        {question && (
          <section className="field-question card" key={question[0]}>
            <div className="field-question-meter">
              <p className="field-question-progress">Pergunta {questionIndex} de {questions.length}</p>
              <div className="field-question-segments" aria-hidden="true">
                {questions.map(([label], index) => (
                  <span key={label} data-state={index + 1 < questionIndex ? "done" : index + 1 === questionIndex ? "current" : "waiting"} />
                ))}
              </div>
            </div>
            <StepHead icon="clipboard" title={question[0]} text={question[1]} />
            <div className="field-options" role="group" aria-label={question[0]}>
              {["Conforme", "Desvio"].map((answer) => (
                <button key={answer} type="button" disabled={photoBusy} aria-pressed={response?.answer === answer}
                  onClick={() => {
                    setResponse(answer === "Conforme" ? { answer } : { ...response, answer });
                    if (answer === "Conforme") changeQuestion(questionIndex + 1);
                  }}>
                  <b>{answer === "Conforme" ? "Sim" : "Não"}</b>
                  <Icon name="chevron" />
                </button>
              ))}
            </div>
            {response?.answer === "Desvio" && <div className="form-grid field-deviation">
              <label className="full">O que você observou?
                <textarea value={response.note ?? ""} placeholder="Informe onde, o que encontrou e a ação tomada."
                  onChange={(event) => setResponse({ ...response, note: event.target.value })} />
              </label>
              <label className="full">Foto do desvio (obrigatória)
                <input type="file" accept="image/*" capture="environment" multiple disabled={photoBusy}
                  onChange={(event) => void attachEvidenceFiles(event.target.files, (photos) => {
                    setAnswers((current) => ({ ...current, [question[0]]: { ...current[question[0]], photo: photos[0], photos } }));
                  })} />
              </label>
              {(response.photos ?? (response.photo ? [response.photo] : [])).map((photo, index) => <img key={index} className="field-evidence" src={photo} alt={`Evidência anexada ao desvio ${index + 1}`} />)}
            </div>}
          </section>
        )}
        {reviewingModule && (
          <section className="field-question card">
            <StepHead icon="check" title="Respostas preenchidas" text="Salve a atividade para atualizar o cartão da visita ou volte para revisar a última resposta." />
            <p className="field-question-progress">{questions.length} de {questions.length} perguntas respondidas</p>
          </section>
        )}
        {(evidenceStep || (step === 6 && introductory)) && (
          <section className="visit-measurement">
            <StepHead
              icon="camera"
              title={step === 6 ? "Fotografe o produto final" : "Registre uma foto"}
              text="Anexe uma imagem nítida para o gestor consultar."
            />
            {[
              ["Freezers e armazenagem", "Enquadre os equipamentos e termômetros"],
              ["Produto em processo", "Registre fermentação, corte ou assamento"],
              ["Vitrine finalizada", "Mostre a exposição pronta para venda"],
            ].map((r, i) => [1, 2, 6][i] === step && (
              <label
                className={`photo-task ${photos[i] ? "added" : ""}`}
                key={r[0]}
              >
                <span>{photos[i] ? <Icon name="check" /> : <Icon name="camera" />}</span>
                <p>
                  <b>{r[0]}</b>
                  <small>{photos[i] ? "Foto anexada com sucesso" : r[1]}</small>
                </p>
                <em>{photos[i] ? "Refazer" : "Fotografar"}</em>
                <input type="file" accept="image/*" capture="environment" multiple={step === 6} disabled={photoBusy} aria-label={`Anexar foto: ${r[0]}`} onChange={(e) => {
                  if (step === 6) void attachEvidenceFiles(e.target.files, (added) => setPhotos((current) => [...current.filter(Boolean), ...added].slice(0, 10)));
                  else void attachEvidence(e.target.files?.[0], (photo) => setPhotos((current) => current.map((value, index) => index === i ? photo : value)));
                }} />
              </label>
            ))}
            {step === 6 && <p className="photo-limit">{photos.filter(Boolean).length}/10 fotos anexadas · você pode selecionar várias imagens de uma vez.</p>}
            {step === 6 && photos.filter(Boolean).length > 3 && <div className="audit-photo-grid">{photos.slice(3).filter(Boolean).map((photo, index) => <img key={index} className="field-evidence" src={photo} alt={`Foto adicional de auditoria ${index + 4}`} />)}</div>}
          </section>
        )}
        {step === 4 && introductory && (
          <>
            <StepHead
              icon="check"
              title="Pesquisa de satisfação"
              text="Peça ao responsável da loja para avaliar o atendimento."
            />
            <div className="review">
              <p>
                <Icon name="check" />
                <span>
                  <b>Check-in e geolocalização</b>
                  <small>09:34 · Dentro do horário</small>
                </span>
              </p>
              <p>
                <Icon name="check" />
                <span>
                  <b>Checklist de QA</b>
                  <small>Todos os campos preenchidos</small>
                </span>
              </p>
              <p>
                <Icon name="check" />
                <span>
                  <b>Evidências fotográficas</b>
                  <small>{photos.filter(Boolean).length} de 3 fotos selecionadas</small>
                </span>
              </p>
            </div>
            <button className={`new-need ${need ? "active" : ""}`} onClick={() => setNeed(!need)}>
              <Icon name="bell" />
              <p>
                <b>{need ? "Solicitação de mudança ativa" : "A loja pediu alguma mudança?"}</b>
                <span>Encaminhe o direcionamento para aprovação do gestor.</span>
              </p>
              <Icon name="chevron" />
            </button>
            {need && <label className="feedback">Descreva a necessidade<textarea value={needText} onChange={(e) => setNeedText(e.target.value)} placeholder="Informe a demanda e o suporte necessário" /></label>}
            <label className="feedback">
              Feedback do gerente do PDV
              <textarea value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Registre os principais pontos do alinhamento..." />
            </label>
            <div className="form-grid">
              <label>Nome do responsável<input value={confirmation.name} onChange={(e) => setConfirmation({ ...confirmation, name: e.target.value })} /></label>
              <label>Cargo<input value={confirmation.role} onChange={(e) => setConfirmation({ ...confirmation, role: e.target.value })} /></label>
            </div>
          </>
        )}
      </main>
      {requestModule && <Modal title="Solicitar edição de atividade" close={() => setRequestModule(null)}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (!reason || correctionRequests.some((record) => record.correction?.moduleId === requestModule.id)) return;
          const now = new Date();
          onOccurrence({
            id: now.getTime(), client: visit.client, code: visit.code, city: visit.city, tech: visit.tech,
            date: visit.date, time: visit.time, kind: "Pedido de edição", status: "analysis", need: reason,
            correction: { visitId: visit.id, moduleId: requestModule.id },
            occurrence: { title: `Editar ${requestModule.title}`, source: "Revisão da visita", reporter: visit.tech, createdAt: now.toISOString(), visitId: visit.id },
          });
          setRequestModule(null);
        }}>
          <p>{requestModule.title}</p>
          <div className="form-grid"><label className="full">Motivo da correção<textarea name="reason" required onInput={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : "Informe o motivo da correção.")} /></label></div>
          <div className="modal-actions"><button className="primary" type="submit">Enviar ao gestor</button></div>
        </form>
      </Modal>}
      {step !== 0 && <footer className="step-footer">
        {photoError && <p className="step-pending" role="alert">{photoError}</p>}
        {(!question || response?.answer === "Desvio") && !canNext && <p className="step-pending" id="step-pending" role="status">{photoBusy ? "Preparando evidência…" : missing[0]}</p>}
        <button className="back-step" disabled={photoBusy} onClick={() => {
          if (evidenceStep) changeQuestion(0, true);
          else if (questionIndex === 1 && (step === 1 || step === 2)) changeQuestion(-1, true);
          else if (questionIndex > 1 || (questionIndex === 1 && step === 4)) changeQuestion(questionIndex - 1);
          else changeStep(0);
        }}>
          Voltar
        </button>
        {(!question || response?.answer === "Desvio") && <button className="tech-primary" disabled={!canNext} aria-describedby={!canNext ? "step-pending" : undefined} onClick={next}>
          {step === 1 && introductory ? "Continuar para a foto" : step === 2 && introductory ? "Continuar para a foto" : question || hasNextQuestion ? "Continuar" : step === 6
            ? "Enviar para revisão"
            : step === 0 && !started
              ? "Aguardando check-in"
              : "Salvar atividade"}
          <Icon name="chevron" />
        </button>}
      </footer>}
      {toast && (
        <div className="toast">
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
  save: (record: Visit) => void;
}) {
  const [source, setSource] = useState("Verificação do técnico");
  const [intervention, setIntervention] = useState("");
  const reported = source === "Relato do mercado";
  return (
    <Modal title="Registrar ocorrência" close={close}>
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const title = String(fields.get("title") ?? "").trim();
        const description = String(fields.get("description") ?? "").trim();
        const reporter = String(fields.get("reporter") ?? "").trim();
        const action = String(fields.get("action") ?? "").trim();
        const outcome = String(fields.get("outcome") ?? "").trim();
        if (!title || !description || !intervention || (reported && !reporter)) return;
        if (intervention === "yes" && (!action || !outcome)) return;
        const now = new Date();
        save({
          id: now.getTime(),
          client: store.client,
          code: store.code,
          city: store.city,
          tech: store.tech,
          date: now.toLocaleDateString("pt-BR"),
          time: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
          kind: "Ocorrência",
          status: "planned",
          need: description,
          occurrence: {
            title, source, reporter, createdAt: now.toISOString(), visitId: store.id,
            intervention: intervention === "yes" ? { action, outcome } : { action: "Nenhuma intervenção", outcome: "Não se aplica" },
          },
        });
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
          {reported && <label className="full">Quem relatou<input name="reporter" required pattern=".*\\S.*" /></label>}
          <label className="full">O que aconteceu?<input name="title" placeholder="Ex.: forno parou durante o assamento" required pattern=".*\\S.*" /></label>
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
            <label className="full">O que você fez?<input name="action" required pattern=".*\\S.*" placeholder="Ex.: reiniciei o forno 02 e rodei um ciclo de teste." /></label>
            <label className="full">Como ficou após o serviço?<input name="outcome" required pattern=".*\\S.*" placeholder="Ex.: completou um ciclo; manutenção ainda pendente." /></label>
          </>}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={close}>Cancelar</button>
          <button className="primary" type="submit">Salvar ocorrência</button>
        </div>
      </form>
    </Modal>
  );
}

function StepHead({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <div className="step-head">
      <span>
        <Icon name={icon} />
      </span>
      <div>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </div>
  );
}
export default App;
