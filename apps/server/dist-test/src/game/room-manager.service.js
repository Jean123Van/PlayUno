"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var RoomManagerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomManagerService = void 0;
const crypto_1 = require("crypto");
const common_1 = require("@nestjs/common");
const shared_1 = require("@uno/shared");
const env_config_1 = require("../config/env.config");
const uno_engine_1 = require("./uno-engine");
let RoomManagerService = RoomManagerService_1 = class RoomManagerService {
    logger = new common_1.Logger(RoomManagerService_1.name);
    config = (0, env_config_1.loadAppConfig)();
    rooms = new Map();
    socketIndex = new Map();
    cleanupInterval;
    stateListener = null;
    constructor() {
        this.cleanupInterval = setInterval(() => this.pruneIdleRooms(), 60_000);
        this.cleanupInterval.unref?.();
    }
    onModuleDestroy() {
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
    setStateListener(listener) {
        this.stateListener = listener;
    }
    getStats() {
        let connectedPlayers = 0;
        for (const room of this.rooms.values()) {
            for (const player of room.players) {
                if (player.connected)
                    connectedPlayers += 1;
            }
        }
        return {
            activeRooms: this.rooms.size,
            connectedPlayers,
            minPlayers: this.config.minPlayers,
            maxPlayers: this.config.maxPlayers,
        };
    }
    getBinding(socketId) {
        return this.socketIndex.get(socketId);
    }
    getRoom(code) {
        return this.rooms.get(this.normalizeCode(code));
    }
    getSnapshot(roomCode, playerId) {
        const room = this.getRoom(roomCode);
        if (!room)
            return null;
        return (0, uno_engine_1.sanitizeSnapshotForPlayer)(room, playerId);
    }
    createRoom(socketId, rawName, rules) {
        const name = this.sanitizeName(rawName);
        if (!name) {
            return { ok: false, error: 'Please enter a valid display name.' };
        }
        this.detachSocketIfBound(socketId);
        const code = this.generateUniqueRoomCode();
        const player = {
            id: (0, crypto_1.randomUUID)(),
            sessionToken: (0, crypto_1.randomUUID)(),
            socketId,
            name,
            avatarColor: (0, uno_engine_1.pickAvatarColor)([]),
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
        const room = (0, uno_engine_1.createRoomState)(code, this.config.minPlayers, this.config.maxPlayers, player, rules);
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
    joinRoom(socketId, rawCode, rawName) {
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
        const duplicate = room.players.some((p) => p.name.toLowerCase() === name.toLowerCase());
        if (duplicate) {
            return { ok: false, error: 'That name is already taken in this room.' };
        }
        this.detachSocketIfBound(socketId);
        const isLateJoiner = room.phase === 'playing';
        const player = {
            id: (0, crypto_1.randomUUID)(),
            sessionToken: (0, crypto_1.randomUUID)(),
            socketId,
            name,
            avatarColor: (0, uno_engine_1.pickAvatarColor)(room.players),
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
            room.lastAction = (0, uno_engine_1.makeActionLog)('system', `${name} joined as a spectator (will play next round).`);
            this.pushSystemChat(room, `${name} joined to watch until the next round.`);
        }
        else {
            room.lastAction = (0, uno_engine_1.makeActionLog)('system', `${name} joined the room.`);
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
    reconnectRoom(socketId, rawCode, sessionToken) {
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
    leaveRoom(socketId) {
        const binding = this.socketIndex.get(socketId);
        if (!binding)
            return { ok: true };
        this.socketIndex.delete(socketId);
        const room = this.rooms.get(binding.roomCode);
        if (!room)
            return { ok: true };
        const removed = (0, uno_engine_1.removePlayerFromRoom)(room, binding.playerId, 'left');
        if (removed) {
            this.pushSystemChat(room, `${removed.name} left the room.`);
        }
        if (room.players.length === 0) {
            this.deleteRoom(room.code);
        }
        else {
            this.refreshTurnTimer(room);
            this.emitRoomState(room);
        }
        return { ok: true, roomCode: binding.roomCode, playerId: binding.playerId };
    }
    handleDisconnect(socketId) {
        const binding = this.socketIndex.get(socketId);
        if (!binding)
            return;
        this.socketIndex.delete(socketId);
        const room = this.rooms.get(binding.roomCode);
        if (!room)
            return;
        const player = (0, uno_engine_1.findPlayerById)(room, binding.playerId);
        if (!player || player.socketId !== socketId)
            return;
        player.socketId = null;
        player.connected = false;
        room.lastActivityAt = Date.now();
        if (player.disconnectTimer) {
            clearTimeout(player.disconnectTimer);
        }
        player.disconnectTimer = setTimeout(() => {
            const latestRoom = this.rooms.get(binding.roomCode);
            if (!latestRoom)
                return;
            const latestPlayer = (0, uno_engine_1.findPlayerById)(latestRoom, binding.playerId);
            if (!latestPlayer || latestPlayer.connected)
                return;
            const removed = (0, uno_engine_1.removePlayerFromRoom)(latestRoom, latestPlayer.id, 'timeout');
            if (removed) {
                this.pushSystemChat(latestRoom, `${removed.name} disconnected and was removed.`);
            }
            if (latestRoom.players.length === 0) {
                this.deleteRoom(latestRoom.code);
            }
            else {
                this.refreshTurnTimer(latestRoom);
                this.emitRoomState(latestRoom);
            }
        }, this.config.disconnectGraceMs);
        player.disconnectTimer.unref?.();
        this.emitRoomState(room);
    }
    updateRules(socketId, rules) {
        const ctx = this.requireHost(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        if (ctx.room.phase === 'playing') {
            return { ok: false, error: 'Cannot change rules while a round is in progress.' };
        }
        const prevVersion = ctx.room.rules.gameVersion;
        ctx.room.rules = (0, uno_engine_1.sanitizeHouseRules)(rules, ctx.room.rules);
        if (ctx.room.rules.gameVersion !== prevVersion) {
            const label = shared_1.GAME_VERSION_INFO[ctx.room.rules.gameVersion].label;
            ctx.room.lastAction = (0, uno_engine_1.makeActionLog)('system', `${ctx.player.name} switched game mode to ${label}.`);
            this.pushSystemChat(ctx.room, `${ctx.player.name} switched game mode to ${label}.`);
        }
        else {
            ctx.room.lastAction = (0, uno_engine_1.makeActionLog)('system', `${ctx.player.name} updated house rules.`);
        }
        ctx.room.lastActivityAt = Date.now();
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    kickPlayer(socketId, targetPlayerId) {
        const ctx = this.requireHost(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        if (targetPlayerId === ctx.player.id) {
            return { ok: false, error: 'You cannot kick yourself.' };
        }
        const target = (0, uno_engine_1.findPlayerById)(ctx.room, targetPlayerId);
        if (!target) {
            return { ok: false, error: 'Player not found.' };
        }
        const kickedSocketId = target.socketId;
        if (kickedSocketId) {
            this.socketIndex.delete(kickedSocketId);
        }
        (0, uno_engine_1.removePlayerFromRoom)(ctx.room, targetPlayerId, 'kicked');
        this.pushSystemChat(ctx.room, `${target.name} was kicked by the host.`);
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code, kickedSocketId };
    }
    startGame(socketId) {
        const ctx = this.requireHost(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        if (ctx.room.phase === 'playing') {
            return { ok: false, error: 'Round is already in progress.' };
        }
        const res = (0, uno_engine_1.startRound)(ctx.room);
        if (!res.ok)
            return res;
        this.pushSystemChat(ctx.room, `Round ${ctx.room.roundNumber} started!`);
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    resetRoomScores(socketId) {
        const ctx = this.requireHost(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        if (ctx.room.phase === 'playing') {
            return { ok: false, error: 'Finish the current round before resetting scores.' };
        }
        (0, uno_engine_1.resetScores)(ctx.room);
        this.pushSystemChat(ctx.room, `${ctx.player.name} reset session scores.`);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handlePlayCard(socketId, cardId, chosenColor, callUnoFlag) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.playCard)(ctx.room, ctx.player.id, cardId, chosenColor, callUnoFlag);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleDrawCard(socketId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.drawCard)(ctx.room, ctx.player.id);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handlePassTurn(socketId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.passTurn)(ctx.room, ctx.player.id);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleChooseColor(socketId, color) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.chooseStartingColor)(ctx.room, ctx.player.id, color);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleCallUno(socketId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.callUno)(ctx.room, ctx.player.id);
        if (!res.ok)
            return res;
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleCatchUno(socketId, targetPlayerId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.catchUno)(ctx.room, ctx.player.id, targetPlayerId);
        if (!res.ok)
            return res;
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleChallengeResponse(socketId, challenge) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.respondToChallenge)(ctx.room, ctx.player.id, Boolean(challenge));
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleDosMatch(socketId, centerCardId, cardIds, callDosFlag) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.dosMatch)(ctx.room, ctx.player.id, centerCardId, cardIds, callDosFlag);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleDosPlaceCenter(socketId, cardId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.dosPlaceCenter)(ctx.room, ctx.player.id, cardId);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleDosEndTurn(socketId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const res = (0, uno_engine_1.dosEndTurn)(ctx.room, ctx.player.id);
        if (!res.ok)
            return res;
        this.refreshTurnTimer(ctx.room);
        this.emitRoomState(ctx.room);
        return { ok: true, roomCode: ctx.room.code };
    }
    handleChatMessage(socketId, rawText) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        const text = (rawText ?? '').trim().slice(0, 240);
        if (!text)
            return { ok: false, error: 'Message cannot be empty.' };
        const message = {
            id: (0, crypto_1.randomUUID)(),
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
    handleReaction(socketId, emoji) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return { ok: false, error: ctx.error };
        if (!shared_1.ALLOWED_REACTIONS.includes(emoji)) {
            return { ok: false, error: 'Unsupported reaction.' };
        }
        const reaction = {
            id: (0, crypto_1.randomUUID)(),
            playerId: ctx.player.id,
            playerName: ctx.player.name,
            emoji,
            timestamp: Date.now(),
        };
        ctx.room.lastActivityAt = Date.now();
        return { ok: true, room: ctx.room, reaction };
    }
    emitRoomState(room) {
        this.stateListener?.(room);
    }
    refreshTurnTimer(room) {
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
            if (!latest || latest.phase !== 'playing')
                return;
            (0, uno_engine_1.handleTurnTimeout)(latest);
            this.refreshTurnTimer(latest);
            this.emitRoomState(latest);
        }, ms);
        room.turnTimer.unref?.();
    }
    clearTurnTimer(room) {
        if (room.turnTimer) {
            clearTimeout(room.turnTimer);
            room.turnTimer = null;
        }
    }
    requirePlayer(socketId) {
        const binding = this.socketIndex.get(socketId);
        if (!binding)
            return { error: 'You are not in a room.' };
        const room = this.rooms.get(binding.roomCode);
        if (!room)
            return { error: 'Room no longer exists.' };
        const player = (0, uno_engine_1.findPlayerById)(room, binding.playerId);
        if (!player)
            return { error: 'Player session not found.' };
        return { room, player };
    }
    requireHost(socketId) {
        const ctx = this.requirePlayer(socketId);
        if ('error' in ctx)
            return ctx;
        if (!ctx.player.isHost) {
            return { error: 'Only the room host can do that.' };
        }
        return ctx;
    }
    detachSocketIfBound(socketId) {
        if (this.socketIndex.has(socketId)) {
            this.leaveRoom(socketId);
        }
    }
    deleteRoom(code) {
        const room = this.rooms.get(code);
        if (!room)
            return;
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
    pruneIdleRooms() {
        const now = Date.now();
        for (const room of Array.from(this.rooms.values())) {
            const anyConnected = room.players.some((p) => p.connected);
            const idleMs = now - room.lastActivityAt;
            if (!anyConnected && idleMs > this.config.disconnectGraceMs * 2) {
                this.deleteRoom(room.code);
            }
            else if (idleMs > this.config.roomIdleTtlMs) {
                this.deleteRoom(room.code);
            }
        }
    }
    pushSystemChat(room, text) {
        room.chat.push({
            id: (0, crypto_1.randomUUID)(),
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
    sanitizeName(raw) {
        if (typeof raw !== 'string')
            return '';
        return raw.trim().replace(/\s+/g, ' ').slice(0, this.config.maxPlayerNameLength);
    }
    normalizeCode(raw) {
        if (typeof raw !== 'string')
            return '';
        return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    }
    generateUniqueRoomCode() {
        for (let attempt = 0; attempt < 50; attempt += 1) {
            let code = '';
            for (let i = 0; i < this.config.roomCodeLength; i += 1) {
                code += shared_1.ROOM_CODE_ALPHABET[(0, crypto_1.randomInt)(shared_1.ROOM_CODE_ALPHABET.length)];
            }
            if (!this.rooms.has(code))
                return code;
        }
        return (0, crypto_1.randomUUID)().slice(0, this.config.roomCodeLength).toUpperCase();
    }
};
exports.RoomManagerService = RoomManagerService;
exports.RoomManagerService = RoomManagerService = RoomManagerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], RoomManagerService);
//# sourceMappingURL=room-manager.service.js.map