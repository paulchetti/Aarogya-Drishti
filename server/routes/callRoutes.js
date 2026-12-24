import crypto from 'node:crypto';
import express from 'express';
import { db, writeAuditEvent, getPatientObjectById } from '../db.js';
import { getClientIp, requireAuth, canAccessPatientRecord, matchesCitizenContact } from '../authMiddleware.js';

const router = express.Router();

function canSeeCall(auth, call) {
  return !call.patient_id || canAccessPatientRecord(auth, getPatientObjectById(call.patient_id));
}

export function activeCallForParticipant(auth, callId) {
  const userId = auth?.user?.id || auth?.session?.user_id;
  if (!userId || typeof callId !== 'string') return null;
  const call = db.prepare(`SELECT c.* FROM video_calls c WHERE c.id = ? AND c.status = 'active'
    AND (c.host_user_id = ? OR EXISTS (SELECT 1 FROM video_call_invites i
      WHERE i.call_id = c.id AND i.invited_user_id = ? AND i.status = 'accepted'))`)
    .get(callId, userId, userId);
  return call && canSeeCall(auth, call) ? call : null;
}

function eligibleParticipant(person, patient) {
  if (person.status !== 'Active' || ['district_admin','collector'].includes(person.designation)) return false;
  if (!patient) return true;
  if (person.userType === 'citizen') {
    return matchesCitizenContact(person,patient);
  }
  return canAccessPatientRecord({userType:'employee',user:person},patient);
}

function cleanSlug(val, fallback = 'room') {
  const s = String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return s || fallback;
}

function newPeerId() {
  // Keep employee, citizen and room identifiers out of the signaling service.
  return 'ad-' + crypto.randomUUID();
}

function resolveUserRecord(userId) {
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(userId);
  if (emp) {
    return {
      id: emp.id,
      userType: 'employee',
      name: emp.name,
      role: emp.role,
      designation: emp.designation,
      facility: emp.facility,
      mandal: emp.mandal,
      username: emp.username,
      email: emp.email,
      avatar: emp.avatar,
      status: emp.status,
    };
  }
  const cit = db.prepare('SELECT * FROM citizens WHERE id = ?').get(userId);
  if (cit) {
    return {
      id: cit.id,
      userType: 'citizen',
      phone: cit.phone,
      name: cit.name,
      role: 'Citizen / Patient',
      designation: 'citizen',
      facility: `${cit.mandal || 'Paderu'} Village Portal`,
      mandal: cit.mandal || 'Paderu',
      username: cit.email,
      email: cit.email,
      avatar: cit.avatar,
      status: 'Active',
    };
  }
  return null;
}

function getCurrentActor(req) {
  const u = req.auth?.user || {};
  return {
    id: u.id || req.auth?.session?.user_id || 'EMP-UNKNOWN',
    name: u.name || u.fullName || 'Clinician',
    role: u.roleLabel || u.role || 'Medical Officer',
    avatar: u.avatar || '',
  };
}

function mapCallRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomCode: row.room_code,
    hostUserId: row.host_user_id,
    hostName: row.host_name,
    hostRole: row.host_role,
    hostAvatar: row.host_avatar,
    hostPeerId: row.host_peer_id,
    patientId: row.patient_id,
    patientName: row.patient_name,
    status: row.status,
    createdAt: row.created_at,
    endedAt: row.ended_at,
  };
}

function mapInviteRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    callId: row.call_id,
    roomCode: row.room_code,
    invitedUserId: row.invited_user_id,
    invitedUserType: row.invited_user_type,
    invitedName: row.invited_name,
    invitedRole: row.invited_role,
    invitedAvatar: row.invited_avatar,
    invitedPeerId: row.invited_peer_id,
    invitedById: row.invited_by_id,
    invitedByName: row.invited_by_name,
    status: row.status,
    createdAt: row.created_at,
    respondedAt: row.responded_at,
  };
}

function listCallInvites(callId) {
  return db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? ORDER BY created_at DESC')
    .all(callId)
    .map(mapInviteRow);
}

/* ==========================================================================
   1. SEARCHABLE PEOPLE DIRECTORY (Employees + Citizens)
   ========================================================================== */
