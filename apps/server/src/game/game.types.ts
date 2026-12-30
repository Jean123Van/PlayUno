import {
  ChatMessage,
  DrawStackType,
  FlipSide,
  GameActionLog,
  HouseRules,
  PlayableColor,
  RoomPhase,
  RoundSummary,
  UnoCard,
} from '@uno/shared';

export interface PlayerState {
  id: string;
  sessionToken: string;
  socketId: string | null;
  name: string;
  avatarColor: string;
  isHost: boolean;
  connected: boolean;
  isSpectator: boolean;
  hand: UnoCard[];
  score: number;
  wins: number;
  /** True when the player has called UNO (at 1 card) or DOS (at 2 cards). */
  calledUno: boolean;
  /** True while the player is at the call threshold without calling and can be caught. */
  canBeCaught: boolean;
  disconnectTimer: NodeJS.Timeout | null;
}

export interface PendingChallengeState {
  attackerId: string;
  victimId: string;
  penaltyCount: number;
  previousColor: PlayableColor;
  attackerHadMatchingColor: boolean;
  cardValue: 'wild4' | 'wild2';
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  rules: HouseRules;
  flipSide: FlipSide;
  minPlayers: number;
  maxPlayers: number;
  hostId: string;
  roundNumber: number;
  players: PlayerState[];
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  activeColor: PlayableColor | null;
  currentTurnPlayerId: string | null;
  direction: 1 | -1;
  hasDrawnThisTurn: boolean;
  mustChooseStartingColor: boolean;
  pendingChallenge: PendingChallengeState | null;
  pendingDrawStack: number;
  pendingDrawType: DrawStackType;
  turnDeadlineAt: number | null;
  turnTimer: NodeJS.Timeout | null;
  lastAction: GameActionLog | null;
  roundSummary: RoundSummary | null;
  matchWinnerId: string | null;
  chat: ChatMessage[];
  lastActivityAt: number;
  /** DOS mode turn & table state */
  dosCenterRow: UnoCard[];
  dosBonusDiscards: number;
  dosMatchesThisTurn: number;
  dosDoubleColorBonuses: number;
}

export interface EngineResult {
  ok: boolean;
  error?: string;
}
