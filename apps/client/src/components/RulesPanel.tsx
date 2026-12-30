import React from 'react';
import {
  GAME_VERSIONS,
  GAME_VERSION_INFO,
  HouseRules,
} from '@uno/shared';

interface RulesPanelProps {
  rules: HouseRules;
  editable: boolean;
  onChange: (patch: Partial<HouseRules>) => void;
}

export const RulesPanel: React.FC<RulesPanelProps> = ({ rules, editable, onChange }) => {
  const isDos = rules.gameVersion === 'dos';
  const isFlip = rules.gameVersion === 'flip';

  return (
    <div className="rules-panel">
      <div className="rules-panel-header">
        <h4>Game Mode & Rules</h4>
        <span className="badge-soft">{editable ? 'Host can edit' : 'Read-only'}</span>
      </div>

      <div className="version-selector-block">
        <div className="version-picker-row" role="radiogroup" aria-label="Game version">
          {GAME_VERSIONS.map((v) => {
            const info = GAME_VERSION_INFO[v];
            const active = rules.gameVersion === v;
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!editable}
                className={`version-pill-btn ver-${v} ${active ? 'is-active' : ''}`}
                onClick={() => onChange({ gameVersion: v })}
              >
                <strong>{info.chip}</strong>
                <span>{info.label}</span>
              </button>
            );
          })}
        </div>
        <p className="version-hint">{GAME_VERSION_INFO[rules.gameVersion].tagline}</p>
      </div>

      {!isDos && (
        <>
          <label className={`rule-toggle ${!editable ? 'is-disabled' : ''}`}>
            <div>
              <strong>Stack Draw Cards</strong>
              <span>
                {isFlip
                  ? 'Stack +1/+2 on Light side, +5 on Dark side'
                  : 'Stack +2 on +2, +4 on +4, or +4 on +2'}
              </span>
            </div>
            <input
              type="checkbox"
              checked={rules.stacking}
              disabled={!editable}
              onChange={(e) => onChange({ stacking: e.target.checked })}
            />
          </label>

          <label className={`rule-toggle ${!editable ? 'is-disabled' : ''}`}>
            <div>
              <strong>Draw Until Playable</strong>
              <span>Keep drawing when stuck instead of drawing 1</span>
            </div>
            <input
              type="checkbox"
              checked={rules.drawUntilPlayable}
              disabled={!editable}
              onChange={(e) => onChange({ drawUntilPlayable: e.target.checked })}
            />
          </label>

          <label className={`rule-toggle ${!editable ? 'is-disabled' : ''}`}>
            <div>
              <strong>{isFlip ? 'Wild +2 Challenge' : 'Wild +4 Challenge'}</strong>
              <span>Allow bluff challenges (when stacking is off)</span>
            </div>
            <input
              type="checkbox"
              checked={rules.challengeWild4}
              disabled={!editable}
              onChange={(e) => onChange({ challengeWild4: e.target.checked })}
            />
          </label>
        </>
      )}

      {isDos && (
        <div className="dos-rules-note">
          <strong>DOS Quick Rules:</strong>
          <span>
            Match 1 card (equal number) or 2 cards (sum) to any center pile. Color match = bonus discard. Double color match = every opponent draws 1! Shout <strong>DOS!</strong> at 2 cards.
          </span>
        </div>
      )}

      <div className="rule-select-row">
        <div>
          <strong>Turn Timer</strong>
          <span>Auto-draw/pass when time runs out</span>
        </div>
        <select
          value={rules.turnTimerSeconds}
          disabled={!editable}
          onChange={(e) =>
            onChange({
              turnTimerSeconds: Number(e.target.value) as HouseRules['turnTimerSeconds'],
            })
          }
        >
          <option value={0}>Off</option>
          <option value={15}>15s</option>
          <option value={30}>30s</option>
          <option value={60}>60s</option>
        </select>
      </div>

      <div className="rule-select-row">
        <div>
          <strong>Target Score</strong>
          <span>Optional points goal for this session</span>
        </div>
        <select
          value={rules.targetScore}
          disabled={!editable}
          onChange={(e) =>
            onChange({
              targetScore: Number(e.target.value) as HouseRules['targetScore'],
            })
          }
        >
          <option value={0}>Unlimited</option>
          <option value={200}>200 pts</option>
          <option value={500}>500 pts</option>
        </select>
      </div>
    </div>
  );
};