router.get('/calls/directory', requireAuth, (req, res) => {
  const patient = req.query.patientId && getPatientObjectById(String(req.query.patientId));
  if (req.query.patientId && !canAccessPatientRecord(req.auth,patient)) {
    return res.status(403).json({success:false,message:'Patient unavailable.'});
  }
  const actor = getCurrentActor(req);
  const q = String(req.query.q || '').trim().toLowerCase();
  const isCitizenCaller = req.auth?.userType === 'citizen';

  const employees = db
    .prepare("SELECT * FROM employees WHERE status = 'Active' ORDER BY name ASC")
    .all()
    .map((e) => ({
      id: e.id,
      userType: 'employee',
      name: e.name,
      role: e.role,
      roleLabel: e.role,
      designation: e.designation,
      facility: e.facility,
      mandal: e.mandal,
      ...(isCitizenCaller ? {} : { username: e.username, email: e.email }),
      avatar: e.avatar,
    }));

  const citizens = isCitizenCaller
    ? []
    : db
        .prepare('SELECT * FROM citizens ORDER BY name ASC')
        .all()
        .filter(c=>!patient || matchesCitizenContact(c,patient))
        .map((c) => ({
          id: c.id,
          userType: 'citizen',
          name: c.name,
          role: 'Citizen / Patient',
          roleLabel: 'Citizen / Patient',
          designation: 'citizen',
          facility: `${c.mandal || 'Paderu'} Village`,
          mandal: c.mandal || 'Paderu',
          username: c.email,
          email: c.email,
          avatar: c.avatar,
        }));

  const combined = [...employees, ...citizens].filter((person) => {
    if (person.id === actor.id || (person.userType==='employee' && !eligibleParticipant({...person,status:'Active'},patient))) return false;
    if (!q) return true;
    return [person.name, person.role, person.mandal, person.facility, person.username, person.email]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  });

  return res.json({ success: true, contacts: combined });
});

/* ==========================================================================
   2. HOST A NEW VIDEO CALL
   ========================================================================== */
router.post('/calls/host', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);
  const { patientId = null, roomCode: requestedRoom = '' } = req.body || {};
  const patient = typeof patientId === 'string' && patientId ? getPatientObjectById(patientId) : null;
  if (patientId && !canAccessPatientRecord(req.auth,patient)) {
    return res.status(403).json({success:false,message:'Patient unavailable.'});
  }
  const patientName = patient?.name || null;

  const randomTag = crypto.randomBytes(6).toString('hex');
  const roomCode = requestedRoom
    ? `${cleanSlug(requestedRoom).slice(0, 18)}-${randomTag}`
    : `call-${randomTag}`;

  const callId = `CALL-${Date.now()}-${randomTag}`;
  const hostPeerId = newPeerId();
  const nowIso = new Date().toISOString();

  // Close any stale active calls hosted by this exact user so dashboards stay tidy
  db.prepare(`
    UPDATE video_calls
    SET status = 'ended', ended_at = ?
    WHERE host_user_id = ? AND status = 'active'
  `).run(nowIso, actor.id);

  db.prepare(`
    INSERT INTO video_calls (
      id, room_code, host_user_id, host_name, host_role, host_avatar, host_peer_id,
      patient_id, patient_name, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(
    callId,
    roomCode,
    actor.id,
    actor.name,
    actor.role,
    actor.avatar,
    hostPeerId,
    patientId || null,
    patientName || null,
    nowIso
  );

  const created = db.prepare('SELECT * FROM video_calls WHERE id = ?').get(callId);

  writeAuditEvent({
    actor: actor.name,
    role: actor.role,
    event: `Hosted Video Call (${roomCode})`,
    resource: patientName ? `Patient: ${patientName}` : `Room ${roomCode}`,
    ip: getClientIp(req),
    status: 'HOSTED',
    statusClass: 'normal',
  });

  return res.status(201).json({
    success: true,
    call: mapCallRow(created),
    myPeerId: hostPeerId,
    isHost: true,
    invites: [],
  });
});

/* ==========================================================================
   3. INVITE USER BY NAME / ID INTO HOSTED CALL
   ========================================================================== */
router.post('/calls/:callId/invite', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);
  const call = db.prepare('SELECT * FROM video_calls WHERE id = ?').get(req.params.callId);
  if (!call || call.status !== 'active') {
    return res.status(404).json({ success: false, message: 'Active video call session not found.' });
  }
  if (call.host_user_id !== actor.id) {
    return res.status(403).json({
      success: false,
      message: 'Only the host of this video call can send invitations.',
    });
  }

  const { userId } = req.body || {};
  if (!userId) {
    return res.status(400).json({ success: false, message: 'Target userId is required.' });
  }
  if (userId === actor.id) {
    return res.status(400).json({ success: false, message: 'You are already hosting this call.' });
  }

  const target = resolveUserRecord(userId);
  if (!target) {
    return res.status(404).json({ success: false, message: 'Selected user not found in directory.' });
  }
  const patient = call.patient_id && getPatientObjectById(call.patient_id);
  if ((call.patient_id && !canAccessPatientRecord(req.auth,patient)) || !eligibleParticipant(target,patient)) {
    return res.status(403).json({success:false,message:'This participant is not linked to the consultation.'});
  }

  const nowIso = new Date().toISOString();
  const invitedPeerId = newPeerId();
  const existingInvite = db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? AND invited_user_id = ?')
    .get(call.id, target.id);

  if (existingInvite && ['ringing', 'accepted'].includes(existingInvite.status)) {
    return res.json({ success: true, invite: mapInviteRow(existingInvite), invites: listCallInvites(call.id) });
  }
  if (existingInvite) {
    db.prepare(`
      UPDATE video_call_invites
      SET status = 'ringing', invited_peer_id = ?, invited_by_id = ?, invited_by_name = ?, created_at = ?, responded_at = NULL
      WHERE id = ?
    `).run(invitedPeerId, actor.id, actor.name, nowIso, existingInvite.id);
  } else {
    const inviteId = `INV-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    db.prepare(`
      INSERT INTO video_call_invites (
        id, call_id, room_code, invited_user_id, invited_user_type, invited_name, invited_role,
        invited_avatar, invited_peer_id, invited_by_id, invited_by_name, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ringing', ?)
    `).run(
      inviteId,
      call.id,
      call.room_code,
      target.id,
      target.userType,
      target.name,
      target.role,
      target.avatar || '',
      invitedPeerId,
      actor.id,
      actor.name,
      nowIso
    );
  }

  writeAuditEvent({
    actor: actor.name,
    role: actor.role,
    event: `Invited ${target.name} to Video Call`,
    resource: `Room ${call.room_code}`,
    ip: getClientIp(req),
    status: 'RINGING',
    statusClass: 'follow-up',
  });

  const savedInvite = db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? AND invited_user_id = ?')
    .get(call.id, target.id);

  return res.json({
    success: true,
    invite: mapInviteRow(savedInvite),
    invites: listCallInvites(call.id),
  });
});

