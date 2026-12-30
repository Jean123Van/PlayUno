import React from 'react';
import {
  FlipSide,
  GameVersion,
  PlayableColor,
  UnoCard as UnoCardType,
} from '@uno/shared';
import { UnoCard } from './UnoCard';

export interface FlightItem {
  id: string;
  kind: 'play' | 'draw';
  card?: UnoCardType;
  faceDown?: boolean;
  gameVersion?: GameVersion;
  flipSide?: FlipSide;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startRot: number;
  endRot: number;
  delayMs: number;
  durationMs: number;
  scaleFrom: number;
  scaleTo: number;
}

export interface TableFxItem {
  id: string;
  kind: 'color-wave' | 'flip-wave' | 'dos-match' | 'skip' | 'uno' | 'catch' | 'penalty';
  x: number;
  y: number;
  color?: PlayableColor;
  label?: string;
}

interface CardFlightLayerProps {
  flights: FlightItem[];
  effects: TableFxItem[];
}

export const CardFlightLayer: React.FC<CardFlightLayerProps> = ({ flights, effects }) => {
  if (flights.length === 0 && effects.length === 0) return null;

  return (
    <div className="flight-layer" aria-hidden="true">
      {effects.map((fx) => {
        const style = {
          left: `${fx.x}px`,
          top: `${fx.y}px`,
        } as React.CSSProperties;

        if (fx.kind === 'color-wave') {
          return (
            <div
              key={fx.id}
              className={`fx-color-wave wave-${fx.color ?? 'blue'}`}
              style={style}
            />
          );
        }

        if (fx.kind === 'flip-wave') {
          return (
            <div key={fx.id} className="fx-badge fx-flip" style={style}>
              {fx.label ?? 'FLIP!'}
            </div>
          );
        }

        if (fx.kind === 'dos-match') {
          return (
            <div key={fx.id} className="fx-badge fx-dos-match" style={style}>
              {fx.label ?? 'MATCH!'}
            </div>
          );
        }

        if (fx.kind === 'skip') {
          return (
            <div key={fx.id} className="fx-badge fx-skip" style={style}>
              {fx.label ?? '⊘ SKIPPED'}
            </div>
          );
        }

        if (fx.kind === 'uno') {
          return (
            <div key={fx.id} className="fx-badge fx-uno" style={style}>
              {fx.label ?? 'UNO!'}
            </div>
          );
        }

        if (fx.kind === 'catch') {
          return (
            <div key={fx.id} className="fx-badge fx-catch" style={style}>
              {fx.label ?? 'CAUGHT +2!'}
            </div>
          );
        }

        return (
          <div key={fx.id} className="fx-badge fx-penalty" style={style}>
            {fx.label}
          </div>
        );
      })}

      {flights.map((f) => {
        const midX = (f.fromX + f.toX) / 2;
        const midY = (f.fromY + f.toY) / 2 - (f.kind === 'play' ? 28 : 20);
        const style = {
          '--from-x': `${f.fromX}px`,
          '--from-y': `${f.fromY}px`,
          '--mid-x': `${midX}px`,
          '--mid-y': `${midY}px`,
          '--to-x': `${f.toX}px`,
          '--to-y': `${f.toY}px`,
          '--start-rot': `${f.startRot}deg`,
          '--end-rot': `${f.endRot}deg`,
          '--scale-from': f.scaleFrom,
          '--scale-to': f.scaleTo,
          animationDelay: `${f.delayMs}ms`,
          animationDuration: `${f.durationMs}ms`,
        } as React.CSSProperties;

        return (
          <div
            key={f.id}
            className={`flying-card flying-${f.kind}`}
            style={style}
          >
            <UnoCard
              card={f.card}
              faceDown={f.faceDown}
              gameVersion={f.gameVersion}
              flipSide={f.flipSide}
              size="md"
            />
          </div>
        );
      })}
    </div>
  );
};
