import React, { useEffect, useState } from 'react';
import { getOfflineSyncStatus, subscribeOfflineSyncStatus } from '../../services/referralRoutingService';
import { useLanguage } from '../../context/LanguageContext';

export default function OfflineSyncStatus() {
  const [syncStatus, setSyncStatus] = useState(() => getOfflineSyncStatus());
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const { language } = useLanguage();

  useEffect(() => subscribeOfflineSyncStatus(setSyncStatus), []);

  if (!offline && syncStatus.status === 'idle') return null;

  let message;
  if (syncStatus.status === 'pending') {
    message = language === 'te'
      ? `సమకాలీకరణ పెండింగ్‌లో ఉంది: ${syncStatus.pending}`
      : `Sync pending: ${syncStatus.pending}`;
  } else if (syncStatus.status === 'failed') {
    message = language === 'te'
      ? `సమకాలీకరణ విఫలమైంది: ${syncStatus.failed}`
      : `Sync failed: ${syncStatus.failed}`;
  } else {
    message = language === 'te' ? 'అన్ని మార్పులు సమకాలీకరించబడ్డాయి' : 'All changes synced';
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`offline-sync-status offline-sync-status-${syncStatus.status}`}
      style={{
        position: 'fixed',
        right: '16px',
        bottom: '16px',
        zIndex: 9999,
        maxWidth: 'calc(100vw - 32px)',
        padding: '10px 14px',
        borderRadius: '12px',
        background: syncStatus.status === 'failed' ? '#fee2e2' : syncStatus.status === 'pending' ? '#fef3c7' : '#dcfce7',
        color: syncStatus.status === 'failed' ? '#991b1b' : syncStatus.status === 'pending' ? '#92400e' : '#166534',
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.18)',
        fontWeight: 700,
      }}
    >
      {offline && <div>{language === 'te' ? '\u0c06\u0c2b\u0c4d\u200c\u0c32\u0c48\u0c28\u0c4d' : 'Offline - saved records may be outdated'}</div>}
      {(!offline || syncStatus.pending || syncStatus.failed) ? message : null}
      {syncStatus.unconfirmed && <div>Backup unconfirmed. Verify the record before resubmitting.</div>}
    </div>
  );
}
