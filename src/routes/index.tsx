import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, Globe, Monitor, Smartphone, Swords, Users, Zap } from "lucide-react";
import { ANDROID_DOWNLOAD, RELEASES_URL, WINDOWS_DOWNLOAD } from "@/lib/downloads";
import { OAUTH_RETURN_KEY, oauthForward } from "@/lib/oauthReturn";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Anime Nexus — Goku, Naruto, Luffy, Frieren, Jotaro, Itadori, Sung Jinwoo, Tanjiro e Ichigo" },
      { name: "description", content: "Luta de plataforma 2D com Goku, Naruto, Luffy, Frieren, Jotaro, Itadori, Sung Jinwoo, Tanjiro e Ichigo. Jogue no navegador ou baixe para PC e Android." },
      { property: "og:title", content: "Anime Nexus — luta de anime 2D online" },
      { property: "og:description", content: "Treino solo, 1v1 e batalha de 4 online. Jogue no navegador ou baixe para Windows e Android." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/menu/menu.webp" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  { Icon: Swords, title: "7 OU MAIS LUTADORES", text: "Cada um com golpes, poder especial e duas transformações em sequência." },
  { Icon: Users, title: "ONLINE COM AMIGOS", text: "1v1, batalha de 4, salas personalizadas e party com quem você adicionar." },
  { Icon: Zap, title: "TRANSFORMAÇÕES", text: "Encha a energia, aguente a pressão e suba de forma no meio da luta." },
];

const topBtn =
  "inline-flex items-center gap-2 rounded-lg border-[3px] border-game-gold px-4 py-1.5 font-game text-lg tracking-wide transition hover:-translate-y-0.5 hover:brightness-115 active:translate-y-0.5 sm:text-xl";

function DownloadCard({
  Icon,
  title,
  note,
  href,
  action,
  internal = false,
}: {
  Icon: typeof Monitor;
  title: string;
  note: string;
  href: string;
  action: string;
  internal?: boolean;
}) {
  const cls = "game-btn-sm mt-auto inline-flex w-full items-center justify-center gap-2 py-2 text-lg";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border-[3px] border-game-gold/70 bg-[oklch(0.17_0.05_265/0.88)] p-5 text-left shadow-[0_0_24px_oklch(0.88_0.17_90/0.15)] backdrop-blur">
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red text-game-gold">
          <Icon className="size-7" />
        </span>
        <h3 className="font-game text-2xl tracking-wide text-game-gold">{title}</h3>
      </div>
      <p className="text-sm leading-relaxed text-white/80">{note}</p>
      {internal ? (
        <Link to="/jogar" className={cls}>
          {action}
        </Link>
      ) : (
        <a href={href} className={cls} rel="noopener">
          <Download className="size-5" />
          {action}
        </a>
      )}
    </div>
  );
}

