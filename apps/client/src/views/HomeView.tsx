import React, { useState } from 'react';
import { ArrowRight, Plus, Users } from 'lucide-react';
import {
  DEFAULT_HOUSE_RULES,
  GAME_VERSIONS,
  GAME_VERSION_INFO,
  GameVersion,
  HouseRules,
} from '@uno/shared';
import { UnoCard } from '../components/UnoCard';

interface HomeViewProps {
  initialName: string;
  initialRoomCode: string;
  connected: boolean;
  busy: boolean;
  onCreate: (name: string, rules: Partial<HouseRules>) => void;
  onJoin: (code: string, name: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  initialName,
  initialRoomCode,
  connected,
  busy,
  onCreate,
  onJoin,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [name, setName] = useState(initialName);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [gameVersion, setGameVersion] = useState<GameVersion>('standard');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    if (tab === 'create') {
      onCreate(trimmedName, { ...DEFAULT_HOUSE_RULES, gameVersion });
    } else {
      const code = roomCode.trim().toUpperCase();
      if (!code) return;
      onJoin(code, trimmedName);
    }
  };

  return (
    <main className="home-screen">
      <div className="home-glow" aria-hidden="true" />

      <div className="home-content">
        <div className="home-hero">
          <div className="logo-fan" aria-hidden="true">
            <UnoCard
              card={{ id: 'l1', color: 'red', value: '7' }}
              size="sm"
              className="fan-left"
            />
            <UnoCard
              card={{ id: 'l2', color: 'wild', value: 'wild4' }}
              size="sm"
              className="fan-center"
            />
            <UnoCard
              card={{ id: 'l3', color: 'blue', value: 'reverse' }}
              size="sm"
              className="fan-right"
            />
          </div>

          <h1 className="brand-title">
            <span className="brand-uno">UNO</span>
            <span className="brand-sub">With Friends</span>
          </h1>
          <p className="brand-tagline">
            2–10 players • Instant private rooms • Zero accounts or database
          </p>
        </div>

        <section className="home-card">
          <div className="tab-switch" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'create'}
              className={`tab-btn ${tab === 'create' ? 'is-active' : ''}`}
              onClick={() => setTab('create')}
            >
              <Plus size={16} /> Create Room
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'join'}
              className={`tab-btn ${tab === 'join' ? 'is-active' : ''}`}
              onClick={() => setTab('join')}
            >
              <Users size={16} /> Join Room
            </button>
          </div>

          <form className="home-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <label htmlFor="player-name">Your Name</label>
              <input
                id="player-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex"
                maxLength={20}
                autoComplete="nickname"
                required
              />
            </div>

            {tab === 'create' && (
              <div className="field-group">
                <label>Game Version</label>
                <div className="version-picker-row" role="radiogroup" aria-label="Game version">
                  {GAME_VERSIONS.map((v) => {
                    const info = GAME_VERSION_INFO[v];
                    const active = gameVersion === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`version-pill-btn ver-${v} ${active ? 'is-active' : ''}`}
                        onClick={() => setGameVersion(v)}
                      >
                        <strong>{info.chip}</strong>
                        <span>{info.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="version-hint">{GAME_VERSION_INFO[gameVersion].tagline}</p>
              </div>
            )}

            {tab === 'join' && (
              <div className="field-group">
                <label htmlFor="room-code">Room Code</label>
                <input
                  id="room-code"
                  type="text"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="e.g. K7P4M"
                  maxLength={8}
                  className="code-input"
                  autoComplete="off"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-block"
              disabled={busy || !connected || !name.trim() || (tab === 'join' && !roomCode.trim())}
            >
              {tab === 'create' ? 'Create Game Room' : 'Join Game Room'}
              <ArrowRight size={18} />
            </button>
          </form>

          <div className="connection-pill">
            <span className={`conn-dot ${connected ? 'is-online' : 'is-offline'}`} />
            {connected ? 'Connected to game server' : 'Connecting to game server...'}
          </div>
        </section>
      </div>
    </main>
  );
};
