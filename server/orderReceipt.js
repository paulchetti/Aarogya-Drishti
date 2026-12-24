import { createHash } from 'node:crypto';

// Caller commits the receipt alongside the order. Historic clients may omit the key.
export function orderReceipt(db,req,patientId,kind) {
  const key = req.body?.requestId;
  if (key === undefined) return { save() {} };
  if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(key)) return {error:'Invalid request ID.'};
  const actor = req.auth.session?.user_id || req.auth.user?.id;
  const fingerprint = createHash('sha256').update(JSON.stringify([actor,patientId,kind,req.body])).digest('hex');
  const previous = db.prepare('SELECT fingerprint,result FROM order_receipts WHERE request_id=?').get(key);
  if (previous) {
    if (previous.fingerprint !== fingerprint) return {error:'Conflicting request. Reload the order history.'};
    return {previous:JSON.parse(previous.result)};
  }
  return {
    save(result) {
      db.prepare('INSERT INTO order_receipts(request_id,fingerprint,result) VALUES(?,?,?)').run(key,fingerprint,JSON.stringify(result));
    }
  };
}
