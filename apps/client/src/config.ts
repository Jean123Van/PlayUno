export const CLIENT_CONFIG = {
  /**
   * Optional explicit backend URL (e.g., http://localhost:3001).
   * When blank, Socket.IO connects to window.location.origin and Vite's dev proxy forwards it.
   */
  serverUrl: (import.meta.env.VITE_SERVER_URL ?? '').trim(),
  sessionStorageKey: 'uno_friends_session_v1',
  soundMutedStorageKey: 'uno_friends_muted_v1',
  playerNameStorageKey: 'uno_friends_player_name_v1',
};

export interface StoredSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(CLIENT_CONFIG.sessionStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed.roomCode && parsed.playerId && parsed.sessionToken) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(CLIENT_CONFIG.sessionStorageKey);
    } else {
      sessionStorage.setItem(CLIENT_CONFIG.sessionStorageKey, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function loadSavedPlayerName(): string {
  try {
    return localStorage.getItem(CLIENT_CONFIG.playerNameStorageKey) ?? '';
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(CLIENT_CONFIG.playerNameStorageKey, name);
  } catch {
    // ignore
  }
}
