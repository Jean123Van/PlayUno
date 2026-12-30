import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  LogOut,
  MessageSquare,
  Moon,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ALLOWED_REACTIONS,
  COLOR_LABELS,
  DosMatchKind,
  GAME_VERSION_INFO,
  PlayableColor,
  ReactionEvent,
  RoomSnapshot,
  UnoCard as UnoCardType,
  evaluateDosMatch,
  getCardFace,
} from '@uno/shared';
import { UnoCard } from '../components/UnoCard';
import { ColorPickerModal } from '../components/ColorPickerModal';
import {
  CardFlightLayer,
  FlightItem,
  TableFxItem,
} from '../components/CardFlightLayer';

interface GameTableViewProps {
  snapshot: RoomSnapshot;
  muted: boolean;
  unreadChat: number;
  reactions: ReactionEvent[];
  onToggleMute: () => void;
  onOpenChat: () => void;
  onLeave: () => void;
  onPlayCard: (cardId: string, chosenColor?: PlayableColor, callUno?: boolean) => void;
  onDrawCard: () => void;
  onPassTurn: () => void;
  onChooseStartingColor: (color: PlayableColor) => void;
  onCallUno: () => void;
  onCatchUno: (targetPlayerId: string) => void;
  onChallengeResponse: (challenge: boolean) => void;
  onDosMatch: (centerCardId: string, cardIds: string[], callDos?: boolean) => void;
  onDosPlaceCenter: (cardId: string) => void;
  onDosEndTurn: () => void;
  onReaction: (emoji: string) => void;
}

const MATCH_BADGE_LABELS: Record<DosMatchKind, string> = {
  single: 'Match!',
  double: 'Sum Match!',
  single_color: 'Color Bonus!',
  double_color: '2× Color Bonus!',
};

