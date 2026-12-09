import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Supabase falso: canais com o mesmo nome trocam broadcast e compartilham presença. */
const transport = vi.hoisted(() => {
  type Cb = (arg: { payload?: unknown }) => void;
  type Channel = {
    name: string; key: string; removed: boolean;
    handlers: { type: string; event: string; cb: Cb }[];
    on: (type: string, filter: { event: string }, cb: Cb) => Channel;
    subscribe: (cb: (s: string) => void) => Channel;
    send: (e: { payload: unknown }) => Promise<string>;
    track: (meta: unknown) => Promise<string>;
    untrack: () => Promise<string>;
    presenceState: () => Record<string, unknown[]>;
  };
  const channels: Channel[] = [];
  const presence = new Map<string, Map<string, unknown>>();
  const sync = (name: string) => {
    for (const c of channels) if (c.name === name && !c.removed) c.handlers.filter((h) => h.type === 'presence').forEach((h) => h.cb({}));
  };
  const channel = (name: string, opts: { config: { presence: { key: string } } }) => {
    const c: Channel = {
      name, key: opts.config.presence.key, removed: false, handlers: [],
      on: (type, filter, cb) => { c.handlers.push({ type, event: filter.event, cb }); return c; },
      subscribe: (cb) => { queueMicrotask(() => cb('SUBSCRIBED')); return c; },
      send: (e) => {
        for (const o of channels) if (o !== c && o.name === name && !o.removed) o.handlers.filter((h) => h.type === 'broadcast').forEach((h) => h.cb({ payload: e.payload }));
        return Promise.resolve('ok');
      },
      track: (meta) => {
        if (!presence.has(name)) presence.set(name, new Map());
        presence.get(name)!.set(c.key, meta);
        sync(name);
        return Promise.resolve('ok');
      },
      untrack: () => { presence.get(name)?.delete(c.key); sync(name); return Promise.resolve('ok'); },
      presenceState: () => Object.fromEntries([...(presence.get(name) ?? new Map())].map(([k, m]) => [k, [m]])),
    };
    channels.push(c);
    return c;
  };
  return { channels, channel, reset: () => { channels.length = 0; presence.clear(); } };
});

vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  channel: transport.channel,
  removeChannel: vi.fn((c: { removed: boolean; untrack: () => void }) => { c.removed = true; return Promise.resolve('ok'); }),
} }));

import { findMatch, joinParty } from '../game/net';

describe('Sala online (presença)', () => {
  beforeEach(() => { vi.useFakeTimers(); transport.reset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('quem entra vê os outros e recebe mensagens com o remetente', async () => {
    const a = await joinParty('room-X', { name: 'A', ch: 'goku' });
    await vi.advanceTimersByTimeAsync(5);
    const b = await joinParty('room-X', { name: 'B', ch: 'naruto' });
    expect(a.peers().map((p) => p.name).sort()).toEqual(['A', 'B']);
    expect(b.peers().find((p) => p.id === a.me)?.ch).toBe('goku');
    const got = vi.fn();
    a.onMessage(got);
    b.send({ t: 'hit', to: a.me, dmg: 10, dir: 1 });
    expect(got).toHaveBeenCalledWith({ t: 'hit', to: a.me, dmg: 10, dir: 1 }, b.me);
    const left = vi.fn();
    a.onPeers(left);
    b.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(left).toHaveBeenLastCalledWith([expect.objectContaining({ id: a.me })]);
    a.close();
  });

  it('a partida reusa o id da fila', async () => {
    const l = await joinParty('match-Y', { name: 'A' }, 'Y', 'fila-123');
    expect(l.me).toBe('fila-123');
    l.close();
  });
});

describe('Fila aleatória', () => {
  beforeEach(() => { vi.useFakeTimers(); transport.reset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('junta 2 jogadores no 1v1 com o mesmo código', async () => {
    const a = findMatch('duel', { name: 'A', ch: 'goku' }, () => {});
    await vi.advanceTimersByTimeAsync(50);
    const b = findMatch('duel', { name: 'B', ch: 'luffy' }, () => {});
    await vi.advanceTimersByTimeAsync(2500);
    const [ra, rb] = await Promise.all([a.result, b.result]);
    expect(ra.code).toBe(rb.code);
    expect(ra.ids).toEqual(rb.ids);
    expect(ra.ids).toHaveLength(2);
    expect(ra.bots).toBe(0);
  });

  it('1v1v1v1 sozinho: depois de 15 s entra com 3 bots', async () => {
    const status = vi.fn();
    const a = findMatch('ffa', { name: 'A', ch: 'goku' }, status);
    await vi.advanceTimersByTimeAsync(16000);
    const r = await a.result;
    expect(r.ids).toEqual([r.me]);
    expect(r.bots).toBe(3);
  });

  it('1v1 sozinho não completa com bot', async () => {
    const a = findMatch('duel', { name: 'A', ch: 'goku' }, () => {});
    const done = vi.fn();
    void a.result.then(done);
    await vi.advanceTimersByTimeAsync(40000);
    expect(done).not.toHaveBeenCalled();
    a.cancel();
  });
});
