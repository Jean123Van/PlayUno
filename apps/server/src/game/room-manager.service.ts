import { randomInt, randomUUID } from 'crypto';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ALLOWED_REACTIONS,
  ChatMessage,
  GAME_VERSION_INFO,
  HouseRules,
  PlayableColor,
  ROOM_CODE_ALPHABET,
  ReactionEvent,
  RoomSnapshot,
} from '@uno/shared';
import { AppConfig, loadAppConfig } from '../config/env.config';
import { PlayerState, RoomState } from './game.types';
import {
  callUno,
  catchUno,
  chooseStartingColor,
  createRoomState,
  dosEndTurn,
  dosMatch,
  dosPlaceCenter,
  drawCard,
  findPlayerById,
  handleTurnTimeout,
  makeActionLog,
  passTurn,
  pickAvatarColor,
  playCard,
  removePlayerFromRoom,
  resetScores,
  respondToChallenge,
  sanitizeHouseRules,
  sanitizeSnapshotForPlayer,
  startRound,
} from './uno-engine';

export interface SocketBinding {
  roomCode: string;
  playerId: string;
}

export interface RoomActionOutcome {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
  sessionToken?: string;
  kickedSocketId?: string | null;
}

type StateListener = (room: RoomState) => void;

@Injectable()
export class RoomManagerService implements OnModuleDestroy {
  private readonly logger = new Logger(RoomManagerService.name);
  private readonly config: AppConfig = loadAppConfig();
  private readonly rooms = new Map<string, RoomState>();
  private readonly socketIndex = new Map<string, SocketBinding>();
  private readonly cleanupInterval: NodeJS.Timeout;
  private stateListener: StateListener | null = null;

  constructor() {
    this.cleanupInterval = setInterval(() => this.pruneIdleRooms(), 60_000);
    this.cleanupInterval.unref?.();
  }

