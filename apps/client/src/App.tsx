import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChatMessage,
  HouseRules,
  JoinSessionData,
  PlayableColor,
  ReactionEvent,
  RoomSnapshot,
  SOCKET_EVENTS,
} from '@uno/shared';
import {
  loadSavedPlayerName,
  loadStoredSession,
  savePlayerName,
  saveStoredSession,
} from './config';
import { emitWithAck, getSocket } from './socket';
import { isSoundMuted, setSoundMuted, sfx } from './sounds';
import { HomeView } from './views/HomeView';
import { LobbyView } from './views/LobbyView';
import { GameTableView } from './views/GameTableView';
import { ChatDrawer } from './components/ChatDrawer';
import { RoundSummaryModal } from './components/RoundSummaryModal';
import { ToastBanner, ToastItem } from './components/ToastBanner';

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get('room');
  if (queryCode) return queryCode.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const match = window.location.pathname.match(/^\/room\/([A-Za-z0-9]+)$/i);
  return match ? match[1].toUpperCase() : '';
}

export const App: React.FC = () => {
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [muted, setMuted] = useState(isSoundMuted());
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);

  const initialRoomCode = getInitialRoomCodeFromUrl();
  const initialName = loadSavedPlayerName();
  const chatOpenRef = useRef(chatOpen);
  const prevTurnRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<RoomSnapshot['phase'] | null>(null);
  const prevActionIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  const showToast = useCallback((text: string, kind: ToastItem['kind'] = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: `${Date.now()}`, text, kind });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const syncUrlRoom = useCallback((code: string | null) => {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.pathname + url.search);
  }, []);

  const applySnapshot = useCallback((next: RoomSnapshot) => {
    // Play subtle audio cues for state changes.
    if (prevActionIdRef.current && next.lastAction?.id !== prevActionIdRef.current) {
      const actionType = next.lastAction?.type;
      if (
        actionType === 'play' ||
        actionType === 'skip' ||
        actionType === 'reverse' ||
        actionType === 'color' ||
        actionType === 'flip' ||
        actionType === 'match'
      ) {
        sfx.cardPlay();
      } else if (actionType === 'draw') {
        sfx.cardDraw();
      } else if (actionType === 'uno') {
        sfx.uno();
      } else if (actionType === 'catch') {
        sfx.catch();
      }
    }

    if (
      next.phase === 'playing' &&
      next.currentTurnPlayerId === next.myPlayerId &&
      prevTurnRef.current !== next.myPlayerId
    ) {
      sfx.yourTurn();
    }

    if (next.phase === 'round_over' && prevPhaseRef.current === 'playing') {
      sfx.win();
    }

    prevTurnRef.current = next.currentTurnPlayerId;
    prevPhaseRef.current = next.phase;
    prevActionIdRef.current = next.lastAction?.id ?? null;

    setSnapshot(next);
  }, []);

  // Wire up Socket.IO lifecycle & events.
  useEffect(() => {
    const socket = getSocket();

    const tryReconnectSession = async () => {
      const stored = loadStoredSession();
      if (!stored) return;
      const res = await emitWithAck<
        { roomCode: string; sessionToken: string },
        JoinSessionData
      >(SOCKET_EVENTS.ROOM_RECONNECT, {
        roomCode: stored.roomCode,
        sessionToken: stored.sessionToken,
      });
      if (res.ok && res.data) {
        applySnapshot(res.data.snapshot);
        syncUrlRoom(res.data.roomCode);
      } else {
        saveStoredSession(null);
      }
    };

    const handleConnect = () => {
      setConnected(true);
      void tryReconnectSession();
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleRoomState = (next: RoomSnapshot) => {
      applySnapshot(next);
    };

    const handleChatMessage = (msg: ChatMessage) => {
      setSnapshot((curr) => {
        if (!curr) return curr;
        if (curr.chat.some((m) => m.id === msg.id)) return curr;
        return { ...curr, chat: [...curr.chat, msg] };
      });
      if (!chatOpenRef.current && !msg.isSystem) {
        setUnreadChat((c) => c + 1);
        sfx.chat();
      }
    };

    const handleReaction = (reaction: ReactionEvent) => {
      setReactions((prev) => [...prev.slice(-6), reaction]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== reaction.id));
      }, 2400);
    };

    const handleKicked = (payload?: { reason?: string }) => {
      saveStoredSession(null);
      setSnapshot(null);
      syncUrlRoom(null);
      showToast(payload?.reason ?? 'You were kicked from the room.', 'error');
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on(SOCKET_EVENTS.ROOM_STATE, handleRoomState);
    socket.on(SOCKET_EVENTS.CHAT_MESSAGE, handleChatMessage);
    socket.on(SOCKET_EVENTS.REACTION_EVENT, handleReaction);
    socket.on(SOCKET_EVENTS.ROOM_KICKED, handleKicked);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off(SOCKET_EVENTS.ROOM_STATE, handleRoomState);
      socket.off(SOCKET_EVENTS.CHAT_MESSAGE, handleChatMessage);
      socket.off(SOCKET_EVENTS.REACTION_EVENT, handleReaction);
      socket.off(SOCKET_EVENTS.ROOM_KICKED, handleKicked);
    };
  }, [applySnapshot, showToast, syncUrlRoom]);

  const handleCreateRoom = async (playerName: string, rules: Partial<HouseRules>) => {
    setBusy(true);
    savePlayerName(playerName);
    const res = await emitWithAck<
      { playerName: string; rules: Partial<HouseRules> },
      JoinSessionData
    >(SOCKET_EVENTS.ROOM_CREATE, { playerName, rules });
    setBusy(false);

    if (!res.ok || !res.data) {
      showToast(res.error ?? 'Failed to create room.', 'error');
      return;
    }

    saveStoredSession({
      roomCode: res.data.roomCode,
      playerId: res.data.playerId,
      sessionToken: res.data.sessionToken,
    });
    syncUrlRoom(res.data.roomCode);
    applySnapshot(res.data.snapshot);
    showToast(`Room ${res.data.roomCode} created!`, 'success');
  };

  const handleJoinRoom = async (roomCode: string, playerName: string) => {
    setBusy(true);
    savePlayerName(playerName);
    const res = await emitWithAck<
      { roomCode: string; playerName: string },
      JoinSessionData
    >(SOCKET_EVENTS.ROOM_JOIN, { roomCode, playerName });
    setBusy(false);

    if (!res.ok || !res.data) {
      showToast(res.error ?? 'Failed to join room.', 'error');
      return;
    }

    saveStoredSession({
      roomCode: res.data.roomCode,
      playerId: res.data.playerId,
      sessionToken: res.data.sessionToken,
    });
    syncUrlRoom(res.data.roomCode);
    applySnapshot(res.data.snapshot);
  };

  const handleLeave = async () => {
    await emitWithAck(SOCKET_EVENTS.ROOM_LEAVE);
    saveStoredSession(null);
    setSnapshot(null);
    setChatOpen(false);
    setUnreadChat(0);
    syncUrlRoom(null);
    prevTurnRef.current = null;
    prevPhaseRef.current = null;
    prevActionIdRef.current = null;
  };

  const runAction = async <T,>(event: string, payload?: T) => {
    const res = await emitWithAck(event, payload);
    if (!res.ok && res.error) {
      showToast(res.error, 'error');
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  return (
    <div className="app-shell">
      <ToastBanner toast={toast} />

      {!snapshot && (
        <HomeView
          initialName={initialName}
          initialRoomCode={initialRoomCode}
          connected={connected}
          busy={busy}
          onCreate={handleCreateRoom}
          onJoin={handleJoinRoom}
        />
      )}

      {snapshot && snapshot.phase === 'lobby' && (
        <LobbyView
          snapshot={snapshot}
          unreadChat={unreadChat}
          onUpdateRules={(rules) => void runAction(SOCKET_EVENTS.ROOM_UPDATE_RULES, { rules })}
          onStart={() => void runAction(SOCKET_EVENTS.ROOM_START)}
          onKick={(targetPlayerId) =>
            void runAction(SOCKET_EVENTS.ROOM_KICK, { targetPlayerId })
          }
          onResetScores={() => void runAction(SOCKET_EVENTS.ROOM_RESET_SCORES)}
          onLeave={() => void handleLeave()}
          onOpenChat={() => setChatOpen(true)}
          onNotify={(text) => showToast(text, 'success')}
        />
      )}

      {snapshot && (snapshot.phase === 'playing' || snapshot.phase === 'round_over') && (
        <GameTableView
          snapshot={snapshot}
          muted={muted}
          unreadChat={unreadChat}
          reactions={reactions}
          onToggleMute={toggleMute}
          onOpenChat={() => setChatOpen(true)}
          onLeave={() => void handleLeave()}
          onPlayCard={(cardId, chosenColor, callUno) =>
            void runAction(SOCKET_EVENTS.GAME_PLAY_CARD, {
              cardId,
              chosenColor,
              callUno,
            })
          }
          onDrawCard={() => void runAction(SOCKET_EVENTS.GAME_DRAW_CARD)}
          onPassTurn={() => void runAction(SOCKET_EVENTS.GAME_PASS_TURN)}
          onChooseStartingColor={(color: PlayableColor) =>
            void runAction(SOCKET_EVENTS.GAME_CHOOSE_COLOR, { color })
          }
          onCallUno={() => void runAction(SOCKET_EVENTS.GAME_CALL_UNO)}
          onCatchUno={(targetPlayerId) =>
            void runAction(SOCKET_EVENTS.GAME_CATCH_UNO, { targetPlayerId })
          }
          onChallengeResponse={(challenge) =>
            void runAction(SOCKET_EVENTS.GAME_CHALLENGE_RESPONSE, { challenge })
          }
          onDosMatch={(centerCardId, cardIds, callDos) =>
            void runAction(SOCKET_EVENTS.GAME_DOS_MATCH, {
              centerCardId,
              cardIds,
              callDos,
            })
          }
          onDosPlaceCenter={(cardId) =>
            void runAction(SOCKET_EVENTS.GAME_DOS_PLACE_CENTER, { cardId })
          }
          onDosEndTurn={() => void runAction(SOCKET_EVENTS.GAME_DOS_END_TURN)}
          onReaction={(emoji) => void runAction(SOCKET_EVENTS.REACTION_SEND, { emoji })}
        />
      )}

      {snapshot && snapshot.phase === 'round_over' && snapshot.roundSummary && (
        <RoundSummaryModal
          summary={snapshot.roundSummary}
          isHost={snapshot.hostId === snapshot.myPlayerId}
          canStartNext={snapshot.players.length >= snapshot.minPlayers}
          minPlayers={snapshot.minPlayers}
          targetScore={snapshot.rules.targetScore}
          onNextRound={() => void runAction(SOCKET_EVENTS.ROOM_NEXT_ROUND)}
          onResetScores={() => void runAction(SOCKET_EVENTS.ROOM_RESET_SCORES)}
          onLeave={() => void handleLeave()}
        />
      )}

      {snapshot && (
        <ChatDrawer
          open={chatOpen}
          messages={snapshot.chat}
          myPlayerId={snapshot.myPlayerId}
          onClose={() => setChatOpen(false)}
          onSend={(text) => void runAction(SOCKET_EVENTS.CHAT_SEND, { text })}
          onReaction={(emoji) => void runAction(SOCKET_EVENTS.REACTION_SEND, { emoji })}
        />
      )}
    </div>
  );
};
export default App;
