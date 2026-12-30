export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  corsOriginRaw: string;
  corsOrigin: true | string[];
  minPlayers: number;
  maxPlayers: number;
  disconnectGraceMs: number;
  roomIdleTtlMs: number;
  roomCodeLength: number;
  maxChatHistory: number;
  maxPlayerNameLength: number;
  logLevel: string;
}

function parseIntEnv(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function parseCorsOrigin(raw: string | undefined): true | string[] {
  const trimmed = (raw ?? '*').trim();
  if (!trimmed || trimmed === '*') {
    // Reflect the requesting origin so credentials & Socket.IO both work from any domain.
    return true;
  }
  return trimmed
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const minPlayers = parseIntEnv(env.MIN_PLAYERS, 2, 2, 10);
  const maxPlayers = parseIntEnv(env.MAX_PLAYERS, 10, minPlayers, 10);
  const corsOriginRaw = (env.CORS_ORIGIN ?? '*').trim() || '*';

  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    host: env.HOST ?? '0.0.0.0',
    port: parseIntEnv(env.PORT, 3001, 1, 65535),
    corsOriginRaw,
    corsOrigin: parseCorsOrigin(corsOriginRaw),
    minPlayers,
    maxPlayers,
    disconnectGraceMs: parseIntEnv(env.DISCONNECT_GRACE_MS, 60_000, 1_000, 600_000),
    roomIdleTtlMs: parseIntEnv(env.ROOM_IDLE_TTL_MS, 1_800_000, 60_000, 86_400_000),
    roomCodeLength: parseIntEnv(env.ROOM_CODE_LENGTH, 5, 4, 8),
    maxChatHistory: parseIntEnv(env.MAX_CHAT_HISTORY, 60, 10, 200),
    maxPlayerNameLength: parseIntEnv(env.MAX_PLAYER_NAME_LENGTH, 20, 6, 32),
    logLevel: env.LOG_LEVEL ?? 'log',
  };
}
