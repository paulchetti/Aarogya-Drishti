import React, { useEffect, useRef, useState } from 'react';
import { PhoneIncoming, PhoneOff, Video, User } from 'lucide-react';
import {
  fetchIncomingCallInvites,
  respondToCallInvite,
} from '../../services/videoCallService';

export default function IncomingCallNotifier({ currentUser, onAcceptCall, isInCall = false }) {
  const [incomingList, setIncomingList] = useState([]);
  const [busyCallId, setBusyCallId] = useState('');
  const [dismissedIds, setDismissedIds] = useState({});
  const lastRingingRef = useRef('');

  useEffect(() => {
    if (!currentUser) {
      setIncomingList([]);
      return;
    }

    let active = true;

    const pollInvites = async () => {
      try {
        const { incoming, ringingCount } = await fetchIncomingCallInvites();
        if (!active) return;
        setIncomingList(incoming);
        window.dispatchEvent(
          new CustomEvent('aarogya_call_invites_updated', {
            detail: { incoming, ringingCount },
          })
        );

        const newestRinging = incoming.find((item) => item.invite?.status === 'ringing');
        if (newestRinging && newestRinging.invite.invitedPeerId !== lastRingingRef.current) {
          lastRingingRef.current = newestRinging.invite.invitedPeerId;
          // Subtle non-blocking notification chime via WebAudio API
          try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
              const ctx = new AudioCtx();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(587.33, ctx.currentTime);
              osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.14);
              gain.gain.setValueAtTime(0.06, ctx.currentTime);
              gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 0.46);
            }
          } catch {
            // Browser may mute audio before user gesture
          }
        }
      } catch {
        // Ignore transient network errors while polling
      }
    };

    pollInvites();
    const timer = setInterval(pollInvites, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [currentUser]);

  if (!currentUser || isInCall) return null;

  const activeRinging = incomingList.filter(
    (item) => item.invite?.status === 'ringing' && !dismissedIds[item.invite.invitedPeerId]
  );

  if (activeRinging.length === 0) return null;

  const currentItem = activeRinging[0];
  const { call } = currentItem;

  const handleAccept = async () => {
    setBusyCallId(call.id);
    const res = await respondToCallInvite(call.id, 'accept');
    setBusyCallId('');
    if (res?.success && res.call) {
      setIncomingList((prev) => prev.filter((x) => x.call?.id !== call.id));
      if (onAcceptCall) onAcceptCall(res);
    }
  };

  const handleDecline = async () => {
    setBusyCallId(call.id);
    const res = await respondToCallInvite(call.id, 'decline');
    setBusyCallId('');
    if (!res?.declined) return;
    setDismissedIds((prev) => ({ ...prev, [currentItem.invite.invitedPeerId]: true }));
    setIncomingList((prev) => prev.filter((x) => x.call?.id !== call.id));
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: '16px',
        right: '16px',
        left: 'auto',
        width: 'min(370px, calc(100vw - 24px))',
        zIndex: 12000,
        background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
        color: '#ffffff',
        borderRadius: '18px',
        padding: '14px 16px',
        boxShadow: '0 20px 50px rgba(15, 23, 42, 0.48), 0 0 0 2px #22c55e',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        animation: 'fadeInDown 0.25s ease',
      }}
      role="alertdialog"
      aria-label="Incoming Video Call"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            border: '2px solid #22c55e',
            overflow: 'hidden',
            background: '#1e293b',
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
            boxShadow: '0 0 0 4px rgba(34, 197, 94, 0.2)',
          }}
        >
          {call.hostAvatar ? (
            <img src={call.hostAvatar} alt={call.hostName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <User size={22} color="#34d399" />
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '10.5px', fontWeight: 800, color: '#4ade80', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            <PhoneIncoming size={12} />
            <span>Incoming Video Call</span>
          </div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {call.hostName}
          </div>
          <div style={{ fontSize: '11.5px', color: '#cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {call.hostRole} • Room: <code>{call.roomCode}</code>
          </div>
          {call.patientName && (
            <div style={{ fontSize: '11px', color: '#93c5fd', marginTop: '2px' }}>
              Patient Case: <strong>{call.patientName}</strong>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <button
          type="button"
          disabled={busyCallId === call.id}
          onClick={handleDecline}
          style={{
            background: 'rgba(239, 68, 68, 0.2)',
            color: '#fca5a5',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            borderRadius: '12px',
            padding: '9px 12px',
            fontSize: '12.5px',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
          }}
        >
          <PhoneOff size={15} />
          <span>Decline</span>
        </button>

        <button
          type="button"
          disabled={busyCallId === call.id}
          onClick={handleAccept}
          style={{
            background: 'linear-gradient(135deg, #16a34a 0%, #22c55e 100%)',
            color: '#ffffff',
            border: 'none',
            borderRadius: '12px',
            padding: '9px 12px',
            fontSize: '12.5px',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            boxShadow: '0 4px 14px rgba(34, 197, 94, 0.45)',
          }}
        >
          <Video size={15} />
          <span>Accept &amp; Join</span>
        </button>
      </div>
    </div>
  );
}

