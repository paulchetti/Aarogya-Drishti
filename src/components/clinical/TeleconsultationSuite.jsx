import React, { useState, useEffect, useRef } from 'react';
import './teleconsultationSuite.css';
import { apiRequest, resolveMediaUrl } from '../../services/apiClient';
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
  X,
  UserPlus,
  Search,
  PhoneIncoming,
  Lock,
  ArrowLeft,
  PhoneCall
} from 'lucide-react';
import Peer from 'peerjs';
import { watchMediaCall, microphoneMessage } from '../../services/callMedia';
import { useLanguage } from '../../context/LanguageContext';
import {
  TERTIARY_SPECIALIST_CENTER,
  cachePatientRecordFromServer,
} from '../../services/referralRoutingService';
import { getActiveClinicianContext } from '../../services/sessionService';
import {
  fetchCallDirectory,
  hostVideoCall,
  inviteParticipantToCall,
  fetchIncomingCallInvites,
  joinVideoCall,
  respondToCallInvite,
  fetchLiveCallState,
  endOrLeaveVideoCall,
} from '../../services/videoCallService';

// Sub-component for playing remote video streams with robust autoplay + mobile audio unlock handling
function RemoteStreamPlayer({ stream, roleName }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [needsAudioGesture, setNeedsAudioGesture] = useState(false);

  useEffect(() => {
    let active = true;
    setNeedsAudioGesture(false);
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch((error) => {
        console.warn(`[RemoteStreamPlayer:${roleName}] Remote video autoplay failed:`, error);
      });
    }
    const playRemoteAudio = () => {
      if (!audioRef.current || !stream?.getAudioTracks().some((track) => track.readyState === 'live')) return;
      audioRef.current.srcObject = stream;
      audioRef.current.play().catch((error) => {
        console.warn(`[RemoteStreamPlayer:${roleName}] Remote audio needs a user gesture:`, error);
        if (active) setNeedsAudioGesture(true);
      });
    };
    if (stream) stream.addEventListener('addtrack', playRemoteAudio);
    if (stream?.getAudioTracks().some((track) => track.readyState === 'live')) {
      playRemoteAudio();
    } else if (audioRef.current) {
      audioRef.current.srcObject = null;
      setNeedsAudioGesture(false);
    }
    return () => {
      active = false;
      if (stream) stream.removeEventListener('addtrack', playRemoteAudio);
      if (audioRef.current) audioRef.current.srcObject = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [stream, roleName]);

  const handleEnableAudio = async () => {
    if (!audioRef.current || !stream) return;
    audioRef.current.srcObject = stream;
    try {
      await audioRef.current.play();
      setNeedsAudioGesture(false);
    } catch (error) {
      console.error(`[RemoteStreamPlayer:${roleName}] Unable to play remote audio:`, error);
      setNeedsAudioGesture(true);
    }
  };

  return (
    <>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'contain',
        }}
      />
      <audio ref={audioRef} autoPlay playsInline style={{ display: 'none' }} />
      {needsAudioGesture && (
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

  return { stream, cleanup: () => clearInterval(timer) };
}

function createSilentAudioTrack() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  try {
    const audioContext = new AudioContextClass();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const destination = audioContext.createMediaStreamDestination();
    gain.gain.value = 0;
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start();
    const track = destination.stream.getAudioTracks()[0];
    if (!track) {
      oscillator.stop();
      audioContext.close();
      return null;
    }
    track.enabled = false;
    return {
      track,
      cleanup: () => {
        oscillator.stop();
        audioContext.close().catch((error) => {
          console.warn('Unable to close silent audio track context:', error);
        });
      },
    };
  } catch (error) {
    console.warn('Unable to create a silent audio placeholder track:', error);
    return null;
  }
}

export default function TeleconsultationSuite({
  patientData,
  currentUser = null,
  currentUserRole = 'doctor',
  prejoinedCall = null,
  onEndCall,
}) {
  const { language, t } = useLanguage();
  const clinicianCtx = getActiveClinicianContext(currentUser);

  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const initialPrejoined = prejoinedCall?.call ? prejoinedCall : null;

  const resolveRole = (r) => {
    const low = String(r || '').toLowerCase();
    if (low.includes('specialist')) return 'specialist';
    if (low.includes('patient') || low.includes('citizen') || low.includes('anm')) return 'patient';
    return 'phc';
  };

  // WhatsApp-style Lobby vs Live Call State (Always ask Host vs Join unless accepted from notification)
  const [callPhase, setCallPhase] = useState(initialPrejoined ? 'in_call' : 'lobby');
  const [activeCall, setActiveCall] = useState(initialPrejoined?.call || null);
  const [selectedPatient, setSelectedPatient] = useState(patientData || null);
  const [myPeerId, setMyPeerId] = useState(initialPrejoined?.myPeerId || '');
  const [isHost, setIsHost] = useState(Boolean(initialPrejoined?.isHost));
  const [invites, setInvites] = useState(initialPrejoined?.invites || []);

  // Lobby & Join-Verification State
  const [incomingInvites, setIncomingInvites] = useState([]);
  const [joinRoomInput, setJoinRoomInput] = useState(urlParams.get('room') || '');
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState('');

  // Host "Search & Invite People" Drawer State
  const [showInviteDrawer, setShowInviteDrawer] = useState(false);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directoryResults, setDirectoryResults] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [invitingUserId, setInvitingUserId] = useState('');

  const [roomCode, setRoomCode] = useState(initialPrejoined?.call?.roomCode || urlParams.get('room') || '');
  const [myRole] = useState(resolveRole(currentUserRole));

  // Call Settings & Media State
  const [micOn, setMicOn] = useState(true);
  const [microphoneAvailable, setMicrophoneAvailable] = useState(true);
  const [mediaNotice, setMediaNotice] = useState('');
  const [videoOn, setVideoOn] = useState(true);
  const [facingMode, setFacingMode] = useState('user');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [callMode, setCallMode] = useState('3-way');
  const [activeSideTab, setActiveSideTab] = useState('clinical');
  const [callDuration, setCallDuration] = useState(0);
  const [cameraMode, setCameraMode] = useState('physical');
  const [showCameraHelpModal, setShowCameraHelpModal] = useState(false);
  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);

  // Multi-Device WebRTC / PeerJS State (keyed dynamically by PeerJS ID!)
  const [webrtcStatus, setWebrtcStatus] = useState('idle');
  const [webrtcNotice, setWebrtcNotice] = useState('Initializing secure WebRTC peer...');
  const [remoteStreams, setRemoteStreams] = useState({});
  const [connectedPeers, setConnectedPeers] = useState([]);

  // Refs (mirror reactive state so intervals never read stale closures)
  const localVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const virtualCleanupRef = useRef(null);
  const silentAudioTrackRef = useRef(null);
  const silentAudioCleanupRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peerRef = useRef(null);
  const activeCallsRef = useRef({});
  const activeConnsRef = useRef({});
  const remoteStreamsRef = useRef({});
  const activeCallRef = useRef(activeCall);
  const myPeerIdRef = useRef(myPeerId);
  const invitesRef = useRef(invites);
  const isHostRef = useRef(isHost);

  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    myPeerIdRef.current = myPeerId;
  }, [myPeerId]);

  useEffect(() => {
    invitesRef.current = invites;
  }, [invites]);

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  useEffect(() => {
    if (isScreenSharing && screenVideoRef.current && screenStreamRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
    }
  }, [isScreenSharing]);

  // Freeze-Frame Captured Oral Photo
  const [capturedOralPhoto, setCapturedOralPhoto] = useState(
    resolveMediaUrl(patientData?.oralPhotos?.[0]?.url || patientData?.oralPhotos?.[0]) || ''
  );

  // Chat State (Clean encrypted log — no fake pre-scripted strangers)
  const [chatMessages, setChatMessages] = useState([
    {
      id: 1,
      sender: 'Aarogya Drishti Secure Mesh',
      senderTe: 'ఆరోగ్య దృష్టి ఎన్‌క్రిప్టెడ్ కాల్',
      text: 'Invite-only WebRTC video consultation initialized. Use Host Invite or Chat to collaborate securely.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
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

  const pData = selectedPatient || {};
  const patient = {
    id: pData.id || activeCall?.patientId || '',
    name: pData.name || activeCall?.patientName || 'Patient Record',
    nameTe: pData.nameTe || activeCall?.patientName || 'రోగి',
    age: pData.age || (typeof pData.ageSex === 'string' && pData.ageSex.includes('/') ? parseInt(pData.ageSex.split('/')[0], 10) : '--'),
    gender: pData.gender ||
      (typeof pData.ageSex === 'string' && pData.ageSex.includes('M')
        ? 'Male'
        : typeof pData.ageSex === 'string' && pData.ageSex.includes('F')
          ? 'Female'
          : ''),
    ageSex: typeof pData.ageSex === 'string' ? pData.ageSex : `${pData.age || '--'} / ${pData.gender === 'Male' ? 'M' : 'F'}`,
    phone: pData.phone || pData.contact || '',
    avatar: pData.avatar || pData.profilePhoto || '',
    village: pData.village || pData.location || '',
    mandal: pData.mandal || '',
    assignedPhc: pData.assignedPhc || {},
    assignedAnm: pData.assignedAnm || {},
    exposureHistory: pData.exposureHistory || [],
    symptoms: pData.symptoms || [],
    aiAssessment: pData.aiAssessment || null,
  };
  const now = new Date();
  const minAppointmentDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const [patientSearch, setPatientSearch] = useState('');
  const [patientResults, setPatientResults] = useState([]);
  const [patientSearchLoading, setPatientSearchLoading] = useState(false);
  const [patientSearchError, setPatientSearchError] = useState('');
  const [patientLoadError, setPatientLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isSavingAction, setIsSavingAction] = useState(false);
  const [consultationNotes, setConsultationNotes] = useState('');

  const persistPatientAction = async (path, body) => {
    if (!patient.id) throw new Error('Search for and select a patient before saving.');
    const targetPatientId = patient.id;
    const res = await apiRequest(`/patients/${encodeURIComponent(targetPatientId)}/${path}`, {
      method: 'POST',
      body,
    });
    if (!res.ok || !res.data?.patient) {
      throw new Error(
        res.data?.message ||
          (res.networkOffline ? 'The server is unavailable. The change was not saved.' : 'The patient record could not be updated.')
      );
    }
    setSelectedPatient((current) => current?.id && current.id !== targetPatientId ? current : res.data.patient);
    cachePatientRecordFromServer(res.data.patient);
    setPatientLoadError('');
    return res.data.patient;
  };

  useEffect(() => {
    setSelectedPatient(patientData || null);
  }, [patientData]);

  useEffect(() => {
    const patientId = patientData?.id || activeCall?.patientId;
    if (!patientId) return undefined;

    let cancelled = false;
    apiRequest(`/patients/${encodeURIComponent(patientId)}`).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data?.patient) {
        cachePatientRecordFromServer(res.data.patient);
        setSelectedPatient((current) => current?.id && current.id !== patientId ? current : res.data.patient);
        setPatientLoadError('');
      } else {
        setPatientLoadError(res.data?.message || 'Unable to load the latest patient record.');
      }
    }).catch((error) => {
      if (!cancelled) setPatientLoadError(error.message || 'Unable to load the latest patient record.');
    });

    return () => {
      cancelled = true;
    };
  }, [patientData?.id, activeCall?.patientId]);

  useEffect(() => {
    const query = patientSearch.trim();
    if (query.length < 2) {
      setPatientResults([]);
      setPatientSearchError('');
      setPatientSearchLoading(false);
      return undefined;
    }

    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      setPatientSearchLoading(true);
      setPatientSearchError('');
      const res = await apiRequest(`/patients?q=${encodeURIComponent(query)}`);
      if (cancelled) return;
      setPatientSearchLoading(false);
      if (res.ok && Array.isArray(res.data?.patients)) {
        setPatientResults(res.data.patients);
      } else {
        setPatientSearchError(res.data?.message || 'Patient search failed. Please try again.');
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [patientSearch]);

  useEffect(() => {
    const photo = selectedPatient?.oralPhotos?.[0];
    setCapturedOralPhoto(resolveMediaUrl(photo?.url || photo) || '');
    setConsultationNotes('');
  }, [selectedPatient?.id]);

  const localDisplayName = currentUser?.name
    ? `${currentUser.name} (${clinicianCtx.role})`
    : clinicianCtx.name || 'Clinician';

  const getRoleDisplayName = () => localDisplayName;

  // Replace a media track on existing calls after the local capture stream changes.
  const replaceOutgoingTrack = async (newTrack) => {
    if (!newTrack) return;
    const replacements = [];
    Object.values(activeCallsRef.current).forEach((call) => {
      try {
        const senders = call?.peerConnection?.getSenders ? call.peerConnection.getSenders() : [];
        const sender = senders.find((item) => item.track && item.track.kind === newTrack.kind);
        if (sender) replacements.push(sender.replaceTrack(newTrack));
      } catch (error) {
        console.error(`Unable to update outgoing ${newTrack.kind} track:`, error);
      }
    });
    const results = await Promise.allSettled(replacements);
    results.filter((result) => result.status === 'rejected').forEach((result) => {
      console.error(`Unable to replace outgoing ${newTrack.kind} track:`, result.reason);
    });
  };

  const replaceOutgoingVideoTrack = (newTrack) => {
    replaceOutgoingTrack(newTrack);
  };

  const stopAllMediaAndPeer = () => {
    if (virtualCleanupRef.current) {
      virtualCleanupRef.current();
      virtualCleanupRef.current = null;
    }
    if (silentAudioTrackRef.current) {
      silentAudioTrackRef.current.stop();
      silentAudioTrackRef.current = null;
    }
    if (silentAudioCleanupRef.current) {
      silentAudioCleanupRef.current();
      silentAudioCleanupRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
    Object.values(activeCallsRef.current).forEach((c) => {
      try { c.close(); } catch {}
    });
    Object.values(activeConnsRef.current).forEach((c) => {
      try { c.close(); } catch {}
    });
    activeCallsRef.current = {};
    activeConnsRef.current = {};
    if (peerRef.current) {
      try { peerRef.current.destroy(); } catch {}
      peerRef.current = null;
    }
    setRemoteStreams({});
    setConnectedPeers([]);
  };

  // Switch explicitly to synthesized clinical stream (useful if hardware webcam shows black/blocked)
  const activateVirtualCamera = async () => {
    if (virtualCleanupRef.current) {
      virtualCleanupRef.current();
      virtualCleanupRef.current = null;
    }
    const previousStream = localStreamRef.current;
    const audioTracks = previousStream?.getAudioTracks()
      .filter((track) => track.readyState === 'live' && track !== silentAudioTrackRef.current) || [];
    const placeholderTrack = silentAudioTrackRef.current;
    setCameraMode('virtual');
    const { stream, cleanup } = createVirtualClinicianStream(myRole, localDisplayName);
    audioTracks.forEach((track) => stream.addTrack(track));
    if (!audioTracks.length && placeholderTrack?.readyState === 'live') {
      stream.addTrack(placeholderTrack);
    }
    virtualCleanupRef.current = cleanup;
    localStreamRef.current = stream;
    await replaceOutgoingTrack(stream.getVideoTracks()[0]);
    previousStream?.getVideoTracks().forEach((track) => track.stop());
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.play().catch(() => {});
    }
    setVideoOn(true);
    const hasAudioTrack = audioTracks.some((track) => track.enabled);
    setMicrophoneAvailable(audioTracks.length > 0);
    setMicOn(hasAudioTrack);
    setMediaNotice(audioTracks.length
      ? ''
      : 'Microphone unavailable. Check your browser microphone permission, then retry media setup.');
    return stream;
  };

  // Capture audio independently when the camera is unavailable so calls remain audible.
  const initializeMediaStream = async (requestedFacing = facingMode) => {
    if (virtualCleanupRef.current) {
      virtualCleanupRef.current();
      virtualCleanupRef.current = null;
    }

    const previousStream = localStreamRef.current;
    const retainedAudioTracks = previousStream?.getAudioTracks()
      .filter((track) => track.readyState === 'live' && track !== silentAudioTrackRef.current) || [];
    const mediaDevices = navigator.mediaDevices;
    const videoConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: requestedFacing,
    };
    let stream;
    let micError;
    let newAudioTracks = retainedAudioTracks;

    if (mediaDevices?.getUserMedia) {
      try {
        stream = await mediaDevices.getUserMedia({ video: videoConstraints, audio: true });
        newAudioTracks = stream.getAudioTracks();
      } catch (combinedError) {
        console.warn('Combined camera and microphone capture failed; retrying separately:', combinedError);
        if (!newAudioTracks.length) {
          try {
            const audioOnlyStream = await mediaDevices.getUserMedia({ audio: true });
            newAudioTracks = audioOnlyStream.getAudioTracks();
          } catch (error) {
            micError = error;
          }
        }
        try {
          stream = await mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
        } catch (error) {
          console.warn('Physical camera capture failed:', error);
        }
      }
    }

    if (!stream) {
      const virtual = createVirtualClinicianStream(myRole, localDisplayName);
      stream = virtual.stream;
      virtualCleanupRef.current = virtual.cleanup;
    }
    newAudioTracks.forEach((track) => {
      if (!stream.getAudioTracks().includes(track)) stream.addTrack(track);
    });

    const newVideoTrack = stream.getVideoTracks()[0];
    const newAudioTrack = stream.getAudioTracks()[0];
    if (!newAudioTrack) {
      if (!silentAudioTrackRef.current || silentAudioTrackRef.current.readyState !== 'live') {
        const placeholder = createSilentAudioTrack();
        silentAudioTrackRef.current = placeholder?.track || null;
        silentAudioCleanupRef.current = placeholder?.cleanup || null;
      }
      if (silentAudioTrackRef.current && !stream.getAudioTracks().includes(silentAudioTrackRef.current)) {
        stream.addTrack(silentAudioTrackRef.current);
      }
    }
    await Promise.all([
      replaceOutgoingTrack(newVideoTrack),
      replaceOutgoingTrack(newAudioTrack || silentAudioTrackRef.current),
    ]);

    if (newAudioTrack && silentAudioTrackRef.current) {
      silentAudioTrackRef.current.stop();
      silentAudioTrackRef.current = null;
      silentAudioCleanupRef.current?.();
      silentAudioCleanupRef.current = null;
    }
    previousStream?.getTracks().forEach((track) => {
      if (!stream.getTracks().includes(track)) track.stop();
    });
    localStreamRef.current = stream;
    const hasPhysicalCamera = !!newVideoTrack && !virtualCleanupRef.current;
    setCameraMode(hasPhysicalCamera ? 'physical' : 'virtual');
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.play().catch((error) => {
        console.warn('Local video playback was blocked:', error);
      });
    }
    setVideoOn(!!newVideoTrack);
    const hasMicrophone = !!newAudioTrack && newAudioTrack.readyState === 'live';
    setMicrophoneAvailable(hasMicrophone);
    setMicOn(hasMicrophone && newAudioTrack.enabled);
    if (!hasMicrophone) {
      setMediaNotice(microphoneMessage(micError));
    } else {
      setMediaNotice('');
    }
    return stream;
  };

  // Attach Remote Stream Keyed by PeerJS ID
  const attachRemoteStream = (peerId, stream) => {
    if (!peerId || !stream) return;
    setRemoteStreams((prev) => {
      const current = prev[peerId];
      if (!current || current === stream) return { ...prev, [peerId]: stream };
      const tracksById = new Map(
        [...current.getTracks(), ...stream.getTracks()].map((track) => [track.id, track]),
      );
      return { ...prev, [peerId]: new MediaStream([...tracksById.values()]) };
    });
    setConnectedPeers((prev) => Array.from(new Set([...prev, peerId])));
    setWebrtcNotice('Encrypted peer video stream live');
  };

  const setupCallStreamListeners = (call, remotePeerId) => {
    if (!call || !remotePeerId) return;

    const isCurrent = () => activeCallsRef.current[remotePeerId] === call;
    call.on('stream', (remoteStream) => {
      if (!isCurrent()) return;
      attachRemoteStream(remotePeerId, remoteStream);
    });

    if (call.peerConnection) {
      call.peerConnection.addEventListener('track', (e) => {
        if (!isCurrent()) return;
        if (e.streams && e.streams[0]) {
          attachRemoteStream(remotePeerId, e.streams[0]);
        } else if (e.track) {
          const newStream = new MediaStream([e.track]);
          attachRemoteStream(remotePeerId, newStream);
        }
      });
    }

    watchMediaCall(call, isCurrent, () => {
      delete activeCallsRef.current[remotePeerId];
      setRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[remotePeerId];
        return next;
      });
      setConnectedPeers((prev) => prev.filter((id) => id !== remotePeerId));
    });
  };

  // 2. Broadcast Data via WebRTC Data Channels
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

  // Helper: Expected accepted remote PeerJS IDs in this invite-only call
  const getAcceptedRemotePeerIds = () => {
    const me = myPeerIdRef.current;
    const callObj = activeCallRef.current;
    const invList = invitesRef.current || [];
    const targets = [];

    if (!isHostRef.current && callObj?.hostPeerId && callObj.hostPeerId !== me) {
      targets.push(callObj.hostPeerId);
    }
    invList.forEach((inv) => {
      if (inv?.status === 'accepted' && inv.invitedPeerId && inv.invitedPeerId !== me) {
        targets.push(inv.invitedPeerId);
      }
    });
    return Array.from(new Set(targets));
  };

  const shouldInitiatePeerCall = (targetPeerId) => (
    Boolean(myPeerIdRef.current)
    && Boolean(targetPeerId)
    && myPeerIdRef.current.localeCompare(targetPeerId) < 0
  );

  // Dial a single verified peer by exact PeerJS ID
  const dialPeerById = (peer, targetPeerId, stream) => {
    if (!peer || peer.destroyed || !targetPeerId || targetPeerId === myPeerIdRef.current) return;
    const mediaStreamToSend = stream || localStreamRef.current;

    if (mediaStreamToSend && shouldInitiatePeerCall(targetPeerId) && !activeCallsRef.current[targetPeerId]) {
      try {
        const call = peer.call(targetPeerId, mediaStreamToSend, {
          metadata: { peerId: myPeerIdRef.current, name: localDisplayName },
        });
        if (call) {
          activeCallsRef.current[targetPeerId] = call;
          setupCallStreamListeners(call, targetPeerId);
        }
      } catch (error) {
        console.error(`Unable to start media call with peer ${targetPeerId}:`, error);
      }
    }

    if (shouldInitiatePeerCall(targetPeerId) && !activeConnsRef.current[targetPeerId]) {
      try {
        const conn = peer.connect(targetPeerId, {
          metadata: { peerId: myPeerIdRef.current, name: localDisplayName },
        });
        if (conn) {
          conn.on('open', () => {
            activeConnsRef.current[targetPeerId] = conn;
          });
          conn.on('data', (data) => handleIncomingData(data));
          conn.on('close', () => {
            delete activeConnsRef.current[targetPeerId];
          });
        }
      } catch {}
    }
  };

  // 3. Handle Incoming Data from Connected Peers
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
    }
  };

  // 4. PeerJS Room Engine Under Server-Assigned Per-User Peer ID
  const setupPeerConnection = async (assignedPeerId) => {
    if (!assignedPeerId) return;

    if (peerRef.current) {
      peerRef.current.destroy();
      activeCallsRef.current = {};
      activeConnsRef.current = {};
      setRemoteStreams({});
      setConnectedPeers([]);
    }

    setWebrtcStatus('connecting');
    setWebrtcNotice(`Connecting encrypted peer (${assignedPeerId})...`);

    let stream = localStreamRef.current;
    if (!stream) {
      stream = await initializeMediaStream(facingMode);
    }

    try {
      // Keep PeerJS's built-in TURN relays for networks that block direct media.
      const peer = new Peer(assignedPeerId, { debug: 1 });

      peerRef.current = peer;

      peer.on('open', () => {
        setWebrtcStatus('connected');
        setWebrtcNotice('Call Room Live • Only invited participants can join');
        getAcceptedRemotePeerIds().forEach((targetPeerId) => {
          dialPeerById(peer, targetPeerId, localStreamRef.current || stream);
        });
      });

      peer.on('call', async (incomingCall) => {
        const existingCall = activeCallsRef.current[incomingCall.peer];
        if (existingCall && existingCall !== incomingCall) {
          // The caller may have rejoined before the old connection timed out.
          if (shouldInitiatePeerCall(incomingCall.peer)) {
            incomingCall.close();
            return;
          }
          existingCall.close();
        }
        let myStreamToSend = localStreamRef.current || stream;
        if (!myStreamToSend) {
          myStreamToSend = await initializeMediaStream(facingMode);
        }
        activeCallsRef.current[incomingCall.peer] = incomingCall;
        incomingCall.answer(myStreamToSend);
        setupCallStreamListeners(incomingCall, incomingCall.peer);
      });

      peer.on('connection', (conn) => {
        activeConnsRef.current[conn.peer] = conn;
        conn.on('data', (data) => handleIncomingData(data));
        conn.on('close', () => {
          delete activeConnsRef.current[conn.peer];
        });
        conn.on('open', () => {
          conn.send({ type: 'handshake', peerId: assignedPeerId });
        });
      });

      peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          setWebrtcNotice('Another tab holds this peer ID — click Reconnect to take over.');
        } else if (err.type !== 'peer-unavailable') {
          setWebrtcNotice(`WebRTC Status: ${err.type || 'Connected'}`);
        }
      });
    } catch (e) {
      setWebrtcStatus('error');
      setWebrtcNotice('Local mode active.');
    }
  };

  const handleManualReconnect = () => {
    if (myPeerId) setupPeerConnection(myPeerId);
  };

  // Lobby Polling: Check incoming host invites while sitting in Host vs Join Lobby
  useEffect(() => {
    if (callPhase !== 'lobby') return undefined;
    let active = true;

    const loadInvites = async () => {
      try {
        const res = await fetchIncomingCallInvites();
        if (active && res?.incoming) setIncomingInvites(res.incoming);
      } catch {}
    };

    loadInvites();
    const timer = setInterval(loadInvites, 3000);
    const onGlobalUpdate = (e) => {
      if (e?.detail?.incoming) setIncomingInvites(e.detail.incoming);
    };
    window.addEventListener('aarogya_call_invites_updated', onGlobalUpdate);

    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('aarogya_call_invites_updated', onGlobalUpdate);
    };
  }, [callPhase]);

  // Live Call Lifecycle: Media, PeerJS & Server Participant Sync Polling
  useEffect(() => {
    if (callPhase !== 'in_call' || !myPeerId) return undefined;

    let cancelled = false;
    setCallDuration(0);

    (async () => {
      await initializeMediaStream(facingMode);
      if (!cancelled) {
        setupPeerConnection(myPeerId);
      }
    })();

    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);

    const syncInterval = setInterval(async () => {
      const currentCallId = activeCallRef.current?.id;
      if (!currentCallId) return;

      try {
        const stateRes = await fetchLiveCallState(currentCallId);
        if (cancelled || !stateRes?.success) return;

        if (stateRes.call?.status === 'ended') {
          setActionToast('Call ended by host.');
          stopAllMediaAndPeer();
          if (onEndCall) {
            onEndCall();
          } else {
            setActiveCall(null);
            setMyPeerId('');
            setInvites([]);
            setCallPhase('lobby');
          }
          return;
        }

        setActiveCall(stateRes.call);
        const latestInvites = stateRes.invites || [];
        setInvites(latestInvites);

        // Drop streams for users who declined or left
        const removedPeers = new Set(
          latestInvites
            .filter((inv) => inv.status === 'left' || inv.status === 'declined')
            .map((inv) => inv.invitedPeerId)
        );
        if (removedPeers.size > 0) {
          setRemoteStreams((prev) => {
            const next = { ...prev };
            removedPeers.forEach((pid) => delete next[pid]);
            return next;
          });
          removedPeers.forEach((pid) => {
            if (activeCallsRef.current[pid]) {
              try { activeCallsRef.current[pid].close(); } catch {}
              delete activeCallsRef.current[pid];
            }
          });
        }

        // Dial accepted peers that do not yet have an active incoming stream
        if (peerRef.current && peerRef.current.open && !peerRef.current.destroyed) {
          const acceptedPeers = [];
          if (!stateRes.isHost && stateRes.call?.hostPeerId && stateRes.call.hostPeerId !== myPeerIdRef.current) {
            acceptedPeers.push(stateRes.call.hostPeerId);
          }
          latestInvites.forEach((inv) => {
            if (inv.status === 'accepted' && inv.invitedPeerId && inv.invitedPeerId !== myPeerIdRef.current) {
              acceptedPeers.push(inv.invitedPeerId);
            }
          });

          acceptedPeers.forEach((targetPeerId) => {
            if (!remoteStreamsRef.current[targetPeerId] && shouldInitiatePeerCall(targetPeerId)) {
              dialPeerById(peerRef.current, targetPeerId, localStreamRef.current);
            }
          });
        }
      } catch {}
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(timer);
      clearInterval(syncInterval);
      stopAllMediaAndPeer();
    };
  }, [callPhase, myPeerId]);

  // Ensure local <video> always attaches srcObject & calls play() reliably when mounted
  useEffect(() => {
    if (callPhase === 'in_call' && videoOn && localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      localVideoRef.current.play().catch(() => {});
    }
  }, [callPhase, videoOn, cameraMode, facingMode]);

  // Search directory whenever Host Invite Drawer opens or search text changes
  useEffect(() => {
    if (!showInviteDrawer) return undefined;
    let active = true;
    setDirectoryLoading(true);
    const tId = setTimeout(async () => {
      const users = await fetchCallDirectory(directoryQuery);
      if (active) {
        setDirectoryResults(users || []);
        setDirectoryLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(tId);
    };
  }, [showInviteDrawer, directoryQuery]);

  // Lobby & Host Invite Actions
  const enterLiveCallSession = (sessionRes, openInviteDrawer = false) => {
    stopAllMediaAndPeer();
    setActiveCall(sessionRes.call);
    setRoomCode(sessionRes.call?.roomCode || '');
    setIsHost(Boolean(sessionRes.isHost));
    setInvites(sessionRes.invites || []);
    setLobbyError('');
    setMyPeerId(sessionRes.myPeerId);
    setCallPhase('in_call');
    if (openInviteDrawer) {
      setShowInviteDrawer(true);
    }
  };

  const handleHostVideoCall = async () => {
    setLobbyBusy(true);
    setLobbyError('');
    const res = await hostVideoCall({
      patientId: patientData?.id || '',
      patientName: patientData?.name || '',
    });
    setLobbyBusy(false);
    if (!res?.success || !res.call) {
      setLobbyError(res?.message || 'Unable to host video call. Ensure backend server is running.');
      return;
    }
    enterLiveCallSession(res, true);
  };

  const handleJoinByRoomCode = async (e) => {
    e.preventDefault();
    const cleaned = joinRoomInput.trim();
    if (!cleaned) {
      setLobbyError('Enter a Room Code provided by your call host.');
      return;
    }
    setLobbyBusy(true);
    setLobbyError('');
    const res = await joinVideoCall({ roomCode: cleaned });
    setLobbyBusy(false);
    if (!res?.success || !res.call) {
      setLobbyError(res?.message || 'Access Denied: Only participants invited by the host can join.');
      return;
    }
    enterLiveCallSession(res, false);
  };

  const handleAcceptLobbyInvite = async (inviteItem) => {
    if (!inviteItem?.call?.id) return;
    setLobbyBusy(true);
    setLobbyError('');
    const res = await respondToCallInvite(inviteItem.call.id, 'accept');
    setLobbyBusy(false);
    if (!res?.success || !res.call) {
      setLobbyError(res?.message || 'Unable to join call.');
      return;
    }
    enterLiveCallSession(res, false);
  };

  const handleDeclineLobbyInvite = async (inviteItem) => {
    if (!inviteItem?.call?.id) return;
    await respondToCallInvite(inviteItem.call.id, 'decline');
    setIncomingInvites((prev) => prev.filter((item) => item.call?.id !== inviteItem.call?.id));
  };

  const handleInviteUserById = async (targetUser) => {
    if (!activeCall?.id || !targetUser?.id) return;
    setInvitingUserId(targetUser.id);
    const res = await inviteParticipantToCall(activeCall.id, targetUser.id);
    setInvitingUserId('');
    if (res?.success && Array.isArray(res.invites)) {
      setInvites(res.invites);
      setActionToast(`Calling ${targetUser.name} — ringing on their dashboard now!`);
      setTimeout(() => setActionToast(''), 3500);
    } else {
      setActionToast(res?.message || 'Could not send call invite.');
      setTimeout(() => setActionToast(''), 3500);
    }
  };

  // Flip Mobile Front / Back Camera (macro intra-oral capture)
  const handleSwitchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    await initializeMediaStream(nextFacing);
  };

  const handleCopyRoomCode = () => {
    const code = activeCall?.roomCode || roomCode;
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        setActionToast(`Room code "${code}" copied! Share only with invited users.`);
        setTimeout(() => setActionToast(''), 3000);
      }).catch(() => {});
    }
  };

  const retryMicrophone = async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    try {
      const capture = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = capture.getAudioTracks()[0];
      if (stream !== localStreamRef.current || stream.getAudioTracks().some(
        item => item !== silentAudioTrackRef.current && item.readyState === 'live'
      )) {
        capture.getTracks().forEach(item => item.stop());
        return;
      }
      stream.getAudioTracks().forEach(item => stream.removeTrack(item));
      stream.addTrack(track);
      await replaceOutgoingTrack(track);
      if (stream !== localStreamRef.current) return;
      silentAudioCleanupRef.current?.();
      silentAudioCleanupRef.current = null;
      silentAudioTrackRef.current = null;
      setMicrophoneAvailable(true);
      setMicOn(true);
      setMediaNotice('');
    } catch (error) {
      setMediaNotice(microphoneMessage(error));
    }
  };

  // Media Controls
  const handleToggleMic = () => {
    const audioTracks = localStreamRef.current?.getAudioTracks()
      .filter((track) => track !== silentAudioTrackRef.current && track.readyState === 'live') || [];
    if (!audioTracks.length) {
      retryMicrophone();
      return;
    }
    const nextMicOn = !micOn;
    audioTracks.forEach((track) => {
      track.enabled = nextMicOn;
    });
    setMicOn(nextMicOn);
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
  const handleCaptureOralFreezeFrame = async () => {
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
        const photo = selectedPatient?.oralPhotos?.[0];
        capturedUrl = resolveMediaUrl(photo?.url || photo) || '';
      }
      if (!capturedUrl) throw new Error('No live video frame or saved screening image is available.');
      if (patient.id) {
        await persistPatientAction('screening', {
          site: 'Teleconsultation Snapshot',
          image: capturedUrl,
          action: 'teleconsult_snapshot',
        });
      }
      setCapturedOralPhoto(capturedUrl);
      setActiveSideTab('clinical');
      broadcastWebRTCData({ type: 'snapshot', photoUrl: capturedUrl });
    } catch (e) {
      setActionError(e.message || 'Unable to save the screening image.');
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

    const userMsg = {
      id: Date.now(),
      sender: localDisplayName,
      text: newChatText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setNewChatText('');
    broadcastWebRTCData({ type: 'chat', message: userMsg });
  };

  // Consultation Notes & UI Modals
  const [notesSavedToast, setNotesSavedToast] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [showFollowupModal, setShowFollowupModal] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [referralRationale, setReferralRationale] = useState('');
  const [followupDate, setFollowupDate] = useState('');
  const [followupTime, setFollowupTime] = useState('');
  const [actionToast, setActionToast] = useState('');

  const handleSafeEndCall = async () => {
    if (activeCallRef.current?.id) {
      await endOrLeaveVideoCall(activeCallRef.current.id).catch(() => {});
    }
    stopAllMediaAndPeer();
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.delete('teleconsult');
      url.searchParams.delete('room');
      url.searchParams.delete('role');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
    if (onEndCall) {
      onEndCall();
    } else {
      setActiveCall(null);
      setMyPeerId('');
      setInvites([]);
      setCallPhase('lobby');
    }
  };

  const handleConfirmTeleReferral = async () => {
    setActionError('');
    setIsSavingAction(true);
    try {
      await persistPatientAction('referrals', {
        priority: 'urgent',
        clinicalRationale: referralRationale.trim(),
        appointmentDate: `${followupDate} ${followupTime}`,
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
      setActionToast('Specialist referral saved to the patient record.');
      setTimeout(() => setActionToast(''), 3500);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setIsSavingAction(false);
    }
  };

  const handleConfirmTeleFollowup = async () => {
    setActionError('');
    setIsSavingAction(true);
    try {
      await persistPatientAction('appointments', {
        doctor: phcDoctorLabel,
        slotDate: followupDate,
        slotTime: followupTime,
        facility: patient.assignedPhc?.name || clinicianCtx.facility || '',
        consultType: 'teleconsult',
        priority: 'Priority',
      });
      const sysMsg = {
        id: Date.now(),
        sender: 'SYSTEM CLINICAL AUDIT',
        text: `📅 Follow-up Teleconsultation booked for ${followupDate} at ${followupTime} (${patient.assignedAnm?.name || 'ANM Sub-Centre'}).`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages((prev) => [...prev, sysMsg]);
      broadcastWebRTCData({ type: 'chat', message: sysMsg });
      setShowFollowupModal(false);
      setActionToast(`Follow-up appointment saved for ${followupDate} at ${followupTime}.`);
      setTimeout(() => setActionToast(''), 3500);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setIsSavingAction(false);
    }
  };

  const phcDoctorLabel = patient.assignedPhc?.medicalOfficer || clinicianCtx.name;

  const handleSaveNotes = async () => {
    if (!consultationNotes.trim() || isSavingNote) return;
    setActionError('');
    setIsSavingNote(true);
    const signer = `${clinicianCtx.name}${clinicianCtx.regId ? ` (${clinicianCtx.regId})` : ''}`;
    try {
      await persistPatientAction('notes', {
        note: consultationNotes.trim(),
        mode: callMode === '3-way' ? '3-Way Video Teleconsultation' : '2-Way Video Consultation',
      });
      setNotesSavedToast(true);
      setConsultationNotes('');
      const noteMsg = {
        id: Date.now(),
        sender: signer,
        text: `📋 E-Signed Clinical Note Saved: ${consultationNotes}`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages((prev) => [...prev, noteMsg]);
      broadcastWebRTCData({ type: 'chat', message: noteMsg });
      setTimeout(() => setNotesSavedToast(false), 2500);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleShareReport = async () => {
    if (!patient.id) {
      setActionError('Search for and select a patient before sharing a report.');
      return;
    }
    setActionError('');
    const assessment = patient.aiAssessment;
    const reportText = [
      'Aarogya Drishti - Patient Screening Report',
      `Patient: ${patient.name}`,
      `Patient ID: ${patient.id}`,
      `Screening result: ${assessment?.classification || assessment?.triageClassification || 'No screening result recorded'}`,
      `Finding: ${assessment?.clinicalImpression || assessment?.doctorAgreement?.notes || 'No clinical impression recorded'}`,
      `Screening date: ${assessment?.timestamp || 'Not recorded'}`,
    ].join('\n');

    try {
      if (navigator.share) {
        await navigator.share({ title: `Screening report - ${patient.name}`, text: reportText });
        setActionToast('Screening report shared.');
        setTimeout(() => setActionToast(''), 3500);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
        setActionToast('Patient screening report copied to clipboard.');
        setTimeout(() => setActionToast(''), 3500);
      } else {
        throw new Error('Report sharing is not supported by this browser.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') setActionError(error.message || 'Unable to share the report.');
    }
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

  const getInitials = (nameStr) =>
    String(nameStr || 'AD')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'AD';

  const remoteParticipantTiles = [];
  if (activeCall) {
    if (!isHost && activeCall.hostPeerId && activeCall.hostPeerId !== myPeerId) {
      remoteParticipantTiles.push({
        key: 'host',
        peerId: activeCall.hostPeerId,
        name: activeCall.hostName || 'Call Host',
        role: activeCall.hostRole || 'Host',
        avatar: activeCall.hostAvatar,
        status: 'accepted',
        isHostTile: true,
      });
    }
    (invites || []).forEach((inv) => {
      if (!inv || inv.invitedPeerId === myPeerId) return;
      if (inv.status === 'declined' || inv.status === 'left') return;
      remoteParticipantTiles.push({
        key: inv.id || inv.invitedPeerId,
        peerId: inv.invitedPeerId,
        name: inv.invitedName || inv.invitedUserId,
        role: inv.invitedRole || 'Participant',
        avatar: inv.invitedAvatar,
        status: inv.status,
        isHostTile: false,
      });
    });
  }

  // PHASE 1: WHATSAPP-STYLE HOST VS JOIN ENTRY LOBBY
  if (callPhase === 'lobby') {
    return (
      <div className="telemed-root">
        <header className="telemed-header">
          <div className="telemed-header-left">
            <div className="telemed-brand">
              <div className="telemed-logo-badge">
                <img
                  src="/logo.png"
                  alt="Aarogya Drishti official logo"
                  onError={(event) => { event.currentTarget.src = '/aarogya-logo.jpg'; }}
                />
              </div>
              <div className="telemed-brand-text">
                <span className="telemed-brand-name">Aarogya <span>Drishti</span></span>
                <span className="telemed-brand-tagline">Citizen Care Portal</span>
              </div>
            </div>
          </div>

          <div className="telemed-header-center">
            <h2 className="telemed-consult-title">Video Teleconsultation Lobby</h2>
            <div className="telemed-consult-sub">
              Signed in as {localDisplayName} • Choose to Host or Join an Invited Call
            </div>
          </div>

          <div className="telemed-header-right">
            {onEndCall && (
              <button
                type="button"
                className="telemed-head-btn"
                onClick={handleSafeEndCall}
                style={{
                  background: '#eff6ff',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#1e3a5f',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
            )}
          </div>
        </header>

        <div className="telemed-lobby-shell">
          <div className="telemed-lobby-hero">
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#38bdf8',
                fontSize: '11.5px',
                fontWeight: 800,
              }}
            >
              <Lock size={13} />
              <span>PRIVATE INVITE-ONLY CLINICAL VIDEO</span>
            </div>
            <h1>Do you want to Host or Join a Video Call?</h1>
            <p>
              Hosts can start a live encrypted room and invite doctors, specialists, ANMs, or citizens by searching their name. Only users invited by the host can join.
            </p>
          </div>

          {lobbyError && (
            <div
              style={{
                background: 'rgba(220, 38, 38, 0.18)',
                border: '1px solid rgba(248, 113, 113, 0.55)',
                color: '#fecaca',
                borderRadius: '14px',
                padding: '12px 16px',
                fontSize: '13px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <AlertTriangle size={18} color="#f87171" style={{ flexShrink: 0 }} />
              <span>{lobbyError}</span>
            </div>
          )}

          <div className="telemed-lobby-grid">
            {/* OPTION 1: HOST A VIDEO CALL */}
            <div className="telemed-lobby-card host-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    background: '#4f46e5',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Video size={22} color="#fff" />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Host a Video Call</h2>
                  <div style={{ fontSize: '12px', color: '#a5b4fc' }}>Start room &amp; invite people by name</div>
                </div>
              </div>

              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.65)',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  fontSize: '12.5px',
                  color: '#cbd5e1',
                  lineHeight: 1.55,
                }}
              >
                <div><strong>Host:</strong> {localDisplayName}</div>
                <div><strong>Facility:</strong> {clinicianCtx.facility || 'Paderu Network'}</div>
                {patientData?.name && (
                  <div style={{ marginTop: '4px', color: '#38bdf8' }}>
                    <strong>Linked Patient Case:</strong> {patient.name} ({patient.id})
                  </div>
                )}
              </div>

              <p style={{ margin: 0, fontSize: '12.5px', color: '#94a3b8', lineHeight: 1.5 }}>
                Creates a private room code and opens the <strong>Search &amp; Invite</strong> directory so any invited person gets a live ringing alert on their dashboard.
              </p>

              <button
                type="button"
                disabled={lobbyBusy}
                onClick={handleHostVideoCall}
                style={{
                  marginTop: 'auto',
                  background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '13px 18px',
                  fontSize: '14px',
                  fontWeight: 800,
                  cursor: lobbyBusy ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 8px 20px rgba(79, 70, 229, 0.35)',
                }}
              >
                <PhoneCall size={17} />
                <span>{lobbyBusy ? 'Starting Room...' : 'Host New Video Call'}</span>
              </button>
            </div>

            {/* OPTION 2: JOIN AN INVITED VIDEO CALL */}
            <div className="telemed-lobby-card join-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    background: '#059669',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <PhoneIncoming size={22} color="#fff" />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Join a Video Call</h2>
                  <div style={{ fontSize: '12px', color: '#6ee7b7' }}>Invite-only • Only join if host invited you</div>
                </div>
              </div>

              {/* Active Pending Invitations for this User */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#a7f3d0', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Your Incoming Call Invites ({incomingInvites.length})
                </div>

                {incomingInvites.length > 0 ? (
                  incomingInvites.map((item) => (
                    <div key={item.invite?.id || item.call?.id} className="telemed-invite-list-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        {item.call?.hostAvatar ? (
                          <img
                            src={item.call.hostAvatar}
                            alt={item.call.hostName}
                            style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #10b981' }}
                          />
                        ) : (
                          <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: '#059669', display: 'grid', placeItems: 'center', fontWeight: 800 }}>
                            {getInitials(item.call?.hostName)}
                          </div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#fff' }}>
                            {item.call?.hostName}
                          </div>
                          <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                            {item.call?.hostRole} • Room {item.call?.roomCode}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                        <button
                          type="button"
                          disabled={lobbyBusy}
                          onClick={() => handleAcceptLobbyInvite(item)}
                          style={{
                            background: '#10b981',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '6px 12px',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          Accept &amp; Join
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeclineLobbyInvite(item)}
                          style={{
                            background: 'rgba(239, 68, 68, 0.2)',
                            color: '#fca5a5',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div
                    style={{
                      background: 'rgba(15, 23, 42, 0.55)',
                      border: '1px dashed rgba(148, 163, 184, 0.3)',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      fontSize: '12px',
                      color: '#94a3b8',
                    }}
                  >
                    No active call invitations yet. Ask a host to search your name &amp; invite you, or enter your invited Room Code below.
                  </div>
                )}
              </div>

              {/* Join by Room Code Form (Server verifies invite) */}
              <form onSubmit={handleJoinByRoomCode} style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 700, color: '#cbd5e1' }}>
                  Join by Room Code (Invited Users Only)
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={joinRoomInput}
                    onChange={(e) => {
                      setJoinRoomInput(e.target.value);
                      if (lobbyError) setLobbyError('');
                    }}
                    placeholder="Enter Room Code (e.g., AD-7482)"
                    style={{
                      flex: 1,
                      minWidth: '160px',
                      background: 'rgba(15, 23, 42, 0.85)',
                      color: '#fff',
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={lobbyBusy}
                    style={{
                      background: '#059669',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '10px 18px',
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: lobbyBusy ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {lobbyBusy ? 'Verifying...' : 'Verify & Join'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="telemed-root">
      {/* --------------------------------------------------------------------
          1. TOP SUITE HEADER BAR
          -------------------------------------------------------------------- */}
      <header className="telemed-header">
        {/* Left: Branding & Tagline + REC badge */}
        <div className="telemed-header-left">
          <div className="telemed-brand">
            <div className="telemed-logo-badge">
                <img
                  src="/logo.png"
                  alt="Aarogya Drishti official logo"
                  onError={(event) => { event.currentTarget.src = '/aarogya-logo.jpg'; }}
                />
            </div>
            <div className="telemed-brand-text">
                <span className="telemed-brand-name">Aarogya <span>Drishti</span></span>
                <span className="telemed-brand-tagline">Citizen Care Portal</span>
            </div>
          </div>

          <div className="telemed-header-divider" />

          <div className="telemed-rec-badge">
            <span className="telemed-rec-dot" />
            <span>REC</span>
          </div>
        </div>

        {/* Center: Dynamic Call Host / Room Title */}
        <div className="telemed-header-center">
          <h2 className="telemed-consult-title">
            {isHost
              ? `Hosting Video Consultation (${roomCode || 'LIVE'})`
              : `In Call with ${activeCall?.hostName || 'Call Host'}`}
          </h2>
          <div className="telemed-consult-sub">
            {localDisplayName} • {connectedPeers.length} Live Stream{connectedPeers.length === 1 ? '' : 's'} • Invite-Only
          </div>
        </div>

        {/* Right: Timer, Invite People, Fullscreen, Signal, Controls */}
        <div className="telemed-header-right">
          <div className="telemed-timer-pill">
            <span>⏱</span>
            <span>{formatTimer(callDuration)}</span>
          </div>

          {isHost && (
            <button
              type="button"
              className="telemed-head-btn"
              onClick={() => setShowInviteDrawer(true)}
              title="Search users by name and invite them into this call"
              style={{
                background: '#4f46e5',
                padding: '6px 12px',
                fontSize: '11.5px',
                fontWeight: 800,
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <UserPlus size={14} />
              <span>Invite People</span>
            </button>
          )}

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
              title="Camera Settings & Help"
            >
              <HelpCircle size={16} />
            </button>

            <button
              type="button"
              className="telemed-head-btn"
              onClick={handleSafeEndCall}
              title="End / Leave Video Call"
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

      {!microphoneAvailable && (
        <div
          role="alert"
          style={{
            background: '#7f1d1d',
            color: '#fee2e2',
            borderBottom: '1px solid #ef4444',
            padding: '7px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            fontSize: '12px',
          }}
        >
          <span>{mediaNotice || 'Microphone unavailable. Allow microphone access to send audio.'}</span>
          <button
            type="button"
            onClick={retryMicrophone}
            style={{
              background: '#b91c1c',
              color: '#ffffff',
              border: '1px solid #fca5a5',
              borderRadius: '6px',
              padding: '4px 10px',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Retry microphone
          </button>
        </div>
      )}

      {/* Invite-Only Room Status & Host Quick Actions Strip */}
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
              padding: '3px 10px',
              borderRadius: '14px',
              fontWeight: 800,
            }}
            title={webrtcNotice}
          >
            ● Room: {roomCode} ({1 + remoteParticipantTiles.length} Participant{remoteParticipantTiles.length === 0 ? '' : 's'})
          </span>

          <button
            type="button"
            onClick={handleCopyRoomCode}
            style={{
              background: 'rgba(255,255,255,0.08)',
              color: '#cbd5e1',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '6px',
              padding: '3px 9px',
              fontSize: '10.5px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Copy size={11} />
            <span>Copy Room Code</span>
          </button>

          <button
            type="button"
            onClick={handleManualReconnect}
            title="Reconnect PeerJS WebRTC session"
            style={{
              background: 'rgba(255,255,255,0.08)',
              color: '#38bdf8',
              border: '1px solid rgba(56,189,248,0.25)',
              borderRadius: '6px',
              padding: '3px 9px',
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

          <button
            type="button"
            onClick={() => (cameraMode === 'virtual' ? initializeMediaStream(facingMode) : activateVirtualCamera())}
            title="Switch between Webcam and Clinical Virtual Stream"
            style={{
              background: cameraMode === 'virtual' ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255,255,255,0.08)',
              color: cameraMode === 'virtual' ? '#93c5fd' : '#cbd5e1',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '6px',
              padding: '3px 9px',
              fontSize: '10.5px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {cameraMode === 'virtual' ? 'Try Physical Webcam' : 'Virtual Cam Preview'}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          {isHost ? (
            <button
              type="button"
              onClick={() => setShowInviteDrawer(true)}
              style={{
                background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                color: '#ffffff',
                border: 'none',
                padding: '4px 12px',
                borderRadius: '8px',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <UserPlus size={12} />
              <span>Search &amp; Invite Participant</span>
            </button>
          ) : (
            <span style={{ color: '#94a3b8', fontWeight: 700 }}>
              Host: {activeCall?.hostName || 'Authorized Host'} (Invite Verified)
            </span>
          )}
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
          {/* Video Grid Area (Dynamic Real Participants Only — Zero Fake Static Tiles) */}
          <div className="telemed-video-grid">
            {/* TILE 1: LOCAL USER VIDEO (ALWAYS RENDERED WITH ROBUST REF SYNC) */}
            <div className="telemed-video-tile active-speaking">
              <div className="telemed-tile-top">
                <span className="telemed-role-pill">
                  <Stethoscope size={13} color="#60a5fa" />
                  <span>{isHost ? 'You (Host)' : 'You'}</span>
                </span>
                <span className="telemed-signal-pill">
                  <Wifi size={12} />
                  <span>{cameraMode === 'virtual' ? 'Virtual Cam' : 'Live Cam'}</span>
                </span>
              </div>

              {videoOn ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    transform: facingMode === 'user' && cameraMode === 'physical' ? 'scaleX(-1)' : 'none',
                  }}
                />
              ) : (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    background: 'radial-gradient(circle at center, #1e293b 0%, #090d16 100%)',
                    color: '#e2e8f0',
                  }}
                >
                  <div
                    style={{
                      width: '68px',
                      height: '68px',
                      borderRadius: '50%',
                      background: '#334155',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '22px',
                      fontWeight: 800,
                      border: '2px solid rgba(148, 163, 184, 0.35)',
                    }}
                  >
                    {getInitials(currentUser?.name || localDisplayName)}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>
                    <VideoOff size={15} />
                    <span>Camera Off</span>
                  </div>
                </div>
              )}

              <div className="telemed-tile-bottom">
                <div className="telemed-name-badge">
                  <span className="telemed-name-dot" />
                  <span>{localDisplayName}</span>
                </div>
                <div className={`telemed-mic-status-pill ${!micOn ? 'muted' : ''}`}>
                  {!micOn ? <MicOff size={15} /> : <Mic size={15} />}
                </div>
              </div>
            </div>

            {/* DYNAMIC INVITED / CONNECTED REMOTE PARTICIPANT TILES */}
            {remoteParticipantTiles.map((participant, idx) => {
              const peerStream = remoteStreams[participant.peerId];
              const isSpanThird = remoteParticipantTiles.length === 2 && idx === 1;
              return (
                <div
                  key={participant.key}
                  className={`telemed-video-tile ${isSpanThird ? 'telemed-video-tile-span' : ''}`}
                >
                  <div className="telemed-tile-top">
                    <span className="telemed-role-pill">
                      {participant.isHostTile ? (
                        <ShieldCheck size={13} color="#f97316" />
                      ) : (
                        <Users size={13} color="#34d399" />
                      )}
                      <span>{participant.role}</span>
                    </span>
                    <span className="telemed-signal-pill">
                      <Wifi size={12} color={peerStream ? '#22c55e' : '#fbbf24'} />
                      <span>
                        {peerStream
                          ? 'Live'
                          : participant.status === 'ringing'
                          ? 'Ringing...'
                          : 'Connecting...'}
                      </span>
                    </span>
                  </div>

                  {peerStream ? (
                    <RemoteStreamPlayer stream={peerStream} roleName={participant.name} />
                  ) : (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        background: 'radial-gradient(circle at center, #172554 0%, #090d16 100%)',
                        color: '#f8fafc',
                      }}
                    >
                      {participant.avatar ? (
                        <img
                          src={resolveMediaUrl(participant.avatar)}
                          alt={participant.name}
                          className="telemed-ringing-avatar"
                          style={{
                            width: '74px',
                            height: '74px',
                            borderRadius: '50%',
                            objectFit: 'cover',
                            border: `3px solid ${participant.status === 'ringing' ? '#38bdf8' : '#10b981'}`,
                          }}
                        />
                      ) : (
                        <div
                          className="telemed-ringing-avatar"
                          style={{
                            width: '74px',
                            height: '74px',
                            borderRadius: '50%',
                            background: '#1e3a8a',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: '24px',
                            fontWeight: 800,
                            border: `3px solid ${participant.status === 'ringing' ? '#38bdf8' : '#10b981'}`,
                          }}
                        >
                          {getInitials(participant.name)}
                        </div>
                      )}
                      <div style={{ fontSize: '13px', fontWeight: 800 }}>
                        {participant.status === 'ringing' ? `Calling ${participant.name}...` : `Waiting for video`}
                      </div>
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                        {participant.status === 'ringing'
                          ? 'Ringing notification sent to their dashboard'
                          : 'Retrying automatically if the connection stalls'}
                      </div>
                    </div>
                  )}

                  <div className="telemed-tile-bottom">
                    <div className="telemed-name-badge">
                      <span
                        className="telemed-name-dot"
                        style={{ background: peerStream ? '#22c55e' : '#f59e0b' }}
                      />
                      <span>
                        {participant.name}
                        {participant.isHostTile ? ' (Host)' : ''}
                      </span>
                    </div>
                    <div className="telemed-mic-status-pill">
                      <Mic size={15} />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* WHEN HOST HAS NOT INVITED ANYONE YET: SHOW INTERACTIVE INVITE CARD */}
            {remoteParticipantTiles.length === 0 && (
              <div
                className="telemed-video-tile"
                style={{
                  background: 'radial-gradient(circle at top right, rgba(79, 70, 229, 0.28) 0%, #090d16 100%)',
                  border: '1.5px dashed rgba(129, 140, 248, 0.45)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '20px',
                  textAlign: 'center',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    width: '54px',
                    height: '54px',
                    borderRadius: '14px',
                    background: 'rgba(79, 70, 229, 0.25)',
                    border: '1px solid rgba(129, 140, 248, 0.4)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <UserPlus size={24} color="#a5b4fc" />
                </div>
                <div style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  {isHost ? 'No Participants Invited Yet' : 'Waiting for Host / Invited Callers'}
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', maxWidth: '280px', lineHeight: 1.45 }}>
                  {isHost
                    ? 'Search any doctor, specialist, ANM, or citizen by name to ring them directly on their dashboard.'
                    : 'Only participants explicitly invited by the call host can join this room.'}
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => setShowInviteDrawer(true)}
                    style={{
                      marginTop: '4px',
                      background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '9px 16px',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Search size={14} />
                    <span>Search &amp; Invite by Name</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Centered Floating Call Control Bar */}
          <div className="telemed-controls-bar">
            {/* Mute */}
            <button
              type="button"
              className={`telemed-ctrl-btn ${!micOn ? 'active-off' : ''}`}
              onClick={handleToggleMic}
              title={microphoneAvailable ? (micOn ? 'Mute microphone' : 'Unmute microphone') : 'Retry microphone access'}
            >
              <div className="telemed-ctrl-icon-wrap">
                {micOn ? <Mic size={18} /> : <MicOff size={18} />}
              </div>
              <span>{!microphoneAvailable ? 'Enable Mic' : micOn ? 'Mute' : 'Unmute'}</span>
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

            {/* Oral Freeze-Frame Capture */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={handleCaptureOralFreezeFrame}
              title="Capture oral lesion snapshot & save to EHR"
            >
              <div className="telemed-ctrl-icon-wrap" style={{ background: 'rgba(234, 88, 12, 0.25)', color: '#ea580c' }}>
                <Camera size={18} />
              </div>
              <span>Freeze-Frame</span>
            </button>

            {/* Invite People (Host) */}
            {isHost && (
              <button
                type="button"
                className="telemed-ctrl-btn"
                onClick={() => setShowInviteDrawer(true)}
                title="Search & invite people by name"
              >
                <div className="telemed-ctrl-icon-wrap" style={{ background: 'rgba(79, 70, 229, 0.35)', color: '#a5b4fc' }}>
                  <UserPlus size={18} />
                </div>
                <span>Invite</span>
              </button>
            )}

            {/* Participants */}
            <button
              type="button"
              className="telemed-ctrl-btn"
              onClick={() => setShowParticipantsModal((prev) => !prev)}
            >
              <div className="telemed-ctrl-icon-wrap">
                <Users size={18} />
                <span className="telemed-badge-count">{1 + remoteParticipantTiles.length}</span>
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

            {/* End / Leave Call Pill */}
            <button
              type="button"
              className="telemed-end-call-btn"
              onClick={handleSafeEndCall}
            >
              <PhoneOff size={16} />
              <span>{isHost ? 'End Call' : 'Leave Call'}</span>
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
                placeholder="Enter clinical observations for this consultation..."
                disabled={!patient.id || isSavingNote}
              />

              <div className="telemed-notes-foot" style={{ justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                  ✍️ Signatory: <strong style={{ color: '#0f172a' }}>{clinicianCtx.name}</strong> ({clinicianCtx.regId})
                </span>
                <button
                  type="button"
                  className="telemed-save-notes-btn"
                  onClick={handleSaveNotes}
                  disabled={!patient.id || !consultationNotes.trim() || isSavingNote}
                >
                  {isSavingNote ? (
                    <span>Saving...</span>
                  ) : notesSavedToast ? (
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
              {actionError && (
                <p className="telemed-action-error" role="alert">{actionError}</p>
              )}
              {patient.clinicalNotes?.[0] && (
                <div className="telemed-saved-note">
                  <strong>Latest saved note</strong>
                  <span>{patient.clinicalNotes[0].text}</span>
                  {patient.clinicalNotes[0].timestamp && (
                    <time>{new Date(patient.clinicalNotes[0].timestamp).toLocaleString()}</time>
                  )}
                </div>
              )}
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
                  disabled={!patient.id || isSavingAction}
                >
                  <FileText size={20} color="#4f46e5" />
                  <span>Share Report</span>
                </button>

                <button
                  type="button"
                  className="telemed-action-tile"
                  onClick={() => setShowReferralModal(true)}
                  disabled={!patient.id || isSavingAction}
                >
                  <Users size={20} color="#4f46e5" />
                  <span>Refer to Specialist</span>
                </button>

                <button
                  type="button"
                  className="telemed-action-tile"
                  onClick={() => setShowFollowupModal(true)}
                  disabled={!patient.id || isSavingAction}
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

            <label className="telemed-patient-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={patientSearch}
                onChange={(event) => setPatientSearch(event.target.value)}
                placeholder="Search patient by name or ID"
                aria-label="Search patients by name or ID"
              />
            </label>
            {patientSearchLoading && <p className="telemed-patient-search-status">Searching patient records...</p>}
            {patientSearchError && <p className="telemed-action-error" role="alert">{patientSearchError}</p>}
            {patientSearch.trim().length >= 2 && !patientSearchLoading && !patientSearchError && (
              <div className="telemed-patient-search-results">
                {patientResults.length ? patientResults.map((result) => (
                  <button
                    type="button"
                    key={result.id}
                    className="telemed-patient-search-result"
                    onClick={() => {
                      cachePatientRecordFromServer(result);
                      setSelectedPatient(result);
                      setPatientSearch('');
                      setPatientResults([]);
                      setPatientLoadError('');
                      setActionError('');
                      setReferralRationale('');
                      setFollowupDate('');
                      setFollowupTime('');
                      setNotesSavedToast(false);
                      setActionToast('');
                    }}
                  >
                    <strong>{result.name || 'Patient'}</strong>
                    <span>{result.id}</span>
                  </button>
                )) : <p className="telemed-patient-search-status">No matching patient records.</p>}
              </div>
            )}

            <div className="telemed-patient-body">
              <div>
                <h4 className="telemed-patient-name">{pData.name || activeCall?.patientName || 'No patient selected'}</h4>
                {pData.id && (
                  <div className="telemed-patient-meta">
                    Age: {patient.age || '--'} | {patient.gender || '--'}
                  </div>
                )}
                <div className="telemed-patient-field">
                  <strong>Patient ID:</strong> {pData.id || activeCall?.patientId || 'Search to select a patient'}
                </div>
                {patient.phone && (
                  <div className="telemed-patient-field">
                    <strong>Mobile:</strong> {patient.phone}
                  </div>
                )}
              </div>

              {patient.avatar && (
                <img
                  src={resolveMediaUrl(patient.avatar)}
                  alt={patient.name}
                  className="telemed-patient-avatar"
                />
              )}
            </div>
            {patientLoadError && <p className="telemed-action-error" role="alert">{patientLoadError}</p>}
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
              {patient.id ? (
                <>
                  {pData.registeredDate && (
                    <div className="telemed-history-item">
                      <span className="telemed-history-label"><Calendar size={13} color="#6366f1" /> Registered</span>
                      <span className="telemed-history-val">{pData.registeredDate}</span>
                    </div>
                  )}
                  <div className="telemed-history-item">
                    <span className="telemed-history-label"><AlertTriangle size={13} color="#ea580c" /> Habits / Exposures</span>
                    <span className="telemed-history-val">{patient.exposureHistory.map((item) => item?.label || item).filter(Boolean).join(', ') || 'Not recorded'}</span>
                  </div>
                  <div className="telemed-history-item">
                    <span className="telemed-history-label"><Activity size={13} color="#ef4444" /> Symptoms / Findings</span>
                    <span className="telemed-history-val">{patient.symptoms.map((item) => item?.label || item).filter(Boolean).join(', ') || 'Not recorded'}</span>
                  </div>
                  {(pData.timeline || []).slice(0, 3).map((entry, index) => (
                    <div className="telemed-history-event" key={`${entry.action || 'event'}-${index}`}>
                      <strong>{entry.action || 'Patient record update'}</strong>
                      <span>{[entry.date, entry.details].filter(Boolean).join(' · ')}</span>
                    </div>
                  ))}
                  {!patient.exposureHistory.length && !patient.symptoms.length && !pData.timeline?.length && !pData.registeredDate && (
                    <div className="telemed-history-empty">No medical history recorded.</div>
                  )}
                </>
              ) : (
                <div className="telemed-history-empty">Search for a patient to view their medical history.</div>
              )}
            </div>
          </div>

          {/* Card 3: AI Screening Result */}
          <div className="telemed-card">
            <div className="telemed-card-head">
              <h3 className="telemed-card-title">
                <Sparkles size={16} color="#4f46e5" />
                <span>AI Screening Result</span>
              </h3>
              <span className={`telemed-ai-result-badge ${patient.aiAssessment?.finding === 'suspicious_finding' ? 'high-risk' : ''}`}>
                {patient.aiAssessment?.classification || patient.aiAssessment?.triageClassification || 'No screening record'}
              </span>
            </div>

            <div className="telemed-ai-desc">
              {patient.aiAssessment
                ? patient.aiAssessment.doctorAgreement?.notes ||
                  patient.aiAssessment.clinicalImpression ||
                  patient.aiAssessment.summaryNarrative ||
                  patient.aiAssessment.classification ||
                  'Screening record saved without a narrative.'
                : patient.id
                  ? 'No screening record is saved for this patient.'
                  : 'Select a patient to view screening results.'}
            </div>

            <button
              type="button"
              className="telemed-ai-report-link"
              onClick={() => setShowReportModal(true)}
              disabled={!patient.id}
            >
              <span>View Report</span>
              <span>→</span>
            </button>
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

      {/* MODAL 1: PATIENT SCREENING REPORT */}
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
                  Patient Screening Report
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

            {capturedOralPhoto ? (
              <div style={{ borderRadius: '12px', overflow: 'hidden', height: '220px', background: '#000', marginBottom: '14px' }}>
                <img
                  src={capturedOralPhoto}
                  alt={`Screening image for ${patient.name}`}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
            ) : (
              <p style={{ color: '#64748b', fontSize: '13px' }}>No screening image is saved on this patient record.</p>
            )}

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', marginBottom: '6px' }}>
                <strong style={{ fontSize: '13px', color: '#0f172a' }}>Patient:</strong>
                <span style={{ color: '#dc2626', fontWeight: 800, fontSize: '13px' }}>
                  {patient.name} ({patient.id || 'No patient ID'})
                </span>
              </div>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                Screening result: {patient.aiAssessment?.classification || patient.aiAssessment?.triageClassification || 'No screening record'}
              </div>
              <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                {patient.aiAssessment?.doctorAgreement?.notes ||
                  patient.aiAssessment?.clinicalImpression ||
                  patient.aiAssessment?.summaryNarrative ||
                  'No screening narrative is saved on this patient record.'}
              </div>
              {patient.aiAssessment?.timestamp && (
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '8px' }}>
                  Recorded: {new Date(patient.aiAssessment.timestamp).toLocaleString()}
                </div>
              )}
            </div>

            {actionError && <p className="telemed-action-error" role="alert">{actionError}</p>}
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
                onClick={handleShareReport}
                disabled={!patient.id}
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
                <Share2 size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                Share / Copy Report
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
              placeholder="Document the clinical reason for referral."
              required
              style={{ width: '100%', padding: '8px 10px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '12.5px', marginBottom: '14px' }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 700 }}>
                Referral appointment date
                <input
                  type="date"
                  value={followupDate}
                  min={minAppointmentDate}
                  onChange={(event) => setFollowupDate(event.target.value)}
                  required
                  style={{ display: 'block', width: '100%', padding: '7px 10px', marginTop: '4px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </label>
              <label style={{ fontSize: '11.5px', fontWeight: 700 }}>
                Appointment time
                <input
                  type="time"
                  value={followupTime}
                  onChange={(event) => setFollowupTime(event.target.value)}
                  required
                  style={{ display: 'block', width: '100%', padding: '7px 10px', marginTop: '4px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </label>
            </div>
            {actionError && <p className="telemed-action-error" role="alert">{actionError}</p>}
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
                disabled={!patient.id || !referralRationale.trim() || !followupDate || !followupTime || isSavingAction}
                style={{ background: '#4f46e5', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800 }}
              >
                {isSavingAction ? 'Saving...' : 'Confirm Specialist Referral'}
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
              {patient.assignedAnm?.name && <>With <strong>{patient.assignedAnm.name}</strong></>}
              {patient.assignedPhc?.name && <> at {patient.assignedPhc.name}</>}.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, marginBottom: '4px' }}>Date / Day</label>
                <input
                  type="date"
                  value={followupDate}
                  min={minAppointmentDate}
                  onChange={(e) => setFollowupDate(e.target.value)}
                  required
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, marginBottom: '4px' }}>Slot Time</label>
                <input
                  type="time"
                  value={followupTime}
                  onChange={(e) => setFollowupTime(e.target.value)}
                  required
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>
            </div>
            {actionError && <p className="telemed-action-error" role="alert">{actionError}</p>}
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
                disabled={!patient.id || !followupDate || !followupTime || isSavingAction}
                style={{ background: '#0d9488', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800 }}
              >
                {isSavingAction ? 'Saving...' : 'Confirm Follow-Up'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: CAMERA SETUP & STREAM HELP */}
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
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Camera &amp; Invite-Only Connection Guide</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#94a3b8' }}>
                  Cameras require HTTPS (works automatically on Netlify) or browser camera permission on localhost.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12.5px', lineHeight: 1.5, color: '#cbd5e1' }}>
              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>1. Adding Participants:</strong> Use <em>Invite People</em> in the header to search doctors, specialists, ANMs, or citizens by name. Invited users receive an instant notification on their dashboard.
              </div>
              <div style={{ background: '#1e293b', padding: '10px 14px', borderRadius: '10px' }}>
                <strong>2. Blank / Blocked Webcam:</strong> If your hardware camera is unavailable or covered, switch to the animated Clinical Virtual Feed below so remote viewers still see your active feed.
              </div>
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  activateVirtualCamera();
                  setShowCameraHelpModal(false);
                }}
                style={{ background: '#0ea5e9', color: '#ffffff', border: 'none', padding: '8px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
              >
                Use Virtual Clinical Feed
              </button>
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

      {/* MODAL 5: REAL IN-CALL PARTICIPANTS & INVITE STATUS */}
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
          <div style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '480px', width: '100%', padding: '24px', color: '#0f172a' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={20} color="#4f46e5" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Call Participants (Room {roomCode})</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowParticipantsModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '320px', overflowY: 'auto' }}>
              {/* Call Host Row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#22c55e' }} />
                  <div>
                    <strong style={{ fontSize: '13px' }}>{activeCall?.hostName || localDisplayName}</strong>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>{activeCall?.hostRole || clinicianCtx.role}</div>
                  </div>
                </div>
                <span style={{ fontSize: '11px', background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>Host</span>
              </div>

              {/* Dynamic Invited Users */}
              {invites.length === 0 ? (
                <div style={{ padding: '12px', textAlign: 'center', color: '#64748b', fontSize: '12px', background: '#f8fafc', borderRadius: '12px' }}>
                  No additional participants invited yet.
                </div>
              ) : (
                invites.map((inv) => {
                  const statusColor =
                    inv.status === 'accepted'
                      ? { bg: '#dcfce7', text: '#15803d', dot: '#22c55e', label: 'In Call' }
                      : inv.status === 'ringing'
                      ? { bg: '#fef3c7', text: '#b45309', dot: '#f59e0b', label: 'Ringing...' }
                      : { bg: '#fee2e2', text: '#b91c1c', dot: '#ef4444', label: inv.status === 'declined' ? 'Declined' : 'Left' };

                  return (
                    <div key={inv.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: statusColor.dot }} />
                        <div>
                          <strong style={{ fontSize: '13px' }}>{inv.invitedName}</strong>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>{inv.invitedRole}</div>
                        </div>
                      </div>
                      <span style={{ fontSize: '11px', background: statusColor.bg, color: statusColor.text, padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                        {statusColor.label}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    setShowParticipantsModal(false);
                    setShowInviteDrawer(true);
                  }}
                  style={{ background: '#059669', color: '#ffffff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <UserPlus size={14} />
                  <span>Invite People</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowParticipantsModal(false)}
                style={{ marginLeft: 'auto', background: '#4f46e5', color: '#ffffff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: HOST SEARCH & INVITE PEOPLE DRAWER */}
      {showInviteDrawer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.8)',
            backdropFilter: 'blur(6px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 99999,
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '20px',
              maxWidth: '520px',
              width: '100%',
              padding: '20px',
              color: '#f8fafc',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#4f46e5', display: 'grid', placeItems: 'center' }}>
                  <UserPlus size={18} color="#fff" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800 }}>Invite People to Call</h3>
                  <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                    Search by name, designation, or mandal • Room {roomCode}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteDrawer(false)}
                style={{ background: 'rgba(255,255,255,0.08)', border: 'none', color: '#cbd5e1', width: '30px', height: '30px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            {/* Name Search Input */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: '#1e293b',
                border: '1px solid #475569',
                borderRadius: '12px',
                padding: '9px 12px',
              }}
            >
              <Search size={16} color="#94a3b8" />
              <input
                type="text"
                autoFocus
                value={directoryQuery}
                onChange={(e) => setDirectoryQuery(e.target.value)}
                placeholder="Type doctor, specialist, ANM, or citizen name..."
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: '#f8fafc',
                  fontSize: '13px',
                }}
              />
              {directoryQuery && (
                <button
                  type="button"
                  onClick={() => setDirectoryQuery('')}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '12px' }}
                >
                  Clear
                </button>
              )}
            </div>

            {/* Matching Directory Users */}
            <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {directoryLoading ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: '12.5px' }}>
                  Searching Aarogya Drishti directory...
                </div>
              ) : directoryResults.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: '12.5px' }}>
                  No active users matched "{directoryQuery}".
                </div>
              ) : (
                directoryResults.map((person) => {
                  const existingInvite = invites.find((inv) => inv.invitedUserId === person.id);
                  const isRinging = existingInvite?.status === 'ringing';
                  const isAccepted = existingInvite?.status === 'accepted';
                  const isBusy = invitingUserId === person.id;

                  return (
                    <div key={person.id} className="telemed-invite-list-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        {person.avatar ? (
                          <img
                            src={person.avatar}
                            alt={person.name}
                            style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: '#334155', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '13px', flexShrink: 0 }}>
                            {getInitials(person.name)}
                          </div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#f8fafc' }}>{person.name}</div>
                          <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                            {person.designation || person.role} • {person.facility || person.mandal || 'Aarogya Network'}
                          </div>
                        </div>
                      </div>

                      {isAccepted ? (
                        <span
                          style={{
                            background: 'rgba(16, 185, 129, 0.2)',
                            color: '#34d399',
                            border: '1px solid rgba(16, 185, 129, 0.45)',
                            padding: '5px 10px',
                            borderRadius: '8px',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          ✅ In Call
                        </span>
                      ) : isRinging ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleInviteUserById(person)}
                          style={{
                            background: 'rgba(245, 158, 11, 0.2)',
                            color: '#fbbf24',
                            border: '1px solid rgba(245, 158, 11, 0.45)',
                            padding: '5px 10px',
                            borderRadius: '8px',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          {isBusy ? 'Sending...' : '📞 Ringing...'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleInviteUserById(person)}
                          style={{
                            background: '#4f46e5',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: isBusy ? 'not-allowed' : 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          {isBusy ? 'Inviting...' : 'Invite'}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '4px' }}>
              <button
                type="button"
                onClick={() => setShowInviteDrawer(false)}
                style={{
                  background: '#1e293b',
                  color: '#f8fafc',
                  border: '1px solid #334155',
                  padding: '8px 18px',
                  borderRadius: '10px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
