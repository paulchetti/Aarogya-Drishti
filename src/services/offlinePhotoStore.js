// The existing retry queue holds a pointer only. The key is non-exportable but
// stored on this device, so a shared browser profile still requires device protection.
async function transaction(mode, action) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('aarogya-device-screenings', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pending');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pending', mode);
      const request = action(tx.objectStore('pending'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function params(iv, owner, path) {
  return {name:'AES-GCM', iv, additionalData:new TextEncoder().encode(JSON.stringify([owner,path]))};
}

export async function storePendingPhoto(owner, path, body) {
  const id = crypto.randomUUID();
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const encrypted = await crypto.subtle.encrypt(params(iv,owner,path),key,bytes);
  await transaction('readwrite',store => store.add({key,iv,encrypted},id));
  return id;
}

export async function readPendingPhoto(id, owner, path) {
  const item = await transaction('readonly',store => store.get(id));
  if (!item) throw Error('Offline photo missing');
  const bytes = await crypto.subtle.decrypt(params(item.iv,owner,path),item.key,item.encrypted);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function removePendingPhoto(id) {
  return transaction('readwrite',store => store.delete(id));
}
