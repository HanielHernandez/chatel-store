"use client";

import { create } from "zustand";
import {
  getSessionUser,
  type SessionUser,
  signOut as signOutRequest,
} from "@/lib/api";

type SessionStatus = "unknown" | "authenticated" | "anonymous";

type SessionState = {
  user: SessionUser | null;
  status: SessionStatus;
  setUser: (user: SessionUser | null) => void;
  loadSession: () => Promise<void>;
  signOut: () => Promise<void>;
};

let loadId = 0;

export const useSessionStore = create<SessionState>((set) => ({
  user: null,
  status: "unknown",
  setUser: (user) => {
    loadId += 1;
    set({
      user,
      status: user ? "authenticated" : "anonymous",
    });
  },
  loadSession: async () => {
    const id = ++loadId;
    const user = await getSessionUser();
    if (id !== loadId) {
      return;
    }
    set({
      user,
      status: user ? "authenticated" : "anonymous",
    });
  },
  signOut: async () => {
    await signOutRequest();
    loadId += 1;
    set({ user: null, status: "anonymous" });
  },
}));
