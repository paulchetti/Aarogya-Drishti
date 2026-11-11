import React, { useState, useRef, useEffect } from 'react';
import { analyzeOralLesionWithGemini } from '../../services/geminiOralCancerService';
import OralScreeningReport from '../common/OralScreeningReport';
import { isValidOralScreeningReport } from '../../../shared/oralScreening.js';
import { useLanguage } from '../../context/LanguageContext';
import { formatClinicianSignature } from '../../services/sessionService';
import { saveScreeningAssessment } from '../../services/referralRoutingService';

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

export default function ScreeningModal({ isOpen = true, onClose, onComplete, patient, currentUser = null }) {
  const signedEvaluator = formatClinicianSignature(currentUser);
  const { language, toggleLanguage, t, isOffline, speakText } = useLanguage();
  const [selectedSite, setSelectedSite] = useState(patient?.site || '');
  const [selectedHabit, setSelectedHabit] = useState('');
  const [patientId, setPatientId] = useState(patient?.id || patient?.abhaId || '');
  const [patientAgeSex, setPatientAgeSex] = useState(
    patient ? [patient.age, patient.gender].filter(Boolean).join(' Yrs / ') : ''
  );

  useEffect(() => {
    if (patient) {
      if (patient.id || patient.abhaId) setPatientId(patient.id || patient.abhaId);
      if (patient.age || patient.gender) setPatientAgeSex([patient.age, patient.gender].filter(Boolean).join(' Yrs / '));
      if (patient.site) setSelectedSite(patient.site);
    }
  }, [patient]);
  const [step, setStep] = useState(1); // 1: capture image, 2: live screening report
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [geminiResult, setGeminiResult] = useState(null);

  // Device & Stream state
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const [stream, setStream] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [videoReady, setVideoReady] = useState(false);
  const [facingMode, setFacingMode] = useState(isMobile ? 'environment' : 'user');
  const [availableDevices, setAvailableDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  // Capture & Quality states
  const [capturedImage, setCapturedImage] = useState(null);
  const [isSampleImage, setIsSampleImage] = useState(false);
  const [oralImageConfirmed, setOralImageConfirmed] = useState(false);
  const [darkCaptureWarning, setDarkCaptureWarning] = useState(false);
  const [qualityStats, setQualityStats] = useState({
    lighting: 'Not assessed',
    blur: 'Not assessed',
    glare: 'Not assessed',
    brightness: null,
  });

  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  // Stop camera tracks cleanly
  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setVideoReady(false);
  };

  // Enumerate video devices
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
    } catch (err) {
      console.warn('Unable to enumerate media devices:', err);
    }
  };

  // Start camera
  const startCamera = async (deviceId = selectedDeviceId, mode = facingMode) => {
    stopCamera();
    setCameraLoading(true);
    setCameraError(null);
    setVideoReady(false);
    setDarkCaptureWarning(false);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported by your browser.');
      }

      let constraints = { audio: false };
      if (deviceId) {
        constraints.video = {
          deviceId: { exact: deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        };
      } else {
        constraints.video = {
          facingMode: mode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        };
      }

      let mediaStream = null;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      setStream(mediaStream);
      setCameraActive(true);
      setCameraLoading(false);
      refreshDevices();
    } catch (err) {
      console.error('Camera stream access failed:', err);
      setCameraError(
        err.message || 'Unable to access camera. Please check permissions or laptop privacy shutter.'
      );
      setCameraActive(false);
      setCameraLoading(false);
    }
  };

  // Bind stream to video element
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
            if (video.videoWidth > 0 && video.videoHeight > 0) {
              setVideoReady(true);
            }
          })
          .catch((err) => console.warn('Video play interrupted:', err));
      }
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  // Manage camera on modal open/close
  useEffect(() => {
    if (isOpen && step === 1 && !capturedImage) {
      startCamera(selectedDeviceId, facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, step, capturedImage]);

  // Switch camera
  const handleSwitchCamera = () => {
    if (availableDevices.length > 1) {
      const currentIndex = availableDevices.findIndex((d) => d.deviceId === selectedDeviceId);
      const nextIndex = (currentIndex + 1) % availableDevices.length;
      const nextDevice = availableDevices[nextIndex];
      setSelectedDeviceId(nextDevice.deviceId);
      startCamera(nextDevice.deviceId, facingMode);
    } else {
      const nextMode = facingMode === 'environment' ? 'user' : 'environment';
      setFacingMode(nextMode);
      startCamera(null, nextMode);
    }
  };

  // Capture frame
  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera feed is still initializing. Please wait a second or use file upload below.');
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

    // Brightness check
    let avgBrightness = 50;
    try {
      const sampleWidth = Math.min(width, 240);
      const sampleHeight = Math.min(height, 180);
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = sampleWidth;
      sampleCanvas.height = sampleHeight;
      const sCtx = sampleCanvas.getContext('2d');
      sCtx.drawImage(video, 0, 0, sampleWidth, sampleHeight);
      const imgData = sCtx.getImageData(0, 0, sampleWidth, sampleHeight);

      let sum = 0;
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 16) {
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      avgBrightness = sum / (data.length / 16);
    } catch (err) {
      console.warn('Brightness calculation error:', err);
    }

    const isTooDark = avgBrightness < 12;
    setQualityStats({
      lighting: avgBrightness > 45 ? 'Optimal' : isTooDark ? 'Dark / Obstructed' : 'Low Light',
      blur: 'Not assessed',
      glare: 'Not assessed',
      brightness: Math.round(avgBrightness),
    });

    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    setCapturedImage(dataUrl);
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setDarkCaptureWarning(isTooDark);
    stopCamera();
  };

  // File upload
  const handleFileUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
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
        setQualityStats({
          lighting: 'Not assessed',
          blur: 'Not assessed',
          glare: 'Not assessed',
          brightness: null,
        });
        stopCamera();
      };
      reader.onerror = () => setAnalysisError('The selected image could not be read. Please choose another image.');
      reader.readAsDataURL(file);
    }
  };

  // Load sample image
  const handleLoadSample = (sampleFilename, siteName = '') => {
    setSelectedSite(siteName);
    setSelectedHabit('');
    setCapturedImage(`/samples/${sampleFilename}`);
    setIsSampleImage(true);
    setOralImageConfirmed(true);
    setDarkCaptureWarning(false);
    setQualityStats({
      lighting: 'Not assessed',
      blur: 'Not assessed',
      glare: 'Not assessed',
      brightness: null,
    });
    stopCamera();
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setDarkCaptureWarning(false);
    setGeminiResult(null);
    setAnalysisError(null);
    startCamera(selectedDeviceId, facingMode);
  };

  // Only present an image-based screening when the live model returns a valid report.
  const handleStartAnalysis = async () => {
    if (!capturedImage) return;
    if (!selectedSite) {
      setAnalysisError('Select the oral area shown in the photograph before requesting screening.');
      return;
    }
    if (!oralImageConfirmed && !isSampleImage) {
      setAnalysisError('Confirm that this is a close-up photograph of the inside of the mouth. A face or selfie cannot be screened.');
      return;
    }

    setAnalyzing(true);
    setAnalysisError(null);

    const patientMeta = { site: selectedSite, habits: selectedHabit };

    try {
      const result = await analyzeOralLesionWithGemini(capturedImage, patientMeta);
      if (!isValidOralScreeningReport(result)) {
        throw new Error('The screening service returned an incomplete report. Please retry.');
      }
      setGeminiResult(result);
      setStep(2);
    } catch (err) {
      setAnalysisError(err?.message || 'Live image analysis could not be completed. Please retry or arrange a clinician examination.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFinish = (action) => {
    if (!isSampleImage && patientId.trim()) {
      saveScreeningAssessment(patientId, {
        site: selectedSite,
        image: capturedImage,
        aiResult: geminiResult,
        action,
        clinicianSignature: signedEvaluator,
      });
    }
    if (!isSampleImage && patientId.trim() && onComplete) {
      onComplete({
        action,
        result: geminiResult,
        image: capturedImage,
        signedBy: signedEvaluator,
        signedAt: new Date().toISOString(),
      });
    }
    setStep(1);
    setCapturedImage(null);
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setGeminiResult(null);
    setDarkCaptureWarning(false);
    setAnalysisError(null);
    stopCamera();
    onClose();
  };

  const handleModalClose = () => {
    stopCamera();
    setCapturedImage(null);
    setIsSampleImage(false);
    setOralImageConfirmed(false);
    setGeminiResult(null);
    setAnalysisError(null);
    setDarkCaptureWarning(false);
    setStep(1);
    onClose();
  };

  if (!isOpen) return null;

  // Visual helper for classification styling
  const getBadgeStyle = (classification) => {
    switch (classification) {
      case 'SUSPICIOUS_MALIGNANCY':
        return { bg: '#fee2e2', text: '#b91c1c', border: '#f87171', label: 'SUSPICIOUS VISUAL APPEARANCE — PROMPT CLINICIAN REVIEW' };
      case 'OPMD_HIGH_RISK':
        return { bg: '#ffedd5', text: '#c2410c', border: '#fb923c', label: 'POTENTIALLY HIGH-RISK APPEARANCE — CLINICIAN REVIEW' };
      case 'OPMD_LOW_RISK':
        return { bg: '#fef3c7', text: '#b45309', border: '#fcd34d', label: 'POSSIBLE ORAL MUCOSAL DISORDER — CLINICIAN REVIEW' };
      case 'BENIGN':
        return { bg: '#e0f2fe', text: '#0369a1', border: '#7dd3fc', label: 'ℹ️ BENIGN ORAL LESION' };
      case 'NORMAL':
        return { bg: '#dcfce7', text: '#15803d', border: '#86efac', label: 'NO ABNORMALITY VISIBLE IN THIS IMAGE' };
      case 'INDETERMINATE':
      default:
        return { bg: '#e2e8f0', text: '#334155', border: '#94a3b8', label: 'INDETERMINATE — CLINICIAN REVIEW NEEDED' };
    }
  };

  const badge = geminiResult ? getBadgeStyle(geminiResult.classification) : null;

  return (
    <>
      <div className="dash-modal-backdrop" onClick={handleModalClose}>
        <div
          className="dash-modal"
          onClick={(e) => e.stopPropagation()}
          style={{
            maxWidth: step === 2 ? '780px' : '700px',
            maxHeight: '92vh',
            overflowY: 'auto',
            borderRadius: '18px',
          }}
        >
          {/* Modal Header */}
          <div
            className="dash-modal-header"
            style={{
              borderBottom: '1px solid #e2e8f0',
              paddingBottom: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                  {language === 'te' ? 'నోటి ఆరోగ్య చిత్రం స్క్రీనింగ్' : 'Oral Image Screening'}
                </h2>
                <span
                  style={{
                    background: '#ecfdf5',
                    color: '#065f46',
                    border: '1px solid #a7f3d0',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  AI-assisted screening — not a diagnosis
                </span>
                <span
                  style={{
                    background: isOffline ? '#fee2e2' : '#f0fdf4',
                    color: isOffline ? '#991b1b' : '#15803d',
                    border: `1px solid ${isOffline ? '#fca5a5' : '#bbf7d0'}`,
                    padding: '2px 8px',
                    borderRadius: '12px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                  }}
                >
                  {isOffline ? '📡 ' + t('offlineStatus') : '🟢 ' + t('onlineStatus')}
                </span>
              </div>
              <span style={{ fontSize: '11.5px', color: '#0d9488', fontWeight: 600, display: 'block', marginTop: '2px' }}>
                {language === 'te'
                  ? 'చిత్ర ఆధారిత సహాయం మాత్రమే • వైద్యుని పరీక్షకు ప్రత్యామ్నాయం కాదు'
                  : 'Image-based decision support only • does not replace a clinician examination'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {/* One-touch Language Switcher in Modal */}
              <button
                type="button"
                onClick={toggleLanguage}
                style={{
                  background: language === 'te' ? '#ffedd5' : '#f8fafc',
                  color: language === 'te' ? '#c2410c' : '#0f172a',
                  border: `1.5px solid ${language === 'te' ? '#f97316' : '#cbd5e1'}`,
                  borderRadius: '16px',
                  padding: '4px 10px',
                  fontSize: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
                title="Switch between English and Telugu"
              >
                <span>🌐</span>
                <span>{language === 'te' ? 'తెలుగు' : 'English / తెలుగు'}</span>
              </button>

              <button type="button" className="close-modal-btn" onClick={handleModalClose}>
                ✕
              </button>
            </div>
          </div>

          {/* Hidden Canvas for High-Resolution Capture */}
          <canvas ref={canvasRef} style={{ display: 'none' }} />

          {step === 1 ? (
            <div style={{ marginTop: '12px' }}>
              {/* Patient Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '10px',
                  marginBottom: '12px',
                  padding: '10px 12px',
                  background: '#f8fafc',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '3px' }}>
                    Patient Identifier:
                  </label>
                  <input
                    type="text"
                    value={patientId}
                    placeholder="Required to save to a patient record"
                    onChange={(e) => setPatientId(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: 'white',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '3px' }}>
                    Demographics:
                  </label>
                  <input
                    type="text"
                    value={patientAgeSex}
                    placeholder="Optional; not used for image analysis"
                    onChange={(e) => setPatientAgeSex(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: 'white',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '3px' }}>
                    Reported habit (optional):
                  </label>
                  <select
                    value={selectedHabit}
                    onChange={(e) => setSelectedHabit(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: 'white',
                    }}
                  >
                    <option value="">Not reported / unknown</option>
                    <option value="Tobacco Chewing (Gutkha/Khaini/Paan)">Tobacco Chewing (Gutkha/Khaini/Paan)</option>
                    <option value="Areca Nut / Betel Quid without Tobacco">Areca Nut / Betel Quid without tobacco</option>
                    <option value="Reverse Smoking (Adda Poga / Chutta - Tribal Agency)">Reverse Smoking (Adda Poga / Chutta)</option>
                    <option value="Bidi / Cigarette Smoking">Bidi / Cigarette Smoking</option>
                    <option value="Alcohol and tobacco use (both reported)">Alcohol and tobacco use (both reported)</option>
                    <option value="No Reported Tobacco or Areca Nut Habits">Non-User / No Known Habits</option>
                  </select>
                </div>
              </div>

              {/* Body Site Selection */}
              <div style={{ marginBottom: '10px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                    {language === 'te' ? 'పరీక్ష కోసం నోటి శరీర భాగాన్ని ఎంచుకోండి:' : 'Select Oral Cavity Anatomical Site for Examination:'}
                  </label>

                  {/* Camera Selector Dropdown */}
                  {availableDevices.length > 1 && !capturedImage && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>Camera:</span>
                      <select
                        value={selectedDeviceId}
                        onChange={(e) => {
                          setSelectedDeviceId(e.target.value);
                          startCamera(e.target.value);
                        }}
                        style={{
                          padding: '2px 6px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          fontSize: '10.5px',
                          background: 'white',
                          color: '#0f172a',
                          fontWeight: 600,
                          maxWidth: '180px',
                        }}
                      >
                        {availableDevices.map((d, idx) => (
                          <option key={d.deviceId || idx} value={d.deviceId}>
                            {d.label || `Camera ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {[
                    { en: 'Buccal Mucosa (Cheek)', te: 'బుక్కల్ మ్యూకోసా (బుగ్గ లోపల)' },
                    { en: 'Lateral Tongue', te: 'నాలుక ప్రక్క అంచులు' },
                    { en: 'Gingiva / Gums', te: 'చిగుళ్ళు (గమ్స్)' },
                    { en: 'Hard & Soft Palate', te: 'అంగిలి (తాలవ్యము)' },
                    { en: 'Floor of Mouth', te: 'నోటి నేల (నాలుక కింద)' },
                    { en: 'Labial Mucosa / Lower Lip', te: 'క్రింది పెదవి లోపలి భాగం' },
                  ].map((siteObj) => (
                    <button
                      key={siteObj.en}
                      type="button"
                      onClick={() => setSelectedSite(siteObj.en)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '8px',
                        fontSize: '11px',
                        fontWeight: 600,
                        border: selectedSite === siteObj.en ? '1.5px solid #0d9488' : '1px solid #cbd5e1',
                        background: selectedSite === siteObj.en ? '#ccfbf1' : '#f8fafc',
                        color: selectedSite === siteObj.en ? '#0f766e' : '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      {language === 'te' ? siteObj.te : siteObj.en}
                    </button>
                  ))}
                </div>
                {!selectedSite && (
                  <div style={{ fontSize: '10px', color: '#64748b', marginTop: '4px' }}>
                    Site not specified; the AI will report it only if it can identify it in the image.
                  </div>
                )}
              </div>

              {/* DARK / BLACK CAPTURE WARNING BANNER */}
              {darkCaptureWarning && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1.5px solid #f87171',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    marginBottom: '10px',
                    color: '#991b1b',
                    fontSize: '11.5px',
                    lineHeight: 1.45,
                  }}
                >
                  <div style={{ fontWeight: 800, marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>⚠️ Camera Captured A Dark / Black Image</span>
                  </div>
                  <div style={{ color: '#7f1d1d', fontSize: '11px' }}>
                    If your device has a privacy slider, please slide it open or switch to another camera. You can also load a demo image below:
                  </div>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                    <button
                      type="button"
                      onClick={handleRetake}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        border: '1px solid #dc2626',
                        background: 'white',
                        color: '#b91c1c',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      🔄 Retake / Re-open Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadSample('sample_buccal.jpg', selectedSite)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        border: 'none',
                        background: '#0d9488',
                        color: 'white',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      📸 Use Clinical Oral Sample
                    </button>
                  </div>
                </div>
              )}

              <div
                style={{
                  marginBottom: '10px', padding: '9px 11px', borderRadius: '9px',
                  background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '11px', lineHeight: 1.45,
                }}
              >
                <strong>Photo requirement:</strong> take a well-lit, close-up photo of the <em>inside</em> of the selected mouth area. A face, selfie, teeth-only photo, or unclear image will be rejected and cannot be used to estimate cancer risk.
              </div>

              {/* VIEWFINDER CONTAINER */}
              <div
                style={{
                  width: '100%',
                  height: '290px',
                  background: '#071217',
                  borderRadius: '14px',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.5)',
                }}
              >
                {/* 1. HTML5 Video Element */}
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
                    display: capturedImage ? 'none' : cameraActive ? 'block' : 'none',
                    transform: facingMode === 'user' && !selectedDeviceId ? 'scaleX(-1)' : 'none',
                  }}
                />

                {/* 2. Captured Photo Preview */}
                {capturedImage && (
                  <div
                    style={{
                      position: 'relative',
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#0a0f12',
                    }}
                  >
                    <img
                      src={capturedImage}
                      alt="Captured oral examination"
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        top: '12px',
                        left: '12px',
                        background: 'rgba(13, 148, 136, 0.92)',
                        color: 'white',
                        padding: '3px 10px',
                        borderRadius: '12px',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        backdropFilter: 'blur(4px)',
                      }}
                    >
                      {isSampleImage ? 'DEMO IMAGE — not a patient photo' : 'Photo captured'}
                    </div>
                  </div>
                )}

                {/* 3. Framing Guide Overlay */}
                {!capturedImage && cameraActive && videoReady && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        width: '210px',
                        height: '170px',
                        border: '2.5px dashed #0d9488',
                        borderRadius: '18px',
                        pointerEvents: 'none',
                        boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.38)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'center',
                        padding: '8px',
                      }}
                    >
                      <span
                        style={{
                          background: '#0d9488',
                          color: 'white',
                          padding: '2px 8px',
                          borderRadius: '10px',
                          fontSize: '9.5px',
                          fontWeight: 700,
                          letterSpacing: '0.4px',
                        }}
                      >
                        ALIGN LESION IN FOCUS
                      </span>
                    </div>

                    <div
                      style={{
                        position: 'absolute',
                        top: '12px',
                        left: '12px',
                        background: 'rgba(15, 23, 42, 0.75)',
                        color: '#4ade80',
                        borderRadius: '12px',
                        padding: '3px 10px',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        backdropFilter: 'blur(4px)',
                      }}
                    >
                      <span style={{ fontSize: '9px' }}>🟢</span> LIVE FEED
                    </div>

                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      style={{
                        position: 'absolute',
                        top: '12px',
                        right: '12px',
                        background: 'rgba(15, 23, 42, 0.75)',
                        color: 'white',
                        border: '1px solid rgba(255, 255, 255, 0.3)',
                        borderRadius: '20px',
                        padding: '4px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        zIndex: 10,
                      }}
                    >
                      🔄 Switch Camera
                    </button>
                  </>
                )}

                {/* 4. Camera Initializing / Fallback State */}
                {!capturedImage && (!cameraActive || cameraLoading || !videoReady) && (
                  <div style={{ textAlign: 'center', color: '#cbd5e1', padding: '20px', zIndex: 5 }}>
                    <div style={{ fontSize: '38px', marginBottom: '8px' }}>📸</div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc', marginBottom: '6px' }}>
                      {cameraLoading ? 'Connecting to Camera...' : cameraError ? 'Camera Notice' : 'Clinical Camera Ready'}
                    </div>
                    <p style={{ fontSize: '11px', color: '#94a3b8', maxWidth: '340px', margin: '0 auto 14px', lineHeight: 1.4 }}>
                      {cameraError || 'Allow camera permission or load a demo image below to test the interface.'}
                    </p>

                    <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => startCamera(selectedDeviceId, facingMode)}
                        style={{
                          background: '#0d9488',
                          color: 'white',
                          border: 'none',
                          padding: '7px 16px',
                          borderRadius: '8px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Start Camera
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadSample('sample_buccal.jpg')}
                        style={{
                          background: '#ea580c',
                          color: 'white',
                          border: 'none',
                          padding: '7px 14px',
                          borderRadius: '8px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Use demo image
                      </button>
                    </div>
                  </div>
                )}

                {/* Quality Indicators Bar */}
                <div
                  style={{
                    position: 'absolute',
                    bottom: '8px',
                    left: '12px',
                    right: '12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '10px',
                    color: '#94a3b8',
                    background: 'rgba(15, 23, 42, 0.85)',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    zIndex: 10,
                  }}
                >
                  <span
                    style={{
                      color:
                        qualityStats.lighting === 'Optimal'
                          ? '#4ade80'
                          : qualityStats.lighting === 'Low Light'
                          ? '#facc15'
                          : '#f87171',
                    }}
                  >
                    Lighting: {qualityStats.lighting}
                  </span>
                  <span>Focus: {qualityStats.blur}</span>
                  <span>Glare: {qualityStats.glare}</span>
                </div>
              </div>

              {/* Samples are for interface testing only and must not enter patient records. */}
              <div
                style={{
                  marginTop: '10px',
                  padding: '8px 10px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                  Demo images only — not patient records:
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() =>
                      handleLoadSample(
                        'sample_buccal.jpg',
                        'Buccal Mucosa (Cheek)'
                      )
                    }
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
                    onClick={() =>
                      handleLoadSample(
                        'sample_tongue.jpg',
                        'Lateral Tongue'
                      )
                    }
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
                    onClick={() =>
                      handleLoadSample(
                        'sample_normal.jpg',
                        'Gingiva / Gums'
                      )
                    }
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
                  <button
                    type="button"
                    onClick={() =>
                      handleLoadSample('sample_buccal.jpg', 'Buccal Mucosa (Cheek)')
                    }
                    style={{
                      background: '#fff1f2',
                      color: '#be123c',
                      border: '1px solid #fecdd3',
                      borderRadius: '6px',
                      padding: '3px 8px',
                      fontSize: '10.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Demo image — buccal (repeat)
                  </button>
                </div>
              </div>

              {/* Bottom Controls */}
              <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <label
                    style={{
                      fontSize: '11px',
                      color: '#0284c7',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    📁 {language === 'te' ? 'పరికరం నుండి ఫోటోను ఎంచుకోండి' : 'Upload Photo from Device'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} style={{ display: 'none' }} />
                  </label>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  {capturedImage ? (
                    <>
                      <button
                        type="button"
                        onClick={handleRetake}
                        style={{
                          padding: '8px 16px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          background: 'white',
                          fontWeight: 600,
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        {language === 'te' ? 'మళ్ళీ ఫోటో తీయండి' : 'Retake Photo'}
                      </button>
                      {!isSampleImage && (
                        <label style={{ maxWidth: '250px', fontSize: '10.5px', color: '#334155', display: 'flex', gap: '6px', alignItems: 'flex-start', lineHeight: 1.3 }}>
                          <input
                            type="checkbox"
                            checked={oralImageConfirmed}
                            onChange={(e) => setOralImageConfirmed(e.target.checked)}
                            style={{ marginTop: '1px' }}
                          />
                          I confirm this is a close-up image of the inside of the mouth, not a face or selfie.
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={handleStartAnalysis}
                        disabled={analyzing || !selectedSite || (!isSampleImage && !oralImageConfirmed)}
                        style={{
                          padding: '8px 20px',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'linear-gradient(100deg, #ea580c 0%, #c2410c 100%)',
                          color: 'white',
                          fontWeight: 800,
                          fontSize: '12.5px',
                          cursor: analyzing || !selectedSite || (!isSampleImage && !oralImageConfirmed) ? 'not-allowed' : 'pointer',
                          opacity: analyzing || !selectedSite || (!isSampleImage && !oralImageConfirmed) ? 0.55 : 1,
                          boxShadow: '0 2px 10px rgba(234, 88, 12, 0.35)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        {analyzing ? (
                          <>
                            <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                            <span>{language === 'te' ? 'జెమినీ ఏఐ విశ్లేషిస్తోంది...' : 'Analyzing with Gemini AI...'}</span>
                          </>
                        ) : (
                          <>
                            <span>✨</span>
                            <span>{language === 'te' ? 'జెమినీ ఏఐతో నోటి పుండును విశ్లేషించండి →' : 'Analyze Oral Lesion with Gemini AI →'}</span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={captureFrame}
                      disabled={!cameraActive || !videoReady}
                      style={{
                        padding: '9px 22px',
                        borderRadius: '8px',
                        border: 'none',
                        background:
                          cameraActive && videoReady
                            ? 'linear-gradient(100deg, #f97316 0%, #ea580c 100%)'
                            : '#94a3b8',
                        color: 'white',
                        fontWeight: 700,
                        fontSize: '12.5px',
                        cursor: cameraActive && videoReady ? 'pointer' : 'not-allowed',
                        boxShadow: cameraActive && videoReady ? '0 3px 10px rgba(234, 88, 12, 0.3)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <span>📸</span>
                      <span>{language === 'te' ? 'నోటి ఫోటో తీయండి' : 'Capture Oral Photo'}</span>
                    </button>
                  )}
                </div>
              </div>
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
            </div>
          ) : (
            /* Step 2: Live AI-assisted visual screening report */
            <div style={{ marginTop: '12px' }}>
              <div
                role="note"
                style={{
                  background: '#fff7ed',
                  border: '1px solid #fed7aa',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  marginBottom: '12px',
                  fontSize: '11px',
                  color: '#9a3412',
                  lineHeight: 1.45,
                }}
              >
                <strong>AI-assisted visual screening, not a diagnosis.</strong> This image cannot confirm or rule out cancer or replace an in-person examination. A clinician must verify findings; biopsy decisions require clinical assessment.
                {isSampleImage && <div style={{ fontWeight: 800, marginTop: '4px' }}>DEMO IMAGE — this report cannot be saved to a patient record or used to start a referral.</div>}
              </div>

              {/* Classification Urgency Banner */}
              {badge && (
                <div
                  style={{
                    background: badge.bg,
                    border: `1.5px solid ${badge.border}`,
                    color: badge.text,
                    borderRadius: '10px',
                    padding: '10px 14px',
                    marginBottom: '14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.3px' }}>
                      {badge.label}
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 900, marginTop: '2px' }}>
                      {geminiResult?.clinicalImpression}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '10.5px', fontWeight: 700, opacity: 0.85 }}>IMAGE QUALITY</div>
                    <div style={{ fontSize: '14px', fontWeight: 900 }}>{geminiResult?.imageQuality || 'Not reported'}</div>
                  </div>
                </div>
              )}

              {/* 2-Column Clinical Layout */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.35fr', gap: '14px', marginBottom: '14px' }}>
                {/* Left: Photo & Anatomical Landmarks */}
                <div>
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '10px',
                    }}
                  >
                    <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748b', marginBottom: '6px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>SCREENING IMAGE{selectedSite ? ` • OPERATOR SITE: ${selectedSite.toUpperCase()}` : ''}</span>
                      {!isSampleImage && patientId && <span style={{ color: '#0d9488' }}>{patientId}</span>}
                    </div>

                    <div
                      style={{
                        height: '180px',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        position: 'relative',
                        background: '#0f172a',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {capturedImage && (
                        <img
                          src={capturedImage}
                          alt={isSampleImage ? 'Demo oral image' : 'Uploaded oral screening image'}
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      )}

                    </div>

                    {(patientAgeSex || selectedHabit) && (
                      <div style={{ marginTop: '8px', fontSize: '10.5px', color: '#475569', background: '#ffffff', padding: '6px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                        {patientAgeSex && <div><strong>Recorded demographics:</strong> {patientAgeSex}</div>}
                        {selectedHabit && <div><strong>Reported habit:</strong> {selectedHabit}</div>}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: AI-reported image observations and contextual limits */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', marginBottom: '4px', textTransform: 'uppercase' }}>
                      Site identified in image
                    </div>
                    <div style={{ fontSize: '11px', color: '#475569', lineHeight: 1.45 }}>
                      {geminiResult?.anatomicalSite}
                    </div>
                  </div>

                  {/* Biomarkers Card */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                      Visible image observations
                    </div>
                    <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '11px', color: '#475569', lineHeight: 1.5 }}>
                      {geminiResult?.visualBiomarkers?.map((marker, idx) => (
                        <li key={idx} style={{ marginBottom: '3px' }}>
                          {marker}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Habit & Epidemiological Risk Correlation */}
                  <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#9a3412', marginBottom: '4px', textTransform: 'uppercase' }}>
                      Reported habit context
                    </div>
                    <div style={{ fontSize: '11px', color: '#7c2d12', lineHeight: 1.45 }}>
                      {geminiResult?.riskFactorCorrelation}
                    </div>
                  </div>

                  {/* Limits of image-only assessment */}
                  <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#1e40af', marginBottom: '4px', textTransform: 'uppercase' }}>
                      What this image cannot determine
                    </div>
                    <div style={{ fontSize: '11px', color: '#1e3a8a', lineHeight: 1.45 }}>
                      A photograph cannot assess persistence, pain, induration, or histology and cannot confirm or exclude cancer. A clinician must examine the patient and decide whether further tests are needed.
                    </div>
                  </div>
                </div>
              </div>

              {/* Clinician follow-up */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: '12px',
                  marginBottom: '14px',
                }}
              >
                {/* Actionable Clinical Recommendations */}
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: '#166534', marginBottom: '6px', textTransform: 'uppercase' }}>
                    Next steps suggested for clinician review
                  </div>
                  <ol style={{ margin: 0, paddingLeft: '18px', fontSize: '11px', color: '#14532d', lineHeight: 1.5 }}>
                    {(geminiResult?.clinicalActionPlan || []).map((action, idx) => (
                      <li key={idx} style={{ marginBottom: '4px' }}>
                        {action}
                      </li>
                    ))}
                  </ol>
                </div>

              </div>

              {/* Narrative Summary */}
              {geminiResult?.summaryNarrative && (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    marginBottom: '14px',
                    fontSize: '11px',
                    color: '#334155',
                    lineHeight: 1.45,
                  }}
                >
                  <strong>Clinical Summary:</strong> {geminiResult.summaryNarrative}
                </div>
              )}

              {/* Expanded explanation mirrors the clinician-facing screening guide,
                  while deliberately separating visual screening from diagnosis. */}
              <details
                open
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  marginBottom: '14px',
                  overflow: 'hidden',
                }}
              >
                <summary
                  style={{
                    cursor: 'pointer',
                    padding: '10px 12px',
                    fontWeight: 800,
                    fontSize: '11.5px',
                    color: '#1e3a8a',
                    background: '#f8fafc',
                  }}
                >
                  Detailed image assessment and clinical explanation
                </summary>
                <div style={{ padding: '10px 12px', display: 'grid', gap: '10px', fontSize: '11px', lineHeight: 1.5, color: '#334155' }}>
                  <div>
                    <strong style={{ color: '#0f172a' }}>Clinical case description</strong>
                    <p style={{ margin: '4px 0 0' }}>
                      {geminiResult?.clinicalCaseDescription}
                    </p>
                  </div>
                  <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', padding: '8px 10px', color: '#7c2d12' }}>
                    <strong>Possible differential considerations — not diagnoses</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
                      {(geminiResult?.differentialConsiderations || []).map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                    <p style={{ margin: '4px 0 0' }}>An image alone cannot distinguish these possibilities or establish a tissue diagnosis.</p>
                  </div>
                  <div>
                    <strong style={{ color: '#0f172a' }}>Anatomical and screening significance</strong>
                    <p style={{ margin: '4px 0 0' }}>{geminiResult?.anatomicalSignificance}</p>
                  </div>
                </div>
              </details>

              <OralScreeningReport report={geminiResult} isDemo={isSampleImage} />

              {/* Model & Version Tag */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '10px',
                  color: '#64748b',
                  marginBottom: '12px',
                  padding: '4px 6px',
                }}
              >
                <span>
                  AI model: <strong>{geminiResult?.modelUsed || 'Not reported'}</strong>
                </span>
                <span>Timestamp: {geminiResult?.timestamp ? new Date(geminiResult.timestamp).toLocaleTimeString() : new Date().toLocaleTimeString()}</span>
              </div>

              {/* Bottom Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleRetake}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: 'white',
                    fontWeight: 600,
                    fontSize: '11.5px',
                    cursor: 'pointer',
                  }}
                >
                  ← Re-examine / Retake
                </button>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const printWindow = window.open('', '_blank');
                      if (!printWindow) return;
                      const screeningScore = geminiResult?.screeningScore;
                      const scoreFields = [
                        ['lesionAppearance', 'Lesion appearance'],
                        ['colourAbnormality', 'Colour abnormality'],
                        ['surfaceTexture', 'Surface and texture'],
                        ['anatomicalLocation', 'Anatomical location'],
                        ['ulcerationOrGrowth', 'Ulceration or abnormal growth'],
                        ['visibleWarningSigns', 'Visible warning signs'],
                      ];
                      const scoreRows = scoreFields.map(([key, label]) => {
                        const item = screeningScore?.[key];
                        return `<li><strong>${label}:</strong> ${item?.score ?? 'Unavailable'} — ${escapeHtml(item?.rationale || 'Unavailable from this image.')}</li>`;
                      }).join('');
                      const htmlList = (items) => (items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('');
                      printWindow.document.write(`
                        <html>
                          <head>
                            <title>Aarogya Drishti - AI-assisted Oral Image Screening</title>
                            <style>
                              body { font-family: system-ui, sans-serif; padding: 24px; color: #0f172a; }
                              h1 { color: #0d9488; }
                              section { margin: 18px 0; }
                              .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-weight: bold; }
                              ul, ol { line-height: 1.6; }
                            </style>
                          </head>
                          <body>
                            <h1>Aarogya Drishti - AI-assisted Visual Screening</h1>
                            <p><strong>Patient ID:</strong> ${isSampleImage ? 'DEMO IMAGE — not a patient' : escapeHtml(patientId || 'Not recorded')}</p>
                            <p><strong>Operator-selected site:</strong> ${escapeHtml(selectedSite || 'Not specified')}</p>
                            <p><strong>Reported habits:</strong> ${escapeHtml(selectedHabit || 'Not reported')}</p>
                            <hr/>
                            <h2>Visual impression: ${escapeHtml(geminiResult?.clinicalImpression)}</h2>
                            <p><strong>Screening category:</strong> ${escapeHtml(geminiResult?.classification)} — ${escapeHtml(geminiResult?.categoryName)}</p>
                            <section><h3>1. Clinical observation</h3><p>${escapeHtml(geminiResult?.clinicalObservation || geminiResult?.clinicalCaseDescription)}</p><p><strong>Image quality:</strong> ${escapeHtml(geminiResult?.imageQuality)} — ${escapeHtml(geminiResult?.imageRejectionReason)}</p></section>
                            <section><h3>2. Possible conditions (differentials, not diagnoses)</h3><ul>${htmlList(geminiResult?.possibleConditions || geminiResult?.differentialConsiderations)}</ul></section>
                            <section><h3>3. Clinical significance</h3><p>${escapeHtml(geminiResult?.clinicalSignificance || geminiResult?.anatomicalSignificance)}</p></section>
                            <section><h3>4. Oral cancer risk factors</h3><ul>${htmlList(geminiResult?.riskFactors)}</ul><p>${escapeHtml(geminiResult?.riskFactorCorrelation)}</p></section>
                            <section><h3>5. Warning signs</h3><ul>${htmlList(geminiResult?.warningSigns)}</ul></section>
                            <section><h3>6. Recommended examination and next steps</h3><ol>${htmlList(geminiResult?.clinicalActionPlan)}</ol></section>
                            <section><h3>7. Illustrative image-assessment score</h3>
                              <p><strong>${screeningScore?.riskClassification === 'UNAVAILABLE' && screeningScore.totalScore !== null ? 'Partial total' : 'Total'}:</strong> ${screeningScore?.totalScore ?? 'Unavailable'}${screeningScore?.totalScore === null || screeningScore?.totalScore === undefined ? '' : '/10'} — ${escapeHtml(screeningScore?.riskClassification === 'UNAVAILABLE' ? 'Unavailable because one or more parameters could not be assessed' : screeningScore?.riskClassification || 'Unavailable')}</p>
                              <ul>${scoreRows}</ul>
                              <p>${escapeHtml(screeningScore?.explanation || geminiResult?.scoreExplanation)}</p>
                              <p>This illustrative score is not a validated risk prediction or diagnostic test. Missing information is not scored as normal, and a low score cannot rule out cancer.</p>
                            </section>
                            <section><h3>8. Final clinical summary</h3><p>${escapeHtml(geminiResult?.summaryNarrative)}</p></section>
                            <p><strong>Important:</strong> AI-assisted image screening only—not a diagnosis. A photograph cannot confirm or rule out cancer. A clinician must examine the patient and decide whether further tests are needed.</p>
                            <p><em>AI model: ${escapeHtml(geminiResult?.modelUsed || 'Not reported')}</em></p>
                          </body>
                        </html>
                      `);
                      printWindow.document.close();
                      printWindow.print();
                    }}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '8px',
                      border: '1px solid #0284c7',
                      background: '#f0f9ff',
                      color: '#0284c7',
                      fontWeight: 700,
                      fontSize: '11.5px',
                      cursor: 'pointer',
                    }}
                  >
                    🖨️ {language === 'te' ? 'క్లినికల్ నివేదికను ప్రింట్ చేయండి' : 'Print Clinical Summary'}
                  </button>

                  {/* Accessibility Voice Guidance (Telugu / English Audio) */}
                  <button
                    type="button"
                    onClick={() => {
                      const advice = `${geminiResult?.summaryNarrative || ''} ${geminiResult?.urgencyLabel || ''} ${(geminiResult?.clinicalActionPlan || []).join('. ')}. This is an AI-assisted image screening, not a diagnosis.`;
                      speakText(advice);
                    }}
                    style={{
                      padding: '7px 13px',
                      borderRadius: '8px',
                      border: '1px solid #16a34a',
                      background: '#f0fdf4',
                      color: '#15803d',
                      fontWeight: 800,
                      fontSize: '11.5px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                    title="Audio Guidance (రోగికి ఆడియో సూచన)"
                  >
                    <span>🔊</span>
                    <span>{language === 'te' ? 'సలహాను వినండి (ఆడియో)' : 'Listen to Advice (Audio)'}</span>
                  </button>

                  {(!isSampleImage && patientId.trim()) ? (
                    <>
                      <button
                    type="button"
                    onClick={() => handleFinish('routine')}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: 'white',
                      fontWeight: 600,
                      fontSize: '11.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {language === 'te' ? 'సాధారణ తనిఖీని నమోదు చేయండి' : 'Log Routine Follow-up'}
                      </button>

                      <button
                    type="button"
                    onClick={() => handleFinish('refer')}
                    style={{
                      padding: '7px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'linear-gradient(100deg, #ea580c 0%, #c2410c 100%)',
                      color: 'white',
                      fontWeight: 700,
                      fontSize: '11.5px',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(234, 88, 12, 0.3)',
                    }}
                      >
                        {language === 'te' ? 'వైద్యుని సమీక్షకు పంపండి →' : 'Refer for clinician review →'}
                      </button>
                    </>
                  ) : (
                    <span style={{ fontSize: '10.5px', color: '#92400e', maxWidth: '240px' }}>
                      {isSampleImage ? 'Demo reports cannot be saved or referred.' : 'Enter a patient identifier before saving or referring.'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
