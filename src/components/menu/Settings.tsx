import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Stage } from "@/components/game/CharacterPicker";
import { NAMES } from "@/game/selection";
import { MODE_NAMES, NICK_MAX, cleanNick, statsOf } from "@/game/profile";
import {
  DEFAULT_KEYS,
  KEY_ACTIONS,
  bindKey,
  keyLabel,
  loadAudio,
  loadKeys,
  saveAudio,
  saveKeys,
  type AudioSettings,
  type KeyAction,
  type KeyBindings,
} from "@/game/settings";
import { shrinkAvatar, signInWithGoogle, signOut, updateProfile, useAccount } from "./account";
import { Avatar } from "./Avatar";
import { MENU_ART } from "./MainMenu";
import { TouchEditor } from "./TouchEditor";
import {
  RESOLUTIONS,
  WINDOW_MODES,
  applyDisplay,
  loadDisplay,
  resolutionLabel,
  resolutionSupported,
  saveDisplay,
  type DisplaySettings,
} from "@/game/display";

export type SettingsTab = "controls" | "display" | "touch" | "audio" | "account" | "history";

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "controls", label: "CONTROLES" },
  { id: "display", label: "TELA" },
  { id: "touch", label: "HUD CELULAR" },
  { id: "audio", label: "ÁUDIO" },
  { id: "account", label: "CONTA E USUÁRIO" },
  { id: "history", label: "HISTÓRICO" },
];

const smallBtn =
  "cursor-pointer rounded-[0.4cqw] border-[0.15cqw] border-game-gold bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red px-[1cqw] py-[0.6cqh] font-game text-[1.3cqw] tracking-wide text-game-gold transition hover:brightness-115 disabled:cursor-not-allowed disabled:opacity-50";
const label = "font-game text-[1.4cqw] tracking-wide text-background";

export function Settings({ onBack, initialTab = "controls" }: { onBack: () => void; initialTab?: SettingsTab }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  return (
    <Stage bg={MENU_ART} look="blur-sm brightness-[0.35]">
      <div className="absolute inset-0 overflow-hidden [container-type:size]">
        <div className="absolute inset-[5%] flex gap-[1.6cqw]">
          <nav className="flex w-[22%] flex-col gap-[1.4cqh]">
            <h2 className="mb-[1cqh] font-game text-[3.2cqw] tracking-wide text-game-gold drop-shadow-[0_0.3cqh_0_oklch(0.3_0.1_30)]">
              CONFIGURAÇÕES
            </h2>
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`-skew-x-12 cursor-pointer border-[0.2cqw] px-[1.2cqw] py-[1.2cqh] text-left font-game text-[1.6cqw] tracking-wide transition hover:translate-x-[0.5cqw] ${
                  tab === t.id
                    ? "border-game-gold bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red text-game-gold"
                    : "border-game-gold/40 bg-[oklch(0.2_0.05_265/0.85)] text-background/85"
                }`}
              >
                <span className="inline-block skew-x-12">{t.label}</span>
              </button>
            ))}
            <button className="game-btn-sm mt-auto self-start" onClick={onBack}>
              ← Menu
            </button>
          </nav>
          <section className="min-w-0 flex-1 overflow-y-auto rounded-[0.8cqw] border-[0.22cqw] border-game-gold bg-[oklch(0.15_0.05_265/0.9)] p-[2cqw]">
            {tab === "controls" && <Controls />}
            {tab === "display" && <Display />}
            {tab === "touch" && <TouchHud />}
            {tab === "audio" && <Audio />}
            {tab === "account" && <Account />}
            {tab === "history" && <History />}
          </section>
        </div>
      </div>
    </Stage>
  );
}

