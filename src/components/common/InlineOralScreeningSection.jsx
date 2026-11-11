import React, { useState, useRef, useEffect } from 'react';
import { analyzeOralLesionWithGemini } from '../../services/geminiOralCancerService';
import { isValidOralScreeningReport } from '../../../shared/oralScreening.js';
import { useLanguage } from '../../context/LanguageContext';
import { formatClinicianSignature } from '../../services/sessionService';
import { Camera, Sparkles, RotateCcw, CheckCircle2, AlertTriangle } from 'lucide-react';

const ANATOMICAL_SITES = [
  { en: 'Buccal Mucosa (Cheek)', te: 'బుక్కల్ మ్యూకోసా (బుగ్గ లోపల)' },
  { en: 'Lateral Tongue', te: 'నాలుక ప్రక్క అంచులు' },
  { en: 'Gingiva / Gums', te: 'చిగుళ్ళు (గమ్స్)' },
  { en: 'Hard & Soft Palate', te: 'అంగిలి (తాలవ్యము)' },
  { en: 'Floor of Mouth', te: 'నోటి నేల (నాలుక కింద)' },
  { en: 'Labial Mucosa / Lower Lip', te: 'క్రింది పెదవి లోపలి భాగం' },
];

export function buildInlinePatientScreeningFields({
  site = '',
  image = null,
  isSampleImage = false,
  aiResult = null,
  currentUser = null,
} = {}) {
  if (!image || isSampleImage) {
    return { oralPhotos: [], aiAssessment: null };
  }

  const capturedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const oralPhotos = [
    {
      site: site || 'Oral Cavity',
      url: image,
      capturedAt: capturedTime,
    },
  ];

  if (!aiResult || !isValidOralScreeningReport(aiResult)) {
    return { oralPhotos, aiAssessment: null };
  }

  const classification = String(aiResult.classification || '').toUpperCase();
  const finding =
    classification === 'INDETERMINATE'
      ? 'assessment_inconclusive'
      : classification === 'NORMAL' || classification === 'BENIGN'
      ? 'no_suspicious_finding'
      : 'suspicious_finding';

  const isCitizenUser = currentUser?.userType === 'citizen';
  const signer = isCitizenUser
    ? `${currentUser?.name || 'Citizen'} (Self-Screening — Pending PHC Review)`
    : formatClinicianSignature(currentUser);

  return {
    oralPhotos,
    aiAssessment: {
      ...aiResult,
      finding,
      notForClinicalUseDisclaimer:
        'AI-assisted image screening only—not a diagnosis. Clinician examination is required.',
      doctorAgreement: {
        status: isCitizenUser ? 'pending_review' : 'agreed',
        clinicianName: signer,
        signedAt: capturedTime,
        notes: aiResult.summaryNarrative || aiResult.clinicalImpression || '',
      },
    },
  };
}

function getBadgeStyle(classification) {
  switch (classification) {
    case 'SUSPICIOUS_MALIGNANCY':
      return {
        bg: '#fee2e2',
        text: '#b91c1c',
        border: '#f87171',
        label: 'SUSPICIOUS VISUAL APPEARANCE — PROMPT CLINICIAN REVIEW',
      };
    case 'OPMD_HIGH_RISK':
      return {
        bg: '#ffedd5',
        text: '#c2410c',
        border: '#fb923c',
        label: 'POTENTIALLY HIGH-RISK APPEARANCE — CLINICIAN REVIEW',
      };
    case 'OPMD_LOW_RISK':
      return {
        bg: '#fef3c7',
        text: '#b45309',
        border: '#fcd34d',
        label: 'POSSIBLE ORAL MUCOSAL DISORDER — CLINICIAN REVIEW',
      };
    case 'BENIGN':
      return {
        bg: '#e0f2fe',
        text: '#0369a1',
        border: '#7dd3fc',
        label: 'ℹ️ BENIGN ORAL LESION',
      };
    case 'NORMAL':
      return {
        bg: '#dcfce7',
        text: '#15803d',
        border: '#86efac',
        label: 'NO ABNORMALITY VISIBLE IN THIS IMAGE',
      };
    case 'INDETERMINATE':
    default:
      return {
        bg: '#e2e8f0',
        text: '#334155',
        border: '#94a3b8',
        label: 'INDETERMINATE — CLINICIAN REVIEW NEEDED',
      };
  }
}

