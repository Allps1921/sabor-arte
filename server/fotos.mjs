import { createHash } from "node:crypto";

// Uma foto gravada é trocada por "foto:<sha256>" na leitura da operação. A imagem continua
// no registro da visita; a referência só existe entre o servidor e o navegador.
const prefixo = "data:image/jpeg;base64,";
const foto = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const referencia = (valor) => "foto:" + createHash("sha256").update(valor).digest("hex");

/** Mapa de referência para imagem, com todas as fotos do registro. */
export function fotosDe(valor, mapa = new Map()) {
  if (typeof valor === "string") {
    if (valor.startsWith(prefixo) && foto.test(valor)) mapa.set(referencia(valor), valor);
  } else if (valor && typeof valor === "object") {
    for (const item of Object.values(valor)) fotosDe(item, mapa);
  }
  return mapa;
}

/** Devolve as imagens ao registro recebido. Referência desconhecida fica como está e a validação recusa. */
export function restaurarFotos(valor, mapa) {
  if (typeof valor === "string") return mapa.get(valor) ?? valor;
  if (Array.isArray(valor)) return valor.map((item) => restaurarFotos(item, mapa));
  if (valor && typeof valor === "object") {
    return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, restaurarFotos(item, mapa)]));
  }
  return valor;
}

// A troca acontece no banco, para as imagens não passarem pela memória do servidor.
// O texto do JSON é cortado no início de cada foto; a aspa escapada indica texto livre.
export const fotoReferencia = `(
  SELECT string_agg(CASE
    WHEN n = 1 THEN trecho
    WHEN right(anterior, 1) <> '\\' AND imagem ~ '^[A-Za-z0-9+/=]+$'
      THEN '"foto:' || encode(sha256(convert_to('${prefixo}' || imagem, 'UTF8')), 'hex') || substr(trecho, length(imagem) + 1)
    ELSE '"${prefixo}' || trecho END, '' ORDER BY n)
  FROM (
    SELECT trecho, n, split_part(trecho, '"', 1) AS imagem, lag(right(trecho, 1)) OVER (ORDER BY n) AS anterior
    FROM string_to_table(data::text, '"${prefixo}') WITH ORDINALITY AS partes(trecho, n)
  ) AS cortes
)::json AS data`;
