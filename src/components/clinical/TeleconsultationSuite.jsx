import React, { useState, useEffect, useRef } from 'react';
import './teleconsultationSuite.css';
import { resolveMediaUrl } from '../../services/apiClient';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  ScreenShare,
  Camera,
  Activity,
  FileText,
  MessageSquare,
  ShieldCheck,
  Send,
  CheckCircle2,
  Users,
  Building2,
  Stethoscope,
  Sparkles,
  Printer,
  AlertTriangle,
  Maximize2,
  RefreshCw,
  Radio,
  UserCheck,
  Copy,
  Check,
  Wifi,
  Globe,
  Share2,
  Link2,
  Monitor,
  HelpCircle,
  Calendar,
  X
} from 'lucide-react';
import Peer from 'peerjs';
import { useLanguage } from '../../context/LanguageContext';
import {
  TERTIARY_SPECIALIST_CENTER,
  appendConsultationNote,
  initiateSpecialistReferral,
  schedulePatientAppointment,
  updateSpecialistReview,
  saveScreeningAssessment,
} from '../../services/referralRoutingService';
import { getActiveClinicianContext } from '../../services/sessionService';

// Sub-component for playing remote video streams with robust autoplay + mobile audio unlock handling
function RemoteStreamPlayer({ stream, roleName }) {
  const videoRef = useRef(null);
  const [isAutoplayMuted, setIsAutoplayMuted] = useState(false);

  useEffect(() => {
    setIsAutoplayMuted(false);
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      videoRef.current.muted = false;
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn(`[RemoteStreamPlayer:${roleName}] Autoplay prevented, retrying muted:`, err);
          if (videoRef.current) {
            videoRef.current.muted = true;
            setIsAutoplayMuted(true);
            videoRef.current.play().catch((e) => console.warn(e));
          }
        });
      }
    }
  }, [stream, roleName]);

  const handleEnableAudio = () => {
    if (videoRef.current) {
      videoRef.current.muted = false;
      videoRef.current.play().catch(() => {});
      setIsAutoplayMuted(false);
    }
  };

  return (
    <>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
        }}
      />
      {isAutoplayMuted && (
        <button
          type="button"
          onClick={handleEnableAudio}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 8,
            background: 'rgba(15, 23, 42, 0.88)',
            color: '#ffffff',
            border: '1.5px solid #38bdf8',
            borderRadius: '20px',
            padding: '7px 14px',
            fontSize: '11.5px',
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
          }}
        >
          🔊 Tap to Enable Audio
        </button>
      )}
    </>
  );
}

// Generate an animated Virtual Clinical MediaStream if physical camera is blocked
function createVirtualClinicianStream(role, displayName) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');

  let tick = 0;
  const draw = () => {
    tick++;
    const bgGrad = ctx.createLinearGradient(0, 0, 640, 480);
    if (role === 'specialist') {
      bgGrad.addColorStop(0, '#0b1329');
      bgGrad.addColorStop(1, '#1e1b4b');
    } else if (role === 'phc') {
      bgGrad.addColorStop(0, '#042f2e');
      bgGrad.addColorStop(1, '#0b1329');
    } else {
      bgGrad.addColorStop(0, '#431407');
      bgGrad.addColorStop(1, '#0b1329');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 640, 480);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 640; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 480);
      ctx.stroke();
    }
    for (let y = 0; y < 480; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(640, y);
      ctx.stroke();
    }

    const cx = 320;
    const cy = 200;
    const pulse = Math.sin(tick * 0.12) * 5;

    ctx.beginPath();
    ctx.arc(cx, cy, 65 + pulse, 0, Math.PI * 2);
    ctx.fillStyle =
      role === 'specialist'
        ? 'rgba(249, 115, 22, 0.25)'
        : role === 'phc'
        ? 'rgba(13, 148, 136, 0.25)'
        : 'rgba(234, 88, 12, 0.25)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fillStyle = role === 'specialist' ? '#f97316' : role === 'phc' ? '#0d9488' : '#ea580c';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(role === 'specialist' ? 'Dr.A' : role === 'phc' ? 'Dr.S' : 'AR', cx, cy);

    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(displayName, cx, 295);

    ctx.font = '13.5px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      role === 'specialist'
        ? 'Area Hospital Paderu • Oral Oncology Review'
        : role === 'phc'
        ? 'G. Madugula PHC • Referring Clinician Feed'
        : 'Village Sub-Centre • Patient Video Tele-Kiosk',
      cx,
      325
    );

    ctx.strokeStyle = role === 'specialist' ? '#f97316' : role === 'phc' ? '#2dd4bf' : '#fb923c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 40; x < 600; x += 5) {
      const offset = (x + tick * 4) % 200;
      let y = 410;
      if (offset > 80 && offset < 95) y = 410 - 25;
      else if (offset >= 95 && offset < 110) y = 410 + 20;
      else if (offset >= 110 && offset < 125) y = 410 - 35;
      else if (offset >= 125 && offset < 140) y = 410 + 10;
      if (x === 40) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('● WEBRTC LIVE STREAM • 1080p • 24ms', 30, 36);

    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'right';
    const now = new Date().toTimeString().split(' ')[0];
    ctx.fillText(now + ' IST', 610, 36);
  };

  const timer = setInterval(draw, 50);
  draw();

  const stream = canvas.captureStream ? canvas.captureStream(20) : null;

  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const dst = audioCtx.createMediaStreamDestination();
    osc.connect(dst);
    osc.start();
    const audioTrack = dst.stream.getAudioTracks()[0];
    if (audioTrack && stream) {
      audioTrack.enabled = false;
      stream.addTrack(audioTrack);
    }
  } catch (e) {}

  return { stream, cleanup: () => clearInterval(timer) };
}

