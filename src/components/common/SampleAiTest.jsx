import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FlaskConical, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { analyzeSample } from '../../services/sampleAi';
import './sampleAiTest.css';

// Raw output of ml/research_worker.py evaluate() for the three public originals.
// Do not interpolate, interpret as risk, or display for modified images.
const recorded = {
  buccal: [0.33785, 0.00537, 0.37870, 0.38058],
  tongue: [0.39298, -0.02753, 0.37352, 0.39039],
  normal: [0.39012, -0.02967, 0.37390, 0.38471],
};

export default function SampleAiTest({ designation }) {
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  if (!['anm', 'phc_officer', 'specialist'].includes(designation)) return null;
  const te = language === 'te';
  return <>
    <button type="button" className="sample-ai-launch" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <FlaskConical aria-hidden="true" size={16} />
      {te ? 'నమూనాలతో ఏఐ పరీక్ష' : 'Test AI on samples'}
    </button>
    {open && createPortal(<SampleDialog te={te} close={() => setOpen(false)} />, document.body)}
  </>;
}

function SampleDialog({te, close}) {
  const title = useId();
  const dialog = useRef(null);
  const version = useRef(0);
  const [photo, setPhoto] = useState('buccal');
  const [condition, setCondition] = useState('original');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const views = te
    ? {buccal: 'చెంప లోపలి భాగం', tongue: 'నాలుక', normal: 'నోటి లోపలి పొర'}
    : {buccal: 'Inner cheek', tongue: 'Tongue', normal: 'Mouth lining'};
  const conditions = te
    ? {original: 'అసలు ఫోటో', dim: 'తక్కువ వెలుతురు', bright: 'ఎక్కువ వెలుతురు', blur: 'మసక'}
    : {original: 'Original', dim: 'Low light', bright: 'Overexposed', blur: 'Blurred'};
  const filters = {original: 'none', dim: 'brightness(0.3)', bright: 'brightness(2.2)', blur: 'blur(9px)'};

  useEffect(() => {
    const el = dialog.current;
    if (el.showModal) el.showModal();
    else el.open = true;
    return () => {
      version.current++;
      el.close?.();
    };
  }, []);

  function reset() {
    version.current++;
    setResult(null);
    setBusy(false);
    setFailed(false);
  }
  async function run() {
    reset();
    const request = version.current;
    setBusy(true);
    try {
      const next = await analyzeSample(photo, condition);
      if (request === version.current) setResult(next);
    } catch {
      if (request === version.current) setFailed(true);
    } finally {
      if (request === version.current) setBusy(false);
    }
  }
  return <dialog ref={dialog} className="sample-ai-test" aria-labelledby={title}
    onCancel={close} onClick={event => event.stopPropagation()}>
    <div className="sample-ai-title">
      <h2 id={title}>{te ? 'నమూనా ఏఐ పరీక్ష' : 'Sample AI test'}</h2>
      <button type="button" aria-label={te ? 'పరీక్ష మూసివేయండి' : 'Close sample test'} onClick={close}>
        <X size={20} aria-hidden="true" />
      </button>
    </div>
    <p>{te
      ? 'నమూనా ఫోటోలతో వెలుతురు, స్పష్టతను ఈ పరికరంలో పరీక్షించండి. రోగి వివరాలు ఉపయోగించబడవు. ఫలితాలు సేవ్ కావు.'
      : 'Test lighting and focus on this device using built-in photos. No patient data is used and no results are saved.'}</p>
    <div className="sample-ai-fields">
      <label>{te ? 'నమూనా ఫోటో' : 'Sample photo'}
        <select value={photo} onChange={event => { reset(); setPhoto(event.target.value); }}>
          {Object.entries(views).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </label>
      <label>{te ? 'ఫోటో స్థితి' : 'Photo condition'}
        <select value={condition} onChange={event => { reset(); setCondition(event.target.value); }}>
          {Object.entries(conditions).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </label>
    </div>
    <div className="sample-ai-preview">
      <img src={`/samples/sample_${photo}.jpg`} alt={views[photo]} style={{filter:filters[condition]}} />
      <span>{te ? 'నమూనా మాత్రమే' : 'Practice photo'}</span>
    </div>
    <button type="button" className="sample-ai-run" disabled={busy} onClick={run}>
      {busy ? (te ? 'పరీక్ష జరుగుతోంది…' : 'Checking sample…') : (te ? 'నమూనాను విశ్లేషించండి' : 'Run sample analysis')}
    </button>
    {failed && <p role="alert">{te ? 'నమూనా లోడ్ కాలేదు. మళ్లీ ప్రయత్నించండి.' : 'Couldn’t load the practice photos. Please retry.'}</p>}
    {result && <div className="sample-ai-result" role="status">
      <div>{te ? 'పరికరంలో ఫోటో నాణ్యత పరీక్ష' : 'On-device quality prediction'} · {result.width} × {result.height} px</div>
      <strong>{result.prediction === 'original'
        ? (te ? 'అసలు ఫోటోకు దగ్గరగా ఉంది' : 'Closest to the original')
        : conditions[result.prediction]}</strong>
      <p>{te ? 'ఈ పరీక్ష ఫోటో నాణ్యతను మాత్రమే అంచనా వేస్తుంది. వైద్య నిర్ణయాలకు వాడకండి.'
        : 'The classifier compares lighting and detail with the other two samples. It cannot detect disease.'}</p>
      {condition === 'original' && <details>
        <summary>{te ? 'గతంలో నమోదైన పరిశోధన మోడల్ ఫలితాలు' : 'Recorded oral research model output'}</summary>
        <p>{te ? 'అసలు నమూనాపై గతంలో చేసిన పరీక్ష. ఇవి మోడల్ స్కోర్లు మాత్రమే. వైద్య అవసరాలకు ఉపయోగించకండి.'
          : 'Earlier ONNX run on this original sample. These raw scores are unvalidated and have no clinical interpretation.'}</p>
        <code>baseline-cd44f0fd46932411</code>
        <dl>{['NORMAL', 'BENIGN', 'OPMD_HIGH_RISK', 'SUSPICIOUS_MALIGNANCY'].map((name, i) =>
          <div key={name}><dt>{name}</dt><dd>{recorded[photo][i].toFixed(5)}</dd></div>
        )}</dl>
      </details>}
    </div>}
  </dialog>;
}
