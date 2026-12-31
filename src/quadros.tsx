import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import logo from "./assets/sabor-e-arte-logo.png";

// Motion por quadros: cada cena é um roteiro com início e duração de cada elemento,
// a mesma ideia das composições do HyperFrames, tocada pela Web Animations API.
// O layout final é sempre o do CSS: a cena só descreve de onde cada peça vem. Se a
// animação não rodar, a tela já está pronta. Nada aqui espera, bloqueia ou confirma
// uma ação. As cenas de confirmação são montadas depois da resposta do servidor.
export type Quadro = {
  /** Seletor dentro da cena. Sem ele, o próprio elemento da cena. */
  alvo?: string;
  de: Keyframe;
  inicio?: number;
  duracao?: number;
  /** Atraso somado a cada elemento encontrado, até o sexto. */
  passo?: number;
};

const CURVA = "cubic-bezier(0.22, 1, 0.36, 1)";
const movimentoReduzido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function tocar(raiz: Element, roteiro: Quadro[]): Animation[] {
  if (movimentoReduzido() || typeof raiz.animate !== "function") return [];
  return roteiro.flatMap(({ alvo, de, inicio = 0, duracao = 320, passo = 0 }) =>
    (alvo ? Array.from(raiz.querySelectorAll(alvo)) : [raiz]).map((elemento, indice) =>
      elemento.animate([de, {}], { delay: inicio + Math.min(indice, 5) * passo, duration: duracao, easing: CURVA, fill: "backwards" })));
}

