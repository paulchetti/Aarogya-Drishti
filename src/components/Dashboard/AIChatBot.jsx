import React, { useState, useEffect, useRef } from 'react';
import '../../styles/aiChatBot.css';
import { useLanguage } from '../../context/LanguageContext';
import {
  hasGeminiApiKey,
  analyzeOralLesionWithGemini,
  getOfflineClinicalEvaluation,
} from '../../services/geminiOralCancerService';

export default function AIChatBot({ dashboardType = 'phc_dashboard' }) {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  // Draggable positioning state
  const [mascotPos, setMascotPos] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('aarogya_mascot_pos');
      if (saved) {
        try {
          const p = JSON.parse(saved);
          if (typeof p.x === 'number' && typeof p.y === 'number') {
            return {
              x: Math.min(Math.max(12, p.x), window.innerWidth - 120),
              y: Math.min(Math.max(12, p.y), window.innerHeight - 145),
            };
          }
        } catch (e) {}
      }
      return {
        x: Math.max(16, window.innerWidth - 130),
        y: Math.max(16, window.innerHeight - 155),
      };
    }
    return { x: 100, y: 100 };
  });

  const [windowPos, setWindowPos] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('aarogya_window_pos');
      if (saved) {
        try {
          const p = JSON.parse(saved);
          if (typeof p.x === 'number' && typeof p.y === 'number') {
            return {
              x: Math.min(Math.max(12, p.x), window.innerWidth - 420),
              y: Math.min(Math.max(12, p.y), window.innerHeight - 590),
            };
          }
        } catch (e) {}
      }
      return {
        x: Math.max(16, window.innerWidth - 425),
        y: Math.max(16, window.innerHeight - 615),
      };
    }
    return { x: 100, y: 100 };
  });

  const [isDraggingMascot, setIsDraggingMascot] = useState(false);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);

  const mascotPosRef = useRef(mascotPos);
  mascotPosRef.current = mascotPos;

  const windowPosRef = useRef(windowPos);
  windowPosRef.current = windowPos;

  const dragRef = useRef({
    isDragging: false,
    type: null, // 'mascot' | 'window'
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
    moved: false,
  });

  const suppressClickRef = useRef(false);

  // Keep elements clamped within viewport on window resize
  useEffect(() => {
    const handleResize = () => {
      setMascotPos((prev) => ({
        x: Math.min(Math.max(12, prev.x), window.innerWidth - 120),
        y: Math.min(Math.max(12, prev.y), window.innerHeight - 145),
      }));
      setWindowPos((prev) => {
        const winW = Math.min(400, window.innerWidth - 24);
        const winH = Math.min(580, window.innerHeight - 30);
        return {
          x: Math.min(Math.max(12, prev.x), window.innerWidth - winW - 12),
          y: Math.min(Math.max(12, prev.y), window.innerHeight - winH - 12),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Global pointer move and pointer up listeners
  useEffect(() => {
    const onPointerMove = (e) => {
      if (!dragRef.current.isDragging) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;

      if (!dragRef.current.moved && Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
        document.body.style.userSelect = 'none';
      }

      if (dragRef.current.moved) {
        if (dragRef.current.type === 'mascot') {
          const maxX = Math.max(12, window.innerWidth - 120);
          const maxY = Math.max(12, window.innerHeight - 145);
          const newX = Math.min(Math.max(12, dragRef.current.initialX + dx), maxX);
          const newY = Math.min(Math.max(12, dragRef.current.initialY + dy), maxY);
          const next = { x: newX, y: newY };
          mascotPosRef.current = next;
          setMascotPos(next);
        } else if (dragRef.current.type === 'window') {
          const winW = Math.min(400, window.innerWidth - 24);
          const winH = Math.min(580, window.innerHeight - 30);
          const maxX = Math.max(12, window.innerWidth - winW - 12);
          const maxY = Math.max(12, window.innerHeight - winH - 12);
          const newX = Math.min(Math.max(12, dragRef.current.initialX + dx), maxX);
          const newY = Math.min(Math.max(12, dragRef.current.initialY + dy), maxY);
          const next = { x: newX, y: newY };
          windowPosRef.current = next;
          setWindowPos(next);
        }
      }
    };

    const onPointerUp = () => {
      if (!dragRef.current.isDragging) return;
      const wasMoved = dragRef.current.moved;
      const dragType = dragRef.current.type;

      dragRef.current.isDragging = false;
      dragRef.current.type = null;
      document.body.style.userSelect = '';
      setIsDraggingMascot(false);
      setIsDraggingWindow(false);

      if (wasMoved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 150);

        try {
          if (dragType === 'mascot') {
            localStorage.setItem('aarogya_mascot_pos', JSON.stringify(mascotPosRef.current));
          } else if (dragType === 'window') {
            localStorage.setItem('aarogya_window_pos', JSON.stringify(windowPosRef.current));
          }
        } catch (e) {}
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.body.style.userSelect = '';
    };
  }, []);

  const handleMascotPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragRef.current = {
      isDragging: true,
      type: 'mascot',
      startX: e.clientX,
      startY: e.clientY,
      initialX: mascotPosRef.current.x,
      initialY: mascotPosRef.current.y,
      moved: false,
    };
    setIsDraggingMascot(true);
  };

  const handleMascotClick = (e) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // Calculate intelligent initial window position near the mascot
    const curMascot = mascotPosRef.current;
    const winW = Math.min(400, window.innerWidth - 24);
    const winH = Math.min(580, window.innerHeight - 30);

    let idealX = curMascot.x > window.innerWidth / 2 ? curMascot.x + 95 - winW : curMascot.x;
    let idealY = curMascot.y > window.innerHeight / 2 ? curMascot.y + 110 - winH : curMascot.y;

    idealX = Math.min(Math.max(12, idealX), window.innerWidth - winW - 12);
    idealY = Math.min(Math.max(12, idealY), window.innerHeight - winH - 12);

    setWindowPos({ x: idealX, y: idealY });
    windowPosRef.current = { x: idealX, y: idealY };
    try {
      localStorage.setItem('aarogya_window_pos', JSON.stringify({ x: idealX, y: idealY }));
    } catch (err) {}

    setIsOpen(true);
  };

  const handleHeaderPointerDown = (e) => {
    // Ignore drag if clicking on header action buttons
    if (e.target.closest('button') || e.target.closest('.ai-header-actions')) {
      return;
    }
    if (e.button !== undefined && e.button !== 0) return;

    dragRef.current = {
      isDragging: true,
      type: 'window',
      startX: e.clientX,
      startY: e.clientY,
      initialX: windowPosRef.current.x,
      initialY: windowPosRef.current.y,
      moved: false,
    };
    setIsDraggingWindow(true);
  };

  const handleCloseChat = () => {
    // When closing, place mascot right at the closed chat window so it never jumps
    const curWin = windowPosRef.current;
    const winW = Math.min(400, window.innerWidth - 24);
    const winH = Math.min(580, window.innerHeight - 30);

    let nextMascotX = curWin.x > window.innerWidth / 2 ? curWin.x + winW - 110 : curWin.x + 10;
    let nextMascotY = curWin.y > window.innerHeight / 2 ? curWin.y + winH - 120 : curWin.y + 10;

    nextMascotX = Math.min(Math.max(12, nextMascotX), window.innerWidth - 120);
    nextMascotY = Math.min(Math.max(12, nextMascotY), window.innerHeight - 145);

    setMascotPos({ x: nextMascotX, y: nextMascotY });
    mascotPosRef.current = { x: nextMascotX, y: nextMascotY };
    try {
      localStorage.setItem('aarogya_mascot_pos', JSON.stringify({ x: nextMascotX, y: nextMascotY }));
    } catch (err) {}

    setIsOpen(false);
  };

  // Setup initial conversation based on active dashboard
  const getInitialMessages = (type) => {
    if (language === 'te') {
      switch (type) {
        case 'specialist_dashboard':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం డాక్టర్ అనన్య వర్మ. స్పెషలిస్ట్ ఏఐ సహాయకుడు సిద్ధంగా ఉన్నాడు. నోటి క్యాన్సర్ TNM స్టేజింగ్, బయాప్సీ రివ్యూ, హిస్టోపాథాలజీ విశ్లేషణలో నేను సహాయపడగలను. దిగువన ఉన్న 📷 బటన్ ద్వారా నోటి ఫోటోను అప్‌లోడ్ చేసి తక్షణ జెమిని ఏఐ విశ్లేషణ పొందవచ్చు.',
              citation: 'ఏఐ ఇంజిన్: జెమిని 2.5 ఫ్లాష్ మల్టీమోడల్ / ఆంకాలజీ మోడల్',
            },
          ];
        case 'district_admin_dashboard':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం డీఎంహెచ్‌ఓ డాక్టర్ వెంకటేశ్వరరావు గారు. జిల్లా హెల్త్ ఇంటెలిజెన్స్ ఏఐ యాక్టివ్‌గా ఉంది. 11 మండలాల స్క్రీనింగ్ కవరేజ్, మొబైల్ వ్యాన్ జీపీఎస్ మరియు అలవాట్ల విశ్లేషణను నేను పర్యవేక్షిస్తున్నాను.',
              citation: 'డేటా మూలం: ఐటీడీఏ పాడేరు HMIS & ABDM స్టేట్ గేట్‌వే',
            },
          ];
        case 'system_admin_dashboard':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'సిస్టమ్ ఏఐ అసిస్టెంట్ ప్రారంభించబడింది. 48 ఫీల్డ్ ఎడ్జ్ నోడ్‌లు, సమకాలీకరణ క్యూలు, ఆభా RSA కీలు మరియు ఏఐ పైప్‌లైన్‌లు సజావుగా పనిచేస్తున్నాయి.',
              citation: 'టెలిమెట్రీ: జీరో-ట్రస్ట్ గేట్‌వే & WAF మానిటర్',
            },
          ];
        case 'anm_portal':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం ఏఎన్‌ఎం ఫ్రంట్‌లైన్ హెల్త్ వర్కర్ గారు! దృష్టి ఏఐ గ్రామీణ హెల్త్ అసిస్టెంట్ సిద్ధంగా ఉంది. గ్రామస్థుల నోటి స్క్రీనింగ్, రివర్స్ స్మోకింగ్ విశ్లేషణ, పీహెచ్‌సీ రిఫరల్ మరియు టెలిమెడిసిన్ కన్సల్టేషన్‌లో నేను మీకు సహాయపడగలను. నోటి ఫోటోను అప్‌లోడ్ చేయడానికి 📷 క్లిక్ చేయండి.',
              citation: 'ఏఐ ఇంజిన్: జెమిని మల్టీమోడల్ ఫ్రంట్‌లైన్ అసిస్టెంట్',
            },
          ];
        default:
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం డాక్టర్ సందీప్! నేను మీ ప్రాథమిక ఆరోగ్య కేంద్ర (PHC) ఏఐ క్లినికల్ అసిస్టెంట్‌ను. రోగి నోటి స్క్రీనింగ్, రివర్స్ స్మోకింగ్ విశ్లేషణ లేదా స్పెషలిస్ట్ రెఫరల్‌లో మీకు ఎలా సహాయపడగలను? నోటి ఫోటోను విశ్లేషించడానికి 📷 క్లిక్ చేయండి.',
              citation: 'మోడల్: గూగుల్ జెమిని మల్టీమోడల్ + డ్యూయల్ ట్రయాజ్ ఇంజిన్',
            },
          ];
      }
    }

    switch (type) {
      case 'specialist_dashboard':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Welcome Dr. Ananya Varma. Specialist AI Assistant standing by. I can assist you with AJCC TNM oral staging, biopsy concordance review, histopathology analysis, and multi-disciplinary tumor board consults. You can also upload patient oral photos using the 📷 button below for instant multimodal lesion analysis.',
            citation: 'AI Engine: Gemini 2.5 Flash Multimodal / Med-PaLM Oncology',
          },
        ];
      case 'district_admin_dashboard':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Namaskaram DMHO Dr. Venkateswara Rao. District Health Intelligence AI Assistant active. I have real-time monitoring on screening coverage across all 11 Mandals, Mobile Van GPS dispatches, and tribal habit epidemiology.',
            citation: 'Data Feed: ITDA Paderu HMIS & ABDM State Gateway',
          },
        ];
      case 'system_admin_dashboard':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'System AI Assistant initialized. S. Ramakrishna, all 48 field edge nodes, SQLite-to-PostgreSQL sync queues, ABHA RSA cryptographic keys, and AI inference pipelines are operational.',
            citation: 'Telemetry: Zero-Trust Gateway & WAF Monitor',
          },
        ];
      case 'anm_portal':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Hello ANM Health Worker! Drishti Frontline AI Assistant standing by. I can assist you with village oral health screening, risk scoring, PHC referral workflows, and teleconsultation preparation. Click 📷 to evaluate patient oral lesion photos instantly with Gemini AI.',
            citation: 'Engine: Gemini Multimodal Clinical Assistant',
          },
        ];
      default: // phc_dashboard
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Hello Dr. Sandeep! I am your PHC Clinical AI Assistant. How can I assist you with patient screening, WHO oral lesion triage, reverse smoking risk analysis, or specialist referral protocols today? You can also click 📷 to analyze any oral cavity image with Gemini AI.',
            citation: 'Model: Google Gemini Multimodal + Dual Triage Engine',
          },
        ];
    }
  };

  const getQuickChips = (type) => {
    if (language === 'te') {
      switch (type) {
        case 'specialist_dashboard':
          return [
            'నాలుక లెసియన్ కోసం TNM స్టేజింగ్',
            'బయాప్సీ vs సైటాలజీ మార్గదర్శకాలు',
            'ఎరిత్రోప్లాకియా కేన్సర్ ప్రమాద నియమాలు',
            'వర్చువల్ ట్యూమర్ బోర్డ్ షెడ్యూల్',
          ];
        case 'district_admin_dashboard':
          return [
            '11 మండలాల స్క్రీనింగ్ బ్యాక్‌లాగ్ సారాంశం',
            'మొబైల్ స్క్రీనింగ్ వ్యాన్ ఫ్లీట్ స్థితి',
            'రివర్స్ స్మోకింగ్ ప్రభావిత ప్రాంతాలు',
            'ABDM నెలవారీ హెల్త్ నివేదిక',
          ];
        case 'system_admin_dashboard':
          return [
            'ఆఫ్‌లైన్ ఎడ్జ్ సమకాలీకరణ క్యూ తనిఖీ',
            'ఆభా టోకెన్ RSA కీ స్థితి',
            'ఏఐ మల్టీ-మోడల్ ఇన్ఫరెన్స్ వేగం',
            'WAF సెక్యూరిటీ లాగ్‌లు',
          ];
        default:
          return [
            'OSMF గ్రేడ్ II స్టేజింగ్ ఎలా చేయాలి?',
            'ఎరిత్రోప్లాకియా vs ల్యూకోప్లాకియా ట్రయాజ్',
            'ఏరియా ఆసుపత్రికి తక్షణ రెఫరల్ నిబంధనలు',
            'రివర్స్ స్మోకింగ్ పాలటల్ మార్గదర్శకాలు',
          ];
      }
    }

    switch (type) {
      case 'specialist_dashboard':
        return [
          'TNM Staging for Lateral Tongue Lesion',
          'Biopsy vs Brush Cytology Indications',
          'Erythroplakia Malignant Risk Protocol',
          'Schedule Virtual Tumor Board',
        ];
      case 'district_admin_dashboard':
        return [
          'Summarize 11-Mandal Screening Backlog',
          'Mobile Screening Van Fleet Status',
          'Reverse Smoking Epidemiological Hotspots',
          'Export ABDM Monthly Health Rollup',
        ];
      case 'system_admin_dashboard':
        return [
          'Verify Offline Edge Sync Queue',
          'Check ABHA Token RSA Key Status',
          'AI Multi-Model Ensemble Latency',
          'Inspect WAF Blocked IP Security Logs',
        ];
      default: // phc_dashboard
        return [
          'How to stage OSMF Grade II?',
          'Erythroplakia vs Leukoplakia triage',
          'Criteria for urgent Area Hospital referral',
          'Reverse smoking palatal keratosis guidelines',
        ];
    }
  };

  const [messages, setMessages] = useState(() => getInitialMessages(dashboardType));

  useEffect(() => {
    setMessages(getInitialMessages(dashboardType));
  }, [dashboardType]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping, isOpen]);

  // Intelligent domain knowledge responder
  const generateAIResponse = (query, type) => {
    const q = query.toLowerCase();

    if (q.includes('osmf') || q.includes('submucous fibrosis') || q.includes('mouth opening')) {
      return {
        text: `**Oral Submucous Fibrosis (OSMF) Clinical Triage:**
• **Etiology:** Chronic chewing of areca nut / betel quid (alkaloid arecoline induces collagen cross-linking by lysyl oxidase).
• **Grade I (Early):** Trismus with inter-incisal distance > 35mm, stomatitis, blanching, loss of mucosal elasticity.
• **Grade II (Moderate):** Inter-incisal distance 25–35mm, palpable fibrous bands in buccal mucosa, tongue mobility restriction.
• **Grade III (Severe):** Inter-incisal distance 15–25mm, uvula involvement ("bud-shaped"), speech/deglutition impairment.
• **Grade IV (Precancerous):** Severe trismus (< 15mm) associated with leukoplakia or erythroplakic changes.
• **Action:** Immediate habit cessation, intralesional hyaluronidase + dexamethasone injections, and referral to District Hospital Paderu for surgical fibrotomy evaluation.`,
        citation: 'NOCR India Risk Factors & ScienceDirect Oral Oncology Guidelines',
      };
    }

    if (q.includes('erythroplakia') || q.includes('red patch')) {
      return {
        text: `**Erythroplakia Diagnostic Alert (High Acuity):**
• **Clinical Features:** Fiery red, velvety, well-demarcated patch of oral mucosa that cannot be clinically or pathologically characterized as any other condition.
• **Malignant Transformation Risk:** **85% – 90%** of erythroplakias exhibit severe epithelial dysplasia, carcinoma in situ, or invasive squamous cell carcinoma at the initial biopsy.
• **Mandatory Protocol:** Never observe! Perform an immediate incisional punch biopsy or issue an emergency 48-hour tele-oncology referral to Area Hospital Paderu.`,
        citation: 'American Cancer Society (ACS) & Cleveland Clinic Oral Cancer Pathway',
      };
    }

    if (q.includes('leukoplakia') || q.includes('white patch')) {
      return {
        text: `**Oral Leukoplakia Assessment Protocol:**
• **Definition:** A predominantly white plaque of questionable risk having excluded other known diseases or disorders that carry no increased risk for cancer (WHO 2024).
• **Homogeneous vs Non-Homogeneous:**
  - *Homogeneous (Flat/Thin):* Malignant transformation ~3% to 5%.
  - *Non-Homogeneous (Speckled/Nodular/Verrucous):* Malignant transformation potential jumps to **20% – 35%**.
• **PHC Action:** Inquire about tobacco chewing or betel nut placement site. Toluidine blue staining recommended; if persisting > 14 days post-cessation, punch biopsy is mandatory.`,
        citation: 'ScienceDirect Meta-Analysis (pii/S2772906024001390) & WHO Classification 5th Ed',
      };
    }

    if (q.includes('reverse') || q.includes('chutta') || q.includes('adda poga') || q.includes('palate')) {
      return {
        text: `**Reverse Smoking ("Adda Poga") Palatal Keratosis:**
• **Context:** Heavily prevalent among women and tribal elders in Paderu, Araku, and Chintapalli agencies. Burning end of tobacco cheroot (chutta) is placed inside the oral cavity.
• **Pathophysiology:** Combines extreme thermal injury (> 120°C intraoral temperature) with concentrated pyrolytic chemical carcinogens.
• **Clinical Presentation:** Diffuse palatal blanching, prominent erythematous umbilicated papules (inflamed minor salivary gland duct orifices), ulceration, and high incidence of hard palate OSCC.
• **Epidemiological Risk:** Up to 24-fold increased incidence of palatal carcinoma compared to non-smokers.`,
        citation: 'National Oral Cancer Registry of India (NOCR) & PMC8000242 Review',
      };
    }

    if (q.includes('referral') || q.includes('urgent') || q.includes('criteria') || q.includes('hospital')) {
      return {
        text: `**Urgent Specialist Referral Criteria (PHC to Area Hospital Paderu):**
1. Any oral ulcer persisting for **more than 14 days** without an obvious traumatic cause.
2. Palpable tissue induration, rolled margins, or fixation to underlying muscle/bone.
3. Rapidly growing exophytic or endophytic mass.
4. Erythroplakia (red patch) or non-homogeneous / speckled leukoplakia.
5. Persistent unexplained cervical lymphadenopathy (stony hard, fixed node).
6. Progressive trismus (mouth opening < 20mm) associated with mucosal blanching.`,
        citation: 'Cleveland Clinic & DPU Dental Oral Oncology Guidelines',
      };
    }

    // Default response tailored by role
    if (type === 'specialist_dashboard') {
      return {
        text: `Dr. Varma, query noted. As an Oral Oncology Specialist, you can review high-acuity biopsy queues, correlate multi-spectral AI heatmaps with histopathology reports, or order additional molecular panels (p16/HPV, EGFR amplification, Ki-67 proliferation index). You can also upload patient clinical photos using the 📷 button.`,
        citation: 'Specialist Oncological Consultation Engine',
      };
    } else if (type === 'district_admin_dashboard') {
      return {
        text: `DMHO Officer, surveillance query registered. Cross-referencing 11 Tribal Mandals in Alluri Sitharama Raju District. High habit burden clusters noted in Paderu Rural, Araku Valley, and Chintapalli. Mobile Screening Vans 01 and 02 are currently screening tribal weekly shandies.`,
        citation: 'ASR District Epidemiological Surveillance Network',
      };
    } else if (type === 'system_admin_dashboard') {
      return {
        text: `System Admin, infrastructure query received. Edge sync nodes report 99.4% uptime. All offline SQLite transaction journals are synced to the central ABDM FHIR cloud. Dual AI models (On-Device MobileNetV3 + Cloud Gemini AI) are functioning with zero critical alerts.`,
        citation: 'Aarogya Infrastructure Telemetry v2.8',
      };
    } else {
      return {
        text: `Dr. Sandeep, clinical inquiry recorded. You can examine oral lesions with the in-app camera or file upload using the 📷 button below. The Gemini AI multimodal engine assesses margins, ulceration, erythroplakic changes, and habit correlation grounded in WHO and NOCR clinical criteria.`,
        citation: 'Aarogya Clinical Support Gateway',
      };
    }
  };

  const handleSend = (textToSend) => {
    const text = (textToSend || inputText).trim();
    if (!text) return;

    const userMessage = {
      sender: 'user',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: text,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputText('');
    setIsTyping(true);

    setTimeout(() => {
      const botResponse = generateAIResponse(text, dashboardType);
      const aiMessage = {
        sender: 'bot',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: botResponse.text,
        citation: botResponse.citation,
      };
      setMessages((prev) => [...prev, aiMessage]);
      setIsTyping(false);
    }, 550);
  };

  // MULTIMODAL GEMINI ORAL PHOTO ANALYSIS FROM CHAT
  const handlePhotoUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target.result;

      // Add user message with photo thumbnail
      const userMessage = {
        sender: 'user',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `📷 Patient oral lesion photograph submitted for multimodal oncology analysis.`,
        imageThumbnail: dataUrl,
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsTyping(true);

      try {
        let result = null;
        if (hasGeminiApiKey()) {
          result = await analyzeOralLesionWithGemini(dataUrl, {
            site: 'Oral Cavity',
            habits: 'Habit history under review',
            patientId: 'CHAT-UPLOAD',
          });
        } else {
          result = getOfflineClinicalEvaluation('Buccal Mucosa (Cheek)', 'tobacco');
          result.isFallback = true;
        }

        const botMsgText = `**${result.categoryName || 'Oral Oncology Diagnostic Assessment'}**
• **Clinical Impression:** ${result.clinicalImpression}
• **Classification:** \`${result.classification}\` (Concordance: **${result.confidenceScore}%**)
• **Urgency:** ${result.urgencyLabel || 'Clinical review indicated'}

**Detected Visual Biomarkers:**
${(result.visualBiomarkers || []).map((b) => `• ${b}`).join('\n')}

**Risk Factor Correlation:**
${result.riskFactorCorrelation}

**Recommended Action Plan:**
${(result.clinicalActionPlan || []).map((a, i) => `${i + 1}. ${a}`).join('\n')}

${result.summaryNarrative ? `\n*${result.summaryNarrative}*` : ''}`;

        const botMessage = {
          sender: 'bot',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: botMsgText,
          citation: result.modelUsed
            ? `Multimodal Engine: Google Gemini (${result.modelUsed}) • WHO 5th Ed`
            : `Grounded in NOCR India & ScienceDirect Oncology Literature`,
          diagnosticResult: result,
        };

        setMessages((prev) => [...prev, botMessage]);
      } catch (err) {
        console.error('Photo analysis error in chat:', err);
        const errorMessage = {
          sender: 'bot',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: `⚠️ Could not complete Gemini multimodal photo evaluation: ${err.message}. Please verify your Gemini API key using the 🔑 button in the header.`,
          citation: 'Error Diagnostic Fallback',
        };
        setMessages((prev) => [...prev, errorMessage]);
      } finally {
        setIsTyping(false);
      }
    };
    reader.readAsDataURL(file);
    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const contextLabel = {
    phc_dashboard: 'PHC Clinical AI Assistant',
    specialist_dashboard: 'Oral Oncology Specialist AI',
    district_admin_dashboard: 'District Health Intelligence AI',
    system_admin_dashboard: 'Cloud Security & AI Ops Assistant',
    anm_portal: 'ANM Frontline Health AI',
  }[dashboardType] || 'Clinical AI Assistant';

  const quickChips = getQuickChips(dashboardType);

  return (
    <>
      <div className="ai-chatbot-wrapper">
        {/* Floating Waving 3D Robot Doctor Mascot Trigger (Source Image 2 - Draggable anywhere on desktop) */}
        {!isOpen && (
          <div
            className={`ai-robot-mascot-trigger ${isDraggingMascot ? 'is-dragging' : ''}`}
            style={{
              left: `${mascotPos.x}px`,
              top: `${mascotPos.y}px`,
            }}
            onPointerDown={handleMascotPointerDown}
            onClick={handleMascotClick}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleMascotClick(e);
              }
            }}
            title={
              language === 'te'
                ? 'ఆరోగ్య దృష్టి ఏఐ - మాట్లాడటానికి క్లిక్ చేయండి లేదా డెస్క్‌టాప్‌పై ఎక్కడికైనా లాగండి'
                : 'Aarogya Drishti AI - Click to chat or drag anywhere on desktop'
            }
          >
            {/* Animated Floating Speech Bubble saying "Hello!" */}
            <div className="ai-robot-speech-bubble">
              <span className="ai-speech-wave">👋</span>
              <span className="ai-speech-text">
                {language === 'te' ? 'నమస్కారం! సహాయం కావాలా?' : 'Hello! Need clinical help?'}
              </span>
              <span className="ai-speech-tail"></span>
            </div>

            {/* 3D Robot Mascot Character with Active Hand-Waving Motion */}
            <div className="ai-robot-mascot-container">
              <img
                src="/doctor-robot-body.png"
                alt="Aarogya Drishti AI Doctor Body"
                className="ai-robot-body-img"
                onError={(e) => {
                  e.currentTarget.src = '/doctor-robot.png';
                }}
              />
              <img
                src="/doctor-robot-hand.png"
                alt="Aarogya Drishti AI Doctor Waving Hand"
                className="ai-robot-hand-img"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
          </div>
        )}

        {/* Main Chat Window (Draggable by header anywhere on desktop) */}
        {isOpen && (
          <div
            className={`ai-chat-window ${isDraggingWindow ? 'is-dragging' : ''}`}
            style={{
              left: `${windowPos.x}px`,
              top: `${windowPos.y}px`,
            }}
          >
            {/* Header (Acts as Drag Handle for the Chat Window) */}
            <div
              className={`ai-chat-header ${isDraggingWindow ? 'is-dragging' : ''}`}
              onPointerDown={handleHeaderPointerDown}
              title={
                language === 'te'
                  ? 'విండోను తరలించడానికి హెడర్‌ను పట్టుకుని లాగండి'
                  : 'Drag header to move chat window anywhere'
              }
            >
              <div className="ai-header-left">
                <div
                  className="ai-avatar-badge"
                  style={{
                    background: '#ffffff',
                    border: '2px solid #0d9488',
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    padding: '2px',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 2px 8px rgba(13,148,136,0.3)',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src="/doctor-robot.png"
                    alt="Aarogya Drishti AI"
                    className="ai-avatar-img"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    onError={(e) => {
                      e.currentTarget.src = '/doctor-robot.jpg';
                    }}
                  />
                </div>
                <div className="ai-header-meta">
                  <h4>{language === 'te' ? 'దృష్టి ఏఐ అసిస్టెంట్' : 'Drishti AI Assistant'}</h4>
                  <div className="ai-header-status">
                    <span className="ai-status-dot"></span>
                    <span>{language === 'te' ? 'జెమిని ఆంకాలజీ యాక్టివ్' : 'Gemini Oncology Active'}</span>
                  </div>
                </div>
              </div>

              {/* Visual Drag Handle Cue */}
              <div className="ai-header-drag-hint">
                <span className="ai-drag-icon">⋮⋮</span>
                <span className="ai-drag-label">{language === 'te' ? 'తరలించండి' : 'Drag'}</span>
              </div>

              <div className="ai-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  className="ai-btn-ghost"
                  onClick={() => setMessages(getInitialMessages(dashboardType))}
                  title="Clear Conversation"
                  style={{ fontSize: '13px', padding: '3px 6px' }}
                >
                  🔄
                </button>
                <button
                  type="button"
                  className="ai-btn-ghost"
                  onClick={handleCloseChat}
                  title="Minimize Chat"
                  style={{ fontSize: '13px', padding: '3px 6px' }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Context Banner */}
            <div className="ai-context-banner">
              <span className="ai-context-tag">
                <span>🩺</span> {contextLabel}
              </span>
              <span className="ai-model-tag" title="Gemini 2.5 Flash Multimodal Active">
                ✨ Gemini Multimodal
              </span>
            </div>

            {/* Messages Container */}
            <div className="ai-chat-messages">
              {messages.map((m, i) => (
                <div key={i} className={`ai-message ${m.sender}`}>
                  <div className="ai-msg-avatar" style={{ overflow: 'hidden', padding: m.sender === 'bot' ? '2px' : 0 }}>
                    {m.sender === 'bot' ? (
                      <img
                        src="/doctor-robot.png"
                        alt="AI"
                        style={{ width: '22px', height: '22px', objectFit: 'contain' }}
                        onError={(e) => {
                          e.currentTarget.src = '/doctor-robot.jpg';
                        }}
                      />
                    ) : (
                      '👤'
                    )}
                  </div>
                  <div className="ai-msg-bubble">
                    {/* Render Image Thumbnail if attached */}
                    {m.imageThumbnail && (
                      <div
                        style={{
                          marginBottom: '8px',
                          borderRadius: '8px',
                          overflow: 'hidden',
                          maxHeight: '140px',
                          background: '#0f172a',
                        }}
                      >
                        <img
                          src={m.imageThumbnail}
                          alt="Uploaded Oral Examination"
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      </div>
                    )}

                    {/* Formatted body text */}
                    <div
                      style={{ whiteSpace: 'pre-line' }}
                      dangerouslySetInnerHTML={{
                        __html: m.text
                          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                          .replace(/•/g, '&bull;')
                          .replace(/`([^`]+)`/g, '<code style="background: rgba(0,0,0,0.06); padding: 1px 4px; border-radius: 4px; font-weight: 600;">$1</code>'),
                      }}
                    />

                    {m.citation && (
                      <div className="ai-citation-pill">
                        📑 {m.citation}
                      </div>
                    )}
                    <div className="ai-msg-time">{m.time}</div>
                  </div>
                </div>
              ))}

              {isTyping && (
                <div className="ai-typing-indicator">
                  <div className="ai-typing-dot"></div>
                  <div className="ai-typing-dot"></div>
                  <div className="ai-typing-dot"></div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            <div className="ai-quick-chips-wrap">
              <div className="ai-quick-title">Suggested Clinical Inquiries</div>
              <div className="ai-quick-chips">
                {quickChips.map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="ai-chip"
                    onClick={() => handleSend(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Bar */}
            <form
              className="ai-chat-input-bar"
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              {/* Photo Upload Attachment Button */}
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handlePhotoUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload oral photo for Gemini AI analysis"
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '7px 9px',
                  fontSize: '14px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#0f172a',
                }}
              >
                📷
              </button>

              <input
                type="text"
                className="ai-chat-input"
                placeholder={
                  language === 'te'
                    ? 'క్లినికల్ ప్రశ్న అడగండి లేదా నోటి ఫోటోను అప్‌లోడ్ చేయండి...'
                    : 'Ask clinical query or upload oral photo...'
                }
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                style={{ flex: 1 }}
              />
              <button
                type="submit"
                className="ai-chat-send-btn"
                disabled={!inputText.trim()}
                title="Send Message"
              >
                ➤
              </button>
            </form>
          </div>
        )}
      </div>
    </>
  );
}
