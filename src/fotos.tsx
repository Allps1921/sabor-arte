// A operação traz só a referência de cada foto ("foto:<sha256>"). As imagens de uma visita
// são buscadas quando a tela precisa delas e ficam em memória até o fim da sessão.
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { describePlace } from "./local";
import { request } from "./operacao";

const REFERENCIA = /^foto:[0-9a-f]{64}$/;
const IMAGEM = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const ehReferencia = (valor: unknown): valor is string => typeof valor === "string" && REFERENCIA.test(valor);

function textos(valor: unknown, aceita: (texto: string) => boolean, lista = new Set<string>()) {
  if (typeof valor === "string") { if (aceita(valor)) lista.add(valor); }
  else if (valor && typeof valor === "object") for (const item of Object.values(valor)) textos(item, aceita, lista);
  return lista;
}

export function criarFotos() {
  const imagens = new Map<string, string>();
  const buscas = new Map<number, Promise<void>>();
  const ouvintes = new Set<() => void>();
  const fila: (() => void)[] = [];
  let ativas = 0;
  // Poucas visitas por vez: cada resposta traz todas as fotos da visita.
  async function vaga() {
    if (ativas >= 3) await new Promise<void>((liberar) => fila.push(liberar));
    else ativas++;
  }
  function liberar() {
    const proxima = fila.shift();
    if (proxima) proxima(); else ativas--;
  }
  function carregar(visita: number): Promise<void> {
    const atual = buscas.get(visita);
    if (atual) return atual;
    const busca = (async () => {
      await vaga();
      try {
        const { fotos } = await request<{ fotos: Record<string, string> }>("fotos/" + visita);
        for (const [referencia, imagem] of Object.entries(fotos)) imagens.set(referencia, imagem);
        ouvintes.forEach((avisar) => avisar());
      } finally {
        liberar();
        buscas.delete(visita);
      }
    })();
    buscas.set(visita, busca);
    return busca;
  }
  return {
    ler: (foto: string) => ehReferencia(foto) ? imagens.get(foto) : foto,
    ouvir: (avisar: () => void) => { ouvintes.add(avisar); return () => { ouvintes.delete(avisar); }; },
    carregar,
    /** Garante todas as imagens dos registros, para a impressão. Rejeita se alguma faltar. */
    async garantir(registros: { id: number }[]) {
      const faltam = registros.filter((registro) => [...textos(registro, (texto) => REFERENCIA.test(texto))].some((foto) => !imagens.has(foto)));
      await Promise.all(faltam.map(({ id }) => carregar(id)));
    },
    /** Troca por referência as fotos que o servidor já guarda, para não reenviar a visita inteira. */
    async aliviar<T>(novo: T, gravado: unknown): Promise<T> {
      const conhecidas = textos(gravado, (texto) => REFERENCIA.test(texto));
      if (!conhecidas.size || !crypto.subtle) return novo;
      const trocas = new Map<string, string>();
      for (const imagem of textos(novo, (texto) => IMAGEM.test(texto))) {
        const resumo = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(imagem)));
        const referencia = "foto:" + Array.from(resumo, (byte) => byte.toString(16).padStart(2, "0")).join("");
        if (!conhecidas.has(referencia)) continue;
        trocas.set(imagem, referencia);
        imagens.set(referencia, imagem);
      }
      const trocar = (valor: unknown): unknown => typeof valor === "string" ? trocas.get(valor) ?? valor
        : Array.isArray(valor) ? valor.map(trocar)
          : valor && typeof valor === "object" ? Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, trocar(item)])) : valor;
      return trocas.size ? trocar(novo) as T : novo;
    },
  };
}

export const FotosContext = createContext(criarFotos());

/** Foto de evidência com o local registrado. Busca a imagem quando chega perto da área visível. */
export function Foto({ visita, foto, alt, geo }: { visita: number; foto: string; alt: string; geo?: string }) {
  const fotos = useContext(FotosContext);
  const imagem = useSyncExternalStore(fotos.ouvir, () => fotos.ler(foto));
  const espera = useRef<HTMLDivElement>(null);
  const [falhou, setFalhou] = useState(false);
  const buscar = () => {
    setFalhou(false);
    fotos.carregar(visita).then(() => { if (!fotos.ler(foto)) setFalhou(true); }, () => setFalhou(true));
  };
  useEffect(() => {
    if (imagem || !espera.current) return;
    const observador = new IntersectionObserver((entradas) => {
      if (!entradas.some((entrada) => entrada.isIntersecting)) return;
      observador.disconnect();
      buscar();
    }, { rootMargin: "400px" });
    observador.observe(espera.current);
    return () => observador.disconnect();
  }, [foto, visita, !imagem]);
  if (!imagem) return <div className="photo-loading" ref={espera} role="status">
    {falhou ? <>Foto não carregada. <button type="button" className="secondary" onClick={buscar}>Tentar novamente</button></> : "Carregando foto…"}
  </div>;
  const { text, far } = describePlace(imagem, geo);
  return <><img className="field-evidence" src={imagem} alt={alt} /><small className="photo-place" data-far={far}>{text}</small></>;
}
