import React from 'react';
import {
  CardFace,
  FlipSide,
  GameVersion,
  UnoCard as UnoCardType,
  getCardFace,
} from '@uno/shared';

interface UnoCardProps {
  card?: UnoCardType;
  faceDown?: boolean;
  gameVersion?: GameVersion;
  flipSide?: FlipSide;
  showReversePip?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  onClick?: () => void;
  style?: React.CSSProperties;
  className?: string;
  title?: string;
}

function renderSymbol(face: CardFace, flipSide: FlipSide) {
  switch (face.value) {
    case 'skip':
      return (
        <svg viewBox="0 0 64 64" className="uno-svg-symbol" aria-hidden="true">
          <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="7" />
          <line x1="17" y1="47" x2="47" y2="17" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
        </svg>
      );
    case 'skip_everyone':
      return (
        <div className="uno-skip-all-symbol" aria-hidden="true">
          <svg viewBox="0 0 64 64" className="uno-svg-symbol">
            <circle cx="32" cy="32" r="23" fill="none" stroke="currentColor" strokeWidth="6" />
            <circle cx="32" cy="32" r="13" fill="none" stroke="currentColor" strokeWidth="5" />
            <line x1="15" y1="49" x2="49" y2="15" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
          </svg>
        </div>
      );
    case 'reverse':
      return (
        <svg viewBox="0 0 64 64" className="uno-svg-symbol" aria-hidden="true">
          <path
            d="M14 24h30l-7-7M50 40H20l7 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'flip':
      return (
        <svg viewBox="0 0 64 64" className="uno-svg-symbol" aria-hidden="true">
          <path
            d="M18 16h20l-6-6M46 48H26l6 6M18 16v22M46 48V26"
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'draw1':
      return <span className="uno-center-text">+1</span>;
    case 'draw2':
      return <span className="uno-center-text">+2</span>;
    case 'draw5':
      return <span className="uno-center-text">+5</span>;
    case 'wild':
      return (
        <div className={`uno-wild-quad ${flipSide === 'dark' ? 'quad-dark' : ''}`} aria-hidden="true">
          <span className={flipSide === 'dark' ? 'q-pink' : 'q-red'} />
          <span className={flipSide === 'dark' ? 'q-orange' : 'q-yellow'} />
          <span className={flipSide === 'dark' ? 'q-purple' : 'q-blue'} />
          <span className={flipSide === 'dark' ? 'q-teal' : 'q-green'} />
        </div>
      );
    case 'wild2':
      return (
        <div className="uno-wild-draw-wrap" aria-hidden="true">
          <div className="uno-wild2-graphic">
            <span className="mini-card mc-red" />
            <span className="mini-card mc-blue" />
          </div>
          <span className="uno-wild-sub">+2</span>
        </div>
      );
    case 'wild4':
      return (
        <div className="uno-wild4-graphic" aria-hidden="true">
          <span className="mini-card mc-yellow" />
          <span className="mini-card mc-blue" />
          <span className="mini-card mc-red" />
          <span className="mini-card mc-green" />
        </div>
      );
    case 'wild_color':
      return (
        <div className="uno-wild-color-graphic" aria-hidden="true">
          <div className="uno-wild-quad quad-dark">
            <span className="q-pink" />
            <span className="q-orange" />
            <span className="q-purple" />
            <span className="q-teal" />
          </div>
          <span className="uno-wild-sub-dark">COLOR</span>
        </div>
      );
    case 'dos2':
      return (
        <div className="dos-wild2-wrap" aria-hidden="true">
          <span className="uno-center-text dos-wild2-num">2</span>
          <span className="dos-wild2-badge">WILD</span>
        </div>
      );
    case 'hash':
      return <span className="uno-center-text dos-hash-text">#</span>;
    default:
      return (
        <span className={`uno-center-text ${face.value === '10' ? 'is-double-digit' : ''}`}>
          {face.value}
        </span>
      );
  }
}

function getCornerLabel(face: CardFace): string {
  switch (face.value) {
    case 'skip':
      return '⊘';
    case 'skip_everyone':
      return '◎';
    case 'reverse':
      return '⇄';
    case 'flip':
      return '⇅';
    case 'draw1':
      return '+1';
    case 'draw2':
      return '+2';
    case 'draw5':
      return '+5';
    case 'wild':
      return 'W';
    case 'wild2':
      return '+2';
    case 'wild4':
      return '+4';
    case 'wild_color':
      return '★';
    case 'dos2':
      return '2';
    case 'hash':
      return '#';
    default:
      return face.value;
  }
}

export const UnoCard: React.FC<UnoCardProps> = ({
  card,
  faceDown = false,
  gameVersion = 'standard',
  flipSide = 'light',
  showReversePip = false,
  size = 'md',
  playable = false,
  dimmed = false,
  selected = false,
  onClick,
  style,
  className = '',
  title,
}) => {
  const isInteractive = Boolean(onClick);
  const Tag = isInteractive ? 'button' : 'div';

  if (faceDown || !card) {
    const isDos = gameVersion === 'dos';
    const isDarkBack = gameVersion === 'flip' && flipSide === 'dark';
    const backWord = isDos ? 'DOS' : gameVersion === 'flip' ? 'FLIP' : 'UNO';
    return (
      <Tag
        type={isInteractive ? 'button' : undefined}
        onClick={onClick}
        title={title}
        style={style}
        className={[
          'uno-card uno-card-back',
          `size-${size}`,
          isDos ? 'back-dos' : '',
          isDarkBack ? 'back-dark-side' : '',
          playable ? 'is-playable' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="uno-card-back-inner">
          <div className="uno-card-back-oval">
            <span>{backWord}</span>
          </div>
        </div>
      </Tag>
    );
  }

  const face = gameVersion === 'flip' ? getCardFace(card, flipSide) : card;
  const otherFace =
    gameVersion === 'flip' && card.darkSide
      ? getCardFace(card, flipSide === 'light' ? 'dark' : 'light')
      : null;
  const corner = getCornerLabel(face);
  const isWild = face.color === 'wild';
  const isDarkFace = gameVersion === 'flip' && flipSide === 'dark';

  return (
    <Tag
      type={isInteractive ? 'button' : undefined}
      onClick={onClick}
      title={title}
      style={style}
      className={[
        'uno-card',
        `color-${face.color}`,
        `size-${size}`,
        isDarkFace ? 'is-dark-face' : '',
        gameVersion === 'dos' ? 'is-dos-card' : '',
        playable ? 'is-playable' : '',
        dimmed ? 'is-dimmed' : '',
        selected ? 'is-selected' : '',
        isInteractive ? 'is-interactive' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="uno-card-inner">
        <span className="uno-corner uno-corner-tl">{corner}</span>
        {showReversePip && otherFace && (
          <span
            className={`flip-reverse-pip pip-${otherFace.color}`}
            title={`Other side: ${otherFace.color}`}
            aria-hidden="true"
          />
        )}
        <div className={`uno-oval ${isWild ? 'uno-oval-wild' : ''}`}>
          <div className="uno-symbol-wrap">{renderSymbol(face, isDarkFace ? 'dark' : 'light')}</div>
        </div>
        <span className="uno-corner uno-corner-br">{corner}</span>
      </div>
    </Tag>
  );
};
