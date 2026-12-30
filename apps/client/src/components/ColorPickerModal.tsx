import React from 'react';
import { COLOR_LABELS, FlipSide, PlayableColor, getColorsForSide } from '@uno/shared';

interface ColorPickerModalProps {
  title: string;
  subtitle?: string;
  flipSide?: FlipSide;
  onSelect: (color: PlayableColor) => void;
  onCancel?: () => void;
}

export const ColorPickerModal: React.FC<ColorPickerModalProps> = ({
  title,
  subtitle,
  flipSide = 'light',
  onSelect,
  onCancel,
}) => {
  const colors = getColorsForSide(flipSide);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-card color-picker-card">
        <h3 className="modal-title">{title}</h3>
        {subtitle && <p className="modal-subtitle">{subtitle}</p>}
        <div className="color-picker-grid">
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              className={`color-choice-btn choice-${color}`}
              onClick={() => onSelect(color)}
            >
              <span>{COLOR_LABELS[color]}</span>
            </button>
          ))}
        </div>
        {onCancel && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};
