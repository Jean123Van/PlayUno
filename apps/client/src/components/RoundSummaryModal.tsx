import React from 'react';
import { Crown, RotateCcw, Trophy } from 'lucide-react';
import { RoundSummary } from '@uno/shared';

interface RoundSummaryModalProps {
  summary: RoundSummary;
  isHost: boolean;
  canStartNext: boolean;
  minPlayers: number;
  targetScore: number;
  onNextRound: () => void;
  onResetScores: () => void;
  onLeave: () => void;
}

export const RoundSummaryModal: React.FC<RoundSummaryModalProps> = ({
  summary,
  isHost,
  canStartNext,
  minPlayers,
  targetScore,
  onNextRound,
  onResetScores,
  onLeave,
}) => {
  const isMatchWin = Boolean(summary.matchWinnerId);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Round Summary">
      <div className="modal-card summary-card">
        <div className="summary-hero">
          <div className="summary-trophy">
            <Trophy size={32} />
          </div>
          <div>
            <span className="summary-eyebrow">
              {isMatchWin
                ? `Match Complete • ${targetScore} pt Target Reached`
                : `Round ${summary.roundNumber} Complete`}
            </span>
            <h2 className="modal-title">{summary.winnerName} Wins!</h2>
            <p className="modal-subtitle">
              {summary.reason === 'player_left'
                ? 'Last remaining active player in the round.'
                : `Cleared their hand and scored +${summary.pointsAwarded} points.`}
            </p>
          </div>
        </div>

        <div className="summary-table-wrap">
          <table className="summary-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Cards</th>
                <th>Round</th>
                <th>Wins</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {summary.results.map((row) => (
                <tr key={row.playerId} className={row.isWinner ? 'is-winner' : ''}>
                  <td>
                    <div className="summary-player-cell">
                      <span
                        className="player-dot"
                        style={{ background: row.avatarColor }}
                      />
                      <span>{row.name}</span>
                      {row.isWinner && <Crown size={14} className="crown-icon" />}
                    </div>
                  </td>
                  <td>{row.cardsLeft}</td>
                  <td>{row.isWinner ? `+${row.pointsEarned}` : `(${row.handPoints})`}</td>
                  <td>{row.wins}</td>
                  <td className="score-strong">{row.totalScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="summary-actions">
          {isHost ? (
            <>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={!canStartNext}
                onClick={onNextRound}
              >
                {isMatchWin ? 'Start New Match' : 'Next Round'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onResetScores}
              >
                <RotateCcw size={16} /> Back to Lobby
              </button>
            </>
          ) : (
            <p className="waiting-host-note">
              Waiting for the host to start the next round...
            </p>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLeave}>
            Leave Room
          </button>
        </div>

        {isHost && !canStartNext && (
          <p className="helper-warn">
            Need at least {minPlayers} players in the room to start the next round.
          </p>
        )}
      </div>
    </div>
  );
};
