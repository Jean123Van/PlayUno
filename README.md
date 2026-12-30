# UNO With Friends

Real-time multiplayer UNO card game for **2–10 players** built as an **npm monorepo** with **React (Vite)**, **NestJS**, and **Socket.IO**. Zero database, zero accounts—all rooms, names, hands, chat, and session scores live strictly in memory for the lifecycle of the room.

## Monorepo Structure

```
packages/shared   # Shared TypeScript types, Socket.IO event names, deck & rules helpers
apps/server       # NestJS + Socket.IO in-memory game server
apps/client       # React 18 + Vite frontend
```

## Features

- Private game rooms (2–10 players) with shareable room codes & invite links (`?room=CODE`)
- Standard 108-card deck with official rules (Skip, 2-player Reverse-as-Skip, Wild, Wild +4)
- Optional host-configurable house rules in the lobby:
  - Stack Draw Cards (`+2` on `+2`, `+4` on `+4`, `+4` on `+2`)
  - Draw Until Playable
  - Wild +4 Bluff Challenge
  - Turn Timer (`Off / 15s / 30s / 60s`)
  - Optional Target Score (`Unlimited / 200 / 500`)
- `UNO!` call & `CATCH +2` penalty button
- Ephemeral reconnection support via `sessionStorage` token (grace period configurable via env)
- Late joiners spectate and automatically join the next round
- Ephemeral table chat, quick emoji reactions, and Web Audio sound effects (muteable)
- Open CORS configured via environment variables for hassle-free local/LAN dev

## Environment Variables

Both apps ship with `.env.example` and pre-populated `.env` files for local dev (`.env` is gitignored):

- **`apps/server/.env`**: `HOST`, `PORT`, `CORS_ORIGIN` (`*` reflects any origin cleanly for HTTP & Socket.IO), `MIN_PLAYERS`, `MAX_PLAYERS`, `DISCONNECT_GRACE_MS`, `ROOM_IDLE_TTL_MS`, `ROOM_CODE_LENGTH`, `MAX_CHAT_HISTORY`, `MAX_PLAYER_NAME_LENGTH`, `LOG_LEVEL`.
- **`apps/client/.env`**: `VITE_SERVER_URL` (leave blank to proxy through Vite, or set e.g. `http://localhost:3001`), `VITE_CLIENT_PORT`, `VITE_CLIENT_HOST`, `VITE_DEV_PROXY_TARGET`.

## Quick Start

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173` (accessible on your LAN via Vite `host: true`)
- Backend: `http://localhost:3001` (health check: `GET /health`)

## Commands

- `npm run dev` — build shared package and run server + client in watch mode
- `npm run build` — build `shared`, `server`, and `client`
- `npm run test` — run server game-engine unit tests (`node --test`)
- `npm run typecheck` — typecheck server and client against `@uno/shared`
