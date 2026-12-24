import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import useChat from '../common/useChat';

export default function CallChat({ callId }) {
  const url = '/calls/' + encodeURIComponent(callId) + '/chat';
  const [draft, setDraft] = useState('');
  const feed = useRef(null);
  const { messages, sending, error, send } = useChat(async () => {
    const result = await apiRequest(url, { timeoutMs: 8000 });
    if (!result.ok || !Array.isArray(result.data?.messages)) {
      throw Object.assign(new Error(result.data?.message || 'Unable to refresh call chat.'), { status: result.status });
    }
    return result.data.messages;
  }, 2000);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages.length]);

  const submit = async event => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    const confirmed = await send(message, async requestId => {
      const result = await apiRequest(url, { method: 'POST', timeoutMs: 10000, body: { requestId, message } });
      return result.data;
    });
    if (confirmed) setDraft('');
  };
  return (
    <div className="telemed-card telemed-chat-card" id="telemed-chat-card-anchor" style={{ minHeight: 290, gap: 6 }}>
      <h3 style={{ margin: 0, fontSize: 15 }}><MessageSquare size={16} color="#4f46e5" /> Call chat</h3>
      <small>Shared with current participants. Messages expire when the call ends or the server restarts.</small>
      <div className="telemed-chat-messages" ref={feed} role="log" aria-label="Call messages">
        {messages.map(msg => (
          <div key={msg.id} className={'telemed-chat-bubble ' + (msg.mine ? 'doctor' : 'patient')}>
            <div className="telemed-chat-meta">
              <span className="telemed-chat-sender">{msg.mine ? 'You' : msg.sender}</span>
              <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div style={{ overflowWrap: 'anywhere' }}>{msg.text}</div>
          </div>
        ))}
      </div>
      {error && <small role="alert" style={{ color: '#b91c1c' }}>{error}</small>}
      <form onSubmit={submit} className="telemed-chat-input-row">
        <input type="text" aria-label="Call message" className="telemed-chat-input" value={draft}
          disabled={sending} maxLength={2000} onChange={event => setDraft(event.target.value)} placeholder="Type a message..." />
        <button type="submit" aria-label="Send call message" className="telemed-chat-send-btn" disabled={sending || !draft.trim()}>
          <Send size={13} />
        </button>
      </form>
    </div>
  );
}
