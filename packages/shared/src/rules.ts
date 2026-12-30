import {
  CardColor,
  CardFace,
  CardValue,
  DarkColor,
  DosMatchKind,
  FlipSide,
  GameVersion,
  HouseRules,
  LightColor,
  PlayableColor,
  UnoCard,
} from './types';

export const GAME_VERSIONS: readonly GameVersion[] = ['standard', 'flip', 'dos'];

export interface GameVersionMeta {
  id: GameVersion;
  label: string;
  chip: string;
  callWord: string;
  callThreshold: number;
  tagline: string;
  deckSize: number;
}

export const GAME_VERSION_INFO: Record<GameVersion, GameVersionMeta> = {
  standard: {
    id: 'standard',
    label: 'Classic UNO',
    chip: 'UNO',
    callWord: 'UNO',
    callThreshold: 1,
    tagline: 'Original 108-card deck • Skip, Reverse, +2, Wild +4',
    deckSize: 108,
  },
  flip: {
    id: 'flip',
    label: 'UNO Flip!',
    chip: 'FLIP',
    callWord: 'UNO',
    callThreshold: 1,
    tagline: 'Double-sided Light & Dark decks • +5, Skip Everyone, Wild Draw Color',
    deckSize: 112,
  },
  dos: {
    id: 'dos',
    label: 'DOS',
    chip: 'DOS',
    callWord: 'DOS',
    callThreshold: 2,
    tagline: '2 center piles • Single & sum matches • Color match bonuses',
    deckSize: 108,
  },
};

export const LIGHT_COLORS: readonly LightColor[] = [
  'red',
  'yellow',
  'green',
  'blue',
];

export const DARK_COLORS: readonly DarkColor[] = [
  'pink',
  'teal',
  'orange',
  'purple',
];

export const PLAYABLE_COLORS: readonly PlayableColor[] = LIGHT_COLORS;

export function getColorsForSide(side: FlipSide): readonly PlayableColor[] {
  return side === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}

export const COLOR_LABELS: Record<PlayableColor, string> = {
  red: 'Red',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  teal: 'Teal',
  orange: 'Orange',
  purple: 'Purple',
};

export const AVATAR_PALETTE: readonly string[] = [
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#84cc16',
  '#14b8a6',
];

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type DrawStackType = 'draw2' | 'wild4' | 'draw1' | 'wild2' | 'draw5' | null;

export function getCardFace(card: UnoCard, side: FlipSide = 'light'): CardFace {
  if (side === 'dark' && card.darkSide) {
    return card.darkSide;
  }
  return { color: card.color, value: card.value };
}

export function getCardPoints(
  card: UnoCard,
  gameVersion: GameVersion = 'standard',
  flipSide: FlipSide = 'light',
): number {
  const face = gameVersion === 'flip' ? getCardFace(card, flipSide) : card;
  switch (face.value) {
    case 'wild_color':
      return 60;
    case 'wild4':
    case 'wild2':
      return 50;
    case 'wild':
      return gameVersion === 'flip' ? 40 : 50;
    case 'hash':
      return 40;
    case 'skip_everyone':
      return 30;
    case 'dos2':
      return 20;
    case 'skip':
    case 'reverse':
    case 'draw2':
    case 'draw5':
    case 'flip':
      return 20;
    case 'draw1':
      return 10;
    default:
      return Number(face.value);
  }
}

export function getHandPoints(
  hand: UnoCard[],
  gameVersion: GameVersion = 'standard',
  flipSide: FlipSide = 'light',
): number {
  return hand.reduce(
    (sum, card) => sum + getCardPoints(card, gameVersion, flipSide),
    0,
  );
}

export function isWildCard(card: UnoCard, side: FlipSide = 'light'): boolean {
  const face = getCardFace(card, side);
  return (
    face.color === 'wild' ||
    face.value === 'wild' ||
    face.value === 'wild4' ||
    face.value === 'wild2' ||
    face.value === 'wild_color'
  );
}

export function isDrawCard(card: UnoCard, side: FlipSide = 'light'): boolean {
  const face = getCardFace(card, side);
  return (
    face.value === 'draw2' ||
    face.value === 'wild4' ||
    face.value === 'draw1' ||
    face.value === 'wild2' ||
    face.value === 'draw5' ||
    face.value === 'wild_color'
  );
}

