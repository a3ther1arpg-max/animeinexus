import { useState } from "react";
import {
  DUMMY_HP_RANGE,
  SPEED_STEPS,
  TRAINING_DEFAULTS,
  applyPatch,
  type TrainingCommand,
  type TrainingSettings,
} from "@/game/training";

interface Props {
  send: (cmd: TrainingCommand) => void;
  onClose: () => void;
}

/** Painel "Ajustes" do treino: vida, energia, bonecos, velocidade e atalhos. */
export function TrainingPanel({ send, onClose }: Props) {
  const [s, setS] = useState<TrainingSettings>(TRAINING_DEFAULTS);
  const [hp, setHp] = useState(100);
  const [ki, setKi] = useState(100);
  const patch = (p: Partial<TrainingSettings>) => {
    setS((cur) => applyPatch(cur, p));
    send({ t: "settings", patch: p });
  };
  const btn = "rounded-md border border-game-gold/60 bg-black/40 px-2 py-1 text-xs hover:bg-black/70";
  const row = "flex items-center justify-between gap-3";
  return (
    <div
      className="w-72 rounded-xl border-2 border-game-gold bg-black/85 p-3 text-sm text-white shadow-xl"
      // As teclas usadas aqui não chegam ao jogo (o Phaser escuta a janela).
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <div className={row + " mb-2"}>
        <span className="font-game text-game-gold">AJUSTES</span>
        <button className={btn} onClick={onClose} aria-label="Fechar ajustes">✕</button>
      </div>

      <p className="mb-1 text-xs uppercase text-white/60">Você</p>
      <label className="block">
        <div className={row}><span>Vida</span><span>{hp}%</span></div>
        <input type="range" min={1} max={100} value={hp} className="w-full"
          onChange={(e) => { const v = +e.target.value; setHp(v); send({ t: "set-hp", pct: v }); }} />
      </label>
      <label className="block">
        <div className={row}><span>Energia</span><span>{ki}%</span></div>
        <input type="range" min={0} max={100} value={ki} className="w-full"
          onChange={(e) => { const v = +e.target.value; setKi(v); send({ t: "set-ki", pct: v }); }} />
      </label>
      <label className={row}><span>Vida infinita</span>
        <input type="checkbox" checked={s.infiniteHp} onChange={(e) => patch({ infiniteHp: e.target.checked })} /></label>
      <label className={row}><span>Energia infinita</span>
        <input type="checkbox" checked={s.infiniteKi} onChange={(e) => patch({ infiniteKi: e.target.checked })} /></label>
      <label className={row}><span>Transformar com qualquer vida</span>
        <input type="checkbox" checked={s.freeForms} onChange={(e) => patch({ freeForms: e.target.checked })} /></label>
      <div className="mt-2 flex gap-2">
        <button className={btn} onClick={() => { setHp(100); setKi(100); send({ t: "restore" }); }}>Restaurar tudo</button>
        <button className={btn} onClick={() => send({ t: "kill-self" })}>Me derrubar</button>
      </div>

      <p className="mb-1 mt-3 text-xs uppercase text-white/60">Bonecos</p>
      <label className="block">
        <div className={row}><span>Vida do boneco</span><span>{s.dummyHp}</span></div>
        <input type="range" min={DUMMY_HP_RANGE.min} max={DUMMY_HP_RANGE.max} step={DUMMY_HP_RANGE.step}
          value={s.dummyHp} className="w-full" onChange={(e) => patch({ dummyHp: +e.target.value })} />
      </label>
      <label className={row}><span>Golpe mata na hora</span>
        <input type="checkbox" checked={s.oneHitKill} onChange={(e) => patch({ oneHitKill: e.target.checked })} /></label>
      <div className="mt-2 flex gap-2">
        <button className={btn} onClick={() => send({ t: "kill-dummies" })}>Derrubar bonecos</button>
        <button className={btn} onClick={() => send({ t: "clear-dummies" })}>Remover bonecos</button>
      </div>

      <p className="mb-1 mt-3 text-xs uppercase text-white/60">Velocidade do jogo</p>
      <div className="flex gap-1">
        {SPEED_STEPS.map((v) => (
          <button key={v} className={btn + (s.speed === v ? " !bg-game-red" : "")} onClick={() => patch({ speed: v })}>
            {v === 1 ? "Normal" : `${v}x`}
          </button>
        ))}
      </div>
      <button className={btn + " mt-3 w-full"} onClick={() => {
        setS(TRAINING_DEFAULTS); setHp(100); setKi(100);
        send({ t: "settings", patch: TRAINING_DEFAULTS }); send({ t: "restore" });
      }}>Voltar ao padrão</button>
    </div>
  );
}
