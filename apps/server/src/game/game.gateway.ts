import { Logger, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  AckResponse,
  CatchUnoPayload,
  ChallengeResponsePayload,
  ChatSendPayload,
  ChooseColorPayload,
  CreateRoomPayload,
  DosMatchPayload,
  DosPlaceCenterPayload,
  JoinRoomPayload,
  JoinSessionData,
  KickPlayerPayload,
  PlayCardPayload,
  ReactionSendPayload,
  ReconnectRoomPayload,
  SOCKET_EVENTS,
  UpdateRulesPayload,
} from '@uno/shared';
import { RoomState } from './game.types';
import { RoomManagerService } from './room-manager.service';
import { sanitizeSnapshotForPlayer } from './uno-engine';

@WebSocketGateway()
export class GameGateway implements OnGatewayDisconnect, OnModuleInit {
  private readonly logger = new Logger(GameGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(private readonly roomManager: RoomManagerService) {}

  onModuleInit(): void {
    this.roomManager.setStateListener((room) => this.broadcastRoomState(room));
  }

  handleDisconnect(client: Socket): void {
    this.roomManager.handleDisconnect(client.id);
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_CREATE)
  onCreateRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: CreateRoomPayload,
  ): AckResponse<JoinSessionData> {
    const res = this.roomManager.createRoom(
      client.id,
      payload?.playerName ?? '',
      payload?.rules,
    );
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

  @SubscribeMessage(SOCKET_EVENTS.ROOM_JOIN)
  onJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinRoomPayload,
  ): AckResponse<JoinSessionData> {
    const res = this.roomManager.joinRoom(
      client.id,
      payload?.roomCode ?? '',
      payload?.playerName ?? '',
    );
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

  @SubscribeMessage(SOCKET_EVENTS.ROOM_RECONNECT)
  onReconnectRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ReconnectRoomPayload,
  ): AckResponse<JoinSessionData> {
    const res = this.roomManager.reconnectRoom(
      client.id,
      payload?.roomCode ?? '',
      payload?.sessionToken ?? '',
    );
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

  @SubscribeMessage(SOCKET_EVENTS.ROOM_LEAVE)
  onLeaveRoom(@ConnectedSocket() client: Socket): AckResponse {
    const binding = this.roomManager.getBinding(client.id);
    if (binding) {
      client.leave(binding.roomCode);
    }
    this.roomManager.leaveRoom(client.id);
    return { ok: true };
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_UPDATE_RULES)
  onUpdateRules(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: UpdateRulesPayload,
  ): AckResponse {
    const res = this.roomManager.updateRules(client.id, payload?.rules ?? {});
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_KICK)
  onKickPlayer(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: KickPlayerPayload,
  ): AckResponse {
    const res = this.roomManager.kickPlayer(
      client.id,
      payload?.targetPlayerId ?? '',
    );
    if (!res.ok) return { ok: false, error: res.error };

    if (res.kickedSocketId && res.roomCode) {
      const targetSocket = this.server.sockets.sockets.get(res.kickedSocketId);
      if (targetSocket) {
        targetSocket.emit(SOCKET_EVENTS.ROOM_KICKED, {
          reason: 'You were removed from the room by the host.',
        });
        targetSocket.leave(res.roomCode);
      }
    }
    return { ok: true };
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_START)
  onStartGame(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.startGame(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_NEXT_ROUND)
  onNextRound(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.startGame(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_RESET_SCORES)
  onResetScores(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.resetRoomScores(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_PLAY_CARD)
  onPlayCard(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: PlayCardPayload,
  ): AckResponse {
    const res = this.roomManager.handlePlayCard(
      client.id,
      payload?.cardId ?? '',
      payload?.chosenColor,
      payload?.callUno,
    );
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_DRAW_CARD)
  onDrawCard(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.handleDrawCard(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_PASS_TURN)
  onPassTurn(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.handlePassTurn(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_CHOOSE_COLOR)
  onChooseColor(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ChooseColorPayload,
  ): AckResponse {
    const res = this.roomManager.handleChooseColor(client.id, payload?.color);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_CALL_UNO)
  onCallUno(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.handleCallUno(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_CATCH_UNO)
  onCatchUno(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: CatchUnoPayload,
  ): AckResponse {
    const res = this.roomManager.handleCatchUno(
      client.id,
      payload?.targetPlayerId ?? '',
    );
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_CHALLENGE_RESPONSE)
  onChallengeResponse(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ChallengeResponsePayload,
  ): AckResponse {
    const res = this.roomManager.handleChallengeResponse(
      client.id,
      Boolean(payload?.challenge),
    );
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_DOS_MATCH)
  onDosMatch(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: DosMatchPayload,
  ): AckResponse {
    const res = this.roomManager.handleDosMatch(
      client.id,
      payload?.centerCardId ?? '',
      Array.isArray(payload?.cardIds) ? payload.cardIds : [],
      payload?.callDos,
    );
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_DOS_PLACE_CENTER)
  onDosPlaceCenter(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: DosPlaceCenterPayload,
  ): AckResponse {
    const res = this.roomManager.handleDosPlaceCenter(
      client.id,
      payload?.cardId ?? '',
    );
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.GAME_DOS_END_TURN)
  onDosEndTurn(@ConnectedSocket() client: Socket): AckResponse {
    const res = this.roomManager.handleDosEndTurn(client.id);
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  @SubscribeMessage(SOCKET_EVENTS.CHAT_SEND)
  onChatSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ChatSendPayload,
  ): AckResponse {
    const res = this.roomManager.handleChatMessage(client.id, payload?.text ?? '');
    if (!res.ok || !res.room || !res.message) {
      return { ok: false, error: res.error };
    }
    this.server.to(res.room.code).emit(SOCKET_EVENTS.CHAT_MESSAGE, res.message);
    return { ok: true };
  }

  @SubscribeMessage(SOCKET_EVENTS.REACTION_SEND)
  onReactionSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ReactionSendPayload,
  ): AckResponse {
    const res = this.roomManager.handleReaction(client.id, payload?.emoji ?? '');
    if (!res.ok || !res.room || !res.reaction) {
      return { ok: false, error: res.error };
    }
    this.server.to(res.room.code).emit(SOCKET_EVENTS.REACTION_EVENT, res.reaction);
    return { ok: true };
  }

  private broadcastRoomState(room: RoomState): void {
    if (!this.server) return;
    for (const player of room.players) {
      if (!player.socketId || !player.connected) continue;
      const snapshot = sanitizeSnapshotForPlayer(room, player.id);
      this.server.to(player.socketId).emit(SOCKET_EVENTS.ROOM_STATE, snapshot);
    }
  }
}
