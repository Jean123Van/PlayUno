export type GameVersion = 'standard' | 'flip' | 'dos';
export type FlipSide = 'light' | 'dark';

export type LightColor = 'red' | 'yellow' | 'green' | 'blue';
export type DarkColor = 'pink' | 'teal' | 'orange' | 'purple';
export type PlayableColor = LightColor | DarkColor;
export type CardColor = PlayableColor | 'wild';

export type NumberValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10';
export type ActionValue =
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'draw1'
  | 'flip'
  | 'draw5'
  | 'skip_everyone';
export type WildValue =
  | 'wild'
  | 'wild4'
  | 'wild2'
  | 'wild_color'
  | 'dos2'
  | 'hash';
export type CardValue = NumberValue | ActionValue | WildValue;

export interface CardFace {
  color: CardColor;
  value: CardValue;
}

export interface UnoCard {
  id: string;
  color: CardColor;
  value: CardValue;
  /** Present on UNO Flip double-sided cards. */
  darkSide?: CardFace;
}

export type RoomPhase = 'lobby' | 'playing' | 'round_over';

export type DosMatchKind =
  | 'single'
  | 'double'
  | 'single_color'
  | 'double_color';

export interface HouseRules {
  /** Which game edition is played: Standard UNO, UNO Flip, or DOS. */
  gameVersion: GameVersion;
  /** Allow stacking draw cards (+2/+4 in Standard, Draw 1/Wild+2/Draw 5 in Flip). */
  stacking: boolean;
  /** Draw cards until a playable card is drawn (instead of drawing just 1). */
  drawUntilPlayable: boolean;
  /** Allow the next player to challenge Wild +4 (Standard) or Wild Draw 2 (Flip). */
  challengeWild4: boolean;
  /** Turn countdown in seconds (0 = disabled). */
  turnTimerSeconds: 0 | 15 | 30 | 60;
  /** Target score to win the session match (0 = unlimited rounds). */
  targetScore: 0 | 200 | 500;
}

export const DEFAULT_HOUSE_RULES: HouseRules = {
  gameVersion: 'standard',
  stacking: false,
  drawUntilPlayable: false,
  challengeWild4: true,
  turnTimerSeconds: 0,
  targetScore: 0,
};

export interface PlayerPublicView {
  id: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  connected: boolean;
  isSpectator: boolean;
  cardCount: number;
  score: number;
  wins: number;
  calledUno: boolean;
  canBeCaught: boolean;
}

export interface PendingChallengeView {
  attackerId: string;
  attackerName: string;
  victimId: string;
  victimName: string;
  penaltyCount: number;
  previousColor: PlayableColor;
  cardValue: 'wild4' | 'wild2';
}

export interface GameActionMeta {
  /** Player who performed the action. */
  actorId?: string;
  /** Player affected by the action (skipped, penalty draw victim, caught player, etc.). */
  targetId?: string;
  /** Number of cards drawn (for staggered flight animations). */
  drawCount?: number;
  /** Public card placed onto the discard pile (never used for private draws). */
  card?: UnoCard;
  /** True if a card flew into the discard pile on this action. */
  played?: boolean;
  /** True if targetId drew penalty cards from the deck. */
  penaltyDraw?: boolean;
  /** True if targetId was skipped. */
  skipped?: boolean;
  /** True if play direction reversed. */
  reversed?: boolean;
  /** True if this action changed or picked the active color via Wild. */
  colorWave?: boolean;
  /** True if UNO Flip flipped between Light and Dark side. */
  flipWave?: boolean;
  /** The side the table flipped to. */
  flippedTo?: FlipSide;
  /** DOS match kind for celebratory badge FX. */
  dosMatch?: DosMatchKind;
}

export interface GameActionLog {
  id: string;
  type:
    | 'play'
    | 'draw'
    | 'pass'
    | 'skip'
    | 'reverse'
    | 'flip'
    | 'match'
    | 'uno'
    | 'catch'
    | 'challenge'
    | 'color'
    | 'system';
  text: string;
  timestamp: number;
  color?: PlayableColor;
  meta?: GameActionMeta;
}

export interface RoundPlayerResult {
  playerId: string;
  name: string;
  avatarColor: string;
  cardsLeft: number;
  handPoints: number;
  pointsEarned: number;
  totalScore: number;
  wins: number;
  isWinner: boolean;
}

