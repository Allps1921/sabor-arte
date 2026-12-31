// Formatação de CNPJ/CEP e localização das fotos de evidência.
// O local viaja dentro do próprio JPEG (segmento de comentário), então acompanha a
// foto em rascunho, envio, adendo e remoção sem campos extras no relatório.
import { useCallback, useEffect, useState } from "react";

/** Aceita o CNPJ numérico e o alfanumérico (12 posições livres + 2 dígitos). */
export function formatCnpj(value: string) {
  const raw = value.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const chars = (raw.slice(0, 12) + raw.slice(12).replace(/\D/g, "")).slice(0, 14);
  return chars.replace(/^(.{2})(.)/, "$1.$2").replace(/^(.{6})(.)/, "$1.$2")
    .replace(/^(.{10})(.)/, "$1/$2").replace(/^(.{15})(.)/, "$1-$2");
}

export const formatCep = (value: string) => value.replace(/\D/g, "").slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");

export type Place = { lat: number; lng: number; accuracy: number };

export function stampPlace(photo: string, place: Place) {
  const comma = photo.indexOf(",") + 1;
  const bytes = atob(photo.slice(comma));
  const text = `sa-geo:${place.lat.toFixed(6)},${place.lng.toFixed(6)},${Math.round(place.accuracy)}`;
  const size = text.length + 2;
  // FF D8 (início) + FF FE (comentário) + tamanho em dois bytes.
  const segment = "\xff\xfe" + String.fromCharCode(size >> 8, size & 255) + text;
  return photo.slice(0, comma) + btoa(bytes.slice(0, 2) + segment + bytes.slice(2));
}

export function readPlace(photo: string): Place | null {
  try {
    const head = atob(photo.slice(photo.indexOf(",") + 1).slice(0, 160));
    const found = head.match(/sa-geo:(-?\d+\.\d+),(-?\d+\.\d+),(\d+)/);
    return found ? { lat: Number(found[1]), lng: Number(found[2]), accuracy: Number(found[3]) } : null;
  } catch {
    return null;
  }
}

function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

// O CEP aponta para o trecho da rua, não para a porta: a tolerância é folgada.
const NEAR_METERS = 500;

export type CheckinPlace = { status: "perto" | "longe" | "imprecisa" | "sem-localizacao" | "sem-ponto"; meters?: number; reason?: string };

/** Compara a posição do aparelho com o ponto do CEP. Não guarda latitude nem longitude. */
export function proximity(place: Place | null, geo = ""): CheckinPlace {
  const [lat, lng] = geo.split(",").map((part) => Number(part.trim() || NaN));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { status: "sem-ponto" };
  if (!place) return { status: "sem-localizacao" };
  if (place.accuracy > NEAR_METERS) return { status: "imprecisa" };
  const distance = meters(place, { lat, lng });
  return { status: distance - place.accuracy > NEAR_METERS ? "longe" : "perto", meters: Math.round(distance) };
}

/** `geo` é o ponto aproximado do CEP do cliente, no formato "lat, lng". */
export function describePlace(photo: string, geo = "") {
  const place = readPlace(photo);
  if (!place) return { text: "Foto sem localização registrada", far: true };
  // Posição por rede ou "aproximada" pode errar por quilômetros: não serve para dizer "perto".
  if (place.accuracy > NEAR_METERS) {
    return { text: `Localização imprecisa (margem de ${(place.accuracy / 1000).toFixed(1).replace(".", ",")} km)`, far: true };
  }
  const [lat, lng] = geo.split(",").map((part) => Number(part.trim() || NaN));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { text: `Local registrado: ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`, far: false };
  }
  const distance = meters(place, { lat, lng });
  const far = distance - place.accuracy > NEAR_METERS;
  const shown = distance < 1000 ? `${Math.round(distance / 10) * 10} m` : `${(distance / 1000).toFixed(1).replace(".", ",")} km`;
  return { text: `${far ? "Distante" : "Perto"} da loja: cerca de ${shown} do CEP`, far };
}

const read = (highAccuracy: boolean) => new Promise<GeolocationPosition>((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error("sem suporte"));
  navigator.geolocation.getCurrentPosition(resolve, reject,
    { enableHighAccuracy: highAccuracy, timeout: 10_000, maximumAge: 60_000 });
});

/** Dentro da loja o GPS pode não fixar: tenta a posição por rede antes de desistir. */
export async function currentPosition(): Promise<Place | null> {
  try {
    const { coords } = await read(true).catch((error) => {
      if (error?.code === 1) throw error;
      return read(false);
    });
    return { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
  } catch {
    return null;
  }
}

/** A câmera só é liberada depois que o aparelho entrega uma posição. */
export function useLocationGate(active: boolean) {
  const [status, setStatus] = useState<"checking" | "granted" | "blocked">("checking");
  const check = useCallback(async () => {
    setStatus("checking");
    setStatus(await currentPosition() ? "granted" : "blocked");
  }, []);
  useEffect(() => { if (active) void check(); }, [active, check]);
  return { status, ready: status === "granted", check, block: () => setStatus("blocked") };
}
