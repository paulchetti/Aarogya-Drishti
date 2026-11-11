import React, { useEffect, useState } from 'react';
import { getOfflineSyncStatus, subscribeOfflineSyncStatus } from '../../services/referralRoutingService';
import { useLanguage } from '../../context/LanguageContext';

export default function OfflineSyncStatus() {
  const [syncStatus, setSyncStatus] = useState(() => getOfflineSyncStatus());
  const { language } = useLanguage();

  useEffect(() => subscribeOfflineSyncStatus(setSyncStatus), []);

  if (syncStatus.status === 'idle') return null;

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
      {message}
    </div>
  );
}