export default function InlineOralScreeningSection({
  sectionNumber = '4',
  title = '',
  habitsSummary = '',
  compact = false,
  resetKey = 0,
  photoConsentGranted = true,
  onScreeningChange,
}) {
  const { language } = useLanguage();
  const isMobile =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const [selectedSite, setSelectedSite] = useState('');
  const [capturedImage, setCapturedImage] = useState(null);
  const [isSampleImage, setIsSampleImage] = useState(false);
  const [oralImageConfirmed, setOralImageConfirmed] = useState(false);
  const [darkCaptureWarning, setDarkCaptureWarning] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [geminiResult, setGeminiResult] = useState(null);
  const [qualityStats, setQualityStats] = useState({
    lighting: 'Not assessed',
    brightness: null,
  });

  // Camera state
  const [stream, setStream] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [videoReady, setVideoReady] = useState(false);
  const [facingMode, setFacingMode] = useState(isMobile ? 'environment' : 'user');
  const [availableDevices, setAvailableDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraLoading(false);
    setVideoReady(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Notify parent form whenever screening data updates
  useEffect(() => {
    if (onScreeningChange) {
      onScreeningChange({
        site: selectedSite,
        image: capturedImage,
        isSampleImage,
        aiResult: geminiResult,
      });
    }
  }, [selectedSite, capturedImage, isSampleImage, geminiResult]);

  // Reset section cleanly when parent form clears after submit
  useEffect(() => {
    if (resetKey === 0) return;
    stopCamera();
    setSelectedSite('');
    setCapturedImage(null);
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setDarkCaptureWarning(false);
    setAnalysisError(null);
    setGeminiResult(null);
    setCameraError(null);
    setQualityStats({ lighting: 'Not assessed', brightness: null });
  }, [resetKey]);

  // Attach MediaStream to <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('autoplay', '');
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (video.videoWidth > 0 && video.videoHeight > 0) setVideoReady(true);
          })
          .catch(() => null);
      }
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  const refreshDevices = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setAvailableDevices(videoInputs);
      if (videoInputs.length > 0 && !selectedDeviceId) {
        const preferred =
          videoInputs.find((d) => {
            const lbl = (d.label || '').toLowerCase();
            return !lbl.includes('ir') && !lbl.includes('virtual') && !lbl.includes('depth');
          }) || videoInputs[0];
        setSelectedDeviceId(preferred.deviceId);
      }
    } catch {
      // Ignore device enumeration failures
    }
  };

  const startCamera = async (deviceId = selectedDeviceId, mode = facingMode) => {
    stopCamera();
    setCameraLoading(true);
    setCameraError(null);
    setAnalysisError(null);
    setDarkCaptureWarning(false);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported by your browser.');
      }
      const constraints = {
        audio: false,
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
      };

      let mediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setCameraActive(true);
      setCameraLoading(false);
      refreshDevices();
    } catch (err) {
      setCameraError(
        err?.message || 'Unable to access camera. Please check browser permissions or upload a photo.'
      );
      setCameraActive(false);
      setCameraLoading(false);
    }
  };

  const handleSwitchCamera = () => {
    if (availableDevices.length > 1) {
      const currentIndex = availableDevices.findIndex((d) => d.deviceId === selectedDeviceId);
      const nextDevice = availableDevices[(currentIndex + 1) % availableDevices.length];
      setSelectedDeviceId(nextDevice.deviceId);
      startCamera(nextDevice.deviceId, facingMode);
    } else {
      const nextMode = facingMode === 'environment' ? 'user' : 'environment';
      setFacingMode(nextMode);
      startCamera(null, nextMode);
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera feed is still initializing. Wait a moment or upload a photo.');
      return;
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (facingMode === 'user' && !selectedDeviceId) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);

    let avgBrightness = 50;
    try {
      const sw = Math.min(width, 240);
      const sh = Math.min(height, 180);
      const sCanvas = document.createElement('canvas');
      sCanvas.width = sw;
      sCanvas.height = sh;
      const sCtx = sCanvas.getContext('2d');
      sCtx.drawImage(video, 0, 0, sw, sh);
      const data = sCtx.getImageData(0, 0, sw, sh).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 16) {
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      avgBrightness = sum / (data.length / 16);
    } catch {
      // Ignore brightness check failure
    }

    const isTooDark = avgBrightness < 12;
    setQualityStats({
      lighting: avgBrightness > 45 ? 'Optimal' : isTooDark ? 'Dark / Obstructed' : 'Low Light',
      brightness: Math.round(avgBrightness),
    });

    setCapturedImage(canvas.toDataURL('image/jpeg', 0.95));
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setDarkCaptureWarning(isTooDark);
    setGeminiResult(null);
    setAnalysisError(null);
    stopCamera();
  };

  const handleFileUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAnalysisError('Upload a JPEG, PNG, or WebP image.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setCapturedImage(event.target.result);
      setIsSampleImage(false);
      setOralImageConfirmed(false);
      setDarkCaptureWarning(false);
      setGeminiResult(null);
      setAnalysisError(null);
      setQualityStats({ lighting: 'Not assessed', brightness: null });
      stopCamera();
    };
    reader.onerror = () =>
      setAnalysisError('The selected image could not be read. Please choose another image.');
    reader.readAsDataURL(file);
  };

  const handleLoadSample = (sampleFilename, siteName = '') => {
    if (siteName) setSelectedSite(siteName);
    setCapturedImage(`/samples/${sampleFilename}`);
    setIsSampleImage(true);
    setOralImageConfirmed(true);
    setDarkCaptureWarning(false);
    setGeminiResult(null);
    setAnalysisError(null);
    setQualityStats({ lighting: 'Not assessed', brightness: null });
    stopCamera();
  };

  const handleClearOrRetake = (reopenCamera = false) => {
    setCapturedImage(null);
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setDarkCaptureWarning(false);
    setGeminiResult(null);
    setAnalysisError(null);
    setQualityStats({ lighting: 'Not assessed', brightness: null });
    if (reopenCamera) {
      startCamera(selectedDeviceId, facingMode);
    } else {
      stopCamera();
    }
  };

  const handleRunAnalysis = async () => {
    if (!capturedImage) return;
    if (!selectedSite) {
      setAnalysisError('Select the oral area shown in the photograph before requesting screening.');
      return;
    }
    if (!oralImageConfirmed && !isSampleImage) {
      setAnalysisError(
        'Confirm that this is a close-up photograph of the inside of the mouth. A face or selfie cannot be screened.'
      );
      return;
    }

    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const result = await analyzeOralLesionWithGemini(capturedImage, {
        site: selectedSite,
        habits: habitsSummary || 'Not reported',
      });
      if (!isValidOralScreeningReport(result)) {
        throw new Error('The screening service returned an incomplete report. Please retry.');
      }
      setGeminiResult(result);
    } catch (err) {
      setAnalysisError(
        err?.message ||
          'Live image analysis could not be completed. Please retry or arrange a clinician examination.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const badge = geminiResult ? getBadgeStyle(geminiResult.classification) : null;
  const sectionHeading =
    title ||
    (language === 'te'
      ? `${sectionNumber}. ఏఐ నోటి క్యావిటీ స్క్రీనింగ్ (ఫోటో & జెమిని ఏఐ విశ్లేషణ)`
      : `${sectionNumber}. AI Oral Cavity Screening (Camera / Photo Analysis)`);

  return (
    <div
      style={{
        marginBottom: compact ? '14px' : '24px',
        background: '#fffaf5',
        border: '1.5px solid #fed7aa',
        borderRadius: compact ? '10px' : '14px',
        padding: compact ? '12px' : '18px',
      }}
    >
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* Section Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '12px',
          paddingBottom: '8px',
          borderBottom: '1.5px solid #ffedd5',
        }}
      >
        <div>
          <h4
            style={{
              margin: 0,
              fontSize: compact ? '0.84rem' : '1.05rem',
              fontWeight: 800,
              color: '#0f172a',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Camera size={compact ? 16 : 20} color="#ea580c" />
            <span>{sectionHeading}</span>
          </h4>
          <p style={{ margin: '3px 0 0 0', fontSize: compact ? '0.72rem' : '0.8rem', color: '#64748b' }}>
            {language === 'te'
              ? 'నమోదు సమయంలోనే నోటి లోపలి భాగం ఫోటో తీసి లేదా అప్‌లోడ్ చేసి AI సహాయక స్క్రీనింగ్ పొందండి (వైద్య నిర్ధారణ కాదు).'
              : 'Capture or upload an intraoral photo directly inside this registration form for AI-assisted screening (not a diagnosis).'}
          </p>
        </div>

        <span
          style={{
            background: '#ecfdf5',
            color: '#065f46',
            border: '1px solid #a7f3d0',
            padding: '3px 9px',
            borderRadius: '12px',
            fontSize: '10.5px',
            fontWeight: 700,
          }}
        >
          AI-assisted screening — not a diagnosis
        </span>
      </div>

      {/* Photo requirement notice */}
      <div
        style={{
          marginBottom: '12px',
          padding: '8px 11px',
          borderRadius: '8px',
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          color: '#1e3a8a',
          fontSize: '11.5px',
          lineHeight: 1.45,
        }}
      >
        <strong>Photo requirement:</strong> take a well-lit, close-up photo of the <em>inside</em> of the selected mouth area. A face, selfie, teeth-only photo, or unclear image will be rejected and cannot be used to estimate cancer risk.
      </div>

      {!photoConsentGranted && capturedImage && !isSampleImage && (
        <div
          style={{
            marginBottom: '10px',
            padding: '7px 10px',
            borderRadius: '8px',
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            color: '#92400e',
            fontSize: '11px',
            fontWeight: 600,
          }}
        >
          Enable Intraoral Photography Consent below before submitting so this oral photo attaches to the health record.
        </div>
      )}

      {/* Anatomical Site Selector */}
      <div style={{ marginBottom: '12px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '6px',
            marginBottom: '6px',
          }}
        >
          <label style={{ fontSize: '11.5px', fontWeight: 700, color: '#334155' }}>
            {language === 'te'
              ? 'పరీక్షించే నోటి భాగాన్ని ఎంచుకోండి:'
              : 'Select Oral Cavity Anatomical Site:'}
          </label>
          {availableDevices.length > 1 && cameraActive && !capturedImage && (
            <select
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                startCamera(e.target.value);
              }}
              style={{
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '11px',
                background: '#ffffff',
                color: '#0f172a',
              }}
            >
              {availableDevices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {ANATOMICAL_SITES.map((siteObj) => {
            const active = selectedSite === siteObj.en;
            return (
              <button
                key={siteObj.en}
                type="button"
                onClick={() => setSelectedSite(siteObj.en)}
                style={{
                  padding: '5px 10px',
                  borderRadius: '8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  border: active ? '1.5px solid #0d9488' : '1px solid #cbd5e1',
                  background: active ? '#ccfbf1' : '#ffffff',
                  color: active ? '#0f766e' : '#475569',
                  cursor: 'pointer',
                }}
              >
                {language === 'te' ? siteObj.te : siteObj.en}
              </button>
            );
          })}
        </div>
      </div>

      {/* Action Controls Bar: Start Camera / Upload Photo */}
      {!capturedImage && !cameraActive && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
            padding: '12px',
            background: '#ffffff',
            borderRadius: '10px',
            border: '1px dashed #fdba74',
          }}
        >
          <button
            type="button"
            onClick={() => startCamera(selectedDeviceId, facingMode)}
            disabled={cameraLoading}
            style={{
              background: 'linear-gradient(100deg, #0d9488 0%, #0f766e 100%)',
              color: '#ffffff',
              border: 'none',
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: cameraLoading ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Camera size={15} />
            <span>
              {cameraLoading
                ? 'Starting Camera...'
                : language === 'te'
                ? 'కెమెరాతో ఫోటో తీయండి'
                : 'Open Camera to Capture'}
            </span>
          </button>

          <label
            style={{
              background: '#f0f9ff',
              color: '#0369a1',
              border: '1px solid #bae6fd',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>📁 {language === 'te' ? 'ఫోటో అప్‌లోడ్ చేయండి' : 'Upload Oral Photo'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </label>

          {cameraError && (
            <div style={{ width: '100%', fontSize: '11.5px', color: '#b91c1c', fontWeight: 600 }}>
              {cameraError}
            </div>
          )}
        </div>
      )}

      {/* Live Camera Viewfinder */}
      {!capturedImage && cameraActive && (
        <div
          style={{
            width: '100%',
            height: compact ? '220px' : '270px',
            background: '#071217',
            borderRadius: '12px',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            marginBottom: '10px',
          }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => {
              if (videoRef.current && videoRef.current.videoWidth > 0) setVideoReady(true);
            }}
            onLoadedData={() => {
              if (videoRef.current && videoRef.current.videoWidth > 0) setVideoReady(true);
            }}
            onPlaying={() => {
              if (videoRef.current && videoRef.current.videoWidth > 0) setVideoReady(true);
            }}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: facingMode === 'user' && !selectedDeviceId ? 'scaleX(-1)' : 'none',
            }}
          />

          {videoReady && (
            <>
              <div
                style={{
                  position: 'absolute',
                  width: '190px',
                  height: '150px',
                  border: '2px dashed #0d9488',
                  borderRadius: '14px',
                  pointerEvents: 'none',
                  boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)',
                }}
              />
              <button
                type="button"
                onClick={handleSwitchCamera}
                style={{
                  position: 'absolute',
                  top: '10px',
                  right: '10px',
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#ffffff',
                  border: '1px solid rgba(255,255,255,0.28)',
                  borderRadius: '18px',
                  padding: '4px 10px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                🔄 Switch Camera
              </button>
            </>
          )}

          <div
            style={{
              position: 'absolute',
              bottom: '10px',
              left: '12px',
              right: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <button
              type="button"
              onClick={stopCamera}
              style={{
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#e2e8f0',
                border: '1px solid #475569',
                borderRadius: '8px',
                padding: '6px 12px',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Close Camera
            </button>

            <button
              type="button"
              onClick={captureFrame}
              disabled={!videoReady}
              style={{
                background: videoReady ? '#ea580c' : '#64748b',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '7px 16px',
                fontSize: '12px',
                fontWeight: 800,
                cursor: videoReady ? 'pointer' : 'not-allowed',
              }}
            >
              📸 {language === 'te' ? 'ఫోటో తీయండి' : 'Capture Oral Photo'}
            </button>
          </div>
        </div>
      )}

      {/* Demo sample shortcuts (explicitly non-patient preview) */}
      {!capturedImage && (
        <div
          style={{
            marginTop: '10px',
            padding: '7px 10px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '6px',
          }}
        >
          <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748b' }}>
            Demo images only — not saved to patient record:
          </span>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleLoadSample('sample_buccal.jpg', 'Buccal Mucosa (Cheek)')}
              style={{
                background: '#e0f2fe',
                color: '#0369a1',
                border: '1px solid #bae6fd',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '10.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Demo image — buccal
            </button>
            <button
              type="button"
              onClick={() => handleLoadSample('sample_tongue.jpg', 'Lateral Tongue')}
              style={{
                background: '#fef3c7',
                color: '#b45309',
                border: '1px solid #fde68a',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '10.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Demo image — tongue
            </button>
            <button
              type="button"
              onClick={() => handleLoadSample('sample_normal.jpg', 'Gingiva / Gums')}
              style={{
                background: '#f0fdf4',
                color: '#15803d',
                border: '1px solid #bbf7d0',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '10.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Demo image — oral mucosa
            </button>
          </div>
        </div>
      )}

      {/* Dark/black capture notice */}
      {darkCaptureWarning && (
        <div
          style={{
            marginTop: '10px',
            background: '#fef2f2',
            border: '1.5px solid #f87171',
            borderRadius: '8px',
            padding: '8px 11px',
            color: '#991b1b',
            fontSize: '11px',
          }}
        >
          <strong>Camera captured a dark / obstructed image.</strong> Open any camera privacy slider, ensure bright lighting, or upload a clearer photo.
        </div>
      )}

      {/* Captured Photo Preview & Trigger Analysis */}
      {capturedImage && (
        <div
          style={{
            marginTop: '12px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : '220px 1fr', gap: '12px', alignItems: 'center' }}>
            <div
              style={{
                height: '150px',
                borderRadius: '8px',
                overflow: 'hidden',
                background: '#0f172a',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={capturedImage}
                alt={isSampleImage ? 'Demo oral image' : 'Captured oral examination'}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: '8px',
                  left: '8px',
                  background: isSampleImage ? 'rgba(180,83,9,0.92)' : 'rgba(13,148,136,0.92)',
                  color: '#ffffff',
                  padding: '2px 8px',
                  borderRadius: '10px',
                  fontSize: '10px',
                  fontWeight: 700,
                }}
              >
                {isSampleImage ? 'DEMO IMAGE' : `Site: ${selectedSite || 'Select site'}`}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {qualityStats.lighting !== 'Not assessed' && (
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  <strong>Capture lighting:</strong> {qualityStats.lighting}
                </div>
              )}

              {!isSampleImage && (
                <label
                  style={{
                    fontSize: '11.5px',
                    color: '#334155',
                    display: 'flex',
                    gap: '7px',
                    alignItems: 'flex-start',
                    lineHeight: 1.35,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={oralImageConfirmed}
                    onChange={(e) => setOralImageConfirmed(e.target.checked)}
                    style={{ marginTop: '2px' }}
                  />
                  <span>
                    I confirm this is a close-up image of the inside of the mouth, not a face or selfie.
                  </span>
                </label>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleClearOrRetake(false)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <RotateCcw size={13} />
                  <span>{language === 'te' ? 'ఫోటో మార్చండి' : 'Clear / Retake Photo'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRunAnalysis}
                  disabled={analyzing || !selectedSite || (!isSampleImage && !oralImageConfirmed)}
                  style={{
                    padding: '7px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'linear-gradient(100deg, #ea580c 0%, #c2410c 100%)',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor:
                      analyzing || !selectedSite || (!isSampleImage && !oralImageConfirmed)
                        ? 'not-allowed'
                        : 'pointer',
                    opacity:
                      analyzing || !selectedSite || (!isSampleImage && !oralImageConfirmed)
                        ? 0.55
                        : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Sparkles size={14} />
                  <span>
                    {analyzing
                      ? language === 'te'
                        ? 'జెమిని ఏఐ విశ్లేషిస్తోంది...'
                        : 'Analyzing with Gemini AI...'
                      : language === 'te'
                      ? 'ఏఐ నోటి స్క్రీనింగ్ నిర్వహించండి'
                      : 'Run AI Oral Screening'}
                  </span>
                </button>
              </div>

              {!selectedSite && (
                <div style={{ fontSize: '11px', color: '#b45309', fontWeight: 600 }}>
                  Select an oral cavity anatomical site above to run AI screening.
                </div>
              )}

              {!isSampleImage ? (
                <div style={{ fontSize: '11px', color: '#0f766e', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <CheckCircle2 size={14} />
                  <span>
                    {geminiResult
                      ? 'Photo and AI screening result are ready and will save with this patient registration.'
                      : 'Captured oral photo will save with this patient registration.'}
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: '11px', color: '#b45309', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <AlertTriangle size={14} />
                  <span>Demo preview only — not attached to patient record on submit.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {analysisError && (
        <div
          role="alert"
          style={{
            marginTop: '10px',
            padding: '9px 12px',
            borderRadius: '8px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '11.5px',
          }}
        >
          <strong>No report was generated.</strong> {analysisError}
        </div>
      )}

      {/* Inline AI Screening Result */}
      {geminiResult && (
        <div style={{ marginTop: '12px' }}>
          <div
            role="note"
            style={{
              background: '#fff7ed',
              border: '1px solid #fed7aa',
              padding: '8px 11px',
              borderRadius: '8px',
              marginBottom: '10px',
              fontSize: '11px',
              color: '#9a3412',
              lineHeight: 1.45,
            }}
          >
            <strong>AI-assisted visual screening, not a diagnosis.</strong> This image cannot confirm or rule out cancer or replace an in-person clinician examination.
          </div>

          {badge && (
            <div
              style={{
                background: badge.bg,
                border: `1.5px solid ${badge.border}`,
                color: badge.text,
                borderRadius: '10px',
                padding: '10px 12px',
                marginBottom: '10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div style={{ flex: 1, minWidth: '200px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800 }}>{badge.label}</div>
                <div style={{ fontSize: '12.5px', fontWeight: 800, marginTop: '2px' }}>
                  {geminiResult.clinicalImpression}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '10px', fontWeight: 700, opacity: 0.85 }}>IMAGE QUALITY</div>
                <div style={{ fontSize: '12.5px', fontWeight: 900 }}>{geminiResult.imageQuality}</div>
              </div>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '10px',
              marginBottom: '10px',
            }}
          >
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '9px 11px', fontSize: '11px' }}>
              <div style={{ fontWeight: 800, color: '#334155', marginBottom: '4px', textTransform: 'uppercase' }}>
                Visible Image Observations
              </div>
              <div style={{ color: '#475569', marginBottom: '5px' }}>
                <strong>Site in image:</strong> {geminiResult.anatomicalSite}
              </div>
              <ul style={{ margin: 0, paddingLeft: '16px', color: '#475569', lineHeight: 1.45 }}>
                {(geminiResult.visualBiomarkers || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '9px 11px', fontSize: '11px' }}>
              <div style={{ fontWeight: 800, color: '#166534', marginBottom: '4px', textTransform: 'uppercase' }}>
                Next Steps for Clinician Review
              </div>
              <ol style={{ margin: 0, paddingLeft: '16px', color: '#14532d', lineHeight: 1.45 }}>
                {(geminiResult.clinicalActionPlan || []).map((stepText, idx) => (
                  <li key={idx}>{stepText}</li>
                ))}
              </ol>
            </div>
          </div>

          <details
            style={{
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              overflow: 'hidden',
            }}
          >
            <summary
              style={{
                cursor: 'pointer',
                padding: '8px 11px',
                fontWeight: 700,
                fontSize: '11.5px',
                color: '#1e3a8a',
                background: '#f8fafc',
              }}
            >
              View Detailed Case Explanation &amp; Differential Considerations
            </summary>
            <div style={{ padding: '9px 11px', display: 'grid', gap: '8px', fontSize: '11px', color: '#334155', lineHeight: 1.45 }}>
              <div>
                <strong>Clinical case description:</strong> {geminiResult.clinicalCaseDescription}
              </div>
              <div>
                <strong>Habit correlation:</strong> {geminiResult.riskFactorCorrelation}
              </div>
              <div>
                <strong>Possible differential considerations (not diagnoses):</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
                  {(geminiResult.differentialConsiderations || []).map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong>Summary:</strong> {geminiResult.summaryNarrative}
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

