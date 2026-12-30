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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var GameGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GameGateway = void 0;
const common_1 = require("@nestjs/common");
const websockets_1 = require("@nestjs/websockets");
const socket_io_1 = require("socket.io");
const shared_1 = require("@uno/shared");
const room_manager_service_1 = require("./room-manager.service");
const uno_engine_1 = require("./uno-engine");
let GameGateway = GameGateway_1 = class GameGateway {
    roomManager;
    logger = new common_1.Logger(GameGateway_1.name);
    server;
    constructor(roomManager) {
        this.roomManager = roomManager;
    }
    onModuleInit() {
        this.roomManager.setStateListener((room) => this.broadcastRoomState(room));
    }
    handleDisconnect(client) {
        this.roomManager.handleDisconnect(client.id);
    }
    onCreateRoom(client, payload) {
        const res = this.roomManager.createRoom(client.id, payload?.playerName ?? '', payload?.rules);
        if (!res.ok || !res.roomCode || !res.playerId || !res.sessionToken) {
            return { ok: false, error: res.error ?? 'Could not create room.' };
        }
        client.join(res.roomCode);
        const snapshot = this.roomManager.getSnapshot(res.roomCode, res.playerId);
        if (!snapshot) {
            return { ok: false, error: 'Failed to load room state.' };
        }
        return {
            ok: true,
            data: {
                roomCode: res.roomCode,
                playerId: res.playerId,
                sessionToken: res.sessionToken,
                snapshot,
            },
        };
    }
    onJoinRoom(client, payload) {
        const res = this.roomManager.joinRoom(client.id, payload?.roomCode ?? '', payload?.playerName ?? '');
        if (!res.ok || !res.roomCode || !res.playerId || !res.sessionToken) {
            return { ok: false, error: res.error ?? 'Could not join room.' };
        }
        client.join(res.roomCode);
        const snapshot = this.roomManager.getSnapshot(res.roomCode, res.playerId);
        if (!snapshot) {
            return { ok: false, error: 'Failed to load room state.' };
        }
        return {
            ok: true,
            data: {
                roomCode: res.roomCode,
                playerId: res.playerId,
                sessionToken: res.sessionToken,
                snapshot,
            },
        };
    }
    onReconnectRoom(client, payload) {
        const res = this.roomManager.reconnectRoom(client.id, payload?.roomCode ?? '', payload?.sessionToken ?? '');
        if (!res.ok || !res.roomCode || !res.playerId || !res.sessionToken) {
            return { ok: false, error: res.error ?? 'Could not reconnect.' };
        }
        client.join(res.roomCode);
        const snapshot = this.roomManager.getSnapshot(res.roomCode, res.playerId);
        if (!snapshot) {
            return { ok: false, error: 'Failed to load room state.' };
        }
        return {
            ok: true,
            data: {
                roomCode: res.roomCode,
                playerId: res.playerId,
                sessionToken: res.sessionToken,
                snapshot,
            },
        };
    }
    onLeaveRoom(client) {
        const binding = this.roomManager.getBinding(client.id);
        if (binding) {
            client.leave(binding.roomCode);
        }
        this.roomManager.leaveRoom(client.id);
        return { ok: true };
    }
    onUpdateRules(client, payload) {
        const res = this.roomManager.updateRules(client.id, payload?.rules ?? {});
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onKickPlayer(client, payload) {
        const res = this.roomManager.kickPlayer(client.id, payload?.targetPlayerId ?? '');
        if (!res.ok)
            return { ok: false, error: res.error };
        if (res.kickedSocketId && res.roomCode) {
            const targetSocket = this.server.sockets.sockets.get(res.kickedSocketId);
            if (targetSocket) {
                targetSocket.emit(shared_1.SOCKET_EVENTS.ROOM_KICKED, {
                    reason: 'You were removed from the room by the host.',
                });
                targetSocket.leave(res.roomCode);
            }
        }
        return { ok: true };
    }
    onStartGame(client) {
        const res = this.roomManager.startGame(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onNextRound(client) {
        const res = this.roomManager.startGame(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onResetScores(client) {
        const res = this.roomManager.resetRoomScores(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onPlayCard(client, payload) {
        const res = this.roomManager.handlePlayCard(client.id, payload?.cardId ?? '', payload?.chosenColor, payload?.callUno);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onDrawCard(client) {
        const res = this.roomManager.handleDrawCard(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onPassTurn(client) {
        const res = this.roomManager.handlePassTurn(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onChooseColor(client, payload) {
        const res = this.roomManager.handleChooseColor(client.id, payload?.color);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onCallUno(client) {
        const res = this.roomManager.handleCallUno(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onCatchUno(client, payload) {
        const res = this.roomManager.handleCatchUno(client.id, payload?.targetPlayerId ?? '');
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onChallengeResponse(client, payload) {
        const res = this.roomManager.handleChallengeResponse(client.id, Boolean(payload?.challenge));
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onDosMatch(client, payload) {
        const res = this.roomManager.handleDosMatch(client.id, payload?.centerCardId ?? '', Array.isArray(payload?.cardIds) ? payload.cardIds : [], payload?.callDos);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onDosPlaceCenter(client, payload) {
        const res = this.roomManager.handleDosPlaceCenter(client.id, payload?.cardId ?? '');
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onDosEndTurn(client) {
        const res = this.roomManager.handleDosEndTurn(client.id);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
    }
    onChatSend(client, payload) {
        const res = this.roomManager.handleChatMessage(client.id, payload?.text ?? '');
        if (!res.ok || !res.room || !res.message) {
            return { ok: false, error: res.error };
        }
        this.server.to(res.room.code).emit(shared_1.SOCKET_EVENTS.CHAT_MESSAGE, res.message);
        return { ok: true };
    }
    onReactionSend(client, payload) {
        const res = this.roomManager.handleReaction(client.id, payload?.emoji ?? '');
        if (!res.ok || !res.room || !res.reaction) {
            return { ok: false, error: res.error };
        }
        this.server.to(res.room.code).emit(shared_1.SOCKET_EVENTS.REACTION_EVENT, res.reaction);
        return { ok: true };
    }
    broadcastRoomState(room) {
        if (!this.server)
            return;
        for (const player of room.players) {
            if (!player.socketId || !player.connected)
                continue;
            const snapshot = (0, uno_engine_1.sanitizeSnapshotForPlayer)(room, player.id);
            this.server.to(player.socketId).emit(shared_1.SOCKET_EVENTS.ROOM_STATE, snapshot);
        }
    }
};
exports.GameGateway = GameGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", socket_io_1.Server)
], GameGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_CREATE),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onCreateRoom", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_JOIN),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onJoinRoom", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_RECONNECT),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onReconnectRoom", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_LEAVE),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onLeaveRoom", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_UPDATE_RULES),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onUpdateRules", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_KICK),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onKickPlayer", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_START),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onStartGame", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_NEXT_ROUND),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onNextRound", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.ROOM_RESET_SCORES),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onResetScores", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_PLAY_CARD),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onPlayCard", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_DRAW_CARD),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onDrawCard", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_PASS_TURN),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onPassTurn", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_CHOOSE_COLOR),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onChooseColor", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_CALL_UNO),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onCallUno", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_CATCH_UNO),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onCatchUno", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_CHALLENGE_RESPONSE),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onChallengeResponse", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_DOS_MATCH),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onDosMatch", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_DOS_PLACE_CENTER),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onDosPlaceCenter", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.GAME_DOS_END_TURN),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onDosEndTurn", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.CHAT_SEND),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onChatSend", null);
__decorate([
    (0, websockets_1.SubscribeMessage)(shared_1.SOCKET_EVENTS.REACTION_SEND),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Object)
], GameGateway.prototype, "onReactionSend", null);
exports.GameGateway = GameGateway = GameGateway_1 = __decorate([
    (0, websockets_1.WebSocketGateway)(),
    __metadata("design:paramtypes", [room_manager_service_1.RoomManagerService])
], GameGateway);
//# sourceMappingURL=game.gateway.js.map