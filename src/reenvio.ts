type Registro = { id: number; status: string; tech: string };
type Versao<V> = { data: V; revision: number };

// O que o próprio técnico grava. Se isto mudou no servidor, outro aparelho avançou a visita.
const EXECUCAO = ["checkedIn", "draft", "report", "modules", "addenda", "correction", "need", "occurrence"];

/**
 * Refaz a alteração do técnico sobre a versão atual quando só a gestão mexeu no registro
 * (orientação, horário, nome do técnico, pausa). As respostas não são descartadas.
 */
export function refazer<V extends Registro>(alteracoes: Versao<V>[], base: Versao<V>[], atual: Versao<V>[], tecnico: string):
  { situacao: "conflito" | "ausente" | "pausada" | "igual" } | { situacao: "pronta"; visits: Versao<V>[] } {
  const campo = (valor: V, chave: string) => (valor as Record<string, unknown>)[chave];
  let mudou = false;
  let pausada = false;
  const visits: Versao<V>[] = [];
  for (const { data, revision } of alteracoes) {
    const agora = atual.find((item) => item.data.id === data.id);
    if (!revision) {
      if (agora) return { situacao: "conflito" };
      visits.push({ data: { ...data, tech: tecnico }, revision });
      continue;
    }
    const antes = base.find((item) => item.data.id === data.id);
    if (!agora || !antes) return { situacao: "ausente" };
    if (EXECUCAO.some((chave) => JSON.stringify(campo(antes.data, chave)) !== JSON.stringify(campo(agora.data, chave)))) return { situacao: "conflito" };
    if (agora.revision !== antes.revision) mudou = true;
    if (agora.data.status === "waiting") pausada = true;
    const novo: Record<string, unknown> = { ...agora.data };
    for (const chave of new Set([...Object.keys(data), ...Object.keys(antes.data)])) {
      if (JSON.stringify(campo(data, chave)) !== JSON.stringify(campo(antes.data, chave))) novo[chave] = campo(data, chave);
    }
    visits.push({ data: novo as V, revision: agora.revision });
  }
  return pausada ? { situacao: "pausada" } : mudou ? { situacao: "pronta", visits } : { situacao: "igual" };
}
