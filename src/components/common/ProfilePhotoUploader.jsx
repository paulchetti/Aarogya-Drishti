import React, { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { apiRequest } from '../../services/apiClient.js';

export default function ProfilePhotoUploader({ onUpdated, compact = false }) {
  const inputRef = useRef(null);
  const [saving, setSaving] = useState(false);

  const handleFile = (event) => {
    const file = event.target.files?.[0];
    if (!file || saving) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
      window.alert('Choose a JPG, PNG, or WebP image smaller than 1 MB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setSaving(true);
      const result = await apiRequest('/auth/profile/avatar', { method: 'PUT', body: { avatar: reader.result } });
      setSaving(false);
      event.target.value = '';
      if (!result.ok || !result.data?.success) {
        window.alert(result.data?.message || 'Unable to save your profile photo.');
        return;
      }
      onUpdated?.(result.data.avatar);
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} style={{ display: 'none' }} />
      <button type="button" onClick={() => inputRef.current?.click()} disabled={saving} style={{ border: 'none', background: compact ? 'transparent' : '#fff7ed', color: '#c2410c', cursor: saving ? 'wait' : 'pointer', fontWeight: 800, fontSize: compact ? '0.72rem' : '0.8rem', padding: compact ? '3px' : '8px 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <Camera size={compact ? 15 : 16} /> {saving ? 'Saving…' : 'Upload photo'}
      </button>
    </>
  );
}
