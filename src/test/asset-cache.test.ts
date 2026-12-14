import { describe, expect, it } from "vitest";
import { cachedImage, rememberImage, uniqueUrls } from "@/game/assetCache";

describe("cache de imagens do jogo", () => {
  it("lista cada URL uma vez e ignora as vazias", () => {
    expect(uniqueUrls([{ url: "/a.webp" }, { url: "" }, { url: "/b.webp" }, { url: "/a.webp" }])).toEqual(["/a.webp", "/b.webp"]);
  });

  it("guarda só imagens já carregadas", () => {
    const loaded = new Image();
    Object.defineProperty(loaded, "complete", { value: true });
    Object.defineProperty(loaded, "naturalWidth", { value: 64 });
    rememberImage("/ok.webp", loaded);
    expect(cachedImage("/ok.webp")).toBe(loaded);

    const broken = new Image();
    Object.defineProperty(broken, "complete", { value: true });
    Object.defineProperty(broken, "naturalWidth", { value: 0 });
    rememberImage("/quebrada.webp", broken);
    expect(cachedImage("/quebrada.webp")).toBeUndefined();

    rememberImage("/canvas.webp", { width: 10 });
    expect(cachedImage("/canvas.webp")).toBeUndefined();
  });

  it("não troca uma imagem já guardada", () => {
    const first = new Image();
    Object.defineProperty(first, "complete", { value: true });
    Object.defineProperty(first, "naturalWidth", { value: 8 });
    const second = new Image();
    Object.defineProperty(second, "complete", { value: true });
    Object.defineProperty(second, "naturalWidth", { value: 8 });
    rememberImage("/x.webp", first);
    rememberImage("/x.webp", second);
    expect(cachedImage("/x.webp")).toBe(first);
  });
});
