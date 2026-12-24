import express from 'express';
import {db} from './db.js';
import {requireRole} from './authMiddleware.js';

db.exec(`CREATE TABLE IF NOT EXISTS district_flags(
  id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES employees(id),
  sender_role TEXT NOT NULL, anm_id TEXT NOT NULL REFERENCES employees(id),
  mandal TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS flags_inbox ON district_flags(anm_id,created_at);
CREATE INDEX IF NOT EXISTS flags_outbox ON district_flags(sender_id,created_at);`);

const router=express.Router();
const path='/district-actions';
router.get(path,requireRole('district_admin','collector','anm'),(req,res)=>{
  const user=req.auth.user;
  const recipient=user.designation==='anm';
  const flags=db.prepare(`SELECT f.id,f.sender_role AS senderRole,f.anm_id AS anmId,e.name AS anmName,
    f.mandal,f.message,f.created_at AS createdAt FROM district_flags f JOIN employees e ON f.anm_id=e.id
    WHERE ${recipient?'f.anm_id':'f.sender_id'}=? ORDER BY f.created_at DESC`).all(user.id);
  res.set('Cache-Control','private, no-store').json({success:true,flags});
});
router.post(path,requireRole('district_admin','collector'),(req,res)=>{
  const {anmId,message,requestId}=req.body || {};
  const sender=req.auth.user;
  if(typeof anmId!=='string' || typeof message!=='string' || !message.trim() || message.length>500 ||
      typeof requestId!=='string' || !/^[a-zA-Z0-9-]{16,80}$/.test(requestId)) {
    return res.status(400).json({success:false,message:'Select an ANM and enter a message up to 500 characters.'});
  }
  const worker=db.prepare("SELECT mandal FROM employees WHERE id=? AND designation='anm' AND status='Active'").get(anmId);
  if(!worker) return res.status(400).json({success:false,message:'Select an active ANM.'});
  const now=new Date().toISOString();
  db.prepare('INSERT INTO district_flags(id,sender_id,sender_role,anm_id,mandal,message,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
    .run(requestId,sender.id,sender.designation,anmId,worker.mandal,message.trim(),now);
  const receipt=db.prepare('SELECT id,created_at AS createdAt FROM district_flags WHERE id=? AND sender_id=? AND anm_id=? AND message=?')
    .get(requestId,sender.id,anmId,message.trim());
  if(!receipt) return res.status(409).json({success:false,message:'Message conflict. Reload your sent flags.'});
  return res.status(201).json({success:true,...receipt});
});
export default router;