/* ==========================================================================
   4. FETCH INCOMING CALL NOTIFICATIONS FOR LOGGED-IN USER'S DASHBOARD
   ========================================================================== */
router.get('/calls/invites/incoming', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);

  const rows = db.prepare(`
    SELECT
      inv.*,
      c.host_user_id,
      c.host_name,
      c.host_role,
      c.host_avatar,
      c.host_peer_id,
      c.patient_id,
      c.patient_name,
      c.status AS call_status,
      c.created_at AS call_created_at
    FROM video_call_invites inv
    INNER JOIN video_calls c ON c.id = inv.call_id
    WHERE inv.invited_user_id = ?
      AND c.status = 'active'
      AND inv.status IN ('ringing', 'accepted')
    ORDER BY inv.created_at DESC
  `).all(actor.id);

  const incoming = rows.filter(r=>canSeeCall(req.auth,r)).map((r) => ({
    invite: mapInviteRow(r),
    call: {
      id: r.call_id,
      roomCode: r.room_code,
      hostUserId: r.host_user_id,
      hostName: r.host_name,
      hostRole: r.host_role,
      hostAvatar: r.host_avatar,
      hostPeerId: r.status === 'accepted' ? r.host_peer_id : '',
      patientId: r.patient_id,
      patientName: r.patient_name,
      status: r.call_status,
      createdAt: r.call_created_at,
    },
  }));

  return res.json({
    success: true,
    incoming,
    ringingCount: incoming.filter((i) => i.invite.status === 'ringing').length,
  });
});

/* ==========================================================================
   5. STRICT INVITE-ONLY JOIN CHECK (JOIN ALLOWED ONLY IF INVITED BY HOST)
   ========================================================================== */
router.post('/calls/join', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);
  const { roomCode = '', callId = '' } = req.body || {};
  const cleanRoom = String(roomCode || '').trim().toLowerCase();

  let call = null;
  if (callId) {
    call = db.prepare('SELECT * FROM video_calls WHERE id = ?').get(callId);
  } else if (cleanRoom) {
    call = db.prepare('SELECT * FROM video_calls WHERE LOWER(room_code) = ?').get(cleanRoom);
  }

  if (!call || call.status !== 'active') {
    return res.status(404).json({
      success: false,
      message: 'No active video call found for that Room Code, or the host has ended the call.',
    });
  }

  // Host rejoining their own active call
  if (!canSeeCall(req.auth,call)) return res.status(403).json({success:false,message:'Consultation unavailable.'});
  if (call.host_user_id === actor.id) {
    return res.json({
      success: true,
      isHost: true,
      call: mapCallRow(call),
      myPeerId: call.host_peer_id,
      invites: listCallInvites(call.id),
    });
  }

  // Invited participant check (STRICT: uninvited users blocked with 403)
  const invite = db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? AND invited_user_id = ?')
    .get(call.id, actor.id);

  if (!invite || !['ringing', 'accepted', 'left'].includes(invite.status)) {
    writeAuditEvent({
      actor: actor.name,
      role: actor.role,
      event: `Blocked Uninvited Call Join (${call.room_code})`,
      resource: `Host: ${call.host_name}`,
      ip: getClientIp(req),
      status: 'DENIED',
      statusClass: 'suspicious',
    });
    return res.status(403).json({
      success: false,
      notInvited: true,
      message: 'An active invitation from the host is required.',
    });
  }

  const myPeerId = invite.status === 'left' ? newPeerId() : invite.invited_peer_id;
  if (invite.status !== 'accepted') {
    db.prepare(`UPDATE video_call_invites SET status = 'accepted', responded_at = ?, invited_peer_id = ?
      WHERE id = ?`).run(new Date().toISOString(), myPeerId, invite.id);
  }

  return res.json({
    success: true,
    isHost: false,
    call: mapCallRow(call),
    myPeerId,
    invites: listCallInvites(call.id),
  });
});

