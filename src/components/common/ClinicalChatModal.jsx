import React, { useEffect, useState, useRef } from 'react';
import { MessageSquare, Send, RefreshCw, X, User } from 'lucide-react';
import { fetchClinicalChat, sendClinicalChatMessage } from '../../services/workflowService';
import { getAllPatients } from '../../services/referralRoutingService';
import { fetchCallDirectory } from '../../services/videoCallService';

const ROLE_LABELS = {
  phc_officer: 'PHC Medical Officer',
  specialist: 'Specialist Doctor',
  diagnostic_center: 'Diagnostic Centre Staff',
  diagnostic_centre: 'Diagnostic Centre Staff',
};

const ROLE_BADGE_COLORS = {
  phc_officer: { bg: '#ccfbf1', text: '#0f766e' },
  specialist: { bg: '#dbeafe', text: '#1d4ed8' },
  diagnostic_center: { bg: '#fef3c7', text: '#b45309' },
  diagnostic_centre: { bg: '#fef3c7', text: '#b45309' },
};

export default function ClinicalChatModal({
  isOpen = true,
  onClose,
  embedded = false,
  currentUser = null,
  patients = [],
  defaultRecipientRole = 'all',
  title = 'PHC & Doctor Chat',
  subtitle = 'Direct real-time chat communication between PHC Medical Officers, Doctors, and Diagnostic Centre Staff.',
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [patientId, setPatientId] = useState('');
  const [contacts, setContacts] = useState([]);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState(null);
  const [channelFilter, setChannelFilter] = useState('all');
  const bottomRef = useRef(null);

  const patientList = patients.length > 0 ? patients : getAllPatients();
  const callerName = currentUser?.name || currentUser?.fullName || 'Clinician';
  const callerRole = String(currentUser?.designation || currentUser?.role || '').toLowerCase();

  const loadMessages = async () => {
    setLoading(true);
    try {
      const list = await fetchClinicalChat();
      setMessages(Array.isArray(list) ? list : []);
    } catch {
      setError('Unable to load chat messages right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!embedded && !isOpen) return undefined;
    loadMessages();
    const interval = window.setInterval(loadMessages, 8000);
    return () => window.clearInterval(interval);
  }, [isOpen, embedded]);

  useEffect(() => {
    if (!embedded && !isOpen) return;
    fetchCallDirectory('').then((list) => setContacts((list || []).filter((person) => person.userType === 'employee')));
  }, [isOpen, embedded]);

  useEffect(() => {
    if (bottomRef.current && typeof bottomRef.current.scrollIntoView === 'function') {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length]);

  if (!embedded && !isOpen) return null;

  const handleSend = async (event) => {
    event.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    if (!selectedRecipient) {
      setError('Search for and select one clinician before sending a direct message.');
      return;
    }

    setSending(true);
    setError('');
    const matchedPt = patientList.find((p) => p.id === patientId);
    const recipientRole = String(selectedRecipient.designation || '').toLowerCase();
    const channel =
      recipientRole === 'diagnostic_center' || recipientRole === 'diagnostic_centre' || callerRole.includes('diagnostic')
        ? 'diagnostic_chat'
        : 'phc_doctor';

    const result = await sendClinicalChatMessage({
      channel,
      patientId,
      patientName: matchedPt?.name || '',
      recipientId: selectedRecipient.id,
      recipientRole,
      recipientName: selectedRecipient.name,
      message: clean,
    });
    setSending(false);
    if (!result?.success) {
      setError(result?.message || 'Message could not be sent.');
      return;
    }
    setDraft('');
    if (result.chatMessage) {
      setMessages((prev) => [...prev, result.chatMessage]);
    } else {
      loadMessages();
    }
  };

  const visibleMessages = messages.filter((m) => {
    if (channelFilter === 'phc_doctor' && m.channel !== 'phc_doctor') return false;
    if (channelFilter === 'diagnostic_chat' && m.channel !== 'diagnostic_chat') return false;
    if (patientId && m.patientId && m.patientId !== patientId) return false;
    if (selectedRecipient) {
      const isDirectConversation = m.senderId === selectedRecipient.id || m.recipientId === selectedRecipient.id;
      const isLegacyConversation = !m.recipientId && (m.senderName === selectedRecipient.name || m.recipientName === selectedRecipient.name);
      if (!isDirectConversation && !isLegacyConversation) return false;
    }
    return true;
  });

  const matchingContacts = contacts.filter((person) => {
    const query = recipientQuery.trim().toLowerCase();
    if (!query) return contacts.slice(0, 8).includes(person);
    return [person.name, person.designation, person.role, person.facility]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
  }).slice(0, 8);

  const chatBody = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: embedded ? '520px' : '64vh' }}>
      {/* Filters & Context Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', padding: '10px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
        <label style={{ display: 'grid', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
          Conversation Filter
          <select
            aria-label="Conversation Filter"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.8rem' }}
          >
            <option value="all">All Clinical Chats</option>
            <option value="phc_doctor">PHC ↔ Specialist Doctor</option>
            <option value="diagnostic_chat">Diagnostic Center Chat</option>
          </select>
        </label>

        <label style={{ display: 'grid', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', position: 'relative' }}>
          Message To — Search a person
          <input
            aria-label="Search recipient by name"
            type="search"
            placeholder="Search clinician name..."
            value={selectedRecipient ? selectedRecipient.name : recipientQuery}
            onChange={(e) => {
              setSelectedRecipient(null);
              setRecipientQuery(e.target.value);
              setError('');
            }}
            style={{ padding: '6px 8px', borderRadius: '6px', border: `1px solid ${selectedRecipient ? '#14b8a6' : '#cbd5e1'}`, background: '#fff', fontSize: '0.8rem' }}
          />
          {!selectedRecipient && recipientQuery.trim() && (
            <div style={{ position: 'absolute', zIndex: 10, top: '100%', left: 0, right: 0, maxHeight: '170px', overflowY: 'auto', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', boxShadow: '0 8px 18px rgba(15,23,42,0.14)' }}>
              {matchingContacts.length ? matchingContacts.map((person) => (
                <button key={person.id} type="button" onClick={() => { setSelectedRecipient(person); setRecipientQuery(''); setError(''); }} style={{ width: '100%', padding: '8px 10px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', textAlign: 'left', cursor: 'pointer' }}>
                  <strong style={{ display: 'block', fontSize: '0.8rem', color: '#0f172a' }}>{person.name}</strong>
                  <span style={{ fontSize: '0.7rem', color: '#64748b' }}>{ROLE_LABELS[person.designation] || person.role} • {person.facility}</span>
                </button>
              )) : <span style={{ display: 'block', padding: '8px 10px', color: '#64748b', fontWeight: 500 }}>No clinician found.</span>}
            </div>
          )}
          {selectedRecipient && <span style={{ color: '#0f766e', fontSize: '0.68rem' }}>Direct message to {selectedRecipient.name}</span>}
        </label>

        <label style={{ display: 'grid', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
          Patient Reference (Optional)
          <select
            aria-label="Patient Reference"
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.8rem' }}
          >
            <option value="">All / General Chat</option>
            {patientList.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.name} ({pt.id})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Messages Feed */}
      <div
        role="log"
        aria-live="polite"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '14px',
          background: '#f1f5f9',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        {loading && messages.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: '0.85rem', textAlign: 'center', marginTop: '24px' }}>
            Loading chat messages…
          </div>
        ) : visibleMessages.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: '0.85rem', textAlign: 'center', marginTop: '24px' }}>
            {selectedRecipient ? `No direct messages with ${selectedRecipient.name} yet.` : 'Search for a clinician to view or start a direct conversation.'}
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const isSelf = msg.senderName === callerName;
            const roleColors = ROLE_BADGE_COLORS[msg.senderRole] || { bg: '#e2e8f0', text: '#334155' };
            return (
              <div
                key={msg.id}
                style={{
                  alignSelf: isSelf ? 'flex-end' : 'flex-start',
                  maxWidth: '82%',
                  background: isSelf ? '#0f766e' : '#ffffff',
                  color: isSelf ? '#ffffff' : '#0f172a',
                  border: isSelf ? 'none' : '1px solid #cbd5e1',
                  borderRadius: '12px',
                  padding: '10px 13px',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginBottom: '5px', fontSize: '0.72rem' }}>
                  <strong>{msg.senderName}</strong>
                  <span
                    style={{
                      background: isSelf ? 'rgba(255,255,255,0.2)' : roleColors.bg,
                      color: isSelf ? '#ffffff' : roleColors.text,
                      padding: '1px 7px',
                      borderRadius: '10px',
                      fontWeight: 700,
                    }}
                  >
                    {ROLE_LABELS[msg.senderRole] || msg.senderRole}
                  </span>
                  {msg.patientName && (
                    <span
                      style={{
                        background: isSelf ? 'rgba(255,255,255,0.18)' : '#f8fafc',
                        color: isSelf ? '#f0fdfa' : '#475569',
                        border: isSelf ? 'none' : '1px solid #e2e8f0',
                        padding: '1px 7px',
                        borderRadius: '10px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                      }}
                    >
                      <User size={11} />
                      {msg.patientName}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.86rem', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{msg.message}</div>
                <div style={{ marginTop: '5px', fontSize: '0.68rem', opacity: 0.75, textAlign: 'right' }}>
                  {msg.recipientName ? `To: ${msg.recipientName} · ` : ''}
                  {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div role="alert" style={{ color: '#b91c1c', fontSize: '0.8rem', fontWeight: 700 }}>
          {error}
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSend} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          type="text"
          aria-label="Chat message"
          placeholder={selectedRecipient ? `Type a direct message to ${selectedRecipient.name}...` : 'Search and select a clinician first...'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={2000}
          style={{
            flex: 1,
            padding: '10px 12px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            fontSize: '0.86rem',
          }}
        />
        <button
          type="button"
          onClick={loadMessages}
          title="Refresh chat"
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#334155',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <RefreshCw size={16} />
        </button>
        <button
          type="submit"
          disabled={sending || !draft.trim() || !selectedRecipient}
          style={{
            padding: '10px 16px',
            borderRadius: '10px',
            border: 'none',
            background: '#0d9488',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '0.84rem',
            cursor: sending || !draft.trim() || !selectedRecipient ? 'not-allowed' : 'pointer',
            opacity: sending || !draft.trim() || !selectedRecipient ? 0.6 : 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Send size={15} />
          <span>{sending ? 'Sending...' : 'Send Chat'}</span>
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return chatBody;
  }

  return (
    <div className="dash-modal-backdrop" onClick={onClose}>
      <div className="dash-modal" style={{ maxWidth: '820px' }} onClick={(e) => e.stopPropagation()}>
        <div className="dash-modal-header" style={{ borderBottom: '2px solid #0d9488' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: '#0d9488',
                display: 'grid',
                placeItems: 'center',
                color: '#ffffff',
              }}
            >
              <MessageSquare size={19} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a' }}>{title}</h2>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>{subtitle}</p>
            </div>
          </div>
          <button type="button" className="close-modal-btn" onClick={onClose} aria-label="Close chat">
            <X size={18} />
          </button>
        </div>
        <div style={{ padding: '16px 20px' }}>{chatBody}</div>
      </div>
    </div>
  );
}

