/**
 * Imagens do jogo já baixadas e decodificadas, guardadas durante toda a visita.
 *
 * Cada partida cria um Phaser.Game novo; sem isto ele baixaria e decodificaria de novo todas as
 * folhas de todos os lutadores (a tela azul antes do mapa). Com o cache, a cena só registra as
 * imagens prontas como texturas. O menu aquece o cache em segundo plano (warmImages), então até
 * a primeira partida já começa com quase tudo pronto.
 */

export type AssetEntry =
  | { kind: "image"; key: string; url: string }
  | { kind: "sheet"; key: string; url: string; frameWidth: number; frameHeight: number };

type Img = HTMLImageElement;

const ready = new Map<string, Img>();
const pending = new Map<string, Promise<Img | undefined>>();

/** A imagem já decodificada desta URL, se houver. */
export function cachedImage(url: string): Img | undefined {
  return ready.get(url);
}

/** Guarda uma imagem que o próprio Phaser acabou de carregar, para as próximas partidas. */
export function rememberImage(url: string, img: unknown): void {
  if (!url || ready.has(url)) return;
  if (typeof HTMLImageElement !== "undefined" && img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0) {
    ready.set(url, img);
  }
}

/**
 * Baixa e decodifica uma imagem. Usa fetch + blob (como o carregador do Phaser), então a imagem
 * pode ir para o WebGL sem problema de CORS. A URL do blob não é revogada: a imagem continua
 * válida para as próximas partidas.
 */
function loadImage(url: string): Promise<Img | undefined> {
  const hit = ready.get(url);
  if (hit) return Promise.resolve(hit);
  const inFlight = pending.get(url);
  if (inFlight) return inFlight;
  const p = fetch(url)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
    .then(async (blob) => {
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      await img.decode();
      ready.set(url, img);
      return img;
    })
    .catch(() => undefined)
    .finally(() => pending.delete(url));
  pending.set(url, p);
  return p;
}

/** URLs únicas e válidas, na ordem em que aparecem. */
export function uniqueUrls(entries: readonly { url: string }[]): string[] {
  return [...new Set(entries.map((e) => e.url).filter((u) => u.length > 0))];
}

/** Aquece o cache aos poucos (poucas imagens ao mesmo tempo, para não travar o menu). */
export async function warmImages(urls: readonly string[], concurrency = 4): Promise<void> {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  const queue = urls.filter((u) => !ready.has(u));
  const worker = async () => {
    for (let u = queue.shift(); u !== undefined; u = queue.shift()) await loadImage(u);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
}
