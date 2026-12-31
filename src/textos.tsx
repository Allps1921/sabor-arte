// Documentos mostrados ao gestor e ao técnico. Descrevem o que o app faz hoje:
// ao mudar coleta, fornecedor ou prazo, atualize o texto e a data.
export const DOCUMENTOS = ["Política de privacidade", "Termos de uso", "Política de armazenamento local"] as const;

const VERSAO = "31/12/2026";

const TEXTOS: Record<(typeof DOCUMENTOS)[number], [string, string[]][]> = {
  "Política de privacidade": [
    ["Quem trata os dados", ["A Sabor e Arte é a responsável pelos dados tratados neste app, usado para organizar e comprovar as visitas técnicas às lojas parceiras. Pedidos sobre seus dados devem ser feitos à gestão da Sabor e Arte."]],
    ["Dados do técnico", [
      "Cadastro: nome e e-mail. A senha é guardada de forma cifrada pelo serviço de autenticação e a gestão não a vê.",
      "Atendimento: agenda, horário de check-in e de envio, respostas, observações, ocorrências e fotos.",
      "Localização: o aparelho informa latitude, longitude e margem de erro quando você anexa uma foto, e esses dados ficam gravados na própria foto. No check-in, o app compara a posição com o CEP da loja e guarda apenas a distância aproximada e, se você estiver longe ou sem localização, o motivo informado. Ele também consulta a posição ao abrir a etapa de foto, para liberar a câmera, e não acompanha sua localização em segundo plano.",
      "Segurança: registros de acesso e de ações. O endereço de rede é guardado apenas em formato codificado.",
    ]],
    ["Dados de terceiros", ["Nome e cargo do responsável pela loja e o relato dele. Não fotografe pessoas, documentos ou informações que não sejam necessários para comprovar o atendimento."]],
    ["Para que usamos", ["Executar o trabalho contratado, comprovar as visitas, conferir se a foto foi feita perto da loja, tratar ocorrências, proteger o acesso e cumprir obrigações legais. As bases são a execução do contrato, o cumprimento de obrigação legal e o legítimo interesse, conforme a Lei nº 13.709/2018 (LGPD)."]],
    ["Quem tem acesso", [
      "A gestão vê os dados das visitas. Cada técnico vê apenas as próprias.",
      "Fornecedores que operam o app: Supabase (banco de dados e acesso, em São Paulo) e Cloudflare (hospedagem, com servidores também fora do Brasil). Para localizar uma loja, o CEP dela é consultado no serviço AwesomeAPI; a sua localização não é enviada a ele.",
      "Os dados não são vendidos nem usados para publicidade.",
    ]],
    ["Por quanto tempo", ["Os registros ficam guardados enquanto forem necessários para o histórico das visitas e para as obrigações legais. Não há exclusão automática. A desativação do cadastro encerra o acesso e preserva o histórico."]],
    ["Seus direitos", ["Você pode pedir confirmação, acesso, correção, informação sobre compartilhamento e, quando a lei permitir, anonimização, bloqueio, eliminação ou oposição. Também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD)."]],
    ["Se a localização for negada", ["A câmera do app não é liberada e as atividades que exigem foto não podem ser concluídas. Você pode mudar a permissão nas configurações do navegador e avisar a gestão."]],
  ],
  "Termos de uso": [
    ["Uso do app", ["O app é destinado a pessoas convidadas pela Sabor e Arte, para planejar, executar e revisar visitas técnicas."]],
    ["Sua conta", ["O acesso é pessoal. Não compartilhe a senha nem o link de criação de senha. Avise a gestão se perder o aparelho ou suspeitar de uso indevido."]],
    ["Registros", [
      "Informe apenas fatos observados. Faça o check-in na loja e tire as fotos no local do atendimento.",
      "Não altere localização, horário ou imagens. Os registros são usados para comprovar o serviço.",
      "Uma visita enviada não é editada diretamente: correções são registradas como adendo autorizado pela gestão.",
    ]],
    ["Disponibilidade", ["O app precisa de internet. Uma informação só está registrada depois da confirmação na tela. Falhas devem ser comunicadas à gestão."]],
    ["Encerramento", ["A gestão pode desativar o acesso quando terminar o vínculo ou houver uso indevido. O histórico é preservado."]],
    ["Mudanças", ["Estes termos podem ser atualizados. A data abaixo indica a versão em vigor."]],
  ],
  "Política de armazenamento local": [
    ["O que fica no aparelho", [
      "Um cookie de sessão, necessário para manter o acesso. Vale por até 8 horas e expira após 30 minutos sem uso.",
      "A aparência escolhida (claro, escuro ou do sistema) e a marcação de que a apresentação inicial já foi vista.",
      "Os arquivos da própria interface, para o app abrir mais rápido.",
      "Uma marca de que o pedido de permissões já foi exibido neste aparelho.",
      "Se a gestão autorizar os avisos do navegador, essa permissão fica registrada no aparelho.",
    ]],
    ["O que não usamos", ["Não há cookies de publicidade nem de rastreamento. Visitas, respostas e fotos não são guardadas no armazenamento permanente do navegador."]],
  ],
};

export function Documento({ nome }: { nome: string }) {
  const secoes = TEXTOS[nome as keyof typeof TEXTOS];
  if (!secoes) return null;
  return <section className="manager-settings documento">
    {secoes.map(([titulo, itens]) => <div key={titulo}>
      <h3>{titulo}</h3>
      {itens.map((item) => <p key={item}>{item}</p>)}
    </div>)}
    <p><small>Versão de {VERSAO}.</small></p>
  </section>;
}