/** Página inicial: apresentação + downloads. O jogo fica em /jogar (os apps abrem direto lá). */
function Landing() {
  // Volta do login com Google: segue para o jogo levando o que o login mandou.
  useEffect(() => {
    let marked = false;
    try {
      marked = sessionStorage.getItem(OAUTH_RETURN_KEY) === "1";
      sessionStorage.removeItem(OAUTH_RETURN_KEY);
    } catch {
      /* sem sessionStorage: só pelos parâmetros */
    }
    const to = oauthForward(window.location.search, window.location.hash, marked);
    if (to) window.location.replace(to);
  }, []);
  return (
    // Rolagem própria: no celular o body fica travado para o jogo (styles.css).
    <div className="fixed inset-0 touch-pan-y overflow-y-auto overflow-x-hidden bg-[#0b0d1f] text-white">
      <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-[#0b0d1f]/90 to-transparent px-[max(1rem,env(safe-area-inset-left))] pb-6 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <a href="#topo" className="font-game text-2xl tracking-wide text-game-gold drop-shadow-[0_2px_0_oklch(0.3_0.1_30)] sm:text-3xl">
          ANIME NEXUS
        </a>
        <nav className="flex gap-2 sm:gap-3">
          <Link to="/jogar" className={`${topBtn} bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red text-game-gold`}>
            JOGAR
          </Link>
          <a href="#downloads" className={`${topBtn} bg-[oklch(0.2_0.05_265/0.9)] text-white`}>
            DOWNLOADS
          </a>
        </nav>
      </header>

      <section id="topo" className="relative flex min-h-[100svh] items-end justify-center overflow-hidden">
        <img src="/menu/menu.webp" alt="Naruto, Luffy e Goku no Anime Nexus" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d1f] via-[#0b0d1f]/30 to-transparent" />
        <div className="relative flex max-w-3xl flex-col items-center gap-5 px-6 pb-[max(3rem,env(safe-area-inset-bottom))] text-center">
          <p className="font-game text-xl tracking-[0.2em] text-game-gold/90 sm:text-2xl">LUTA DE PLATAFORMA 2D</p>
          <h1 className="font-game text-5xl leading-none tracking-wide text-white drop-shadow-[0_4px_0_oklch(0.3_0.1_30)] sm:text-7xl">
            UM NEXUS DE BATALHAS
          </h1>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/jogar" className="game-btn min-w-0 px-10">
              JOGAR AGORA
            </Link>
            <a href="#downloads" className="game-btn min-w-0 bg-none bg-[oklch(0.2_0.05_265/0.9)] px-8 text-white">
              BAIXAR
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-4 px-6 py-14 sm:grid-cols-3">
        {FEATURES.map(({ Icon, title, text }) => (
          <div key={title} className="flex flex-col items-center gap-2 text-center">
            <Icon className="size-10 text-game-gold" />
            <h2 className="font-game text-2xl tracking-wide text-game-gold">{title}</h2>
            <p className="text-sm text-white/75">{text}</p>
          </div>
        ))}
      </section>

      <section id="downloads" className="relative scroll-mt-20 overflow-hidden py-14">
        <img src="/menu/jogar.webp" alt="" className="absolute inset-0 h-full w-full object-cover opacity-25 blur-sm" />
        <div className="relative mx-auto flex max-w-5xl flex-col gap-8 px-6">
          <div className="text-center">
            <h2 className="font-game text-5xl tracking-wide text-game-gold drop-shadow-[0_3px_0_oklch(0.3_0.1_30)]">DOWNLOADS</h2>
            <p className="mt-2 text-white/80">Os apps se atualizam sozinhos: novidades do jogo chegam sem baixar de novo.</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            <DownloadCard
              Icon={Monitor}
              title="WINDOWS"
              note="Instalador para Windows 10 e 11 (64 bits), com tela cheia e escolha de resolução. Se o Windows avisar que o app é desconhecido, clique em “Mais informações” e “Executar assim mesmo”."
              href={WINDOWS_DOWNLOAD}
              action="BAIXAR PARA PC"
            />
            <DownloadCard
              Icon={Smartphone}
              title="ANDROID"
              note="APK para Android 8 ou mais novo. Ao abrir o arquivo, permita a instalação de apps desta origem quando o celular pedir."
              href={ANDROID_DOWNLOAD}
              action="BAIXAR APK"
            />
            <DownloadCard
              Icon={Globe}
              title="NAVEGADOR"
              note="Sem instalar nada: funciona no PC e no celular (deitado). No celular, “Adicionar à tela inicial” abre em tela cheia."
              href="/jogar"
              action="JOGAR NO NAVEGADOR"
              internal
            />
          </div>
          <p className="text-center text-sm text-white/60">
            Versões anteriores e notas de cada versão:{" "}
            <a href={RELEASES_URL} className="text-game-gold underline" rel="noopener">
              página de versões
            </a>
            .
          </p>
        </div>
      </section>

      <footer className="px-6 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-center text-xs text-white/50">
        Anime Nexus é um projeto de fãs, sem fins lucrativos.
      </footer>
    </div>
  );
}