  onModuleDestroy(): void {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearTurnTimer(room);
      for (const player of room.players) {
        if (player.disconnectTimer) {
          clearTimeout(player.disconnectTimer);
          player.disconnectTimer = null;
        }
      }
    }
    this.rooms.clear();
    this.socketIndex.clear();
  }

  setStateListener(listener: StateListener): void {
    this.stateListener = listener;
  }

  getStats() {
    let connectedPlayers = 0;
    for (const room of this.rooms.values()) {
      for (const player of room.players) {
        if (player.connected) connectedPlayers += 1;
      }
    }
    return {
      activeRooms: this.rooms.size,
      connectedPlayers,
      minPlayers: this.config.minPlayers,
      maxPlayers: this.config.maxPlayers,
    };
  }

  getBinding(socketId: string): SocketBinding | undefined {
    return this.socketIndex.get(socketId);
  }

  getRoom(code: string): RoomState | undefined {
    return this.rooms.get(this.normalizeCode(code));
  }

  getSnapshot(roomCode: string, playerId: string): RoomSnapshot | null {
    const room = this.getRoom(roomCode);
    if (!room) return null;
    return sanitizeSnapshotForPlayer(room, playerId);
  }

  createRoom(
    socketId: string,
    rawName: string,
    rules?: Partial<HouseRules>,
  ): RoomActionOutcome {
    const name = this.sanitizeName(rawName);
    if (!name) {
      return { ok: false, error: 'Please enter a valid display name.' };
    }

    this.detachSocketIfBound(socketId);

    const code = this.generateUniqueRoomCode();
    const player: PlayerState = {
      id: randomUUID(),
      sessionToken: randomUUID(),
      socketId,
      name,
      avatarColor: pickAvatarColor([]),
      isHost: true,
      connected: true,
      isSpectator: false,
      hand: [],
      score: 0,
      wins: 0,
      calledUno: false,
      canBeCaught: false,
      disconnectTimer: null,
    };

    const room = createRoomState(
      code,
      this.config.minPlayers,
      this.config.maxPlayers,
      player,
      rules,
    );
    this.rooms.set(code, room);
    this.socketIndex.set(socketId, { roomCode: code, playerId: player.id });
    this.pushSystemChat(room, `${name} created room ${code}.`);
    this.logger.log(`Room ${code} created by ${name}`);

    return {
      ok: true,
      roomCode: code,
      playerId: player.id,
      sessionToken: player.sessionToken,
    };
  }

  joinRoom(socketId: string, rawCode: string, rawName: string): RoomActionOutcome {
    const code = this.normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Room not found. Check the code and try again.' };
    }

    const name = this.sanitizeName(rawName);
    if (!name) {
      return { ok: false, error: 'Please enter a valid display name.' };
    }

    if (room.players.length >= room.maxPlayers) {
      return { ok: false, error: `Room is full (max ${room.maxPlayers} players).` };
    }

    const duplicate = room.players.some(
      (p) => p.name.toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      return { ok: false, error: 'That name is already taken in this room.' };
    }

    this.detachSocketIfBound(socketId);

    const isLateJoiner = room.phase === 'playing';
    const player: PlayerState = {
      id: randomUUID(),
      sessionToken: randomUUID(),
      socketId,
      name,
      avatarColor: pickAvatarColor(room.players),
      isHost: false,
      connected: true,
      isSpectator: isLateJoiner,
      hand: [],
      score: 0,
      wins: 0,
      calledUno: false,
      canBeCaught: false,
      disconnectTimer: null,
    };

    room.players.push(player);
    room.lastActivityAt = Date.now();
    this.socketIndex.set(socketId, { roomCode: code, playerId: player.id });

    if (isLateJoiner) {
      room.lastAction = makeActionLog(
        'system',
        `${name} joined as a spectator (will play next round).`,
      );
      this.pushSystemChat(room, `${name} joined to watch until the next round.`);
    } else {
      room.lastAction = makeActionLog('system', `${name} joined the room.`);
      this.pushSystemChat(room, `${name} joined the room.`);
    }

    this.emitRoomState(room);
    return {
      ok: true,
      roomCode: code,
      playerId: player.id,
      sessionToken: player.sessionToken,
    };
  }

  reconnectRoom(
    socketId: string,
    rawCode: string,
    sessionToken: string,
  ): RoomActionOutcome {
    const code = this.normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Room no longer exists.' };
    }

    const player = room.players.find((p) => p.sessionToken === sessionToken);
    if (!player) {
      return { ok: false, error: 'Session expired or not found.' };
    }

    // Clear previous socket binding if any.
    if (player.socketId && player.socketId !== socketId) {
      this.socketIndex.delete(player.socketId);
    }
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    player.socketId = socketId;
    player.connected = true;
    room.lastActivityAt = Date.now();
    this.socketIndex.set(socketId, { roomCode: code, playerId: player.id });
    this.emitRoomState(room);

    return {
      ok: true,
      roomCode: code,
      playerId: player.id,
      sessionToken: player.sessionToken,
    };
  }

  leaveRoom(socketId: string): RoomActionOutcome {
    const binding = this.socketIndex.get(socketId);
    if (!binding) return { ok: true };

    this.socketIndex.delete(socketId);
    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: true };

    const removed = removePlayerFromRoom(room, binding.playerId, 'left');
    if (removed) {
      this.pushSystemChat(room, `${removed.name} left the room.`);
    }

    if (room.players.length === 0) {
      this.deleteRoom(room.code);
    } else {
      this.refreshTurnTimer(room);
      this.emitRoomState(room);
    }

    return { ok: true, roomCode: binding.roomCode, playerId: binding.playerId };
  }

  handleDisconnect(socketId: string): void {
    const binding = this.socketIndex.get(socketId);
    if (!binding) return;
    this.socketIndex.delete(socketId);

    const room = this.rooms.get(binding.roomCode);
    if (!room) return;

    const player = findPlayerById(room, binding.playerId);
    if (!player || player.socketId !== socketId) return;

    player.socketId = null;
    player.connected = false;
    room.lastActivityAt = Date.now();

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
    }

    player.disconnectTimer = setTimeout(() => {
      const latestRoom = this.rooms.get(binding.roomCode);
      if (!latestRoom) return;
      const latestPlayer = findPlayerById(latestRoom, binding.playerId);
      if (!latestPlayer || latestPlayer.connected) return;

      const removed = removePlayerFromRoom(latestRoom, latestPlayer.id, 'timeout');
      if (removed) {
        this.pushSystemChat(latestRoom, `${removed.name} disconnected and was removed.`);
      }

      if (latestRoom.players.length === 0) {
        this.deleteRoom(latestRoom.code);
      } else {
        this.refreshTurnTimer(latestRoom);
        this.emitRoomState(latestRoom);
      }
    }, this.config.disconnectGraceMs);
    player.disconnectTimer.unref?.();

    this.emitRoomState(room);
  }

  updateRules(socketId: string, rules: Partial<HouseRules>): RoomActionOutcome {
    const ctx = this.requireHost(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    if (ctx.room.phase === 'playing') {
      return { ok: false, error: 'Cannot change rules while a round is in progress.' };
    }

    const prevVersion = ctx.room.rules.gameVersion;
    ctx.room.rules = sanitizeHouseRules(rules, ctx.room.rules);
    if (ctx.room.rules.gameVersion !== prevVersion) {
      const label = GAME_VERSION_INFO[ctx.room.rules.gameVersion].label;
      ctx.room.lastAction = makeActionLog('system', `${ctx.player.name} switched game mode to ${label}.`);
      this.pushSystemChat(ctx.room, `${ctx.player.name} switched game mode to ${label}.`);
    } else {
      ctx.room.lastAction = makeActionLog('system', `${ctx.player.name} updated house rules.`);
    }
    ctx.room.lastActivityAt = Date.now();
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  kickPlayer(socketId: string, targetPlayerId: string): RoomActionOutcome {
    const ctx = this.requireHost(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    if (targetPlayerId === ctx.player.id) {
      return { ok: false, error: 'You cannot kick yourself.' };
    }

    const target = findPlayerById(ctx.room, targetPlayerId);
    if (!target) {
      return { ok: false, error: 'Player not found.' };
    }

    const kickedSocketId = target.socketId;
    if (kickedSocketId) {
      this.socketIndex.delete(kickedSocketId);
    }

    removePlayerFromRoom(ctx.room, targetPlayerId, 'kicked');
    this.pushSystemChat(ctx.room, `${target.name} was kicked by the host.`);
    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);

    return { ok: true, roomCode: ctx.room.code, kickedSocketId };
  }

  startGame(socketId: string): RoomActionOutcome {
    const ctx = this.requireHost(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    if (ctx.room.phase === 'playing') {
      return { ok: false, error: 'Round is already in progress.' };
    }

    const res = startRound(ctx.room);
    if (!res.ok) return res;

    this.pushSystemChat(ctx.room, `Round ${ctx.room.roundNumber} started!`);
    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  resetRoomScores(socketId: string): RoomActionOutcome {
    const ctx = this.requireHost(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    if (ctx.room.phase === 'playing') {
      return { ok: false, error: 'Finish the current round before resetting scores.' };
    }

    resetScores(ctx.room);
    this.pushSystemChat(ctx.room, `${ctx.player.name} reset session scores.`);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handlePlayCard(
    socketId: string,
    cardId: string,
    chosenColor?: PlayableColor,
    callUnoFlag?: boolean,
  ): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = playCard(ctx.room, ctx.player.id, cardId, chosenColor, callUnoFlag);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleDrawCard(socketId: string): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = drawCard(ctx.room, ctx.player.id);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handlePassTurn(socketId: string): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = passTurn(ctx.room, ctx.player.id);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleChooseColor(socketId: string, color: PlayableColor): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = chooseStartingColor(ctx.room, ctx.player.id, color);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleCallUno(socketId: string): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = callUno(ctx.room, ctx.player.id);
    if (!res.ok) return res;

    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleCatchUno(socketId: string, targetPlayerId: string): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = catchUno(ctx.room, ctx.player.id, targetPlayerId);
    if (!res.ok) return res;

    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleChallengeResponse(socketId: string, challenge: boolean): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = respondToChallenge(ctx.room, ctx.player.id, Boolean(challenge));
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleDosMatch(
    socketId: string,
    centerCardId: string,
    cardIds: string[],
    callDosFlag?: boolean,
  ): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = dosMatch(ctx.room, ctx.player.id, centerCardId, cardIds, callDosFlag);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleDosPlaceCenter(socketId: string, cardId: string): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = dosPlaceCenter(ctx.room, ctx.player.id, cardId);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleDosEndTurn(socketId: string): RoomActionOutcome {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const res = dosEndTurn(ctx.room, ctx.player.id);
    if (!res.ok) return res;

    this.refreshTurnTimer(ctx.room);
    this.emitRoomState(ctx.room);
    return { ok: true, roomCode: ctx.room.code };
  }

  handleChatMessage(
    socketId: string,
    rawText: string,
  ): { ok: boolean; error?: string; room?: RoomState; message?: ChatMessage } {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    const text = (rawText ?? '').trim().slice(0, 240);
    if (!text) return { ok: false, error: 'Message cannot be empty.' };

    const message: ChatMessage = {
      id: randomUUID(),
      playerId: ctx.player.id,
      senderName: ctx.player.name,
      avatarColor: ctx.player.avatarColor,
      text,
      isSystem: false,
      timestamp: Date.now(),
    };

    ctx.room.chat.push(message);
    if (ctx.room.chat.length > this.config.maxChatHistory) {
      ctx.room.chat.splice(0, ctx.room.chat.length - this.config.maxChatHistory);
    }
    ctx.room.lastActivityAt = Date.now();
    return { ok: true, room: ctx.room, message };
  }

  handleReaction(
    socketId: string,
    emoji: string,
  ): { ok: boolean; error?: string; room?: RoomState; reaction?: ReactionEvent } {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return { ok: false, error: ctx.error };

    if (!ALLOWED_REACTIONS.includes(emoji as (typeof ALLOWED_REACTIONS)[number])) {
      return { ok: false, error: 'Unsupported reaction.' };
    }

    const reaction: ReactionEvent = {
      id: randomUUID(),
      playerId: ctx.player.id,
      playerName: ctx.player.name,
      emoji,
      timestamp: Date.now(),
    };
    ctx.room.lastActivityAt = Date.now();
    return { ok: true, room: ctx.room, reaction };
  }

  private emitRoomState(room: RoomState): void {
    this.stateListener?.(room);
  }

  private refreshTurnTimer(room: RoomState): void {
    this.clearTurnTimer(room);

    if (room.phase !== 'playing' || !room.currentTurnPlayerId || room.rules.turnTimerSeconds <= 0) {
      room.turnDeadlineAt = null;
      return;
    }

    const ms = room.rules.turnTimerSeconds * 1000;
    room.turnDeadlineAt = Date.now() + ms;
    const roomCode = room.code;

    room.turnTimer = setTimeout(() => {
      const latest = this.rooms.get(roomCode);
      if (!latest || latest.phase !== 'playing') return;
      handleTurnTimeout(latest);
      this.refreshTurnTimer(latest);
      this.emitRoomState(latest);
    }, ms);
    room.turnTimer.unref?.();
  }

  private clearTurnTimer(room: RoomState): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
  }

  private requirePlayer(
    socketId: string,
  ): { room: RoomState; player: PlayerState } | { error: string } {
    const binding = this.socketIndex.get(socketId);
    if (!binding) return { error: 'You are not in a room.' };

    const room = this.rooms.get(binding.roomCode);
    if (!room) return { error: 'Room no longer exists.' };

    const player = findPlayerById(room, binding.playerId);
    if (!player) return { error: 'Player session not found.' };

    return { room, player };
  }

  private requireHost(
    socketId: string,
  ): { room: RoomState; player: PlayerState } | { error: string } {
    const ctx = this.requirePlayer(socketId);
    if ('error' in ctx) return ctx;
    if (!ctx.player.isHost) {
      return { error: 'Only the room host can do that.' };
    }
    return ctx;
  }

  private detachSocketIfBound(socketId: string): void {
    if (this.socketIndex.has(socketId)) {
      this.leaveRoom(socketId);
    }
  }

  private deleteRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.clearTurnTimer(room);
    for (const player of room.players) {
      if (player.disconnectTimer) {
        clearTimeout(player.disconnectTimer);
        player.disconnectTimer = null;
      }
    }
    this.rooms.delete(code);
    this.logger.log(`Room ${code} deleted.`);
  }

  private pruneIdleRooms(): void {
    const now = Date.now();
    for (const room of Array.from(this.rooms.values())) {
      const anyConnected = room.players.some((p) => p.connected);
      const idleMs = now - room.lastActivityAt;
      if (!anyConnected && idleMs > this.config.disconnectGraceMs * 2) {
        this.deleteRoom(room.code);
      } else if (idleMs > this.config.roomIdleTtlMs) {
        this.deleteRoom(room.code);
      }
    }
  }

  private pushSystemChat(room: RoomState, text: string): void {
    room.chat.push({
      id: randomUUID(),
      playerId: null,
      senderName: 'System',
      text,
      isSystem: true,
      timestamp: Date.now(),
    });
    if (room.chat.length > this.config.maxChatHistory) {
      room.chat.splice(0, room.chat.length - this.config.maxChatHistory);
    }
  }

  private sanitizeName(raw: string): string {
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/\s+/g, ' ').slice(0, this.config.maxPlayerNameLength);
  }

  private normalizeCode(raw: string): string {
    if (typeof raw !== 'string') return '';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < this.config.roomCodeLength; i += 1) {
        code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return randomUUID().slice(0, this.config.roomCodeLength).toUpperCase();
  }
}