export function canPlayCard(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: PlayableColor,
  options: {
    pendingDrawStack: number;
    pendingDrawType: DrawStackType;
    rules: HouseRules;
    flipSide?: FlipSide;
  },
): boolean {
  const side = options.flipSide ?? 'light';
  const face = getCardFace(card, side);
  const topFace = getCardFace(topCard, side);

  // When facing an active draw stack (only possible when stacking is enabled)
  if (options.pendingDrawStack > 0) {
    if (!options.rules.stacking) {
      return false;
    }
    if (options.rules.gameVersion === 'flip') {
      if (side === 'light') {
        if (options.pendingDrawType === 'draw1') {
          return face.value === 'draw1' || face.value === 'wild2';
        }
        if (options.pendingDrawType === 'wild2') {
          return face.value === 'wild2';
        }
      } else {
        if (options.pendingDrawType === 'draw5') {
          return face.value === 'draw5';
        }
      }
      return false;
    }

    if (options.pendingDrawType === 'draw2') {
      return face.value === 'draw2' || face.value === 'wild4';
    }
    if (options.pendingDrawType === 'wild4') {
      return face.value === 'wild4';
    }
    return false;
  }

  if (face.color === 'wild') {
    return true;
  }
  if (face.color === activeColor) {
    return true;
  }
  if (face.value === topFace.value && topFace.color !== 'wild') {
    return true;
  }
  return false;
}

export function createStandardDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  const pushCard = (color: CardColor, value: CardValue) => {
    seq += 1;
    deck.push({ id: `c_${seq}_${color}_${value}`, color, value });
  };

  for (const color of LIGHT_COLORS) {
    pushCard(color, '0');
    for (const num of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const) {
      pushCard(color, num);
      pushCard(color, num);
    }
    for (const action of ['skip', 'reverse', 'draw2'] as const) {
      pushCard(color, action);
      pushCard(color, action);
    }
  }

  for (let i = 0; i < 4; i += 1) {
    pushCard('wild', 'wild');
    pushCard('wild', 'wild4');
  }

  return deck;
}

/**
 * Official 112-card UNO Flip deck.
 * Light faces and Dark faces are generated separately and paired 1-to-1
 * so flipping transforms every player's hand and pile unpredictably.
 */
export function createFlipDeck(): UnoCard[] {
  const lightFaces: CardFace[] = [];
  const darkFaces: CardFace[] = [];

  for (const color of LIGHT_COLORS) {
    for (const num of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const) {
      lightFaces.push({ color, value: num });
      lightFaces.push({ color, value: num });
    }
    for (const action of ['draw1', 'skip', 'reverse', 'flip'] as const) {
      lightFaces.push({ color, value: action });
      lightFaces.push({ color, value: action });
    }
  }
  for (let i = 0; i < 4; i += 1) {
    lightFaces.push({ color: 'wild', value: 'wild' });
    lightFaces.push({ color: 'wild', value: 'wild2' });
  }

  for (const color of DARK_COLORS) {
    for (const num of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const) {
      darkFaces.push({ color, value: num });
      darkFaces.push({ color, value: num });
    }
    for (const action of ['draw5', 'skip_everyone', 'reverse', 'flip'] as const) {
      darkFaces.push({ color, value: action });
      darkFaces.push({ color, value: action });
    }
  }
  for (let i = 0; i < 4; i += 1) {
    darkFaces.push({ color: 'wild', value: 'wild' });
    darkFaces.push({ color: 'wild', value: 'wild_color' });
  }

  // Deterministic permutation using golden-ratio stride; server also shuffles deal order.
  // Randomization of pairing is handled in server's `pairFlipDeckFaces` when starting a round.
  return lightFaces.map((light, idx) => {
    const dark = darkFaces[(idx * 37 + 13) % darkFaces.length];
    return {
      id: `f_${idx + 1}_${light.color}_${light.value}`,
      color: light.color,
      value: light.value,
      darkSide: dark,
    };
  });
}

/**
 * Official 108-card DOS deck.
 * Per color: 3× (1,3,4,5), 2× (6,7,8,9,10), 2× Wild '#' = 24 × 4 = 96
 * Plus 12 Wild DOS cards (always value 2, matches any color) = 108 cards.
 */
export function createDosDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  const pushCard = (color: CardColor, value: CardValue) => {
    seq += 1;
    deck.push({ id: `d_${seq}_${color}_${value}`, color, value });
  };

  for (const color of LIGHT_COLORS) {
    for (const num of ['1', '3', '4', '5'] as const) {
      pushCard(color, num);
      pushCard(color, num);
      pushCard(color, num);
    }
    for (const num of ['6', '7', '8', '9', '10'] as const) {
      pushCard(color, num);
      pushCard(color, num);
    }
    pushCard(color, 'hash');
    pushCard(color, 'hash');
  }

  for (let i = 0; i < 12; i += 1) {
    pushCard('wild', 'dos2');
  }

  return deck;
}

