import { normalizeFriendCode } from "./friends-types";

// Keeps a /friends?code=… invite through sign-in, migration and onboarding (one tab, session only).

export const PENDING_INVITE_KEY = "mealmeal:pendingInvite";

function defaultStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function rememberInvite(pathname: string, search: string, storage: Storage | null = defaultStorage()): void {
  if (pathname !== "/friends" || !storage) return;
  const code = normalizeFriendCode(new URLSearchParams(search).get("code") ?? "");
  if (!code) return;
  try {
    storage.setItem(PENDING_INVITE_KEY, code);
  } catch {
    // Storage blocked: the invite only works if the visitor is already signed in.
  }
}

export function takeInvite(storage: Storage | null = defaultStorage()): string | null {
  if (!storage) return null;
  try {
    const code = storage.getItem(PENDING_INVITE_KEY);
    storage.removeItem(PENDING_INVITE_KEY);
    return code ? normalizeFriendCode(code) : null;
  } catch {
    return null;
  }
}

export function clearInvite(storage: Storage | null = defaultStorage()): void {
  try {
    storage?.removeItem(PENDING_INVITE_KEY);
  } catch {
    // Nothing to do.
  }
}
