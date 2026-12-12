import { fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const googleLogin = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/lovable", () => ({
  lovable: { auth: { signInWithOAuth: googleLogin } },
}));

// Sem rede nos testes: o Supabase vira um dublê sem sessão.
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel, track: async () => {}, send: async () => {}, presenceState: () => ({}) };
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signInWithOAuth: async () => ({ error: null }),
        signOut: async () => ({}),
        updateUser: async () => ({}),
      },
      channel: () => channel,
      removeChannel: async () => {},
    },
  };
});

import { useMemoryStorage } from "./helpers/memoryStorage";
import { MainMenu } from "@/components/menu/MainMenu";
import { Settings } from "@/components/menu/Settings";
import { loadKeys } from "@/game/settings";

useMemoryStorage();

describe("main menu", () => {
  it("the four left buttons lead to their screens", () => {
    const picked: string[] = [];
    const view = render(<MainMenu onPick={(c) => picked.push(c)} onInvite={() => {}} onJoinRoom={() => {}} />);
    for (const name of ["JOGAR", "JOGAR OFFLINE", "SALA PERSONALIZADA", "CONFIGURAÇÕES"]) {
      fireEvent.click(view.getByRole("button", { name }));
    }
    expect(picked).toEqual(["play", "offline", "room", "settings"]);
  });

  it("the friends button opens the panel with my friend code", () => {
    const view = render(<MainMenu onPick={() => {}} onInvite={() => {}} onJoinRoom={() => {}} />);
    const panel = view.container.querySelector("aside")!;
    expect(panel.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(view.getByRole("button", { name: "Amigos" }));
    expect(panel.getAttribute("aria-hidden")).toBe("false");
    expect(panel.textContent).toMatch(/SEU CÓDIGO\s*[A-Z0-9]{6}/);
  });
});

describe("settings", () => {
  it("the existing Google button opens managed login on the public origin", async () => {
    googleLogin.mockResolvedValueOnce({ redirected: true });
    const view = render(<Settings onBack={() => {}} />);
    fireEvent.click(view.getByRole("button", { name: "CONTA E USUÁRIO" }));
    fireEvent.click(view.getByRole("button", { name: "ENTRAR COM GOOGLE" }));
    await waitFor(() => expect(googleLogin).toHaveBeenCalledWith("google", {
      redirect_uri: window.location.origin,
    }));
  });

  it("shows login errors without leaving settings", async () => {
    googleLogin.mockResolvedValueOnce({ error: new Error("Acesso cancelado") });
    const view = render(<Settings onBack={() => {}} />);
    fireEvent.click(view.getByRole("button", { name: "CONTA E USUÁRIO" }));
    fireEvent.click(view.getByRole("button", { name: "ENTRAR COM GOOGLE" }));
    await waitFor(() => expect(view.getByText("Login com Google indisponível: Acesso cancelado")).toBeTruthy());
  });

  it("rebinding a key saves it for the game", () => {
    localStorage.clear();
    const view = render(<Settings onBack={() => {}} />);
    fireEvent.click(view.getByRole("button", { name: "Especial: tecla 1" }));
    fireEvent.keyDown(window, { key: "j", keyCode: 74 });
    expect(loadKeys().shoot).toEqual([74]);
    expect(view.getByRole("button", { name: "Especial: tecla 1" }).textContent).toBe("J");
  });

  it("has audio, account and history tabs", () => {
    const view = render(<Settings onBack={() => {}} />);
    fireEvent.click(view.getByRole("button", { name: "ÁUDIO" }));
    expect(view.getByText("SOM LIGADO")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "CONTA E USUÁRIO" }));
    expect(view.getByText(/ENTRAR COM GOOGLE/)).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "HISTÓRICO" }));
    expect(view.getByText(/Nenhuma partida ainda/)).toBeTruthy();
  });
});
