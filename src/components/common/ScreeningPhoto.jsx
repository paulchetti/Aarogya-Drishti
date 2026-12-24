import React, { useEffect, useState } from 'react';
import { isClinicalMedia, loadClinicalMedia } from '../../services/clinicalMedia';

export default function ScreeningPhoto({ src, linkLabel, ...props }) {
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const privatePhoto = isClinicalMedia(src);
  useEffect(() => {
    if (!privatePhoto) return;
    const controller = new AbortController();
    let objectUrl;
    loadClinicalMedia(src, controller.signal).then(url => {
      if (controller.signal.aborted) return URL.revokeObjectURL?.(url);
      objectUrl = url;
      setLoaded({ src, url });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(src);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL?.(objectUrl);
    };
  }, [src, privatePhoto, attempt]);

  if (failed === src) {
    return (
      <div role="status" style={{ background: '#f8fafc', color: '#334155', padding: 12 }}>
        Original photo unavailable.{' '}
        <button type="button" onClick={() => {
          setFailed(null);
          setLoaded(null);
          setAttempt(n => n + 1);
        }}>Retry photo</button>
      </div>
    );
  }
  const url = privatePhoto ? (loaded?.src === src && loaded.url) : src;
  if (!url) return <span role="status">Loading photo…</span>;
  const image = <img {...props} src={url} referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
  return linkLabel ? (
    <a href={url} target="_blank" rel="noreferrer" aria-label={linkLabel} style={{ display: 'inline-block', marginTop: '10px' }}>
      {image}
    </a>
  ) : image;
}
