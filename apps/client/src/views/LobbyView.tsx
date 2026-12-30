import React, { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  MessageSquare,
  Play,
  RotateCcw,
  UserX,
  Users,
} from 'lucide-react';
import { GAME_VERSION_INFO, HouseRules, RoomSnapshot } from '@uno/shared';
import { RulesPanel } from '../components/RulesPanel';

interface LobbyViewProps {
  snapshot: RoomSnapshot;
  unreadChat: number;
  onUpdateRules: (rules: Partial<HouseRules>) => void;
  onStart: () => void;
  onKick: (playerId: string) => void;
  onResetScores: () => void;
  onLeave: () => void;
  onOpenChat: () => void;
  onNotify: (text: string) => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  snapshot,
  unreadChat,
  onUpdateRules,
  onStart,
  onKick,
  onResetScores,
  onLeave,
  onOpenChat,
  onNotify,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isHost = snapshot.hostId === snapshot.myPlayerId;
  const canStart = snapshot.players.length >= snapshot.minPlayers;
  const hasScores = snapshot.players.some((p) => p.score > 0 || p.wins > 0);
  const emptySeats = Math.max(0, snapshot.maxPlayers - snapshot.players.length);
  const versionInfo = GAME_VERSION_INFO[snapshot.gameVersion];

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(snapshot.code);
      setCopiedCode(true);
      onNotify(`Copied room code ${snapshot.code}`);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onNotify(`Room code: ${snapshot.code}`);
    }
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onNotify('Invite link copied to clipboard!');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onNotify(url);
    }
  };

  return (
    <main className="lobby-screen">
      <header className="top-bar">
        <div className="top-bar-left">
          <span className={`brand-chip chip-${snapshot.gameVersion}`}>{versionInfo.chip}</span>
          <span className="room-pill">
            Room <strong>{snapshot.code}</strong>
          </span>
        </div>

        <div className="top-bar-right">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenChat}>
            <MessageSquare size={15} />
            <span>Chat</span>
            {unreadChat > 0 && <span className="notif-badge">{unreadChat}</span>}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLeave}>
            <LogOut size={15} /> Leave
          </button>
        </div>
      </header>

      <div className="lobby-layout">
        <section className="lobby-panel lobby-players-panel">
          <div className="invite-banner">
            <div>
              <span className="invite-label">Share Room Code</span>
              <div className="invite-code-display">{snapshot.code}</div>
            </div>
            <div className="invite-buttons">
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyCode}>
                {copiedCode ? <Check size={15} /> : <Copy size={15} />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={copyInviteLink}>
                {copiedLink ? <Check size={15} /> : <Link2 size={15} />}
                {copiedLink ? 'Copied' : 'Invite Link'}
              </button>
            </div>
          </div>

          <div className="players-header">
            <h3>
              <Users size={18} /> Players ({snapshot.players.length}/{snapshot.maxPlayers})
            </h3>
            <span className="muted-caption">
              Min {snapshot.minPlayers} to start
            </span>
          </div>

          <div className="lobby-player-grid">
            {snapshot.players.map((p) => {
              const isMe = p.id === snapshot.myPlayerId;
              return (
                <div
                  key={p.id}
                  className={`lobby-player-card ${isMe ? 'is-me' : ''} ${!p.connected ? 'is-offline' : ''}`}
                >
                  <div
                    className="avatar-circle"
                    style={{ background: p.avatarColor }}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="lobby-player-meta">
                    <div className="lobby-player-name">
                      <span>{p.name}</span>
                      {isMe && <span className="you-tag">You</span>}
                      {p.isHost && <Crown size={14} className="crown-icon" aria-label="Host" />}
                    </div>
                    <span className="lobby-player-sub">
                      {!p.connected
                        ? 'Reconnecting...'
                        : p.score > 0 || p.wins > 0
                          ? `${p.wins} win${p.wins === 1 ? '' : 's'} • ${p.score} pts`
                          : p.isHost
                            ? 'Room Host'
                            : 'Ready'}
                    </span>
                  </div>
                  {isHost && !isMe && (
                    <button
                      type="button"
                      className="icon-btn danger-hover"
                      onClick={() => onKick(p.id)}
                      title={`Remove ${p.name}`}
                      aria-label={`Remove ${p.name}`}
                    >
                      <UserX size={16} />
                    </button>
                  )}
                </div>
              );
            })}

            {Array.from({ length: emptySeats }, (_, idx) => (
              <div key={`empty_${idx}`} className="lobby-seat-empty">
                Open seat
              </div>
            ))}
          </div>
        </section>

        <aside className="lobby-panel lobby-sidebar">
          <RulesPanel
            rules={snapshot.rules}
            editable={isHost}
            onChange={onUpdateRules}
          />

          <div className="lobby-actions">
            {isHost ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-block"
                  disabled={!canStart}
                  onClick={onStart}
                >
                  <Play size={18} />
                  {snapshot.roundNumber > 0 ? 'Start Next Round' : 'Start Game'}
                </button>
                {!canStart && (
                  <p className="helper-note">
                    Waiting for at least {snapshot.minPlayers - snapshot.players.length} more friend
                    {snapshot.minPlayers - snapshot.players.length === 1 ? '' : 's'} to join.
                  </p>
                )}
                {hasScores && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-block btn-sm"
                    onClick={onResetScores}
                  >
                    <RotateCcw size={14} /> Reset Session Scores
                  </button>
                )}
              </>
            ) : (
              <div className="guest-wait-box">
                Waiting for the host to start the game...
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
};