export interface RoundSummary {
  roundNumber: number;
  winnerId: string;
  winnerName: string;
  pointsAwarded: number;
  reason: 'empty_hand' | 'player_left';
  results: RoundPlayerResult[];
  matchWinnerId: string | null;
}

export interface ChatMessage {
  id: string;
  playerId: string | null;
  senderName: string;
  avatarColor?: string;
  text: string;
  isSystem: boolean;
  timestamp: number;
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  gameVersion: GameVersion;
  flipSide: FlipSide;
  rules: HouseRules;
  minPlayers: number;
  maxPlayers: number;
  hostId: string;
  roundNumber: number;
  players: PlayerPublicView[];
  myPlayerId: string;
  myHand: UnoCard[];
  playableCardIds: string[];
  canDraw: boolean;
  canPass: boolean;
  hasDrawnThisTurn: boolean;
  mustChooseStartingColor: boolean;
  pendingChallenge: PendingChallengeView | null;
  pendingDrawStack: number;
  discardTop: UnoCard | null;
  recentDiscards: UnoCard[];
  drawPileCount: number;
  activeColor: PlayableColor | null;
  currentTurnPlayerId: string | null;
  direction: 1 | -1;
  turnDeadlineAt: number | null;
  lastAction: GameActionLog | null;
  roundSummary: RoundSummary | null;
  matchWinnerId: string | null;
  chat: ChatMessage[];
  /** DOS mode state */
  dosCenterRow: UnoCard[];
  dosBonusDiscards: number;
  dosMatchesThisTurn: number;
  dosDoubleColorBonuses: number;
  dosCanEndTurn: boolean;
  dosCanPlaceToCenter: boolean;
}

export interface AckResponse<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface JoinSessionData {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: RoomSnapshot;
}

export interface ReactionEvent {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  timestamp: number;
}

export interface CreateRoomPayload {
  playerName: string;
  rules?: Partial<HouseRules>;
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
}

export interface ReconnectRoomPayload {
  roomCode: string;
  sessionToken: string;
}

export interface PlayCardPayload {
  cardId: string;
  chosenColor?: PlayableColor;
  callUno?: boolean;
}

export interface DosMatchPayload {
  centerCardId: string;
  cardIds: string[];
  callDos?: boolean;
}

export interface DosPlaceCenterPayload {
  cardId: string;
}

export interface ChooseColorPayload {
  color: PlayableColor;
}

export interface ChallengeResponsePayload {
  challenge: boolean;
}

export interface UpdateRulesPayload {
  rules: Partial<HouseRules>;
}

export interface KickPlayerPayload {
  targetPlayerId: string;
}

export interface CatchUnoPayload {
  targetPlayerId: string;
}

export interface ChatSendPayload {
  text: string;
}

export interface ReactionSendPayload {
  emoji: string;
}

export const SOCKET_EVENTS = {
  // Client -> Server
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_RECONNECT: 'room:reconnect',
  ROOM_LEAVE: 'room:leave',
  ROOM_UPDATE_RULES: 'room:update_rules',
  ROOM_KICK: 'room:kick',
  ROOM_START: 'room:start',
  ROOM_NEXT_ROUND: 'room:next_round',
  ROOM_RESET_SCORES: 'room:reset_scores',
  GAME_PLAY_CARD: 'game:play_card',
  GAME_DRAW_CARD: 'game:draw_card',
  GAME_PASS_TURN: 'game:pass_turn',
  GAME_CHOOSE_COLOR: 'game:choose_color',
  GAME_CALL_UNO: 'game:call_uno',
  GAME_CATCH_UNO: 'game:catch_uno',
  GAME_CHALLENGE_RESPONSE: 'game:challenge_response',
  GAME_DOS_MATCH: 'game:dos_match',
  GAME_DOS_PLACE_CENTER: 'game:dos_place_center',
  GAME_DOS_END_TURN: 'game:dos_end_turn',
  CHAT_SEND: 'chat:send',
  REACTION_SEND: 'reaction:send',

  // Server -> Client
  ROOM_STATE: 'room:state',
  ROOM_KICKED: 'room:kicked',
  ROOM_ERROR: 'room:error',
  CHAT_MESSAGE: 'chat:message',
  REACTION_EVENT: 'reaction:event',
} as const;

export const ALLOWED_REACTIONS = ['🔥', '😂', '😱', '😭', '👏', '😈', '👀', '🎉'] as const;