/* ============ DOS Matching Helpers (shared by server & client) ============ */

export function getDosNumericValue(card: UnoCard): number | null {
  if (card.value === 'dos2') return 2;
  if (card.value === 'hash') return null; // Wild #: represents any integer 1..10
  const n = Number(card.value);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}

function dosCardMatchesColor(card: UnoCard, center: UnoCard): boolean {
  // Wild DOS matches any color!
  if (card.color === 'wild' || center.color === 'wild') {
    return true;
  }
  return card.color === center.color;
}

/**
 * Evaluates whether 1 or 2 cards from a player's hand can match a DOS center card.
 * Returns the match kind (including color-bonus status) or null if invalid.
 */
export function evaluateDosMatch(
  center: UnoCard,
  cards: UnoCard[],
): DosMatchKind | null {
  if (cards.length < 1 || cards.length > 2) return null;

  const targetNum = getDosNumericValue(center);
  const centerIsWildHash = center.value === 'hash';

  if (cards.length === 1) {
    const c = cards[0];
    const num = getDosNumericValue(c);
    const numberOk =
      centerIsWildHash || c.value === 'hash' || (num !== null && targetNum !== null && num === targetNum);
    if (!numberOk) return null;
    return dosCardMatchesColor(c, center) ? 'single_color' : 'single';
  }

  // Double match: two cards whose values sum to targetNum (Wild # can be any integer 1..10)
  const [a, b] = cards;
  const na = getDosNumericValue(a);
  const nb = getDosNumericValue(b);

  let numberOk = false;
  if (centerIsWildHash) {
    // Center # can stand for any 1..10; allow any pair that can sum to <= 10
    const minSum = (na ?? 1) + (nb ?? 1);
    numberOk = minSum <= 10;
  } else if (targetNum !== null) {
    if (na !== null && nb !== null) {
      numberOk = na + nb === targetNum;
    } else if (na === null && nb !== null) {
      // a is # (1..10)
      const needed = targetNum - nb;
      numberOk = needed >= 1 && needed <= 10;
    } else if (na !== null && nb === null) {
      const needed = targetNum - na;
      numberOk = needed >= 1 && needed <= 10;
    } else {
      // Both # -> min sum is 2, max is 20
      numberOk = targetNum >= 2 && targetNum <= 20;
    }
  }

  if (!numberOk) return null;

  const bothMatchColor =
    dosCardMatchesColor(a, center) && dosCardMatchesColor(b, center);
  return bothMatchColor ? 'double_color' : 'double';
}

/**
 * Returns IDs of cards in `hand` that can participate in at least one legal match
 * against any card currently in `centerRow`.
 */
export function getDosPlayableCardIds(
  hand: UnoCard[],
  centerRow: UnoCard[],
): string[] {
  const playable = new Set<string>();
  for (const center of centerRow) {
    for (let i = 0; i < hand.length; i += 1) {
      if (evaluateDosMatch(center, [hand[i]])) {
        playable.add(hand[i].id);
      }
      for (let j = i + 1; j < hand.length; j += 1) {
        if (evaluateDosMatch(center, [hand[i], hand[j]])) {
          playable.add(hand[i].id);
          playable.add(hand[j].id);
        }
      }
    }
  }
  return Array.from(playable);
}

export function getCardDisplayLabel(
  card: UnoCard,
  side: FlipSide = 'light',
): string {
  const face = getCardFace(card, side);
  switch (face.value) {
    case 'skip':
      return 'Skip';
    case 'skip_everyone':
      return 'Skip All';
    case 'reverse':
      return 'Reverse';
    case 'flip':
      return 'Flip';
    case 'draw1':
      return '+1';
    case 'draw2':
      return '+2';
    case 'draw5':
      return '+5';
    case 'wild':
      return 'Wild';
    case 'wild2':
      return 'Wild +2';
    case 'wild4':
      return 'Wild +4';
    case 'wild_color':
      return 'Wild Color';
    case 'dos2':
      return 'Wild 2';
    case 'hash':
      return '#';
    default:
      return face.value;
  }
}

export function describeCard(
  card: UnoCard,
  side: FlipSide = 'light',
): string {
  const face = getCardFace(card, side);
  const label = getCardDisplayLabel(card, side);
  if (face.color === 'wild') {
    return label;
  }
  const colorName = COLOR_LABELS[face.color];
  return `${colorName} ${label}`;
}
