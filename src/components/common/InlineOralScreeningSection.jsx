import {dictionary} from '../../../aarogya-drishti-ai/src/dictionary.ts';
import Outline from './Outline';
import React, { useState, useRef, useEffect } from 'react';
import './inlineOralScreening.css';
import { analyzeOralLesionWithGemini } from '../../services/geminiOralCancerService';
import ClinicalCorePreview from './ClinicalCorePreview';
import OfflineOralReport from './OfflineOralReport';
import ScreeningMedGemma from './ScreeningMedGemma';
import { hasOfflineModel, prepareOfflineModel, screenOnDevice } from '../../services/offlineOral';
import SynopticReport from './SynopticReport';
import { getOralScreeningErrorMessage, isValidOralScreeningReport } from '../../../shared/oralScreening.js';
import { useLanguage } from '../../context/LanguageContext';
import { formatClinicianSignature } from '../../services/sessionService';
import { Camera, Sparkles, RotateCcw, CheckCircle2, AlertTriangle } from 'lucide-react';

export function buildInlinePatientScreeningFields({
  site = '',
  image = null,
  isSampleImage = false,
  aiResult = null,
  offlineReport = null,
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
      ...(offlineReport && !aiResult ? {offlineReport} : {}),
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

  const isCitizenUser = currentUser?.userType === 'citizen' ||
    String(currentUser?.role || '').toLowerCase() === 'citizen';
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


export default function InlineOralScreeningSection({
  sectionNumber = '4',
  title = '',
  habitsSummary = '',
  researchIntake,
  reportedSymptoms,
  compact = false,
  resetKey = 0,
  photoConsentGranted = false,
  onScreeningChange,
}) {
  const { language } = useLanguage();
  const isMobile =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const [capturedImage, updatePreview] = useState(null);
  const [reportedSite,setSite] = useState('');
  const [confirmedOral,confirmOral] = useState(false);
  const [outline,setOutline] = useState([]);
  const [localResult, setLocalResult] = useState(null);
  const [modelState, setModelState] = useState(hasOfflineModel ? 'loading' : 'absent');
  const [localMode, setLocalMode] = useState(false);
  const symptomKey = JSON.stringify(reportedSymptoms ?? researchIntake?.symptoms ?? []);
  const photoVersion = useRef(0);
  useEffect(() => {
    if (!hasOfflineModel) return;
    let active = true;
    function prepare() {
      prepareOfflineModel().then(() => active && setModelState('ready'))
        .catch(() => active && setModelState('failed'));
    }
    prepare();
    window.addEventListener('online', prepare);
    return () => {
      active = false;
      window.removeEventListener('online', prepare);
      photoVersion.current++;
    };
  }, []);
  useEffect(() => {
    photoVersion.current++;
    setLocalResult(null);
    setAnalysisError(null);
    setGeminiResult(null);
    setAnalyzing(false);
  }, [habitsSummary, photoConsentGranted, symptomKey]);
  function setCapturedImage(image) {
    confirmOral(false);
    setSite('');
    setOutline([]);
    photoVersion.current++;
    setLocalResult(null);
    setAnalyzing(false);
    setGeminiResult(null);
    updatePreview(image);
  }
  const [isSampleImage, setIsSampleImage] = useState(false);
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
        site: geminiResult?.anatomicalSite || 'Oral Cavity',
        image: photoConsentGranted || isSampleImage ? localResult?.image || capturedImage : null,
        offlineReport: photoConsentGranted && !isSampleImage ? localResult?.report ?? null : null,
        isSampleImage,
        aiResult: photoConsentGranted || isSampleImage ? geminiResult : null,
      });
    }
  }, [capturedImage, isSampleImage, geminiResult, photoConsentGranted, localResult]);

  // Reset section cleanly when parent form clears after submit
  useEffect(() => {
    if (resetKey === 0) return;
    stopCamera();
    setCapturedImage(null);
    setIsSampleImage(false);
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

  const handleLoadSample = (sampleFilename) => {
    setCapturedImage(`/samples/${sampleFilename}`);
    setIsSampleImage(true);
    setDarkCaptureWarning(false);
    setGeminiResult(null);
    setAnalysisError(null);
    setQualityStats({ lighting: 'Not assessed', brightness: null });
    stopCamera();
  };

  const handleClearOrRetake = (reopenCamera = false) => {
    setCapturedImage(null);
    setIsSampleImage(false);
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

  const handleRunAnalysis = async (deviceOnly = false) => {
    if (!capturedImage || (!photoConsentGranted && !isSampleImage)) return;
    const version = ++photoVersion.current;

    setAnalyzing(true);
    setLocalMode(deviceOnly || !navigator.onLine);
    setLocalResult(null);
    setAnalysisError(null);
    setGeminiResult(null);
    const runLocal = async () => {
      setLocalMode(true);
      try {
        const args = [capturedImage,JSON.parse(symptomKey),habitsSummary];
        if (confirmedOral || isSampleImage) args.push({confirmed:true,outline,reportedSite});
        const output = await screenOnDevice(...args);
        if (version === photoVersion.current) {
          setLocalResult(output);
          if (hasOfflineModel && (output.experimentalLabel || output.vision?.classifierError)) setModelState(output.experimentalLabel ? 'ready' : 'failed');
        }
      } catch (error) {
        if (version === photoVersion.current) setAnalysisError(
          /^(Image too small|Too dark|Too much glare|Low detail|Invalid model)/.test(error.message)
            ? error.message : 'Unable to prepare an offline report. Retake the photo or choose a different image.');
      }
    };
    try {
      if (deviceOnly || !navigator.onLine) {
        await runLocal();
        return;
      }
      const result = await analyzeOralLesionWithGemini(capturedImage, {
        habits: habitsSummary || 'Not reported',
      });
      if (version !== photoVersion.current) return;
      if (!isValidOralScreeningReport(result)) {
        const err = new Error('The screening service returned an incomplete report. Please retry.');
        err.code = 'INVALID_REPORT';
        throw err;
      }
      setGeminiResult({ ...result, reportedHistory: habitsSummary || 'History unreported' });
    } catch (error) {
      if (version !== photoVersion.current) return;
      if (['NETWORK_OFFLINE','AI_NETWORK_BLOCKED','AI_PROVIDER_BUSY','AI_TIMEOUT','AI_RATE_LIMITED','AI_UNAVAILABLE'].includes(error.code)) {
        await runLocal();
      } else setAnalysisError(getOralScreeningErrorMessage(error));
    } finally {
      if (version === photoVersion.current) setAnalyzing(false);
    }
  };

  const sectionHeading =
    title ||
    (language === 'te'
      ? `${sectionNumber}. ఏఐ నోటి క్యావిటీ స్క్రీనింగ్ (ఫోటో & జెమిని ఏఐ విశ్లేషణ)`
      : `${sectionNumber}. AI Oral Cavity Screening (Camera / Photo Analysis)`);

  return (
    <div
      className="oral-screening-section"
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
        <strong>Photo requirement:</strong> take a well-lit, close-up photo of the <em>inside</em> of the mouth. The AI will identify the visible area; a face, selfie, teeth-only photo, or unclear image cannot be used for screening.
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
          Confirm intraoral photography consent below before running image analysis or attaching the photo.
        </div>
      )}

      {availableDevices.length > 1 && cameraActive && !capturedImage && (
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', fontSize: '11px', color: '#475569' }}>
          Camera:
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
        </label>
      )}

      {/* Action Controls Bar: Start Camera / Upload Photo */}
      {!capturedImage && !cameraActive && (
        <div className="oral-capture-options"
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
                  width: 'min(190px, 78%)',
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

          <div className="oral-camera-controls"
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
              onClick={() => handleLoadSample('sample_buccal.jpg')}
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
              onClick={() => handleLoadSample('sample_tongue.jpg')}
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
              onClick={() => handleLoadSample('sample_normal.jpg')}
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
          className="oral-photo-card"
          style={{
            marginTop: '12px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px',
          }}
        >
          <div className={compact ? 'oral-photo-layout' : 'oral-photo-layout oral-photo-layout--wide'}>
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
                {isSampleImage ? 'DEMO IMAGE' : 'Oral cavity image'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {qualityStats.lighting !== 'Not assessed' && (
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  <strong>Capture lighting:</strong> {qualityStats.lighting}
                </div>
              )}

              <div className="oral-photo-actions">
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
                  onClick={() => handleRunAnalysis()}
                  disabled={analyzing || (!photoConsentGranted && !isSampleImage)}
                  style={{
                    padding: '7px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'linear-gradient(100deg, #ea580c 0%, #c2410c 100%)',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: analyzing ? 'not-allowed' : 'pointer',
                    opacity: analyzing ? 0.55 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Sparkles size={14} />
                  <span>
                    {analyzing && localMode ? 'Checking on device…' : analyzing
                      ? language === 'te'
                        ? 'జెమిని ఏఐ విశ్లేషిస్తోంది...'
                        : 'Analyzing with Gemini AI...'
                      : language === 'te'
                      ? 'ఏఐ నోటి స్క్రీనింగ్ నిర్వహించండి'
                      : 'Run AI Oral Screening'}
                  </span>
                </button>
              </div>

              {hasOfflineModel && photoConsentGranted && !isSampleImage && <div style={{fontSize:13}}>
                <label><input type="checkbox" checked={confirmedOral} disabled={analyzing}
                  onChange={e=>{confirmOral(e.target.checked);setSite('');setLocalResult(null);setOutline([]);}}/>
                  I verified this is an oral cavity image for on-device research screening</label>
                {confirmedOral && <label style={{display:'block',marginBlock:8}}>Reported anatomical site <select value={reportedSite} disabled={analyzing}
                  onChange={e=>{setSite(e.target.value);setLocalResult(null);}}>
                  <option value="">Unknown</option>
                  {dictionary.sub_sites.map(s=><option key={s.id} value={s.id}>{s[language==='te'?'te':'en']}</option>)}
                </select></label>}
                {confirmedOral && <details><summary>Trace a region manually</summary>
                  <Outline mask={localResult?.vision?.maskSource==='model' ? localResult.vision.mask : null} url={capturedImage} points={outline} disabled={analyzing}
                    onChange={next=>{setOutline(next);setLocalResult(null);}}/>
                </details>}
              </div>}
              <button type="button" onClick={() => handleRunAnalysis(true)}
                disabled={analyzing || (!photoConsentGranted && !isSampleImage)}
                className="oral-device-button">
                {language === 'te' ? 'ఈ పరికరంలో ఆఫ్‌లైన్ పరీక్ష' : 'Run on device only'}
              </button>
              {!localResult && (photoConsentGranted || isSampleImage) && <small>
                {language === 'te' ? 'MedGemma కోసం ముందుగా ఈ పరికరంలో పరీక్ష చేయండి.' :
                  'Run on device first to check photo quality and access optional MedGemma descriptions.'}
              </small>}
              {!isSampleImage && !photoConsentGranted ? null : !isSampleImage ? (
                <div style={{ fontSize: '11px', color: '#0f766e', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <CheckCircle2 size={14} />
                  <span>
                    {localResult ? 'Submit registration to save the offline report and photo. Pending uploads sync when you reconnect.' : geminiResult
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

      {hasOfflineModel && modelState !== 'ready' && <div style={{marginTop:10,fontSize:13,color:'#155e57'}} aria-live="polite">
        {modelState === 'loading' ? 'Preparing offline model (15 MB)… Keep internet connected.'
          : 'Model unavailable. Photo checks and offline drafts still work.'}
      </div>}
      {localResult?.image && (photoConsentGranted || isSampleImage) && <ScreeningMedGemma
        key={localResult.report.id} image={localResult.image} sample={isSampleImage} language={language} />}
      {localResult && <OfflineOralReport vision={localResult.vision} sample={isSampleImage} report={localResult.report} language={language}
        experimentalLabel={isSampleImage || import.meta.env.DEV ? localResult.experimentalLabel : null}/>}
      {!analyzing && analysisError && (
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
          {analysisError}
        </div>
      )}

      {geminiResult && <SynopticReport sample={isSampleImage} report={geminiResult}/>}
      {researchIntake && import.meta.env.DEV && (
        <ClinicalCorePreview
          key={JSON.stringify([resetKey, researchIntake, isSampleImage])}
          history={researchIntake}
          language={language}
          sample={isSampleImage}
          report={photoConsentGranted && !isSampleImage ? geminiResult : null}
        />
      )}
    </div>
  );
}
