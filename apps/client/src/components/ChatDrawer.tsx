import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { ALLOWED_REACTIONS, ChatMessage } from '@uno/shared';

interface ChatDrawerProps {
  open: boolean;
  messages: ChatMessage[];
  myPlayerId: string;
  onClose: () => void;
  onSend: (text: string) => void;
  onReaction: (emoji: string) => void;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  messages,
  myPlayerId,
  onClose,
  onSend,
  onReaction,
}) => {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setDraft('');
  };

  return (
    <div className="chat-drawer-overlay" onClick={onClose}>
      <aside
        className="chat-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Room Chat"
      >
        <div className="chat-drawer-header">
          <div>
            <h3>Table Chat</h3>
            <span className="muted-caption">Ephemeral • clears when room closes</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close chat">
            <X size={18} />
          </button>
        </div>

        <div className="chat-messages">
          {messages.length === 0 ? (
            <p className="chat-empty">No messages yet. Say hi to the table!</p>
          ) : (
            messages.map((msg) => {
              if (msg.isSystem) {
                return (
                  <div key={msg.id} className="chat-system-msg">
                    {msg.text}
                  </div>
                );
              }
              const isMine = msg.playerId === myPlayerId;
              return (
                <div
                  key={msg.id}
                  className={`chat-bubble-row ${isMine ? 'is-mine' : ''}`}
                >
                  {!isMine && (
                    <span
                      className="chat-sender"
                      style={{ color: msg.avatarColor ?? '#94a3b8' }}
                    >
                      {msg.senderName}
                    </span>
                  )}
                  <div className="chat-bubble">{msg.text}</div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        <div className="chat-reactions-strip">
          {ALLOWED_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="reaction-mini-btn"
              onClick={() => onReaction(emoji)}
              title={`Send ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>

        <form className="chat-input-form" onSubmit={handleSubmit}>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a message..."
            maxLength={240}
          />
          <button type="submit" className="btn btn-primary btn-icon" aria-label="Send message">
            <Send size={16} />
          </button>
        </form>
      </aside>
    </div>
  );
};