export default function TeleconsultationSuite({
  patientData,
  currentUser = null,
  currentUserRole = 'doctor',
  onEndCall,
}) {
  const { language, t } = useLanguage();
  const clinicianCtx = getActiveClinicianContext(currentUser);

  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const fallbackPatientSuffix = String(patientData?.id || patientData?.abhaId || '0046')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-4)
    .toLowerCase();
  const initialRoom =
    urlParams.get('room') ||
    patientData?.teleconsult?.sessionId ||
    `paderu-telemed-${fallbackPatientSuffix || '101'}`;
  const roleFromUrl = urlParams.get('role');

  const resolveRole = (r) => {
    if (r === 'specialist') return 'specialist';
    if (r === 'patient' || r === 'anm') return 'patient';
    return 'phc';
  };

  const [roomCode, setRoomCode] = useState(initialRoom);
  const [inputRoomCode, setInputRoomCode] = useState(initialRoom);
  const [isEditingRoom, setIsEditingRoom] = useState(false);
  const [myRole, setMyRole] = useState(roleFromUrl ? resolveRole(roleFromUrl) : resolveRole(currentUserRole));

  // Call Settings & Media State
  const [micOn, setMicOn] = useState(true);
  const [videoOn, setVideoOn] = useState(true);
  const [facingMode, setFacingMode] = useState('user');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [callMode, setCallMode] = useState('3-way');
  const [activeSideTab, setActiveSideTab] = useState('clinical');
  const [callDuration, setCallDuration] = useState(0);
  const [cameraMode, setCameraMode] = useState('physical');
  const [showCameraHelpModal, setShowCameraHelpModal] = useState(false);
  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);

  // Active Camera Assignment for single-device test switching
  const [activeCameraTile, setActiveCameraTile] = useState(myRole);

  // Multi-Device WebRTC / PeerJS State
  const [webrtcStatus, setWebrtcStatus] = useState('connecting');
  const [webrtcNotice, setWebrtcNotice] = useState('Connecting to WebRTC mesh...');
  const [remoteStreams, setRemoteStreams] = useState({
    specialist: null,
    phc: null,
    patient: null,
  });
  const [connectedRoles, setConnectedRoles] = useState([]);
  const [copiedLinkRole, setCopiedLinkRole] = useState(null);

  // Refs (also mirror reactive state so retry intervals never read stale closures)
  const localVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const virtualCleanupRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peerRef = useRef(null);
  const activeCallsRef = useRef({});
  const activeConnsRef = useRef({});
  const remoteStreamsRef = useRef({ specialist: null, phc: null, patient: null });
  const myRoleRef = useRef(myRole);
  const roomCodeRef = useRef(roomCode);

  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);

  useEffect(() => {
    myRoleRef.current = myRole;
  }, [myRole]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    if (isScreenSharing && screenVideoRef.current && screenStreamRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
    }
  }, [isScreenSharing]);

  // Simulated Speaking Participant
  const [speakingParty, setSpeakingParty] = useState('specialist');

  // Freeze-Frame Captured Oral Photo
  const [capturedOralPhoto, setCapturedOralPhoto] = useState(
    resolveMediaUrl(patientData?.oralPhotos?.[0]?.url || patientData?.oralPhotos?.[0]) ||
      'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=600&q=80'
  );

  // Chat State
  const [chatMessages, setChatMessages] = useState([
    {
      id: 1,
      sender: 'Dr. Sandeep Kumar (PHC Doctor)',
      senderTe: 'డాక్టర్ సందీప్ (పీహెచ్‌సీ వైద్యులు)',
      text: 'Good afternoon Dr. Ananya. Presenting 46yo male from G. Madugula with an 8-week persistent white cheek plaque and 18-year reverse smoking habit.',
      time: '02:01 PM',
    },
    {
      id: 2,
      sender: 'Dr. Ananya Varma (Specialist Oncologist)',
      senderTe: 'డాక్టర్ అనన్య వర్మ (స్పెషలిస్ట్)',
      text: 'Thank you Dr. Sandeep. Video stream quality is clear. I observe indurated margins on the right buccal mucosa. A 4mm punch biopsy is strongly indicated.',
      time: '02:02 PM',
    },
    {
      id: 3,
      sender: 'Lakshmi Devi (Village ANM with Patient)',
      senderTe: 'లక్ష్మీ దేవి (గ్రామ ఏఎన్‌ఎం)',
      text: 'Doctor, the patient confirms pain and burning sensation whenever consuming hot or spicy foods.',
      time: '02:03 PM',
    },
  ]);
  const [newChatText, setNewChatText] = useState('');

  // Biopsy Order State
  const [biopsyOrdered, setBiopsyOrdered] = useState(false);
  const [biopsyType, setBiopsyType] = useState('Punch Biopsy (4mm Core)');
  const [biopsyUrgency, setBiopsyUrgency] = useState('Within 48 Hours (High Priority)');
  const [biopsyNotes, setBiopsyNotes] = useState(
    '4mm punch core under local lidocaine infiltration. Target indurated anterior border of right buccal plaque. Immediate fixation in 10% neutral buffered formalin. Route to Pathology Lab, Area Hospital Paderu.'
  );

  const pData = patientData || {};
  const patient = {
    id: pData.id || pData.abhaId || 'AD-2025-1047',
    name: pData.name || 'Lakshmi Devi',
    nameTe: pData.nameTe || 'లక్ష్మీ దేవి',
    age: pData.age || (typeof pData.ageSex === 'string' && pData.ageSex.includes('/') ? parseInt(pData.ageSex.split('/')[0]) : 62),
    gender: pData.gender || (typeof pData.ageSex === 'string' && pData.ageSex.includes('M') ? 'Male' : 'Female'),
    ageSex: typeof pData.ageSex === 'string' ? pData.ageSex : `${pData.age || 62} / ${pData.gender === 'Male' ? 'M' : 'F'}`,
    phone: pData.phone || '+91 98765 43210',
    avatar: pData.avatar || (pData.gender === 'Male' ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80' : 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80'),
    village: pData.village || pData.location || 'G. Madugula',
    mandal: pData.mandal || 'Paderu Catchment',
    assignedPhc: pData.assignedPhc || { name: 'G. Madugula Primary Health Centre' },
    assignedAnm: pData.assignedAnm || { name: 'Lakshmi Devi, GNM' },
    exposureHistory: pData.exposureHistory || [
      { label: 'Tobacco Habit: Yes (Adda Poga / Gutkha)' },
      { label: 'Reverse Smoking (10 yrs)' },
    ],
    symptoms: pData.symptoms || [
      { label: 'White patch on right buccal mucosa' },
      { label: 'Burning sensation on spicy foods' },
    ],
    aiAssessment: pData.aiAssessment || {
      triageClassification: 'High Suspicion - Potentially Malignant',
      concordanceScore: 89,
    },
  };

  const getRoleDisplayName = (r) => {
    if (r === myRole && currentUser?.name) {
      return `${currentUser.name} (${clinicianCtx.role})`;
    }
    if (r === 'specialist') return 'Dr. Ananya Varma, MD (Specialist)';
    if (r === 'phc') return 'Dr. Sandeep Kumar, MBBS (PHC Doctor)';
    return `${patient.name} & ANM (Village Kiosk)`;
  };

  // Helper to replace outgoing video track across all connected PeerJS calls (for camera switch / screen share)
  const replaceOutgoingVideoTrack = (newTrack) => {
    if (!newTrack) return;
    Object.values(activeCallsRef.current).forEach((call) => {
      try {
        const senders = call?.peerConnection?.getSenders ? call.peerConnection.getSenders() : [];
        const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
        if (videoSender) {
          videoSender.replaceTrack(newTrack).catch(() => {});
        }
      } catch {}
    });
  };

  // 1. Initialize Media Stream (Webcam with front/back camera support or Virtual Stream)
  const initializeMediaStream = async (roleToUse = myRole, requestedFacing = facingMode) => {
    if (virtualCleanupRef.current) {
      virtualCleanupRef.current();
      virtualCleanupRef.current = null;
    }

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: requestedFacing },
          audio: true,
        });
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop());
        }
        localStreamRef.current = stream;
        setCameraMode('physical');
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        const newVideoTrack = stream.getVideoTracks()[0];
        if (newVideoTrack) replaceOutgoingVideoTrack(newVideoTrack);
        setVideoOn(true);
        setMicOn(true);
        return stream;
      }
    } catch (err) {
      console.warn('Physical camera unavailable. Activating Virtual Clinical Stream:', err.message);
    }

    setCameraMode('virtual');
    const { stream, cleanup } = createVirtualClinicianStream(roleToUse, getRoleDisplayName(roleToUse));
    virtualCleanupRef.current = cleanup;
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
    setVideoOn(true);
    setMicOn(true);
    return stream;
  };

  // Attach Remote Stream Helper (Supports both PeerJS event & Native RTCPeerConnection ontrack)
  const attachRemoteStream = (role, stream) => {
    if (!stream) return;
    console.log('[WebRTC Live Stream Attached!]', role, stream.id);
    setRemoteStreams((prev) => ({ ...prev, [role]: stream }));
    setConnectedRoles((prev) => Array.from(new Set([...prev, role])));
    setWebrtcNotice(`Connected to remote device (${role.toUpperCase()})`);
  };

  // Helper to attach listeners to ANY call (incoming or outgoing)
  const setupCallStreamListeners = (call, role) => {
    if (!call) return;

    // 1. PeerJS stream event
    call.on('stream', (remoteStream) => {
      attachRemoteStream(role, remoteStream);
    });

    // 2. Native RTCPeerConnection ontrack listener (Crucial for bidirectional sync!)
    if (call.peerConnection) {
      call.peerConnection.addEventListener('track', (e) => {
        if (e.streams && e.streams[0]) {
          attachRemoteStream(role, e.streams[0]);
        } else if (e.track) {
          const newStream = new MediaStream([e.track]);
          attachRemoteStream(role, newStream);
        }
      });
    }

    call.on('close', () => {
      setRemoteStreams((prev) => ({ ...prev, [role]: null }));
      setConnectedRoles((prev) => prev.filter((r) => r !== role));
    });
  };

  // 2. Broadcast Data via WebRTC Data Channels (for Chat, Snapshots, Biopsy)
  const broadcastWebRTCData = (data) => {
    Object.values(activeConnsRef.current).forEach((conn) => {
      if (conn && conn.open) {
        try {
          conn.send(data);
        } catch (e) {
          console.warn('WebRTC broadcast failed for a peer:', e);
        }
      }
    });
  };

  // 3. Handle Incoming Data from Connected Peer Laptops
  const handleIncomingData = (data) => {
    if (!data) return;
    if (data.type === 'chat' && data.message) {
      setChatMessages((prev) => [...prev, data.message]);
    } else if (data.type === 'snapshot' && data.photoUrl) {
      setCapturedOralPhoto(data.photoUrl);
      setActiveSideTab('clinical');
    } else if (data.type === 'biopsy') {
      setBiopsyOrdered(true);
      if (data.biopsyType) setBiopsyType(data.biopsyType);
      if (data.biopsyUrgency) setBiopsyUrgency(data.biopsyUrgency);
      if (data.biopsyNotes) setBiopsyNotes(data.biopsyNotes);
      setActiveSideTab('biopsy');
    } else if (data.type === 'ping_stream_check') {
      // Return ping if this peer needs stream
      const requesterRole = data.role;
      if (requesterRole && peerRef.current) {
        const clean = (roomCode || 'paderu-telemed-101').toLowerCase().replace(/[^a-z0-9_-]/g, '');
        dialRemoteRole(peerRef.current, clean, requesterRole, myRole, localStreamRef.current);
      }
    }
  };

  // 4. Multi-Device PeerJS Room Connection Engine
  const setupPeerConnection = async (targetRoom, role) => {
    const cleanRoom = (targetRoom || 'paderu-telemed-101').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const myPeerId = `aarogya-${cleanRoom}-${role}`;

    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch (e) {}
      peerRef.current = null;
    }

    setWebrtcStatus('connecting');
    setWebrtcNotice(`Connecting as ${role.toUpperCase()} to room "${cleanRoom}"...`);

    let stream = localStreamRef.current;
    if (!stream) {
      stream = await initializeMediaStream(role);
    }

    try {
      const peer = new Peer(myPeerId, {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
          ],
        },
      });

      peerRef.current = peer;

      peer.on('open', (id) => {
        console.log('[Aarogya Drishti PeerJS] Connected with ID:', id);
        setWebrtcStatus('connected');
        setWebrtcNotice(`Room "${cleanRoom}" Live • Waiting for or connected to other devices`);

        // Automatically dial the other roles
        const otherRoles = ['specialist', 'phc', 'patient'].filter((r) => r !== role);
        otherRoles.forEach((targetRole) => {
          dialRemoteRole(peer, cleanRoom, targetRole, role, stream);
        });
      });

      // Handle Incoming Call from another laptop
      peer.on('call', async (incomingCall) => {
        console.log('[Aarogya Drishti PeerJS] Incoming call from:', incomingCall.peer);
        const remoteRole =
          incomingCall.metadata?.role ||
          (incomingCall.peer.includes('specialist')
            ? 'specialist'
            : incomingCall.peer.includes('phc')
            ? 'phc'
            : 'patient');

        let myStreamToSend = localStreamRef.current || stream;
        if (!myStreamToSend) {
          myStreamToSend = await initializeMediaStream(role);
        }

        // Answer with active stream
        incomingCall.answer(myStreamToSend);
        activeCallsRef.current[remoteRole] = incomingCall;

        // Attach dual stream listeners
        setupCallStreamListeners(incomingCall, remoteRole);
      });

      // Handle Incoming WebRTC Data Connection (Chat / Snapshot / Biopsy)
      peer.on('connection', (conn) => {
        const remoteRole =
          conn.metadata?.role ||
          (conn.peer.includes('specialist')
            ? 'specialist'
            : conn.peer.includes('phc')
            ? 'phc'
            : 'patient');

        activeConnsRef.current[remoteRole] = conn;

        conn.on('data', (data) => {
          handleIncomingData(data);
        });

        conn.on('close', () => {
          delete activeConnsRef.current[remoteRole];
        });

        // Trigger stream check
        conn.on('open', () => {
          conn.send({ type: 'handshake', role: role });
        });
      });

      peer.on('error', (err) => {
        console.warn('[Aarogya Drishti PeerJS] Error:', err.type, err.message);
        if (err.type === 'unavailable-id') {
          setWebrtcNotice(`Role "${role.toUpperCase()}" already registered. If refreshing, click Reconnect.`);
        } else if (err.type === 'peer-unavailable') {
          // Normal: other peers not yet in room
        } else {
          setWebrtcNotice(`WebRTC Status: ${err.type || 'Connected'}`);
        }
      });
    } catch (e) {
      console.warn('PeerJS init fallback:', e);
      setWebrtcStatus('error');
      setWebrtcNotice('Local mode active.');
    }
  };

  // Helper to dial a specific role (Bidirectional)
  const dialRemoteRole = (peer, room, targetRole, fromRole, stream) => {
    if (!peer || peer.destroyed) return;
    const targetPeerId = `aarogya-${room}-${targetRole}`;
    const mediaStreamToSend = stream || localStreamRef.current;

    // 1. Media Call (Always send stream so peer receives real video)
    if (mediaStreamToSend) {
      try {
        const call = peer.call(targetPeerId, mediaStreamToSend, {
          metadata: { role: fromRole, name: getRoleDisplayName(fromRole) },
        });

        if (call) {
          activeCallsRef.current[targetRole] = call;
          setupCallStreamListeners(call, targetRole);
        }
      } catch (e) {}
    }

    // 2. Data Connection (Chat & Orders)
    try {
      const conn = peer.connect(targetPeerId, {
        metadata: { role: fromRole },
      });

      if (conn) {
        conn.on('open', () => {
          activeConnsRef.current[targetRole] = conn;
          // Ping remote peer to verify stream receipt
          conn.send({ type: 'ping_stream_check', role: fromRole });
        });
        conn.on('data', (data) => {
          handleIncomingData(data);
        });
        conn.on('close', () => {
          delete activeConnsRef.current[targetRole];
        });
      }
    } catch (e) {}
  };

  // Manual Reconnect Button
  const handleManualReconnect = () => {
    setupPeerConnection(roomCode, myRole);
  };

  // Lifecycle
  useEffect(() => {
    initializeMediaStream(myRole);
    setupPeerConnection(roomCode, myRole);

    // Call Duration Timer
    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);

    // Simulated speech wave alternation
    const speakTimer = setInterval(() => {
      setSpeakingParty((prev) => (prev === 'specialist' ? 'phc' : prev === 'phc' ? 'patient' : 'specialist'));
    }, 4500);

    // Auto-retry dialing ONLY unconnected remote peers using fresh refs (no stale closures)
    const dialInterval = setInterval(() => {
      if (peerRef.current && peerRef.current.open && !peerRef.current.destroyed) {
        const cleanRoom = (roomCodeRef.current || 'paderu-telemed-101').toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const activeRole = myRoleRef.current;
        const currentStreams = remoteStreamsRef.current;
        const otherRoles = ['specialist', 'phc', 'patient'].filter(
          (r) => r !== activeRole && !currentStreams[r]
        );
        otherRoles.forEach((targetRole) => {
          dialRemoteRole(peerRef.current, cleanRoom, targetRole, activeRole, localStreamRef.current);
        });
      }
    }, 3500);

    return () => {
      clearInterval(timer);
      clearInterval(speakTimer);
      clearInterval(dialInterval);

      if (virtualCleanupRef.current) {
        virtualCleanupRef.current();
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (peerRef.current) {
        try {
          peerRef.current.destroy();
        } catch (e) {}
      }
    };
  }, []);

  // Sync stream to video element whenever activeCameraTile changes
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [activeCameraTile, videoOn, cameraMode]);

  // Reset active remote peer map before role or room switch
  const clearRemotePeers = () => {
    Object.values(activeCallsRef.current).forEach((c) => {
      try { c.close(); } catch {}
    });
    Object.values(activeConnsRef.current).forEach((c) => {
      try { c.close(); } catch {}
    });
    activeCallsRef.current = {};
    activeConnsRef.current = {};
    setRemoteStreams({ specialist: null, phc: null, patient: null });
    setConnectedRoles([]);
  };

  // Handle Role Change
  const handleChangeRole = (newRole) => {
    clearRemotePeers();
    setMyRole(newRole);
    setActiveCameraTile(newRole);
    initializeMediaStream(newRole, facingMode);
    setupPeerConnection(roomCode, newRole);
  };

  // Handle Room Change
  const handleApplyRoom = (e) => {
    e.preventDefault();
    if (!inputRoomCode.trim()) return;
    const clean = inputRoomCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    clearRemotePeers();
    setRoomCode(clean);
    setInputRoomCode(clean);
    setIsEditingRoom(false);
    setupPeerConnection(clean, myRole);
  };

  // Flip Mobile Front / Back Camera (macro intra-oral capture)
  const handleSwitchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    await initializeMediaStream(myRole, nextFacing);
  };

  // Copy Invite Link for 2nd Device (Phone / Laptop)
  const handleCopyInviteLink = (targetRole) => {
    const clean = (roomCode || 'paderu-telemed-101').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://aarogya-drishti-maqv.onrender.com';
    const inviteUrl = `${origin}/?teleconsult=true&room=${clean}&role=${targetRole}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(inviteUrl).then(() => {
        setCopiedLinkRole(targetRole);
        setTimeout(() => setCopiedLinkRole(null), 3500);
      }).catch(() => {
        prompt('Copy this invite link to open on another device:', inviteUrl);
      });
    } else {
      prompt('Copy this invite link to open on another device:', inviteUrl);
    }
  };

  // Media Controls
  const handleToggleMic = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach((t) => {
        t.enabled = !micOn;
      });
    }
    setMicOn(!micOn);
  };

  const handleToggleVideo = () => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      videoTracks.forEach((t) => {
        t.enabled = !videoOn;
      });
    }
    setVideoOn(!videoOn);
  };

  const stopScreenShareClean = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
    const camTrack = localStreamRef.current?.getVideoTracks()?.[0];
    if (camTrack) {
      replaceOutgoingVideoTrack(camTrack);
    }
    setIsScreenSharing(false);
  };

  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShareClean();
    } else {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          setWebrtcNotice('Screen sharing is not supported on this mobile browser — share freeze-frame photos instead.');
          return;
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = stream;
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
        }
        const screenTrack = stream.getVideoTracks()[0];
        if (screenTrack) {
          replaceOutgoingVideoTrack(screenTrack);
          screenTrack.onended = () => {
            stopScreenShareClean();
          };
        }
        setIsScreenSharing(true);
      } catch (err) {
        console.warn('Screen share cancelled or failed:', err);
      }
    }
  };

  // Oral Freeze-Frame Capture Tool (Broadcasts over WebRTC + Persists to Patient EHR/SQLite)
  const handleCaptureOralFreezeFrame = () => {
    setIsCapturingSnapshot(true);
    try {
      const videoEl = localVideoRef.current;
      let capturedUrl = '';
      if (videoEl && videoEl.videoWidth) {
        const canvas = document.createElement('canvas');
        canvas.width = videoEl.videoWidth || 640;
        canvas.height = videoEl.videoHeight || 480;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        capturedUrl = canvas.toDataURL('image/jpeg', 0.9);
      } else {
        capturedUrl =
          resolveMediaUrl(patientData?.oralPhotos?.[0]?.url) ||
          'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=600&q=80';
      }
      setCapturedOralPhoto(capturedUrl);
      setActiveSideTab('clinical');
      broadcastWebRTCData({ type: 'snapshot', photoUrl: capturedUrl });
      saveScreeningAssessment(patient.id, {
        site: 'Teleconsultation Snapshot',
        image: capturedUrl,
        aiResult: patient.aiAssessment,
        action: 'teleconsult_snapshot',
        clinicianSignature: `${clinicianCtx.name}${clinicianCtx.regId ? ` (${clinicianCtx.regId})` : ''}`,
      });
    } catch (e) {
      console.warn('Snapshot capture fallback:', e);
    }
    setTimeout(() => {
      setIsCapturingSnapshot(false);
    }, 600);
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // In-Call Chat
  const handleSendChat = (e) => {
    e.preventDefault();
    if (!newChatText.trim()) return;

    const myName = getRoleDisplayName(myRole);

    const userMsg = {
      id: Date.now(),
      sender: myName,
      text: newChatText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setNewChatText('');

    broadcastWebRTCData({ type: 'chat', message: userMsg });

    if (connectedRoles.length === 0) {
      setTimeout(() => {
        let replySender = 'Dr. Ananya Varma, MD (Specialist)';
        let replyText = `Acknowledged. Reviewing the mucosal borders on the live video stream. Proceeding with histopathology orders.`;

        if (myRole === 'specialist') {
          replySender = 'Dr. Sandeep Kumar, MBBS (PHC Doctor)';
          replyText = `Understood Dr. Ananya. We will prep the patient at G. Madugula PHC and arrange the punch biopsy core per protocol.`;
        } else if (myRole === 'patient') {
          replySender = 'Dr. Sandeep Kumar, MBBS (PHC Doctor)';
          replyText = `బాధపడకండి అప్పారావు గారు, నిపుణులైన వైద్యులు పరీక్షిస్తున్నారు. మేము పాడేరు ఆసుపత్రికి అవసరమైన పరీక్షలు ఏర్పాటు చేస్తాం.`;
        }

        const replyMsg = {
          id: Date.now() + 1,
          sender: replySender,
          text: replyText,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setChatMessages((prev) => [...prev, replyMsg]);
      }, 1600);
    }
  };

  // Issue Biopsy Order (Syncs via WebRTC + Persists to Patient Record & SQLite)
  const handleOrderBiopsy = () => {
    setBiopsyOrdered(true);
    setActiveSideTab('biopsy');

    updateSpecialistReview(patient.id, {
      tnmStage: 'cT2 N0 M0 (Teleconsult)',
      biopsyType,
      impression: biopsyNotes,
      specialistName: specialistDoctorLabel,
      specialistRegId: clinicianCtx.regId,
    });

    broadcastWebRTCData({
      type: 'biopsy',
      biopsyType,
      biopsyUrgency,
      biopsyNotes,
      timestamp: new Date().toISOString(),
    });

    const sysMsg = {
      id: Date.now(),
      sender: 'SYSTEM CLINICAL AUDIT',
      text: `✅ OFFICIAL BIOPSY REQUISITION SAVED: ${biopsyType} (${biopsyUrgency}). Referral order synced to Area Hospital Paderu Histopathology Lab.`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setChatMessages((prev) => [...prev, sysMsg]);
    broadcastWebRTCData({ type: 'chat', message: sysMsg });
  };

  // Consultation Notes & UI Modals
  const [consultationNotes, setConsultationNotes] = useState(
    'Patient shows white patch on inner cheek. Advise further examination.'
  );
  const [notesSavedToast, setNotesSavedToast] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [showFollowupModal, setShowFollowupModal] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [referralRationale, setReferralRationale] = useState(
    'Suspicious oral mucosal plaque observed on live teleconsultation. Advised tertiary oncology biopsy.'
  );
  const [followupDate, setFollowupDate] = useState('Next Tuesday');
  const [followupTime, setFollowupTime] = useState('10:30 AM');
  const [actionToast, setActionToast] = useState('');

  const handleSafeEndCall = () => {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.delete('teleconsult');
      url.searchParams.delete('room');
      url.searchParams.delete('role');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
    if (onEndCall) onEndCall();
  };

  const handleConfirmTeleReferral = () => {
    initiateSpecialistReferral(patient.id, {
      priority: 'urgent',
      referringDoctor: clinicianCtx.name,
      referringRegId: clinicianCtx.regId,
      clinicalRationale: referralRationale,
      appointmentDate: `${followupDate}, ${followupTime}`,
    });
    const sysMsg = {
      id: Date.now(),
      sender: 'SYSTEM CLINICAL AUDIT',
      text: `🚨 Urgent Specialist Referral created for ${patient.name} → Area Hospital Paderu (${clinicianCtx.name}).`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setChatMessages((prev) => [...prev, sysMsg]);
    broadcastWebRTCData({ type: 'chat', message: sysMsg });
    setShowReferralModal(false);
    setActionToast('Urgent specialist referral saved to patient EHR & queued for Oncology Review.');
    setTimeout(() => setActionToast(''), 3500);
  };

  const handleConfirmTeleFollowup = () => {
    schedulePatientAppointment(
      patient.id,
      {
        tokenNumber: `TC-${Math.floor(100 + Math.random() * 900)}`,
        doctor: phcDoctorLabel,
        slotDate: followupDate,
        slotTime: followupTime,
        facility: patient.assignedPhc?.name || 'Village Sub-Centre',
        consultType: 'teleconsult',
        priority: 'Priority',
      },
      `${clinicianCtx.name}${clinicianCtx.regId ? ` (${clinicianCtx.regId})` : ''}`
    );
    const sysMsg = {
      id: Date.now(),
      sender: 'SYSTEM CLINICAL AUDIT',
      text: `📅 Follow-up Teleconsultation booked for ${followupDate} at ${followupTime} (${patient.assignedAnm?.name || 'ANM Sub-Centre'}).`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setChatMessages((prev) => [...prev, sysMsg]);
    broadcastWebRTCData({ type: 'chat', message: sysMsg });
    setShowFollowupModal(false);
    setActionToast(`Follow-up slot (${followupDate}, ${followupTime}) saved to patient timeline.`);
    setTimeout(() => setActionToast(''), 3500);
  };

  const phcDoctorLabel =
    myRole === 'phc' ? `${clinicianCtx.name}` : (patientData?.assignedPhc?.medicalOfficer || 'Dr. Sandeep Kumar');
  const specialistDoctorLabel =
    myRole === 'specialist' ? `${clinicianCtx.name}` : 'Dr. Ananya Varma, MD';

  const handleSaveNotes = () => {
    setNotesSavedToast(true);
    const signer = `${clinicianCtx.name}${clinicianCtx.regId ? ` (${clinicianCtx.regId})` : ''}`;
    appendConsultationNote(patient.id, {
      note: consultationNotes,
      clinicianName: clinicianCtx.name,
      clinicianRegId: clinicianCtx.regId,
      clinicianFacility: clinicianCtx.facility,
      mode: callMode === '3-way' ? '3-Way Video Teleconsultation' : '2-Way Video Consultation',
    });
    const noteMsg = {
      id: Date.now(),
      sender: signer,
      text: `📋 E-Signed Clinical Note Saved: ${consultationNotes}`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setChatMessages((prev) => [...prev, noteMsg]);
    broadcastWebRTCData({ type: 'chat', message: noteMsg });
    setTimeout(() => setNotesSavedToast(false), 2500);
  };

  const formatTimer = (totalSeconds) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };
  return (
    <div className="telemed-root">
      {/* --------------------------------------------------------------------
          1. TOP SUITE HEADER BAR (Matching reference image)
          -------------------------------------------------------------------- */}
      <header className="telemed-header">
        {/* Left: Branding & Tagline + REC badge */}
        <div className="telemed-header-left">
          <div className="telemed-brand">
            <div className="telemed-logo-badge">
              <Stethoscope size={20} />
            </div>
            <div className="telemed-brand-text">
              <span className="telemed-brand-name">Aarogya Drishti</span>
              <span className="telemed-brand-tagline">Early Care. Better Tomorrows.</span>
            </div>
          </div>

          <div className="telemed-header-divider" />

          <div className="telemed-rec-badge">
            <span className="telemed-rec-dot" />
            <span>REC</span>
          </div>
        </div>

        {/* Center: Consultation Title & Rural Health Details */}
        <div className="telemed-header-center">
          <h2 className="telemed-consult-title">
            Consultation with {myRole === 'specialist' ? specialistDoctorLabel : phcDoctorLabel}
          </h2>
          <div className="telemed-consult-sub">
            {clinicianCtx.role} • {clinicianCtx.facility} • {clinicianCtx.regId}
          </div>
        </div>

        {/* Right: Timer, Call Mode, Fullscreen, Signal, Controls */}
        <div className="telemed-header-right">
          <div className="telemed-timer-pill">
            <span>⏱</span>
            <span>{formatTimer(callDuration)}</span>
          </div>

          {/* 2-Way vs 3-Way Mode Switcher */}
          <button
            type="button"
            className="telemed-head-btn"
            onClick={() => setCallMode((prev) => (prev === '3-way' ? '2-way' : '3-way'))}
            title="Toggle between 2-Way and 3-Way consultation mesh"
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              padding: '5px 10px',
              fontSize: '11px',
              fontWeight: 700,
              color: '#38bdf8',
            }}
          >
            {callMode === '3-way' ? '3-Way Active' : '2-Way Active'}
          </button>

          <div className="telemed-header-icons">
            <button
              type="button"
              className="telemed-head-btn"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen"
            >
              <Maximize2 size={16} />
            </button>

            <div className="telemed-head-btn" title="WebRTC Signal Quality: Excellent">
              <Wifi size={16} color="#22c55e" />
            </div>

            <button
              type="button"
              className="telemed-head-btn"
              onClick={() => setShowCameraHelpModal(true)}
              title="Camera Settings & Multi-Device Help"
            >
              <HelpCircle size={16} />
            </button>

            <button
              type="button"
              className="telemed-head-btn"
              onClick={handleSafeEndCall}
              title="Exit Video Call"
              style={{
                background: 'rgba(239, 68, 68, 0.2)',
                color: '#f87171',
                marginLeft: '4px',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </header>

      {actionToast && (
        <div
          style={{
            background: '#065f46',
            color: '#ecfdf5',
            padding: '8px 20px',
            fontSize: '12px',
            fontWeight: 700,
            borderBottom: '1px solid #10b981',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>✅ {actionToast}</span>
          <button
            type="button"
            onClick={() => setActionToast('')}
            style={{ background: 'none', border: 'none', color: '#a7f3d0', cursor: 'pointer', fontWeight: 800 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Helpful notification bar if Chrome blocked camera due to HTTP origin */}
      {cameraMode === 'virtual' && (
        <div
          style={{
            background: 'linear-gradient(90deg, #1e1b4b 0%, #172554 100%)',
            borderBottom: '1px solid rgba(59, 130, 246, 0.4)',
            padding: '6px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            fontSize: '11.5px',
            color: '#93c5fd',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: '#38bdf8', fontWeight: 800 }}>⚡ Clinical Stream Active:</span>
            <span>Physical camera unavailable/blocked; animated diagnostic feed active.</span>
          </div>
          <button
            type="button"
            onClick={() => setShowCameraHelpModal(true)}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              padding: '3px 10px',
              borderRadius: '6px',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Camera Setup Help
          </button>
        </div>
      )}

      {/* Multi-Device Room, Peer Status & Invite Strip */}
      <div
        style={{
          background: 'rgba(15, 23, 42, 0.72)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          padding: '8px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '11px',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span
            style={{
              background: webrtcStatus === 'connected' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
              color: webrtcStatus === 'connected' ? '#34d399' : '#fbbf24',
              border: `1px solid ${webrtcStatus === 'connected' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`,
              padding: '3px 9px',
              borderRadius: '14px',
              fontWeight: 800,
            }}
            title={webrtcNotice}
          >
            ● Room: {roomCode} ({connectedRoles.length} Peer{connectedRoles.length === 1 ? '' : 's'})
          </span>

          {isEditingRoom ? (
            <form onSubmit={handleApplyRoom} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input
                type="text"
                value={inputRoomCode}
                onChange={(e) => setInputRoomCode(e.target.value)}
                placeholder="Room code"
                style={{
                  background: '#0f172a',
                  color: '#fff',
                  border: '1px solid #4f46e5',
                  borderRadius: '6px',
                  padding: '3px 8px',
                  fontSize: '11px',
                  width: '135px',
                }}
              />
              <button
                type="submit"
                style={{
                  background: '#4f46e5',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '3px 8px',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Join
              </button>
              <button
                type="button"
                onClick={() => setIsEditingRoom(false)}
                style={{
                  background: 'transparent',
                  color: '#94a3b8',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '11px',
                }}
              >
                ✕
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setInputRoomCode(roomCode);
                setIsEditingRoom(true);
              }}
              style={{
                background: 'rgba(255,255,255,0.08)',
                color: '#cbd5e1',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '10.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Change Room
            </button>
          )}

          <button
            type="button"
            onClick={handleManualReconnect}
            title="Reconnect PeerJS WebRTC session"
            style={{
              background: 'rgba(255,255,255,0.08)',
              color: '#38bdf8',
              border: '1px solid rgba(56,189,248,0.25)',
              borderRadius: '6px',
              padding: '3px 8px',
              fontSize: '10.5px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <RefreshCw size={11} />
            <span>Reconnect</span>
          </button>

          <span style={{ color: '#94a3b8', fontWeight: 600, marginLeft: '4px' }}>My Role:</span>
          {['phc', 'specialist', 'patient'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleChangeRole(r)}
              style={{
                background: myRole === r ? '#4f46e5' : 'rgba(255, 255, 255, 0.06)',
                color: myRole === r ? '#ffffff' : '#94a3b8',
                border: 'none',
                padding: '3px 9px',
                borderRadius: '6px',
                fontSize: '10.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {r === 'phc' ? '🩺 PHC Doctor' : r === 'specialist' ? '👑 Specialist' : '👤 Patient/ANM'}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
          <span style={{ color: '#94a3b8' }}>🔗 Copy Join Link:</span>
          {['specialist', 'phc', 'patient'].map((targetRole) => (
            <button
              key={targetRole}
              type="button"
              onClick={() => handleCopyInviteLink(targetRole)}
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                color: copiedLinkRole === targetRole ? '#22c55e' : '#cbd5e1',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                padding: '3px 8px',
                borderRadius: '6px',
                fontSize: '10.5px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              {copiedLinkRole === targetRole ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedLinkRole === targetRole ? 'Copied!' : `Invite ${targetRole === 'phc' ? 'Doctor' : targetRole === 'specialist' ? 'Specialist' : 'Patient'}`}</span>
            </button>
          ))}
        </div>
      </div>

      {/* --------------------------------------------------------------------
          2. MAIN STAGE: VIDEO FEEDS (LEFT) + RIGHT CLINICAL SIDEBAR
          -------------------------------------------------------------------- */}
      <main className="telemed-main-content">
        {/* Left Column: Video Feeds + Floating Controls + Notes/Actions */}
        <section className="telemed-video-col">
          {/* Active Screen Share Preview Banner Stage */}
          {isScreenSharing && (
            <div
              style={{
                background: '#090d16',
                border: '2px solid #38bdf8',
                borderRadius: '16px',
                padding: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: '#38bdf8', fontWeight: 800 }}>
                <span>🖥️ You are sharing your screen with connected participants</span>
                <button
                  type="button"
                  onClick={stopScreenShareClean}
                  style={{
                    background: '#dc2626',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '4px 10px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Stop Sharing
                </button>
              </div>
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', maxHeight: '260px', borderRadius: '10px', background: '#000', objectFit: 'contain' }}
              />
            </div>
          )}
          {/* Video Grid Area */}
          <div className={`telemed-video-grid ${callMode === '3-way' ? 'three-way' : ''}`}>
            {/* TILE 1: DOCTOR FEED */}
            <div className={`telemed-video-tile doctor-tile ${speakingParty === 'phc' ? 'active-speaking' : ''}`}>
              {/* Tile Top Overlay */}
              <div className="telemed-tile-top">
                <span className="telemed-role-pill">
                  <Stethoscope size={13} color="#60a5fa" />
                  <span>Doctor</span>
                </span>
                <span className="telemed-signal-pill">
                  <Wifi size={12} />
                  <span>Live</span>
                </span>
              </div>

              {/* Video Layer */}
              {myRole === 'phc' ? (
                videoOn ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: '#0f172a' }}>
                    <VideoOff size={32} color="#94a3b8" />
                  </div>
                )
              ) : remoteStreams.phc ? (
                <RemoteStreamPlayer stream={remoteStreams.phc} roleName="PHC Doctor" />
              ) : (
                <div style={{ position: 'absolute', inset: 0, background: '#0f172a' }}>
                  <img
                    src="https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=800&q=80"
                    alt="Dr. Sandeep Kumar"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
              )}

              {/* Tile Bottom Overlay */}
              <div className="telemed-tile-bottom">
                <div className="telemed-name-badge">
                  <span className="telemed-name-dot" />
                  <span>{phcDoctorLabel}</span>
                </div>
                <div className={`telemed-mic-status-pill ${!micOn && myRole === 'phc' ? 'muted' : ''}`}>
                  {myRole === 'phc' && !micOn ? <MicOff size={15} /> : <Mic size={15} />}
                </div>
              </div>
            </div>

            {/* TILE 2: PATIENT FEED */}
            <div className={`telemed-video-tile patient-tile ${speakingParty === 'patient' ? 'active-speaking' : ''}`}>
              {/* Tile Top Overlay */}
              <div className="telemed-tile-top">
                <span className="telemed-role-pill">
                  <Users size={13} color="#34d399" />
                  <span>Patient</span>
                </span>
                <span className="telemed-signal-pill">
                  <Wifi size={12} />
                  <span>4G Kiosk</span>
                </span>
              </div>

              {/* Video Layer */}
              {myRole === 'patient' ? (
                videoOn ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: '#0f172a' }}>
                    <VideoOff size={32} color="#94a3b8" />
                  </div>
                )
              ) : remoteStreams.patient ? (
                <RemoteStreamPlayer stream={remoteStreams.patient} roleName="Patient" />
              ) : (
                <div style={{ position: 'absolute', inset: 0, background: '#0f172a' }}>
                  <img
                    src="https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=800&q=80"
                    alt={patient.name || 'Lakshmi Devi'}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
              )}

              {/* Tile Bottom Overlay */}
              <div className="telemed-tile-bottom">
                <div className="telemed-name-badge">
                  <span className="telemed-name-dot" />
                  <span>{patient.name || 'Lakshmi Devi'}</span>
                </div>
                <div className={`telemed-mic-status-pill ${!micOn && myRole === 'patient' ? 'muted' : ''}`}>
                  {myRole === 'patient' && !micOn ? <MicOff size={15} /> : <Mic size={15} />}
                </div>
              </div>
            </div>

            {/* TILE 3: SPECIALIST ONCOLOGIST FEED (Rendered in 3-Way Mode) */}
            {callMode === '3-way' && (
              <div
                className={`telemed-video-tile telemed-video-tile-span specialist-tile ${speakingParty === 'specialist' ? 'active-speaking' : ''}`}
              >
                <div className="telemed-tile-top">
                  <span className="telemed-role-pill">
                    <ShieldCheck size={13} color="#f97316" />
                    <span>Specialist Oncologist</span>
                  </span>
                  <span className="telemed-signal-pill">
                    <Wifi size={12} />
                    <span>Area Hospital Paderu</span>
                  </span>
                </div>

                {myRole === 'specialist' ? (
                  videoOn ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: '#0f172a' }}>
                      <VideoOff size={32} color="#94a3b8" />
                    </div>
                  )
                ) : remoteStreams.specialist ? (
                  <RemoteStreamPlayer stream={remoteStreams.specialist} roleName="Specialist" />
                ) : (
                  <div style={{ position: 'absolute', inset: 0, background: '#0f172a' }}>
                    <img
                      src="https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=800&q=80"
                      alt="Dr. Ananya Varma"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                )}

                <div className="telemed-tile-bottom">
                  <div className="telemed-name-badge">
                    <span className="telemed-name-dot" />
                    <span>{specialistDoctorLabel} (Oral Oncology)</span>
                  </div>
                  <div className={`telemed-mic-status-pill ${!micOn && myRole === 'specialist' ? 'muted' : ''}`}>
                    {myRole === 'specialist' && !micOn ? <MicOff size={15} /> : <Mic size={15} />}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Centered Floating Call Control Bar (Matching reference image) */}
          <div className="telemed-controls-bar">
            {/* Mute */}
            <button
              type="button"
              className={`telemed-ctrl-btn ${!micOn ? 'active-off' : ''}`}
              onClick={handleToggleMic}
            >
              <div className="telemed-ctrl-icon-wrap">
                {micOn ? <Mic size={18} /> : <MicOff size={18} />}
              </div>
              <span>{micOn ? 'Mute' : 'Unmute'}</span>
            </button>

            {/* Video */}
            <button
              type="button"
              className={`telemed-ctrl-btn ${!videoOn ? 'active-off' : ''}`}
              onClick={handleToggleVideo}
            >
              <div className="telemed-ctrl-icon-wrap">
                {videoOn ? <Video size={18} /> : <VideoOff size={18} />}
              </div>
              <span>{videoOn ? 'Stop Video' : 'Start Video'}</span>
            </button>

            {/* Flip Front/Back Camera (Oral Macro on Phones) */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={handleSwitchCamera}
              title="Switch between Front and Rear Camera"
            >
              <div className="telemed-ctrl-icon-wrap">
                <RefreshCw size={17} />
              </div>
              <span>{facingMode === 'user' ? 'Rear Cam' : 'Front Cam'}</span>
            </button>

            {/* Share Screen */}
            <button
              type="button"
              className={`telemed-ctrl-btn ${isScreenSharing ? 'active-off' : ''}`}
              onClick={handleToggleScreenShare}
            >
              <div className="telemed-ctrl-icon-wrap">
                <Monitor size={18} />
              </div>
              <span>{isScreenSharing ? 'Stop Share' : 'Share Screen'}</span>
            </button>

            {/* Oral Freeze-Frame Capture (Aarogya Drishti Superpower) */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={handleCaptureOralFreezeFrame}
              title="Capture oral lesion snapshot & trigger Gemini AI analysis"
            >
              <div className="telemed-ctrl-icon-wrap" style={{ background: 'rgba(234, 88, 12, 0.25)', color: '#ea580c' }}>
                <Camera size={18} />
              </div>
              <span>Freeze-Frame</span>
            </button>

            {/* Participants */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={() => setShowParticipantsModal((prev) => !prev)}
            >
              <div className="telemed-ctrl-icon-wrap">
                <Users size={18} />
                <span className="telemed-badge-count">{callMode === '3-way' ? '3' : '2'}</span>
              </div>
              <span>Participants</span>
            </button>

            {/* Chat */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={() => {
                const chatCard = document.getElementById('telemed-chat-card-anchor');
                if (chatCard) chatCard.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              <div className="telemed-ctrl-icon-wrap">
                <MessageSquare size={18} />
              </div>
              <span>Chat</span>
            </button>

            {/* More / Camera Help */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={() => setShowCameraHelpModal(true)}
            >
              <div className="telemed-ctrl-icon-wrap">
                <span style={{ fontSize: '18px', fontWeight: 900, lineHeight: 1 }}>•••</span>
              </div>
              <span>More</span>
            </button>

            {/* End Call Pill */}
            <button
              type="button"
              className="telemed-end-call-btn"
              onClick={handleSafeEndCall}
            >
              <PhoneOff size={16} />
              <span>End Call</span>
            </button>
          </div>

          {/* Bottom Dual-Panel Strip: Consultation Notes + Quick Actions */}
          <div className="telemed-bottom-row">
            {/* Card 1: Consultation Notes */}
            <div className="telemed-notes-card">
              <div className="telemed-notes-head">
                <FileText size={17} color="#4f46e5" />
                <span>Consultation Notes</span>
              </div>

              <textarea
                className="telemed-notes-input"
                value={consultationNotes}
                onChange={(e) => setConsultationNotes(e.target.value)}
                placeholder="Type clinical observations, trismus assessment, or referral notes..."
              />

              <div className="telemed-notes-foot" style={{ justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                  ✍️ Signatory: <strong style={{ color: '#0f172a' }}>{clinicianCtx.name}</strong> ({clinicianCtx.regId})
                </span>
                <button
                  type="button"
                  className="telemed-save-notes-btn"
                  onClick={handleSaveNotes}
                >
                  {notesSavedToast ? (
                    <>
                      <Check size={14} color="#34d399" />
                      <span>Notes Saved!</span>
                    </>
                  ) : (
                    <>
                      <FileText size={14} />
                      <span>Save Notes</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Card 2: Quick Actions */}
            <div className="telemed-actions-card">
              <div className="telemed-actions-head">
                <Sparkles size={17} color="#4f46e5" />
                <span>Quick Actions</span>
              </div>

              <div className="telemed-actions-grid">
                <button
                  type="button"
                  className="telemed-action-tile"
                  onClick={() => setShowReportModal(true)}
                >
                  <FileText size={20} color="#4f46e5" />
                  <span>Share Report</span>
                </button>

                <button
                  type="button"
                  className="telemed-action-tile"
                  onClick={() => setShowReferralModal(true)}
                >
                  <Users size={20} color="#4f46e5" />
                  <span>Refer to Specialist</span>
                </button>

                <button
                  type="button"
                  className="telemed-action-tile"
                  onClick={() => setShowFollowupModal(true)}
                >
                  <Calendar size={20} color="#4f46e5" />
                  <span>Schedule Follow-up</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------
            Right Column: 4 Clean Clinical Cards (Matching reference image)
            ------------------------------------------------------------------ */}
        <aside className="telemed-sidebar-col">
          {/* Card 1: Patient Details */}
          <div className="telemed-card">
            <div className="telemed-card-head">
              <h3 className="telemed-card-title">
                <Users size={16} color="#4f46e5" />
                <span>Patient Details</span>
              </h3>
            </div>

            <div className="telemed-patient-body">
              <div>
                <h4 className="telemed-patient-name">{patient.name || 'Lakshmi Devi'}</h4>
                <div className="telemed-patient-meta">
                  Age: {patient.age || 62} | {patient.gender || (typeof patient.ageSex === 'string' && patient.ageSex.includes('F') ? 'Female' : 'Male')}
                </div>
                <div className="telemed-patient-field">
                  <strong>Patient ID:</strong> {patient.id || 'AD-2025-1047'}
                </div>
                <div className="telemed-patient-field">
                  <strong>Mobile:</strong> {patient.phone || '+91 98765 43210'}
                </div>
              </div>

              <img
                src={patient.avatar || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=150&q=80'}
                alt={patient.name || 'Lakshmi Devi'}
                className="telemed-patient-avatar"
              />
            </div>
          </div>

          {/* Card 2: Medical History */}
          <div className="telemed-card">
            <div className="telemed-card-head">
              <h3 className="telemed-card-title">
                <FileText size={16} color="#4f46e5" />
                <span>Medical History</span>
              </h3>
            </div>

            <div className="telemed-history-list">
              <div className="telemed-history-item">
                <span className="telemed-history-label">
                  <Calendar size={13} color="#6366f1" />
                  <span>Oral Lesion Screening</span>
                </span>
                <span className="telemed-history-val">: {pData.registeredDate || 'Recent Camp'}</span>
              </div>

              <div className="telemed-history-item">
                <span className="telemed-history-label">
                  <AlertTriangle size={13} color="#ea580c" />
                  <span>Tobacco Habit</span>
                </span>
                <span className="telemed-history-val">
                  : {patient.exposureHistory?.[0]?.label || 'Tobacco / Betel Habit'}
                </span>
              </div>

              <div className="telemed-history-item">
                <span className="telemed-history-label">
                  <Activity size={13} color="#ef4444" />
                  <span>Primary Finding</span>
                </span>
                <span className="telemed-history-val">
                  : {patient.symptoms?.[0]?.label || 'Buccal Mucosal Plaque'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: AI Screening Result */}
          <div className="telemed-card">
            <div className="telemed-card-head">
              <h3 className="telemed-card-title">
                <Sparkles size={16} color="#4f46e5" />
                <span>AI Screening Result</span>
              </h3>
              <span className={`telemed-ai-result-badge ${(patient.aiAssessment?.concordanceScore || 85) > 50 ? 'high-risk' : ''}`}>
                {(patient.aiAssessment?.concordanceScore || 85) > 50 ? '● High Suspicion' : '✔ Low Risk'}
              </span>
            </div>

            <div className="telemed-ai-desc">
              {patient.aiAssessment?.doctorAgreement?.notes ||
                patient.aiAssessment?.classification ||
                ((patient.aiAssessment?.concordanceScore || 85) > 50
                  ? 'AI vision detects localized mucosal thickening with irregular margins on right buccal mucosa.'
                  : 'No suspicious oral lesions identified. Routine surveillance recommended.')}
            </div>

            <span
              className="telemed-ai-report-link"
              onClick={() => setShowReportModal(true)}
            >
              <span>View Report</span>
              <span>→</span>
            </span>
          </div>

          {/* Card 4: In-Call Live Chat */}
          <div className="telemed-card telemed-chat-card" id="telemed-chat-card-anchor">
            <div className="telemed-card-head">
              <h3 className="telemed-card-title">
                <MessageSquare size={16} color="#4f46e5" />
                <span>Chat</span>
              </h3>
            </div>

            <div className="telemed-chat-messages">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`telemed-chat-bubble ${msg.sender.includes('Doctor') || msg.sender.includes('PHC') ? 'doctor' : 'patient'}`}
                >
                  <div className="telemed-chat-meta">
                    <span className="telemed-chat-sender">{msg.sender.split('(')[0].trim()}</span>
                    <span>{msg.time}</span>
                  </div>
                  <div>{msg.text}</div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="telemed-chat-input-row">
              <input
                type="text"
                className="telemed-chat-input"
                value={newChatText}
                onChange={(e) => setNewChatText(e.target.value)}
                placeholder="Type a message..."
              />
              <button type="submit" className="telemed-chat-send-btn">
                <Send size={13} />
              </button>
            </form>
          </div>
        </aside>
      </main>

      {/* MODAL 1: VIEW REPORT & ORAL FREEZE-FRAME */}
      {showReportModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 99999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '620px',
              width: '100%',
              padding: '24px',
              color: '#0f172a',
              boxShadow: '0 25px 50px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={20} color="#4f46e5" />
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                  Oral Lesion Freeze-Frame & Gemini AI Analysis
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <div style={{ borderRadius: '12px', overflow: 'hidden', height: '220px', background: '#000', marginBottom: '14px' }}>
              <img
                src={capturedOralPhoto}
                alt="Captured Oral Freeze-Frame"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', marginBottom: '6px' }}>
                <strong style={{ fontSize: '13px', color: '#0f172a' }}>Triage Classification:</strong>
                <span style={{ color: '#dc2626', fontWeight: 800, fontSize: '13px' }}>
                  {patient.aiAssessment?.triageClassification || patient.aiAssessment?.classification || 'Potentially Malignant'} ({patient.aiAssessment?.concordanceScore || 89}% Concordance)
                </span>
              </div>
              <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                {patient.aiAssessment?.doctorAgreement?.notes ||
                  'AI visual inspection identified localized mucosal thickening with irregular margins. Correlate with teleconsult oral evaluation.'}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                style={{
                  background: '#f1f5f9',
                  border: 'none',
                  padding: '8px 16px',
                  borderRadius: '10px',
                  fontWeight: 700,
                  fontSize: '13px',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleOrderBiopsy();
                  setShowReportModal(false);
                }}
                style={{
                  background: '#4f46e5',
                  color: '#ffffff',
                  border: 'none',
                  padding: '8px 18px',
                  borderRadius: '10px',
                  fontWeight: 800,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Endorse Biopsy Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: REFERRAL TO SPECIALIST */}
      {showReferralModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(6px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 99999,
            padding: '16px',
          }}
        >
          <div style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '500px', width: '100%', padding: '24px', color: '#0f172a' }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 800 }}>
              Refer {patient.name || 'Patient'} to Specialist
            </h3>
            <p style={{ fontSize: '12.5px', color: '#64748b', margin: '0 0 12px 0' }}>
              Designated Center: <strong>{TERTIARY_SPECIALIST_CENTER.hospitalName}</strong> under {TERTIARY_SPECIALIST_CENTER.specialistName}.
            </p>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>
              Clinical Rationale / Observations
            </label>
            <textarea
              rows={3}
              value={referralRationale}
              onChange={(e) => setReferralRationale(e.target.value)}
              style={{ width: '100%', padding: '8px 10px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '12.5px', marginBottom: '14px' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowReferralModal(false)}
                style={{ background: '#f1f5f9', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmTeleReferral}
                style={{ background: '#4f46e5', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800 }}
              >
                Confirm Specialist Referral
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: SCHEDULE FOLLOW-UP */}
      {showFollowupModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(6px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 99999,
            padding: '16px',
          }}
        >
          <div style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '500px', width: '100%', padding: '24px', color: '#0f172a' }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 800 }}>
              Schedule Clinical Follow-Up Visit
            </h3>
            <p style={{ fontSize: '12.5px', color: '#64748b', margin: '0 0 12px 0' }}>
              With <strong>{patient.assignedAnm?.name || 'ANM Lakshmi Devi'}</strong> at {patient.assignedPhc?.name || 'PHC Sub-Centre'}.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, marginBottom: '4px' }}>Date / Day</label>
                <input
                  type="text"
                  value={followupDate}
                  onChange={(e) => setFollowupDate(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, marginBottom: '4px' }}>Slot Time</label>
                <input
                  type="text"
                  value={followupTime}
                  onChange={(e) => setFollowupTime(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowFollowupModal(false)}
                style={{ background: '#f1f5f9', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmTeleFollowup}
                style={{ background: '#0d9488', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800 }}
              >
                Confirm Follow-Up
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: CAMERA HELP OVER HTTP */}
      {showCameraHelpModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            backdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 99999,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '16px',
              maxWidth: '560px',
              width: '100%',
              padding: '24px',
              color: '#f8fafc',
              position: 'relative',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.9)',
            }}
          >
            <button
              type="button"
              onClick={() => setShowCameraHelpModal(false)}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
            >
              ✕
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: '#4f46e5', display: 'grid', placeItems: 'center' }}>
                <Camera size={20} color="#fff" />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Camera & Multi-Device Connection Guide</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#94a3b8' }}>
                  Cameras require HTTPS (works automatically on Netlify) or browser permission if testing over LAN HTTP.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12.5px', lineHeight: 1.5, color: '#cbd5e1' }}>
              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>1. Multi-Device Joining:</strong> Use the <em>Invite Doctor / Specialist / Patient</em> buttons in the top bar so all devices join the same Room ID (<code>{roomCode}</code>) with different roles.
              </div>
              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>2. HTTP LAN Flag (if not using HTTPS):</strong> In Chrome, open <code>chrome://flags/#unsafely-treat-insecure-origin-as-secure</code>, add:
                <div style={{ background: '#090d16', padding: '6px 10px', borderRadius: '6px', color: '#f97316', fontFamily: 'monospace', margin: '6px 0', fontSize: '12px', wordBreak: 'break-all' }}>
                  {typeof window !== 'undefined' ? window.location.origin : 'https://aarogya-drishti-maqv.onrender.com'}
                </div>
                Set to <strong>Enabled</strong> and click <strong>Relaunch</strong>.
              </div>
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setShowCameraHelpModal(false)}
                style={{ background: '#4f46e5', color: '#ffffff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL 5: PARTICIPANTS LIST */}
      {showParticipantsModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 99999,
            padding: '20px',
          }}
        >
          <div style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '460px', width: '100%', padding: '24px', color: '#0f172a' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={20} color="#4f46e5" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>In-Call Participants</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowParticipantsModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#22c55e' }} />
                  <div>
                    <strong style={{ fontSize: '13px' }}>{phcDoctorLabel}</strong>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>PHC Medical Officer (Referring Clinician)</div>
                  </div>
                </div>
                <span style={{ fontSize: '11px', background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>Host</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#22c55e' }} />
                  <div>
                    <strong style={{ fontSize: '13px' }}>{patient.name}</strong>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Patient & ANM Facilitator (Solar Kiosk)</div>
                  </div>
                </div>
                <span style={{ fontSize: '11px', background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>Connected</span>
              </div>

              {callMode === '3-way' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#f97316' }} />
                    <div>
                      <strong style={{ fontSize: '13px' }}>{specialistDoctorLabel}</strong>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>Oral Oncology Specialist (Paderu)</div>
                    </div>
                  </div>
                  <span style={{ fontSize: '11px', background: '#ffedd5', color: '#ea580c', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>Specialist</span>
                </div>
              )}
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setShowParticipantsModal(false)}
                style={{ background: '#4f46e5', color: '#ffffff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
