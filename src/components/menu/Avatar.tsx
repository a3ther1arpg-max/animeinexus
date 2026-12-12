/** Foto do jogador; sem foto, a inicial do nick num círculo dourado. */
export function Avatar({
  src,
  nick,
  online,
  square = false,
  className = "",
}: {
  src?: string | undefined;
  nick: string;
  online?: boolean;
  /** Quadrado (moldura do perfil no menu) em vez de círculo. */
  square?: boolean;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex shrink-0 [container-type:size] ${className}`}>
      {src ? (
        <img src={src} alt="" referrerPolicy="no-referrer" className={`h-full w-full ${square ? "" : "rounded-full border-2 border-game-gold"} object-cover`} draggable={false} />
      ) : (
        <span className={`flex h-full w-full items-center justify-center ${square ? "" : "rounded-full border-2 border-game-gold"} bg-gradient-to-b from-[oklch(0.45_0.15_265)] to-[oklch(0.3_0.12_268)] font-game text-[55cqh] leading-none text-game-gold`}>
          {(nick.trim()[0] ?? "?").toUpperCase()}
        </span>
      )}
      {online !== undefined && (
        <span
          className={`absolute bottom-0 right-0 h-[30%] w-[30%] rounded-full border-2 border-[oklch(0.16_0.05_265)] ${online ? "bg-[oklch(0.72_0.19_145)]" : "bg-[oklch(0.5_0.02_260)]"}`}
        />
      )}
    </span>
  );
}