/* ==========================================================================
   6. ACCEPT OR DECLINE FROM DASHBOARD NOTIFICATION
   ========================================================================== */
router.post('/calls/:callId/respond', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);
  const { action } = req.body || {};
  if (!['accept', 'decline'].includes(action)) {
    return res.status(400).json({success:false,message:'Accept or decline the invitation.'});
  }

  const call = db.prepare('SELECT * FROM video_calls WHERE id = ?').get(req.params.callId);
  if (call && !canSeeCall(req.auth,call)) return res.status(403).json({success:false,message:'Consultation unavailable.'});
  if (!call || call.status !== 'active') {
    return res.status(404).json({ success: false, message: 'This call has already ended.' });
  }

  const invite = db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? AND invited_user_id = ?')
    .get(call.id, actor.id);
  if (!invite) {
    return res.status(403).json({ success: false, message: 'Invitation not found for your account.' });
  }

  const nextStatus = action === 'decline' ? 'declined' : 'accepted';
  if (invite.status !== 'ringing' && invite.status !== nextStatus) {
    return res.status(409).json({success:false,message:'This invitation is no longer ringing.'});
  }
  if (invite.status === 'ringing') db.prepare(`
    UPDATE video_call_invites
    SET status = ?, responded_at = ?
    WHERE id = ?
  `).run(nextStatus, new Date().toISOString(), invite.id);

  if (nextStatus === 'declined') {
    return res.json({ success: true, declined: true });
  }

  return res.json({
    success: true,
    isHost: false,
    call: mapCallRow(call),
    myPeerId: invite.invited_peer_id,
    invites: listCallInvites(call.id),
  });
});

/* ==========================================================================
   7. LIVE CALL STATE & PARTICIPANTS POLL
   ========================================================================== */
router.get('/calls/:callId', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);
  const call = db.prepare('SELECT * FROM video_calls WHERE id = ?').get(req.params.callId);
  if (!call) {
    return res.status(404).json({ success: false, message: 'Call not found.' });
  }

  const isHost = call.host_user_id === actor.id;
  const invite = db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? AND invited_user_id = ?')
    .get(call.id, actor.id);

  if ((!isHost && invite?.status !== 'accepted') || !canSeeCall(req.auth,call)) {
    return res.status(403).json({ success: false, message: 'Not authorized for this call.' });
  }

  return res.json({
    success: true,
    isHost,
    call: mapCallRow(call),
    invites: listCallInvites(call.id),
  });
});

/* ==========================================================================
   8. END OR LEAVE CALL
   ========================================================================== */
router.post('/calls/:callId/end', requireAuth, (req, res) => {
  const actor = getCurrentActor(req);
  const call = db.prepare('SELECT * FROM video_calls WHERE id = ?').get(req.params.callId);
  if (!call) {
    return res.status(404).json({ success: false, message: 'Call not found.' });
  }

  const isHost = call.host_user_id === actor.id;
  const invite = db
    .prepare('SELECT * FROM video_call_invites WHERE call_id = ? AND invited_user_id = ?')
    .get(call.id, actor.id);
  if (!isHost && !['accepted','left'].includes(invite?.status)) {
    return res.status(403).json({ success: false, message: 'Not authorized to end or leave this call.' });
  }

  if (call.status !== 'active' || invite?.status === 'left') return res.json({ success: true });
  const nowIso = new Date().toISOString();
  if (isHost) {
    db.prepare(`
      UPDATE video_calls SET status = 'ended', ended_at = ? WHERE id = ?
    `).run(nowIso, call.id);
  } else {
    db.prepare(`
      UPDATE video_call_invites SET status = 'left', responded_at = ? WHERE call_id = ? AND invited_user_id = ?
    `).run(nowIso, call.id, actor.id);
  }

  return res.json({ success: true });
});

export default router;