/** Toca o roteiro quando a cena é montada e quando `cena` muda. */
export function useQuadros(ref: RefObject<Element | null>, roteiro: Quadro[], cena: unknown = null) {
  useLayoutEffect(() => {
    const animacoes = ref.current && cena !== false ? tocar(ref.current, roteiro) : [];
    return () => animacoes.forEach((animacao) => animacao.cancel());
    // O roteiro é constante por cena; só a troca de cena reinicia os quadros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cena]);
}

const CENA_SELO: Quadro[] = [
  { alvo: ".selo-disco", de: { transform: "scale(0.4)", opacity: 0 }, duracao: 280 },
  { alvo: ".selo-onda", de: { transform: "scale(0.6)", opacity: 0.7 }, inicio: 120, duracao: 520 },
  { alvo: ".selo-traco", de: { strokeDashoffset: 1 }, inicio: 140, duracao: 300 },
];

/** Marca de confirmação. Só deve ser montada depois da resposta do servidor. */
export function Selo({ animar = true }: { animar?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  useQuadros(ref, CENA_SELO, animar);
  return <svg ref={ref} className="selo" viewBox="0 0 48 48" aria-hidden="true">
    <circle className="selo-onda" cx="24" cy="24" r="22" />
    <circle className="selo-disco" cx="24" cy="24" r="17" />
    <path className="selo-traco" pathLength={1} d="m16.5 24.5 5.2 5.2 10-11" />
  </svg>;
}

/** Passagem do acesso para o app. Cobre a troca de tela sem receber toques. */
export function Cortina() {
  const ref = useRef<HTMLDivElement>(null);
  const [fim, setFim] = useState(false);
  useLayoutEffect(() => {
    const cortina = ref.current;
    if (!cortina) return;
    // Camada superior: na primeira entrada, a apresentação já está aberta como diálogo.
    try { cortina.showPopover?.(); } catch { /* Já aberta, ou sem suporte: segue como camada fixa. */ }
    const [animacao] = tocar(cortina, [{ de: { transform: "translateY(0)" }, inicio: 60, duracao: 520 }]);
    if (!animacao) { setFim(true); return; }
    const encerrar = () => setFim(true);
    animacao.onfinish = encerrar;
    // Aba em segundo plano pode não emitir o fim da animação.
    const limite = window.setTimeout(encerrar, 1200);
    return () => { window.clearTimeout(limite); animacao.cancel(); };
  }, []);
  return fim ? null : <div ref={ref} className="cortina" popover="manual" aria-hidden="true"><img src={logo} alt="" /></div>;
}

const APRESENTACAO: { titulo: string; texto: string; arte: React.ReactNode; roteiro: Quadro[] }[] = [
  {
    titulo: "Sua rota do dia",
    texto: "A gestão agenda as visitas. Aqui você vê a loja, o horário previsto e a orientação de cada uma.",
    arte: <>
      {[0, 1, 2, 3, 4].map((dia) => <rect key={dia} className={`arte-dia ${dia === 2 ? "arte-ouro" : "arte-papel"}`} x={22 + dia * 48} y="18" width="40" height="42" rx="10" />)}
      <g className="arte-cartao">
        <rect className="arte-papel" x="22" y="74" width="232" height="78" rx="14" />
        <rect className="arte-texto" x="38" y="90" width="112" height="9" rx="4.5" />
        <rect className="arte-linha" x="38" y="107" width="160" height="7" rx="3.5" />
        <rect className="arte-ouro" x="38" y="124" width="200" height="16" rx="8" />
      </g>
    </>,
    roteiro: [
      { alvo: ".arte-dia", de: { opacity: 0, transform: "translateY(10px)" }, passo: 50, duracao: 300 },
      { alvo: ".arte-cartao", de: { opacity: 0, transform: "translateY(26px)" }, inicio: 300, duracao: 420 },
    ],
  },
  {
    titulo: "Check-in na loja",
    texto: "Ao chegar, abra a visita e registre o check-in. O horário é gravado pelo servidor e as atividades são liberadas.",
    arte: <>
      <rect className="arte-papel" x="58" y="78" width="160" height="74" rx="14" />
      <path className="arte-marca" d="M50 78 62 52h152l12 26z" />
      <rect className="arte-linha" x="78" y="98" width="46" height="54" rx="6" />
      <rect className="arte-linha" x="140" y="98" width="58" height="26" rx="6" />
      <ellipse className="arte-onda" cx="138" cy="80" rx="34" ry="9" />
      <path className="arte-pino" d="M138 78c-14-17-20-25-20-35a20 20 0 1 1 40 0c0 10-6 18-20 35Zm0-28a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z" />
    </>,
    roteiro: [
      { alvo: ".arte-pino", de: { opacity: 0, transform: "translateY(-34px)" }, inicio: 120, duracao: 420 },
      { alvo: ".arte-onda", de: { opacity: 0, transform: "scale(0.2)" }, inicio: 400, duracao: 460 },
    ],
  },
  {
    titulo: "Responda e envie",
    texto: "São seis atividades, em ordem. Em um desvio, descreva e fotografe. No final, a gestão recebe o relatório para revisar.",
    arte: <>
      {[0, 1, 2, 3, 4, 5].map((etapa) => <rect key={etapa} className="arte-etapa arte-ouro" x={22 + etapa * 39} y="20" width="33" height="8" rx="4" />)}
      <rect className="arte-papel" x="22" y="42" width="232" height="46" rx="12" />
      <rect className="arte-texto" x="38" y="60" width="96" height="9" rx="4.5" />
      <g className="arte-resposta"><circle className="arte-ouro" cx="230" cy="65" r="12" /><path className="arte-visto" d="m224.5 65 4 4 7-8" /></g>
      <rect className="arte-papel" x="22" y="98" width="232" height="46" rx="12" />
      <rect className="arte-texto" x="38" y="116" width="70" height="9" rx="4.5" />
      <rect className="arte-linha arte-foto" x="214" y="107" width="28" height="28" rx="7" />
    </>,
    roteiro: [
      { alvo: ".arte-etapa", de: { opacity: 0.15, transform: "scaleX(0.3)" }, passo: 90, duracao: 300 },
      { alvo: ".arte-resposta", de: { opacity: 0, transform: "scale(0.3)" }, inicio: 320, duracao: 340 },
      { alvo: ".arte-foto", de: { opacity: 0, transform: "scale(0.6)" }, inicio: 520, duracao: 340 },
    ],
  },
];

const CENA_TEXTO: Quadro = { alvo: ".apresentacao-texto > *", de: { opacity: 0, transform: "translateX(14px)" }, passo: 60, duracao: 300 };
const chaveApresentacao = (pessoa: string) => `sabor-e-arte.apresentacao.${pessoa}`;

// Guarda só que a apresentação foi vista, por pessoa e neste aparelho.
export function apresentacaoVista(pessoa: string) {
  try { return localStorage.getItem(chaveApresentacao(pessoa)) !== null; } catch { return true; }
}

/** Apresentação curta do técnico. Pode ser pulada em qualquer quadro. */
export function Apresentacao({ pessoa, fechar }: { pessoa: string; fechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const cena = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(0);
  const quadro = APRESENTACAO[indice];
  const ultimo = indice === APRESENTACAO.length - 1;
  useLayoutEffect(() => {
    const no = dialogo.current;
    no?.showModal();
    return () => no?.close();
  }, []);
  useQuadros(cena, [...quadro.roteiro, CENA_TEXTO], indice);
  const concluir = () => {
    try { localStorage.setItem(chaveApresentacao(pessoa), "1"); } catch { /* Sem armazenamento, reaparece na próxima entrada. */ }
    fechar();
  };
  return <dialog ref={dialogo} className="apresentacao" aria-labelledby="apresentacao-titulo" onCancel={(event) => { event.preventDefault(); concluir(); }}>
    <div className="apresentacao-topo">
      <img src={logo} alt="Sabor e Arte" />
      <button type="button" onClick={concluir}>Pular</button>
    </div>
    <div className="apresentacao-cena" ref={cena}>
      <svg key={indice} viewBox="0 0 276 164" aria-hidden="true">{quadro.arte}</svg>
      <div className="apresentacao-texto" key={quadro.titulo} aria-live="polite">
        <h1 id="apresentacao-titulo">{quadro.titulo}</h1>
        <p>{quadro.texto}</p>
      </div>
    </div>
    <div className="apresentacao-acoes">
      <p><span className="sr-only">Quadro {indice + 1} de {APRESENTACAO.length}</span>
        {APRESENTACAO.map((item, posicao) => <i key={item.titulo} data-atual={posicao === indice} aria-hidden="true" />)}</p>
      {indice > 0 && <button type="button" className="secondary" onClick={() => setIndice(indice - 1)}>Voltar</button>}
      <button type="button" className="primary" onClick={() => ultimo ? concluir() : setIndice(indice + 1)}>{ultimo ? "Começar" : "Próximo"}</button>
    </div>
  </dialog>;
}