export const GameTableView: React.FC<GameTableViewProps> = ({
  snapshot,
  muted,
  unreadChat,
  reactions,
  onToggleMute,
  onOpenChat,
  onLeave,
  onPlayCard,
  onDrawCard,
  onPassTurn,
  onChooseStartingColor,
  onCallUno,
  onCatchUno,
  onChallengeResponse,
  onDosMatch,
  onDosPlaceCenter,
  onDosEndTurn,
  onReaction,
}) => {
  const [pendingWildCard, setPendingWildCard] = useState<UnoCardType | null>(null);
  const [selectedDosIds, setSelectedDosIds] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [flights, setFlights] = useState<FlightItem[]>([]);
  const [effects, setEffects] = useState<TableFxItem[]>([]);
  const [reversingFx, setReversingFx] = useState(false);
  const [flippingFx, setFlippingFx] = useState(false);
  const [discardBounceKey, setDiscardBounceKey] = useState(0);
  const [drawPulseKey, setDrawPulseKey] = useState(0);
  const [impactedPlayerId, setImpactedPlayerId] = useState<string | null>(null);

  const drawPileRef = useRef<HTMLButtonElement | null>(null);
  const discardPileRef = useRef<HTMLDivElement | null>(null);
  const myHandRef = useRef<HTMLDivElement | null>(null);
  const opponentRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastCardOriginRef = useRef<{ x: number; y: number; cardId: string } | null>(null);
  const lastAnimatedActionIdRef = useRef<string | null>(snapshot.lastAction?.id ?? null);
  const cleanupTimersRef = useRef<number[]>([]);

  const isDos = snapshot.gameVersion === 'dos';
  const isFlip = snapshot.gameVersion === 'flip';
  const flipSide = snapshot.flipSide;
  const versionInfo = GAME_VERSION_INFO[snapshot.gameVersion];
  const callWord = versionInfo.callWord;
  const callThreshold = versionInfo.callThreshold;

  const me = useMemo(
    () => snapshot.players.find((p) => p.id === snapshot.myPlayerId) ?? null,
    [snapshot.players, snapshot.myPlayerId],
  );
  const opponents = useMemo(
    () => snapshot.players.filter((p) => p.id !== snapshot.myPlayerId && !p.isSpectator),
    [snapshot.players, snapshot.myPlayerId],
  );
  const spectators = useMemo(
    () => snapshot.players.filter((p) => p.isSpectator),
    [snapshot.players],
  );
  const playableSet = useMemo(
    () => new Set(snapshot.playableCardIds),
    [snapshot.playableCardIds],
  );

  const isMyTurn = snapshot.currentTurnPlayerId === snapshot.myPlayerId;
  const activeColor: PlayableColor =
    snapshot.activeColor ?? (isFlip && flipSide === 'dark' ? 'purple' : 'blue');
  const currentPlayer = snapshot.players.find(
    (p) => p.id === snapshot.currentTurnPlayerId,
  );

  const showUnoBtn = Boolean(
    me &&
      !me.isSpectator &&
      !me.calledUno &&
      (snapshot.myHand.length === callThreshold ||
        (isMyTurn &&
          (isDos
            ? snapshot.myHand.length === 3 || snapshot.myHand.length === 4
            : snapshot.myHand.length === callThreshold + 1))),
  );

  const myChallengeDecision = Boolean(
    snapshot.pendingChallenge && snapshot.pendingChallenge.victimId === snapshot.myPlayerId,
  );

  // Selected DOS cards resolved against current hand.
  const selectedDosCards = useMemo(() => {
    if (!isDos) return [];
    const byId = new Map(snapshot.myHand.map((c) => [c.id, c]));
    return selectedDosIds.map((id) => byId.get(id)).filter((c): c is UnoCardType => Boolean(c));
  }, [isDos, selectedDosIds, snapshot.myHand]);

  // Prune invalid selected DOS card IDs whenever hand changes or turn ends.
  useEffect(() => {
    if (!isMyTurn || !isDos) {
      setSelectedDosIds([]);
      return;
    }
    const validIds = new Set(snapshot.myHand.map((c) => c.id));
    setSelectedDosIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [isDos, isMyTurn, snapshot.myHand]);

  // Turn countdown tick.
  useEffect(() => {
    if (!snapshot.turnDeadlineAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((snapshot.turnDeadlineAt! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [snapshot.turnDeadlineAt]);

  // Clear pending wild modal if turn changed.
  useEffect(() => {
    if (!isMyTurn) setPendingWildCard(null);
  }, [isMyTurn]);

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  const scheduleCleanup = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      cleanupTimersRef.current = cleanupTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    cleanupTimersRef.current.push(id);
  }, []);

  const getPlayerPoint = useCallback(
    (playerId: string | undefined): { x: number; y: number } => {
      if (!playerId || playerId === snapshot.myPlayerId) {
        const rect = myHandRef.current?.getBoundingClientRect();
        if (rect) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        return { x: window.innerWidth / 2, y: window.innerHeight - 90 };
      }
      const el = opponentRefs.current[playerId];
      if (el) {
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
      return { x: window.innerWidth / 2, y: 120 };
    },
    [snapshot.myPlayerId],
  );

  const getCenterPoint = useCallback(
    (el: HTMLElement | null, fallbackX: number, fallbackY: number) => {
      if (!el) return { x: fallbackX, y: fallbackY };
      const rect = el.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    },
    [],
  );

  // Trigger snappy card flights and special effects whenever a new action arrives.
  useEffect(() => {
    const action = snapshot.lastAction;
    if (!action || action.id === lastAnimatedActionIdRef.current) return;
    lastAnimatedActionIdRef.current = action.id;

    const meta = action.meta;
    if (!meta) return;

    const drawPt = getCenterPoint(
      drawPileRef.current,
      window.innerWidth / 2 - 70,
      window.innerHeight / 2,
    );
    const discardPt = getCenterPoint(
      discardPileRef.current,
      window.innerWidth / 2 + 70,
      window.innerHeight / 2,
    );

    const newFlights: FlightItem[] = [];
    const newEffects: TableFxItem[] = [];
    const nowKey = action.id;

    // 1. Card played onto discard / center pile.
    if (meta.played && meta.card) {
      let fromPt = getPlayerPoint(meta.actorId);
      if (
        meta.actorId === snapshot.myPlayerId &&
        lastCardOriginRef.current &&
        lastCardOriginRef.current.cardId === meta.card.id
      ) {
        fromPt = { x: lastCardOriginRef.current.x, y: lastCardOriginRef.current.y };
        lastCardOriginRef.current = null;
      }

      const endRot = ((action.timestamp % 17) - 8) * 1.1;
      newFlights.push({
        id: `${nowKey}_play`,
        kind: 'play',
        card: meta.card,
        gameVersion: snapshot.gameVersion,
        flipSide: meta.flipWave && meta.flippedTo
          ? (meta.flippedTo === 'dark' ? 'light' : 'dark')
          : snapshot.flipSide,
        fromX: fromPt.x,
        fromY: fromPt.y,
        toX: discardPt.x,
        toY: discardPt.y,
        startRot: meta.actorId === snapshot.myPlayerId ? -6 : 12,
        endRot,
        delayMs: 0,
        durationMs: 320,
        scaleFrom: meta.actorId === snapshot.myPlayerId ? 1.0 : 0.62,
        scaleTo: 1,
      });

      scheduleCleanup(270, () => setDiscardBounceKey((k) => k + 1));
    }

    // 2. Cards drawn from draw pile (staggered for penalties & catches).
    if (meta.drawCount && meta.drawCount > 0 && meta.targetId) {
      const targetPt = getPlayerPoint(meta.targetId);
      const visibleCount = Math.min(meta.drawCount, 8);
      const baseDelay = meta.played ? 150 : 0;

      for (let i = 0; i < visibleCount; i += 1) {
        newFlights.push({
          id: `${nowKey}_draw_${i}`,
          kind: 'draw',
          faceDown: true,
          gameVersion: snapshot.gameVersion,
          flipSide: snapshot.flipSide,
          fromX: drawPt.x,
          fromY: drawPt.y,
          toX: targetPt.x + (i - (visibleCount - 1) / 2) * 5,
          toY: targetPt.y,
          startRot: -4 + i * 2,
          endRot: meta.targetId === snapshot.myPlayerId ? 0 : (i % 2 === 0 ? -8 : 8),
          delayMs: baseDelay + i * 60,
          durationMs: 280,
          scaleFrom: 0.92,
          scaleTo: meta.targetId === snapshot.myPlayerId ? 0.95 : 0.52,
        });
      }

      scheduleCleanup(baseDelay, () => setDrawPulseKey((k) => k + 1));

      if (meta.penaltyDraw) {
        const badgePt = getPlayerPoint(meta.targetId);
        if (action.type === 'catch') {
          newEffects.push({
            id: `${nowKey}_catch`,
            kind: 'catch',
            x: badgePt.x,
            y: badgePt.y - 12,
            label: `CAUGHT +${meta.drawCount}!`,
          });
        } else {
          newEffects.push({
            id: `${nowKey}_pen`,
            kind: 'penalty',
            x: badgePt.x,
            y: badgePt.y - 14,
            label: `+${meta.drawCount}`,
          });
        }
        const hitTarget = meta.targetId;
        scheduleCleanup(baseDelay + 120, () => {
          setImpactedPlayerId(hitTarget);
          scheduleCleanup(460, () =>
            setImpactedPlayerId((curr) => (curr === hitTarget ? null : curr)),
          );
        });
      }
    }

    // 3. Special table effects.
    if (meta.flipWave) {
      setFlippingFx(true);
      scheduleCleanup(620, () => setFlippingFx(false));
      newEffects.push({
        id: `${nowKey}_flip`,
        kind: 'flip-wave',
        x: window.innerWidth / 2,
        y: window.innerHeight / 2 - 20,
        label: meta.flippedTo === 'dark' ? 'DARK SIDE!' : 'LIGHT SIDE!',
      });
    }

    if (meta.dosMatch) {
      const label =
        meta.dosMatch === 'double_color'
          ? '2× COLOR BONUS!'
          : meta.dosMatch === 'single_color'
            ? 'COLOR BONUS!'
            : meta.dosMatch === 'double'
              ? 'SUM MATCH!'
              : 'MATCH!';
      newEffects.push({
        id: `${nowKey}_dos`,
        kind: 'dos-match',
        x: discardPt.x,
        y: discardPt.y - 26,
        label,
      });
    }

    if (meta.colorWave && action.color) {
      newEffects.push({
        id: `${nowKey}_wave`,
        kind: 'color-wave',
        x: discardPt.x,
        y: discardPt.y,
        color: action.color,
      });
    }

    if (meta.reversed) {
      setReversingFx(true);
      scheduleCleanup(480, () => setReversingFx(false));
    }

    if (meta.skipped && !meta.penaltyDraw) {
      if (meta.targetId) {
        const skipPt = getPlayerPoint(meta.targetId);
        newEffects.push({
          id: `${nowKey}_skip`,
          kind: 'skip',
          x: skipPt.x,
          y: skipPt.y - 10,
        });
        const hitTarget = meta.targetId;
        scheduleCleanup(150, () => {
          setImpactedPlayerId(hitTarget);
          scheduleCleanup(450, () =>
            setImpactedPlayerId((curr) => (curr === hitTarget ? null : curr)),
          );
        });
      } else {
        newEffects.push({
          id: `${nowKey}_skipall`,
          kind: 'skip',
          x: window.innerWidth / 2,
          y: window.innerHeight / 2 - 42,
          label: '◎ SKIP EVERYONE!',
        });
      }
    }

    if (action.type === 'uno' && meta.actorId) {
      const unoPt = getPlayerPoint(meta.actorId);
      newEffects.push({
        id: `${nowKey}_uno`,
        kind: 'uno',
        x: unoPt.x,
        y: unoPt.y - 16,
        label: `${callWord}!`,
      });
    }

    if (newFlights.length > 0) {
      setFlights((prev) => [...prev, ...newFlights]);
      const flightIds = new Set(newFlights.map((f) => f.id));
      const maxEnd = Math.max(...newFlights.map((f) => f.delayMs + f.durationMs)) + 60;
      scheduleCleanup(maxEnd, () => {
        setFlights((prev) => prev.filter((f) => !flightIds.has(f.id)));
      });
    }

    if (newEffects.length > 0) {
      setEffects((prev) => [...prev, ...newEffects]);
      const fxIds = new Set(newEffects.map((f) => f.id));
      scheduleCleanup(820, () => {
        setEffects((prev) => prev.filter((f) => !fxIds.has(f.id)));
      });
    }
  }, [
    callWord,
    getCenterPoint,
    getPlayerPoint,
    scheduleCleanup,
    snapshot.flipSide,
    snapshot.gameVersion,
    snapshot.lastAction,
    snapshot.myPlayerId,
  ]);

  const handleCardClick = (card: UnoCardType, e?: React.MouseEvent<HTMLDivElement>) => {
    if (isDos) {
      if (!isMyTurn || me?.isSpectator) return;
      if (e) {
        const rect = e.currentTarget.getBoundingClientRect();
        lastCardOriginRef.current = {
          cardId: card.id,
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
      }
      setSelectedDosIds((prev) => {
        if (prev.includes(card.id)) {
          return prev.filter((id) => id !== card.id);
        }
        const maxSelectable = snapshot.dosBonusDiscards > 0 || (snapshot.hasDrawnThisTurn && snapshot.dosMatchesThisTurn === 0 && !playableSet.has(card.id)) ? 1 : 2;
        if (prev.length >= maxSelectable) {
          return [...prev.slice(1), card.id];
        }
        return [...prev, card.id];
      });
      return;
    }

    if (!playableSet.has(card.id)) return;
    if (e) {
      const rect = e.currentTarget.getBoundingClientRect();
      lastCardOriginRef.current = {
        cardId: card.id,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
    const face = isFlip ? getCardFace(card, flipSide) : card;
    if (face.color === 'wild') {
      setPendingWildCard(card);
    } else {
      onPlayCard(card.id);
    }
  };

  const handleWildColorPicked = (color: PlayableColor) => {
    if (!pendingWildCard) return;
    onPlayCard(pendingWildCard.id, color);
    setPendingWildCard(null);
  };

  const handleDosCenterClick = (centerCard: UnoCardType) => {
    if (!isDos || !isMyTurn || selectedDosCards.length === 0) return;
    const matchKind = evaluateDosMatch(centerCard, selectedDosCards);
    if (!matchKind) return;
    onDosMatch(centerCard.id, selectedDosIds);
    setSelectedDosIds([]);
  };

  const handleDosPlaceSelected = () => {
    if (!isDos || !isMyTurn || selectedDosIds.length !== 1) return;
    onDosPlaceCenter(selectedDosIds[0]);
    setSelectedDosIds([]);
  };

  const tableThemeClass = isDos
    ? 'theme-dos'
    : `theme-color-${activeColor} ${isFlip && flipSide === 'dark' ? 'theme-flip-dark' : ''}`;

  const wildModalTitle = useMemo(() => {
    if (!pendingWildCard) return 'Wild Card';
    const face = isFlip ? getCardFace(pendingWildCard, flipSide) : pendingWildCard;
    switch (face.value) {
      case 'wild4':
        return 'Wild Draw Four';
      case 'wild2':
        return 'Wild Draw Two';
      case 'wild_color':
        return 'Wild Draw Color';
      default:
        return 'Wild Card';
    }
  }, [flipSide, isFlip, pendingWildCard]);

  return (
    <main className={`table-screen ${tableThemeClass} ${flippingFx ? 'is-table-flipping' : ''}`}>
      {/* Top Bar */}
      <header className="top-bar table-top-bar">
        <div className="top-bar-left">
          <span className={`brand-chip chip-${snapshot.gameVersion}`}>{versionInfo.chip}</span>
          <span className="room-pill">
            {snapshot.code} • R{snapshot.roundNumber}
          </span>
          {isFlip && (
            <span className={`flip-side-pill side-${flipSide}`}>
              {flipSide === 'dark' ? <Moon size={13} /> : <Sun size={13} />}
              {flipSide === 'dark' ? 'DARK' : 'LIGHT'}
            </span>
          )}
          {snapshot.pendingDrawStack > 0 && (
            <span className="stack-alert-pill">
              <AlertTriangle size={14} /> Stack +{snapshot.pendingDrawStack}
            </span>
          )}
          {isDos && isMyTurn && snapshot.dosBonusDiscards > 0 && (
            <span className="dos-bonus-pill">
              +{snapshot.dosBonusDiscards} Bonus Discard
            </span>
          )}
        </div>

        <div className="top-bar-right">
          {secondsLeft !== null && (
            <span className={`timer-pill ${secondsLeft <= 5 ? 'is-urgent' : ''}`}>
              {secondsLeft}s
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenChat}>
            <MessageSquare size={15} />
            <span className="hide-xs">Chat</span>
            {unreadChat > 0 && <span className="notif-badge">{unreadChat}</span>}
          </button>
          <button type="button" className="icon-btn" onClick={onLeave} title="Leave room" aria-label="Leave room">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Opponents Row */}
      <section className="opponents-strip" aria-label="Opponents">
        {opponents.map((opp) => {
          const isTurn = snapshot.currentTurnPlayerId === opp.id;
          return (
            <div
              key={opp.id}
              ref={(el) => {
                opponentRefs.current[opp.id] = el;
              }}
              className={[
                'opponent-pod',
                isTurn ? 'is-active-turn' : '',
                !opp.connected ? 'is-offline' : '',
                impactedPlayerId === opp.id ? 'is-impacted' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <div className="opponent-avatar-wrap">
                <div
                  className="avatar-circle avatar-sm"
                  style={{ background: opp.avatarColor }}
                >
                  {opp.name.charAt(0).toUpperCase()}
                </div>
                {opp.isHost && <Crown size={12} className="avatar-crown" />}
                <span className="opponent-card-count">{opp.cardCount}</span>
              </div>

              <div className="opponent-info">
                <span className="opponent-name">{opp.name}</span>
                <span className="opponent-sub">
                  {!opp.connected
                    ? 'Offline'
                    : `${opp.wins}W • ${opp.score}pts`}
                </span>
              </div>

              <div className="mini-hand-visual" aria-hidden="true">
                {Array.from({ length: Math.min(opp.cardCount, 5) }, (_, i) => (
                  <span
                    key={i}
                    className={`mini-card-back ${isDos ? 'is-dos' : ''} ${isFlip && flipSide === 'dark' ? 'is-dark' : ''}`}
                    style={{ marginLeft: i === 0 ? 0 : -11 }}
                  />
                ))}
              </div>

              {opp.calledUno && opp.cardCount === callThreshold && (
                <span className="uno-called-badge">{callWord}!</span>
              )}

              {opp.canBeCaught && !me?.isSpectator && (
                <button
                  type="button"
                  className="catch-btn"
                  onClick={() => onCatchUno(opp.id)}
                >
                  CATCH +2
                </button>
              )}
            </div>
          );
        })}
      </section>

      {/* Center Felt Table */}
      <section className="table-center">
        {isDos ? (
          <div className="dos-table-arena">
            <div className="dos-arena-top">
              <div className="pile-slot">
                <button
                  ref={drawPileRef}
                  key={`draw_${drawPulseKey}`}
                  type="button"
                  className={`draw-pile-btn ${snapshot.canDraw ? 'is-actionable' : ''} ${drawPulseKey > 0 ? 'is-recoil' : ''}`}
                  onClick={snapshot.canDraw ? onDrawCard : undefined}
                  disabled={!snapshot.canDraw}
                  title="Draw a card"
                >
                  <UnoCard
                    faceDown
                    gameVersion="dos"
                    size="md"
                    playable={snapshot.canDraw}
                  />
                  <span className="pile-count-badge">{snapshot.drawPileCount}</span>
                </button>
                <span className="pile-label">
                  {snapshot.canDraw ? 'Draw 1' : 'Deck'}
                </span>
              </div>

              <div className="dos-center-row-wrap" ref={discardPileRef}>
                <span className="dos-row-title">
                  Center Row ({snapshot.dosCenterRow.length})
                </span>
                <div className="dos-center-row">
                  {snapshot.dosCenterRow.length === 0 && (
                    <div className="dos-empty-slot">Cleared!</div>
                  )}
                  {snapshot.dosCenterRow.map((centerCard) => {
                    const matchKind =
                      isMyTurn && selectedDosCards.length > 0
                        ? evaluateDosMatch(centerCard, selectedDosCards)
                        : null;
                    return (
                      <div
                        key={centerCard.id}
                        className={`dos-center-slot ${matchKind ? 'is-matchable' : ''}`}
                      >
                        <UnoCard
                          card={centerCard}
                          gameVersion="dos"
                          size="md"
                          playable={Boolean(matchKind)}
                          onClick={matchKind ? () => handleDosCenterClick(centerCard) : undefined}
                        />
                        {matchKind ? (
                          <span className={`dos-match-badge kind-${matchKind}`}>
                            {MATCH_BADGE_LABELS[matchKind]}
                          </span>
                        ) : (
                          <span className="dos-pile-hint">
                            {COLOR_LABELS[centerCard.color as PlayableColor] ?? 'Wild'}{' '}
                            {centerCard.value === 'dos2'
                              ? '2'
                              : centerCard.value === 'hash'
                                ? '#'
                                : centerCard.value}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`direction-ring color-ring-${activeColor} ${reversingFx ? 'is-reversing' : ''} ${flippingFx ? 'is-flipping' : ''}`}
          >
            <div className={`direction-indicator ${reversingFx ? 'is-reversing' : ''}`}>
              {snapshot.direction === 1 ? <RotateCw size={18} /> : <RotateCcw size={18} />}
              <span>{snapshot.direction === 1 ? 'Clockwise' : 'Counter'}</span>
            </div>

            <div className="piles-row">
              {/* Draw Pile */}
              <div className="pile-slot">
                <button
                  ref={drawPileRef}
                  key={`draw_${drawPulseKey}`}
                  type="button"
                  className={`draw-pile-btn ${snapshot.canDraw ? 'is-actionable' : ''} ${drawPulseKey > 0 ? 'is-recoil' : ''}`}
                  onClick={snapshot.canDraw ? onDrawCard : undefined}
                  disabled={!snapshot.canDraw}
                  title={
                    snapshot.pendingDrawStack > 0
                      ? `Draw ${snapshot.pendingDrawStack} stacked cards`
                      : 'Draw a card'
                  }
                >
                  <UnoCard
                    faceDown
                    gameVersion={snapshot.gameVersion}
                    flipSide={flipSide}
                    size="md"
                    playable={snapshot.canDraw}
                  />
                  <span className="pile-count-badge">
                    {snapshot.pendingDrawStack > 0 && isMyTurn
                      ? `Take +${snapshot.pendingDrawStack}`
                      : `${snapshot.drawPileCount}`}
                  </span>
                </button>
                <span className="pile-label">
                  {snapshot.canDraw
                    ? snapshot.pendingDrawStack > 0
                      ? 'Take Stack'
                      : 'Draw'
                    : 'Deck'}
                </span>
              </div>

              {/* Discard Pile */}
              <div className="pile-slot">
                <div ref={discardPileRef} className="discard-stack">
                  {snapshot.recentDiscards.slice(0, -1).map((card, i) => (
                    <div
                      key={card.id}
                      className="discard-under"
                      style={{
                        transform: `rotate(${(i % 2 === 0 ? -1 : 1) * (6 + i * 3)}deg) translate(${(i - 1) * 3}px, ${(i - 1) * 2}px)`,
                      }}
                    >
                      <UnoCard
                        card={card}
                        gameVersion={snapshot.gameVersion}
                        flipSide={flipSide}
                        size="md"
                      />
                    </div>
                  ))}
                  {snapshot.discardTop && (
                    <div
                      key={`${snapshot.discardTop.id}_${flipSide}_${discardBounceKey}`}
                      className={`discard-top ${discardBounceKey > 0 ? 'is-landed' : ''}`}
                    >
                      <UnoCard
                        card={snapshot.discardTop}
                        gameVersion={snapshot.gameVersion}
                        flipSide={flipSide}
                        size="md"
                      />
                    </div>
                  )}
                </div>
                <span className={`active-color-pill pill-${activeColor}`}>
                  <span className="color-dot" />
                  {COLOR_LABELS[activeColor]}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Turn Status & Action Feed */}
        <div className="status-banner-wrap">
          <div className={`turn-chip ${isMyTurn ? 'is-my-turn' : ''}`}>
            {isDos
              ? isMyTurn
                ? snapshot.dosBonusDiscards > 0
                  ? `Color Bonus! Select 1 card to add to the Center Row (${snapshot.dosBonusDiscards} left).`
                  : selectedDosCards.length > 0
                    ? 'Click a glowing Center Pile to match, or select a 2nd card to sum!'
                    : snapshot.hasDrawnThisTurn && snapshot.dosMatchesThisTurn === 0
                      ? 'Match a center pile, select 1 card to add to center, or End Turn.'
                      : 'Select 1 or 2 cards to match a center pile, or Draw!'
                : `${currentPlayer?.name ?? 'Player'}'s turn`
              : snapshot.mustChooseStartingColor
                ? isMyTurn
                  ? 'Choose the starting color!'
                  : `Waiting for ${currentPlayer?.name ?? 'player'} to pick starting color...`
                : snapshot.pendingChallenge
                  ? myChallengeDecision
                    ? `${snapshot.pendingChallenge.attackerName} played ${snapshot.pendingChallenge.cardValue === 'wild2' ? 'Wild +2' : 'Wild +4'}!`
                    : `Waiting for ${snapshot.pendingChallenge.victimName} to respond...`
                  : isMyTurn
                    ? snapshot.pendingDrawStack > 0
                      ? `Stack +${snapshot.pendingDrawStack}! Play a matching draw card or take it.`
                      : snapshot.hasDrawnThisTurn
                        ? 'Play the card you drew or Pass.'
                        : 'Your turn!'
                    : `${currentPlayer?.name ?? 'Player'}'s turn`}
          </div>

          {snapshot.lastAction && (
            <p className="last-action-text">{snapshot.lastAction.text}</p>
          )}
        </div>

        {/* Floating Reactions */}
        <div className="floating-reactions" aria-hidden="true">
          {reactions.map((r) => (
            <div key={r.id} className="floating-reaction-item">
              <span className="reaction-emoji">{r.emoji}</span>
              <span className="reaction-who">{r.playerName}</span>
            </div>
          ))}
        </div>

        {/* Quick Reaction Bar */}
        <div className="quick-reactions-bar">
          {ALLOWED_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="quick-react-btn"
              onClick={() => onReaction(emoji)}
              title={`React ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </section>

      {/* Bottom Hand & Controls */}
      <footer
        ref={myHandRef}
        className={`hand-dock ${impactedPlayerId === snapshot.myPlayerId ? 'is-impacted' : ''}`}
      >
        {me?.isSpectator ? (
          <div className="spectator-banner">
            Watching this round — you'll automatically join the next round!
          </div>
        ) : (
          <>
            <div className="hand-controls-row">
              <div className="my-meta">
                <span
                  className="avatar-circle avatar-xs"
                  style={{ background: me?.avatarColor ?? '#3b82f6' }}
                >
                  {me?.name.charAt(0).toUpperCase() ?? 'Y'}
                </span>
                <span className="my-name">{me?.name}</span>
                <span className="muted-caption">
                  {snapshot.myHand.length} card{snapshot.myHand.length === 1 ? '' : 's'}
                  {me ? ` • ${me.wins}W • ${me.score}pts` : ''}
                </span>
                {me?.calledUno && snapshot.myHand.length === callThreshold && (
                  <span className="uno-called-badge">{callWord}!</span>
                )}
              </div>

              <div className="action-buttons-right">
                {isDos && isMyTurn && snapshot.dosCanPlaceToCenter && selectedDosIds.length === 1 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleDosPlaceSelected}
                  >
                    {snapshot.dosBonusDiscards > 0 ? 'Discard Bonus Card' : 'Add to Center & End'}
                  </button>
                )}

                {isDos && isMyTurn && selectedDosIds.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedDosIds([])}
                  >
                    Clear Selection
                  </button>
                )}

                {isDos && snapshot.dosCanEndTurn && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onDosEndTurn}
                  >
                    End Turn
                  </button>
                )}

                {!isDos && snapshot.canPass && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onPassTurn}
                  >
                    Pass Turn
                  </button>
                )}

                {showUnoBtn && (
                  <button
                    type="button"
                    className="btn-uno-shout"
                    onClick={onCallUno}
                  >
                    {callWord}!
                  </button>
                )}
              </div>
            </div>

            <div className={`hand-scroll-row ${isMyTurn ? 'is-my-turn' : ''}`}>
              <div className="hand-cards">
                {snapshot.myHand.map((card, idx) => {
                  const isPlayable = playableSet.has(card.id);
                  const isSelected = isDos && selectedDosIds.includes(card.id);
                  const isInteractive = isDos ? isMyTurn : isPlayable;
                  const total = snapshot.myHand.length;
                  const tilt = total > 1 ? ((idx / (total - 1)) - 0.5) * Math.min(total * 2, 14) : 0;
                  return (
                    <div
                      key={card.id}
                      className={`hand-card-slot ${isSelected ? 'is-dos-selected' : ''}`}
                      style={{
                        zIndex: isSelected ? 55 : isPlayable ? 20 + idx : idx + 1,
                        transform: isSelected
                          ? 'translateY(-18px) rotate(0deg) scale(1.06)'
                          : `rotate(${tilt}deg)`,
                      }}
                      onClick={isInteractive ? (e) => handleCardClick(card, e) : undefined}
                    >
                      <UnoCard
                        card={card}
                        gameVersion={snapshot.gameVersion}
                        flipSide={flipSide}
                        showReversePip={isFlip}
                        size="lg"
                        playable={isPlayable && !isSelected}
                        selected={isSelected}
                        dimmed={
                          isMyTurn &&
                          !isPlayable &&
                          !isSelected &&
                          !(isDos && snapshot.dosCanPlaceToCenter)
                        }
                        onClick={isInteractive ? () => {} : undefined}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {spectators.length > 0 && (
          <div className="spectators-footer-note">
            Watching: {spectators.map((s) => s.name).join(', ')}
          </div>
        )}
      </footer>

      <CardFlightLayer flights={flights} effects={effects} />

      {/* Wild color picker when playing a wild card */}
      {pendingWildCard && (
        <ColorPickerModal
          title={wildModalTitle}
          subtitle="Pick the color to continue play"
          flipSide={isFlip ? flipSide : 'light'}
          onSelect={handleWildColorPicked}
          onCancel={() => setPendingWildCard(null)}
        />
      )}

      {/* Wild starting card color picker */}
      {snapshot.mustChooseStartingColor && (
        <ColorPickerModal
          title="Starting Card is Wild!"
          subtitle="Choose the opening color for this round"
          flipSide={isFlip ? flipSide : 'light'}
          onSelect={onChooseStartingColor}
        />
      )}

      {/* Wild +4 / Wild +2 Challenge prompt */}
      {myChallengeDecision && snapshot.pendingChallenge && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Wild Challenge">
          <div className="modal-card challenge-card">
            <div className="challenge-icon">
              <ShieldAlert size={30} />
            </div>
            <h3 className="modal-title">
              {snapshot.pendingChallenge.cardValue === 'wild2' ? 'Wild +2 Played!' : 'Wild +4 Played!'}
            </h3>
            <p className="modal-subtitle">
              <strong>{snapshot.pendingChallenge.attackerName}</strong> played a{' '}
              {snapshot.pendingChallenge.cardValue === 'wild2' ? 'Wild Draw Two' : 'Wild Draw Four'} on{' '}
              <strong>{COLOR_LABELS[snapshot.pendingChallenge.previousColor]}</strong>.
              If they had a {COLOR_LABELS[snapshot.pendingChallenge.previousColor]} card, they draw{' '}
              {snapshot.pendingChallenge.penaltyCount}. If not, you draw{' '}
              {snapshot.pendingChallenge.penaltyCount + 2}!
            </p>
            <div className="challenge-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => onChallengeResponse(true)}
              >
                Challenge Bluff
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={() => onChallengeResponse(false)}
              >
                Accept +{snapshot.pendingChallenge.penaltyCount}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