function Controls() {
  const [keys, setKeys] = useState<KeyBindings>(() => loadKeys());
  /** Espaço esperando uma tecla: [ação, posição]. */
  const [wait, setWait] = useState<[KeyAction, number] | null>(null);
  const change = (k: KeyBindings) => {
    setKeys(k);
    saveKeys(k);
  };
  useEffect(() => {
    if (!wait) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setWait(null);
      change(bindKey(keys, wait[0], wait[1], e.key === "Backspace" || e.key === "Delete" ? null : e.keyCode));
      setWait(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [wait, keys]);
  return (
    <div className="flex flex-col gap-[1.2cqh]">
      <div className="flex items-center justify-between">
        <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">TECLAS (PC)</h3>
        <button className={smallBtn} onClick={() => change({ ...DEFAULT_KEYS })}>
          RESTAURAR PADRÃO
        </button>
      </div>
      <p className="font-game text-[1.15cqw] text-background/70">
        Clique numa tecla e aperte a nova. Esc cancela, Backspace limpa. Soco: clique esquerdo do mouse.
      </p>
      <div className="grid grid-cols-2 gap-x-[2cqw] gap-y-[0.8cqh]">
        {KEY_ACTIONS.map(({ action, label: name }) => (
          <div key={action} className="flex items-center justify-between rounded-[0.4cqw] bg-[oklch(0.21_0.05_265)] px-[0.8cqw] py-[0.6cqh]">
            <span className={label}>{name}</span>
            <span className="flex gap-[0.4cqw]">
              {[0, 1].map((slot) => {
                const code = keys[action][slot];
                const waiting = wait?.[0] === action && wait[1] === slot;
                return (
                  <button
                    key={slot}
                    aria-label={`${name}: tecla ${slot + 1}`}
                    onClick={() => setWait(waiting ? null : [action, slot])}
                    className={`min-w-[5.4cqw] cursor-pointer rounded-[0.35cqw] border-[0.15cqw] px-[0.5cqw] py-[0.3cqh] font-game text-[1.3cqw] tracking-wide ${
                      waiting
                        ? "animate-pulse border-game-gold bg-game-gold text-foreground"
                        : "border-game-gold/50 bg-[oklch(0.28_0.06_265)] text-background hover:border-game-gold"
                    }`}
                  >
                    {waiting ? "…" : code !== undefined ? keyLabel(code) : "—"}
                  </button>
                );
              })}
            </span>
          </div>
        ))}
      </div>
      <p className="font-game text-[1.1cqw] text-background/55">A seta ↑ sempre pula, a menos que você a use em outra ação. Vale a partir da próxima luta.</p>
    </div>
  );
}

function Slider({ name, value, onChange, disabled }: { name: string; value: number; onChange: (v: number) => void; disabled: boolean }) {
  return (
    <label className={`flex items-center gap-[1.4cqw] ${disabled ? "opacity-50" : ""}`}>
      <span className={`${label} w-[12cqw]`}>{name}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-[1cqh] flex-1 cursor-pointer accent-[var(--game-gold)]"
      />
      <span className="w-[4cqw] text-right font-game text-[1.4cqw] text-game-gold">{value}</span>
    </label>
  );
}

function Display() {
  const [d, setD] = useState<DisplaySettings>(() => loadDisplay());
  const [canRes, setCanRes] = useState(false);
  useEffect(() => setCanRes(resolutionSupported()), []);
  const change = (next: DisplaySettings) => {
    setD(next);
    saveDisplay(next);
    applyDisplay(next);
  };
  return (
    <div className="flex flex-col gap-[3cqh]">
      <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">TELA</h3>
      <div className="flex flex-col gap-[1.4cqh]">
        <span className={label}>MODO</span>
        <div className="flex flex-wrap gap-[1cqw]">
          {WINDOW_MODES.map((m) => (
            <button
              key={m.id}
              title={m.hint}
              aria-pressed={d.mode === m.id}
              onClick={() => change({ ...d, mode: m.id })}
              className={`${smallBtn} ${d.mode === m.id ? "" : "opacity-60 grayscale-[0.4]"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="text-[1.15cqw] text-background/70">{WINDOW_MODES.find((m) => m.id === d.mode)?.hint}</p>
      </div>
      <label className="flex flex-col gap-[1.4cqh]">
        <span className={label}>RESOLUÇÃO</span>
        <select
          value={d.resolution}
          disabled={!canRes || d.mode !== "windowed"}
          onChange={(e) => change({ ...d, resolution: e.target.value })}
          className="w-[40%] cursor-pointer rounded-[0.4cqw] border-[0.15cqw] border-game-gold bg-[oklch(0.2_0.05_265)] px-[1cqw] py-[0.8cqh] font-game text-[1.4cqw] text-background disabled:cursor-not-allowed disabled:opacity-50"
        >
          {RESOLUTIONS.map((r) => (
            <option key={r} value={r}>
              {resolutionLabel(r)}
            </option>
          ))}
        </select>
        <p className="text-[1.15cqw] text-background/70">
          {!canRes
            ? "No navegador o jogo acompanha o tamanho da janela; a resolução muda no app para PC."
            : d.mode === "windowed"
              ? "Tamanho da janela no modo Janela."
              : "Em tela cheia e janela cheia o jogo usa o monitor inteiro."}
        </p>
      </label>
    </div>
  );
}

function TouchHud() {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col gap-[3cqh]">
      <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">HUD CELULAR</h3>
      <p className="text-[1.3cqw] text-background/85">
        Arraste os botões de toque para onde preferir e mude o tamanho de cada um. Fica salvo neste aparelho.
      </p>
      <button className={`${smallBtn} self-start`} onClick={() => setEditing(true)}>
        EDITAR HUD
      </button>
      {editing && <TouchEditor onClose={() => setEditing(false)} />}
    </div>
  );
}

function Audio() {
  const [a, setA] = useState<AudioSettings>(() => loadAudio());
  const change = (next: AudioSettings) => {
    setA(next);
    saveAudio(next);
  };
  return (
    <div className="flex flex-col gap-[3cqh]">
      <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">ÁUDIO</h3>
      <button
        onClick={() => change({ ...a, muted: !a.muted })}
        className={`${smallBtn} flex items-center gap-[0.6cqw] self-start`}
      >
        {a.muted ? <VolumeX className="h-[3.4cqh] w-[3.4cqh]" /> : <Volume2 className="h-[3.4cqh] w-[3.4cqh]" />}
        {a.muted ? "SOM DESLIGADO" : "SOM LIGADO"}
      </button>
      <Slider name="Música" value={a.music} disabled={a.muted} onChange={(music) => change({ ...a, music })} />
      <Slider name="Efeitos" value={a.sfx} disabled={a.muted} onChange={(sfx) => change({ ...a, sfx })} />
    </div>
  );
}

function Account() {
  const acc = useAccount();
  const { profile } = acc;
  const [nick, setNick] = useState(profile.nick);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setNick(profile.nick), [profile.nick]);
  const saveNick = () => {
    const n = cleanNick(nick);
    if (!n) return setNick(profile.nick);
    updateProfile((p) => ({ ...p, nick: n }));
    setMsg("Nick salvo!");
  };
  return (
    <div className="flex flex-col gap-[2.4cqh]">
      <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">CONTA E USUÁRIO</h3>
      <div className="flex items-center gap-[2cqw]">
        <button aria-label="Trocar foto" onClick={() => file.current?.click()} className="group relative cursor-pointer">
          <Avatar src={profile.avatar} nick={profile.nick} className="h-[18cqh] w-[18cqh]" />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-[oklch(0.1_0.03_265/0.6)] font-game text-[1.2cqw] text-game-gold opacity-0 transition group-hover:opacity-100">
            TROCAR FOTO
          </span>
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const avatar = await shrinkAvatar(f);
              updateProfile((p) => ({ ...p, avatar }));
              setMsg("Foto salva!");
            } catch {
              setMsg("Não deu para abrir essa imagem.");
            }
          }}
        />
        <div className="flex flex-1 flex-col gap-[1cqh]">
          <span className="font-game text-[1.2cqw] tracking-wide text-background/70">NICK</span>
          <div className="flex gap-[0.6cqw]">
            <input
              value={nick}
              maxLength={NICK_MAX}
              aria-label="Nick"
              onChange={(e) => setNick(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && saveNick()}
              className="min-w-0 flex-1 rounded-[0.4cqw] border-[0.15cqw] border-game-gold/70 bg-background px-[0.8cqw] py-[0.5cqh] font-game text-[1.7cqw] tracking-wide text-foreground"
            />
            <button className={smallBtn} onClick={saveNick} disabled={cleanNick(nick) === profile.nick}>
              SALVAR
            </button>
          </div>
          <span className="font-game text-[1.2cqw] tracking-widest text-background/60">
            CÓDIGO DE AMIGO: <span className="text-game-gold">{profile.code}</span>
          </span>
          {profile.avatar && (
            <button className="cursor-pointer self-start font-game text-[1.1cqw] text-background/60 hover:text-game-gold" onClick={() => updateProfile(({ avatar: _a, ...p }) => p)}>
              remover foto
            </button>
          )}
        </div>
      </div>
      <div className="rounded-[0.6cqw] bg-[oklch(0.21_0.05_265)] p-[1.4cqw]">
        {acc.kind === "google" ? (
          <div className="flex items-center justify-between gap-[1cqw]">
            <p className={label}>
              Conectado com Google{acc.email ? <span className="text-background/60"> · {acc.email}</span> : null}
              <br />
              <span className="text-[1.15cqw] text-background/60">Perfil, amigos e histórico vão junto para qualquer aparelho.</span>
            </p>
            <button className={smallBtn} onClick={() => void signOut()}>
              SAIR
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-[1cqw]">
            <p className={label}>
              Jogando como convidado
              <br />
              <span className="text-[1.15cqw] text-background/60">Fica salvo só neste navegador. Entre com Google para levar para outros aparelhos.</span>
            </p>
            <button
              className="flex shrink-0 cursor-pointer items-center gap-[0.6cqw] rounded-[0.4cqw] bg-background px-[1.2cqw] py-[0.8cqh] font-game text-[1.4cqw] tracking-wide text-foreground transition hover:brightness-95"
              onClick={async () => {
                setMsg("");
                const err = await signInWithGoogle();
                if (err) setMsg(`Login com Google indisponível: ${err}`);
              }}
            >
              <GoogleMark /> ENTRAR COM GOOGLE
            </button>
          </div>
        )}
      </div>
      {msg && <p className="font-game text-[1.3cqw] text-game-gold">{msg}</p>}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-[3.4cqh] w-[3.4cqh]" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function History() {
  const { profile } = useAccount();
  const s = statsOf(profile.history);
  return (
    <div className="flex flex-col gap-[1.6cqh]">
      <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">HISTÓRICO</h3>
      <div className="grid grid-cols-4 gap-[0.8cqw] text-center">
        {[
          ["PARTIDAS", String(s.played)],
          ["VITÓRIAS", String(s.wins)],
          ["DERROTAS", String(s.losses)],
          ["MAIS USADO", s.main ? NAMES[s.main] : "—"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-[0.5cqw] bg-[oklch(0.22_0.06_265)] py-[1cqh]">
            <p className="font-game text-[1.1cqw] tracking-wide text-background/60">{k}</p>
            <p className="font-game text-[2cqw] text-background">{v}</p>
          </div>
        ))}
      </div>
      {profile.history.length === 0 ? (
        <p className="mt-[2cqh] text-center font-game text-[1.4cqw] text-background/70">Nenhuma partida ainda. Jogue uma online para aparecer aqui.</p>
      ) : (
        <ul className="flex flex-col gap-[0.6cqh]">
          {profile.history.map((m) => (
            <li
              key={m.at}
              className={`flex items-center gap-[1.2cqw] rounded-[0.4cqw] border-l-[0.5cqw] bg-[oklch(0.21_0.05_265)] px-[1cqw] py-[0.8cqh] ${m.won ? "border-[oklch(0.72_0.19_145)]" : "border-game-red"}`}
            >
              <span className={`w-[8cqw] font-game text-[1.6cqw] ${m.won ? "text-[oklch(0.78_0.17_145)]" : "text-[oklch(0.68_0.2_25)]"}`}>
                {m.won ? "VITÓRIA" : "DERROTA"}
              </span>
              <span className="w-[11cqw] font-game text-[1.3cqw] text-background">{NAMES[m.ch]}</span>
              <span className="min-w-0 flex-1 truncate font-game text-[1.15cqw] text-background/70">
                {MODE_NAMES[m.mode]}
                {m.foes.length ? ` · contra ${m.foes.map((f) => `${f.name} (${NAMES[f.ch]})`).join(", ")}` : ""}
                {!m.won && m.winner ? ` · venceu ${m.winner}` : ""}
              </span>
              <span className="font-game text-[1.1cqw] text-background/50">
                {new Date(m.at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}{" "}
                {new Date(m.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
