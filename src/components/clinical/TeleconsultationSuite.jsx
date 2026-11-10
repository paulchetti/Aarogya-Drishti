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
import { TERTIARY_SPECIALIST_CENTER, appendConsultationNote } from '../../services/referralRoutingService';
import { getActiveClinicianContext } from '../../services/sessionService';

// Sub-component for playing remote video streams with robust autoplay handling
function RemoteStreamPlayer({ stream, roleName }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('[RemoteStreamPlayer] Autoplay prevented, retrying muted:', err);
          if (videoRef.current) {
            videoRef.current.muted = true;
            videoRef.current.play().catch((e) => console.warn(e));
          }
        });
      }
    }
  }, [stream]);

  return (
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
  const initialRoom = urlParams.get('room') || 'paderu-telemed-101';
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
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [callMode, setCallMode] = useState('3-way');
  const [activeSideTab, setActiveSideTab] = useState('clinical');
  const [callDuration, setCallDuration] = useState(145);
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

  // Refs
  const localVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const virtualCleanupRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peerRef = useRef(null);
  const activeCallsRef = useRef({});
  const activeConnsRef = useRef({});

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

  // 1. Initialize Media Stream (Webcam or Virtual Stream)
  const initializeMediaStream = async (roleToUse = myRole) => {
    if (virtualCleanupRef.current) {
      virtualCleanupRef.current();
      virtualCleanupRef.current = null;
    }

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: true,
        });
        localStreamRef.current = stream;
        setCameraMode('physical');
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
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

    // Auto-retry dialing remote peers every 3 seconds until connected
    const dialInterval = setInterval(() => {
      if (peerRef.current && !peerRef.current.destroyed) {
        const cleanRoom = (roomCode || 'paderu-telemed-101').toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const otherRoles = ['specialist', 'phc', 'patient'].filter(
          (r) => r !== myRole && !remoteStreams[r]
        );
        otherRoles.forEach((targetRole) => {
          dialRemoteRole(peerRef.current, cleanRoom, targetRole, myRole, localStreamRef.current);
        });
      }
    }, 3000);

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

  // Handle Role Change
  const handleChangeRole = (newRole) => {
    setMyRole(newRole);
    setActiveCameraTile(newRole);
    initializeMediaStream(newRole);
    setupPeerConnection(roomCode, newRole);
  };

  // Handle Room Change
  const handleApplyRoom = (e) => {
    e.preventDefault();
    if (!inputRoomCode.trim()) return;
    const clean = inputRoomCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    setRoomCode(clean);
    setIsEditingRoom(false);
    setupPeerConnection(clean, myRole);
  };

  // Copy Invite Link for Other Laptop
  const handleCopyInviteLink = (targetRole) => {
    const clean = (roomCode || 'paderu-telemed-101').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const host = isLocal ? '192.168.1.67' : window.location.hostname;
    const port = window.location.port ? `:${window.location.port}` : '';
    const inviteUrl = `${window.location.protocol}//${host}${port}/?teleconsult=true&room=${clean}&role=${targetRole}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(inviteUrl).then(() => {
        setCopiedLinkRole(targetRole);
        setTimeout(() => setCopiedLinkRole(null), 3500);
      }).catch(() => {
        prompt('Copy this invite link to open on second laptop:', inviteUrl);
      });
    } else {
      prompt('Copy this invite link to open on second laptop:', inviteUrl);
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

  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((track) => track.stop());
        screenStreamRef.current = null;
      }
      setIsScreenSharing(false);
    } else {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          alert('Screen sharing is not supported in this browser.');
          return;
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = stream;
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
        }
        setIsScreenSharing(true);
        stream.getVideoTracks()[0].onended = () => {
          setIsScreenSharing(false);
        };
      } catch (err) {
        console.warn('Screen share cancelled or failed:', err);
      }
    }
  };

  // Oral Freeze-Frame Capture Tool
  const handleCaptureOralFreezeFrame = () => {
    setIsCapturingSnapshot(true);
    try {
      const videoEl = localVideoRef.current;
      if (videoEl && videoEl.videoWidth) {
        const canvas = document.createElement('canvas');
        canvas.width = videoEl.videoWidth || 640;
        canvas.height = videoEl.videoHeight || 480;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        setCapturedOralPhoto(dataUrl);
        setActiveSideTab('clinical');
        broadcastWebRTCData({ type: 'snapshot', photoUrl: dataUrl });
      } else {
        const fallback = 'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=600&q=80';
        setCapturedOralPhoto(fallback);
        setActiveSideTab('clinical');
        broadcastWebRTCData({ type: 'snapshot', photoUrl: fallback });
      }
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

  // Issue Biopsy Order
  const handleOrderBiopsy = () => {
    setBiopsyOrdered(true);
    setActiveSideTab('biopsy');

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
      text: `✅ OFFICIAL BIOPSY REQUISITION ISSUED: ${biopsyType} (${biopsyUrgency}). Referral order dispatched to Area Hospital Paderu Histopathology Lab.`,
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
              onClick={onEndCall}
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

      {/* Helpful notification bar if Chrome blocked camera due to HTTP origin */}
      {cameraMode === 'virtual' && (
        <div
          style={{
            background: 'linear-gradient(90deg, #1e1b4b 0%, #172554 100%)',
            borderBottom: '1px solid rgba(59, 130, 246, 0.4)',
            padding: '6px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '11.5px',
            color: '#93c5fd',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: '#38bdf8', fontWeight: 800 }}>⚡ High-Fidelity Clinical Stream Active:</span>
            <span>Chrome blocked physical webcam because origin is HTTP. Live animated clinical stream running.</span>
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
            Enable Physical Camera on 2nd Laptop
          </button>
        </div>
      )}

      {/* Multi-Device Role & 2nd Laptop Link Strip */}
      <div
        style={{
          background: 'rgba(15, 23, 42, 0.65)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
          padding: '6px 24px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '11px',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: '#94a3b8', fontWeight: 600 }}>This Laptop's Role:</span>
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: '#94a3b8' }}>🔗 Open on 2nd Device:</span>
          {['specialist', 'phc', 'patient'].map((targetRole) => (
            <button
              key={targetRole}
              type="button"
              onClick={() => handleCopyInviteLink(targetRole)}
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                color: copiedLinkRole === targetRole ? '#22c55e' : '#cbd5e1',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                padding: '2px 8px',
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
                className={`telemed-video-tile specialist-tile ${speakingParty === 'specialist' ? 'active-speaking' : ''}`}
                style={{ gridColumn: 'span 2' }}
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

            {/* Share Screen */}
            <button
              type="button"
              className={`telemed-ctrl-btn ${isScreenSharing ? 'active-off' : ''}`}
              onClick={handleToggleScreenShare}
            >
              <div className="telemed-ctrl-icon-wrap">
                <Monitor size={18} />
              </div>
              <span>Share Screen</span>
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
              onClick={onEndCall}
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
                <span className="telemed-history-val">: 2 months ago</span>
              </div>

              <div className="telemed-history-item">
                <span className="telemed-history-label">
                  <AlertTriangle size={13} color="#ea580c" />
                  <span>Tobacco Habit</span>
                </span>
                <span className="telemed-history-val">: Yes (Adda Poga)</span>
              </div>

              <div className="telemed-history-item">
                <span className="telemed-history-label">
                  <Activity size={13} color="#ef4444" />
                  <span>Diabetes</span>
                </span>
                <span className="telemed-history-val">: No</span>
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
              <span className={`telemed-ai-result-badge ${patient.aiAssessment?.concordanceScore > 50 ? 'high-risk' : ''}`}>
                {patient.aiAssessment?.concordanceScore > 50 ? '● High Suspicion' : '✔ Low Risk'}
              </span>
            </div>

            <div className="telemed-ai-desc">
              {patient.aiAssessment?.concordanceScore > 50
                ? 'AI vision detects localized mucosal thickening with irregular margins on right buccal mucosa.'
                : 'No suspicious oral lesions identified. Routine surveillance recommended.'}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <strong style={{ fontSize: '13px', color: '#0f172a' }}>Triage Classification:</strong>
                <span style={{ color: '#dc2626', fontWeight: 800, fontSize: '13px' }}>Potentially Malignant (89% Concordance)</span>
              </div>
              <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                AI visual inspection identified localized mucosal thickening with irregular margins. Concordant with clinical presentation of Adda Poga reverse smoker palate keratosis.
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
            padding: '20px',
          }}
        >
          <div style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '500px', width: '100%', padding: '24px', color: '#0f172a' }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', fontWeight: 800 }}>
              Refer {patient.name || 'Lakshmi Devi'} to Specialist
            </h3>
            <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 16px 0' }}>
              Designated Center: <strong>Area Hospital Paderu (Oral Oncology Unit)</strong> under Dr. Ananya Varma.
            </p>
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
                onClick={() => {
                  alert('Referral successfully booked to Area Hospital Paderu!');
                  setShowReferralModal(false);
                }}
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
            padding: '20px',
          }}
        >
          <div style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '500px', width: '100%', padding: '24px', color: '#0f172a' }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', fontWeight: 800 }}>
              Schedule Clinical Follow-Up Visit
            </h3>
            <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 16px 0' }}>
              Follow-up scheduled with <strong>{patient.assignedAnm?.name || 'ANM Lakshmi Devi'}</strong> at Village Sub-Centre.
            </p>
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
                onClick={() => {
                  alert('Follow-up appointment scheduled for next Tuesday at Sub-Centre!');
                  setShowFollowupModal(false);
                }}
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
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>How to Enable Real Webcam on 2nd Laptop</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#94a3b8' }}>
                  Chrome blocks cameras on HTTP (Not Secure) origins by default. Here is the 10-second fix:
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12.5px', lineHeight: 1.5, color: '#cbd5e1' }}>
              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>Step 1:</strong> In Chrome on your second laptop, open a new tab and paste:
                <div style={{ background: '#090d16', padding: '6px 10px', borderRadius: '6px', color: '#38bdf8', fontFamily: 'monospace', margin: '6px 0', fontSize: '12px' }}>
                  chrome://flags/#unsafely-treat-insecure-origin-as-secure
                </div>
              </div>

              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>Step 2:</strong> In the text box, paste your laptop's URL:
                <div style={{ background: '#090d16', padding: '6px 10px', borderRadius: '6px', color: '#f97316', fontFamily: 'monospace', margin: '6px 0', fontSize: '12px' }}>
                  http://192.168.1.67:5173
                </div>
              </div>

              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>Step 3:</strong> Change the dropdown to <strong>Enabled</strong>, then click <strong>Relaunch</strong>.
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
