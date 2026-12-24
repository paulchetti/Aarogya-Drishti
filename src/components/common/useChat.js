import { useEffect, useRef, useState } from 'react';

// A retry of the same draft uses its original key until the server confirms it.
function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export default function useChat(read, interval) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(null);
  const sendingRef = useRef(false);
  const revision = useRef(0);
  const readRef = useRef(read);
  readRef.current = read;

  const loadMessages = async () => {
    const seq = ++revision.current;
    try {
      const rows = await readRef.current();
      if (revision.current !== seq) return;
      setMessages(rows);
      setLoadError('');
    } catch (err) {
      if (revision.current !== seq) return;
      if ([401, 403].includes(err.status)) setMessages([]);
      setLoadError(err.message || 'Unable to refresh chat.');
    } finally {
      if (revision.current === seq) setLoading(false);
    }
  };
  useEffect(() => {
    let disposed = false;
    let timer;
    const poll = async () => {
      await loadMessages();
      if (!disposed) timer = window.setTimeout(poll, interval);
    };
    poll();
    return () => { disposed = true; revision.current++; window.clearTimeout(timer); };
  }, [interval]);

  const send = async (context, submit) => {
    if (sendingRef.current) return false;
    sendingRef.current = true;
    setSending(true);
    setError('');
    try {
      if (pending.current?.context !== context) pending.current = { context, id: requestId() };
      const result = await submit(pending.current.id);
      if (!result?.success || !result.chatMessage?.id) throw new Error(result?.message || 'Message not confirmed. Retry this draft.');
      const saved = result.chatMessage;
      pending.current = null;
      revision.current++;
      setLoading(false);
      setMessages(previous => previous.some(row => row.id === saved.id) ? previous : [...previous, saved]);
      return true;
    } catch (err) {
      setError(err.message || 'Message not confirmed. Retry this draft.');
      return false;
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  return { messages, loading, sending, error: error || loadError, setError, loadMessages, send };
}
