import {displayAiLabel} from '../../services/aiDisplay';
import OfflineChatBot from './OfflineChatBot';
import React, { useState, useEffect, useRef } from 'react';
import '../../styles/aiChatBot.css';
import { useLanguage } from '../../context/LanguageContext';
import {
  analyzeOralLesionWithGemini,
  askDrishtiClinicalAssistant,
} from '../../services/geminiOralCancerService';
import {
  fetchAiChatHistory,
} from '../../services/workflowService';

const formatChatMessage = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
  .replace(/•/g, '&bull;')
  .replace(/`([^`]+)`/g, '<code style="background: rgba(0,0,0,0.06); padding: 1px 4px; border-radius: 4px; font-weight: 600;">$1</code>');

export default function AIChatBot(props) {
  const [online,setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return () => {
      window.removeEventListener('online',update);
      window.removeEventListener('offline',update);
    };
  },[]);
  const Chat = online ? GeminiChat : OfflineChatBot;
  return <Chat key={JSON.stringify([props.dashboardType,props.activePatient?.id])} {...props}/>;
}

function GeminiChat({ dashboardType = 'phc_dashboard', activePatient = null }) {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [inputText, setInputText] = useState('');
  const [responseMode, setResponseMode] = useState('unknown');
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const chatInFlightRef = useRef(false);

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
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 640
  );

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
      setIsMobileViewport(window.innerWidth <= 640);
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
              text: 'నమస్కారం డాక్టర్ అనన్య వర్మ. నోటి ఆరోగ్య సమాచారం, స్పెషలిస్ట్ కన్సల్టేషన్ మరియు ఈ పోర్టల్‌లోని పనుల గురించి అడగండి. నేను ప్రత్యక్ష రోగి రికార్డులు చూడలేను; వైద్య నిర్ణయాలను క్లినికల్ బృందం నిర్ధారించాలి.',
            },
          ];
        case 'district_admin_dashboard':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం డీఎంహెచ్‌ఓ డాక్టర్ వెంకటేశ్వరరావు గారు. ఈ పోర్టల్‌లో రిపోర్టులు, ఫీల్డ్ వర్క్‌ఫ్లోలు మరియు నావిగేషన్ గురించి సహాయం చేయగలను. ప్రత్యక్ష డ్యాష్‌బోర్డ్ డేటా లేదా వ్యాన్ స్థితి నాకు అందుబాటులో లేదు.',
            },
          ];
        case 'system_admin_dashboard':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'సిస్టమ్ అడ్మిన్ గారూ, ఖాతాలు, సమకాలీకరణ వర్క్‌ఫ్లోలు మరియు పోర్టల్ ట్రబుల్‌షూటింగ్‌లో సహాయం చేయగలను. మీరు అడగండి—ప్రత్యక్ష సర్వర్ స్థితిని నేను చూడలేను.',
            },
          ];
        case 'anm_portal':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం ఏఎన్‌ఎం గారు! రోగి నమోదు, నోటి స్క్రీనింగ్, ఫాలో-అప్‌లు, పీహెచ్‌సీ రిఫరల్స్ మరియు వీడియో కన్సల్టేషన్ వర్క్‌ఫ్లోలో సహాయం చేయగలను. మీకు కావాల్సిన పని గురించి అడగండి. ప్రత్యక్ష రోగి రికార్డులను నేను చూడలేను.',
            },
          ];
        case 'citizen_portal':
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం! ఆరోగ్య దృష్టి పౌర ఆరోగ్య సహాయకుడికి స్వాగతం. మీ నోటి పరీక్ష ఫలితాలు, అపాయింట్‌మెంట్లు, మందుల వివరాలు మరియు సమీప పీహెచ్‌సీ సమాచారంలో నేను సహాయపడగలను. నోటి ఫోటోను విశ్లేషించడానికి దిగువన ఉన్న 📷 బటన్ క్లిక్ చేయండి.',
              citation: 'ఐటీడీఏ పాడేరు పౌర ఆరోగ్య సహాయకుడు',
            },
          ];
        default:
          return [
            {
              sender: 'bot',
              time: 'ఇప్పుడే',
              text: 'నమస్కారం డాక్టర్ సందీప్! రోగి స్క్రీనింగ్, రిఫరల్ వర్క్‌ఫ్లోలు మరియు పోర్టల్‌లోని పనులపై సహాయం చేయగలను. మీ ప్రశ్న అడగండి. వైద్య నిర్ణయాలు క్లినికల్ బృందం నిర్ధారించాలి.',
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
            text: 'Welcome, Dr. Ananya Varma. Ask about oral-health information, specialist consultation workflows, or navigating this portal. I cannot view live patient records; clinical decisions should be confirmed by your care team.',
          },
        ];
      case 'district_admin_dashboard':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Namaskaram, DMHO Dr. Venkateswara Rao. I can help with reports, field workflows, and portal navigation. I cannot access live dashboard data or mobile-van status.',
          },
        ];
      case 'system_admin_dashboard':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Hello, System Administrator. Ask about account management, sync workflows, or troubleshooting the portal. I cannot see live server status.',
          },
        ];
      case 'anm_portal':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Hello, ANM. I can help with patient enrollment, oral screening, follow-ups, PHC referrals, and video consultation workflows. Ask about the task you want to complete. I cannot access live patient records.',
          },
        ];
      case 'citizen_portal':
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Namaskaram! Welcome to your Aarogya Drishti Citizen Health Companion. I can explain your oral screening report, upcoming teleconsultations, prescriptions, or where to get free checkups in ASR District. Click 📷 below if you would like to screen an oral photo.',
            citation: 'ITDA Paderu Citizen Care Companion',
          },
        ];
      default: // phc_dashboard
        return [
          {
            sender: 'bot',
            time: 'Just now',
            text: 'Hello, Dr. Sandeep. Ask about patient screening, referral workflows, or using the PHC portal. I cannot access live patient records; clinical decisions should be confirmed by your care team.',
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
        case 'citizen_portal':
          return [
            'నోటి పరీక్ష ఎక్కడ చేయించుకోవాలి?',
            'నా అపాయింట్‌మెంట్లు & మందులు చూపించు',
            'తెలుపు లేదా ఎరుపు మచ్చ ఉంటే ఏమి చేయాలి?',
            'డాక్టర్‌తో వీడియో కాల్ ఎలా చేరాలి?',
          ];
        default:
          return [
            'నోటి పరీక్ష ఎక్కడ చేయించుకోవాలి?',
            'నోటి పుండ్లు & OSMF మందులు',
            'రోగిని ఎలా నమోదు చేయాలి?',
            'ఏఐ నోటి స్క్రీనింగ్ ఎలా చేయాలి?',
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
      case 'citizen_portal':
        return [
          'Where can I get an oral cancer checkup?',
          'Explain my prescriptions & self-care steps',
          'When should a mouth ulcer see a doctor?',
          'How to join a doctor video call?',
        ];
      default: // phc_dashboard
        return [
          'Where to check my oral test?',
          'Mouth ulcer & OSMF medications',
          'How to register a patient?',
          'How to do an AI oral screening?',
        ];
    }
  };

  const [messages, setMessages] = useState(() => getInitialMessages(dashboardType));

  useEffect(() => {
    const initial = getInitialMessages(dashboardType);
    fetchAiChatHistory(activePatient?.id || '')
      .then((hist) => {
        if (hist && hist.length > 0) {
          const mapped = hist.map((m) => ({
            sender: m.role === 'user' ? 'user' : 'bot',
            time: new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            text: m.text,
            citation: m.role === 'assistant' ? 'Clinical AI assistant • Saved History' : undefined,
          }));
          setMessages([...initial, ...mapped]);
        } else {
          setMessages(initial);
        }
      })
      .catch((error) => {
        console.error('Unable to load Drishti chat history:', error);
        setMessages(initial);
      });
    setResponseMode('unknown');
  }, [dashboardType, activePatient?.id]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [messages, isTyping, isOpen]);

  const handleSend = async (textToSend) => {
    const text = (textToSend || inputText).trim();
    if (!text || chatInFlightRef.current) return;
    chatInFlightRef.current = true;

    const userMessage = {
      sender: 'user',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: text,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputText('');
    setIsTyping(true);

    try {
      const botResponse = await askDrishtiClinicalAssistant(text, {
        dashboardType,
        language,
        patientContext: activePatient?.id ? {id:activePatient.id} : null,
        chatHistory: messages.filter((message) => message.sender === 'user' || message.sender === 'bot'),
      });
      setResponseMode(botResponse.mode || 'offline');

      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: botResponse.text,
          citation: botResponse.citation,
        },
      ]);
    } catch (err) {
      console.error('Drishti AI chat failed:', err);
      setResponseMode('offline');
      setMessages((prev) => [...prev, {
        sender: 'bot',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: language === 'te'
          ? 'క్షమించండి, ఈ సందేశానికి సమాధానం ఇవ్వలేకపోయాను. దయచేసి మళ్లీ ప్రయత్నించండి.'
          : `I couldn't complete that response (${err.message}). Please try again.`,
        citation: 'AI request failed',
      }]);
    } finally {
      chatInFlightRef.current = false;
      setIsTyping(false);
    }
  };

  // MULTIMODAL GEMINI ORAL PHOTO ANALYSIS FROM CHAT
  const handlePhotoUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (!window.confirm(language==='te' ? 'ఈ ఫోటోను Google AI సేవకు పంపడానికి అనుమతి ఉందా?' : 'Do you have permission to send this photo to Google AI for analysis?')) return;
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
        const result = await analyzeOralLesionWithGemini(dataUrl, {});
        const score = result.screeningScore;

        const botMsgText = `**${result.categoryName || 'Oral Oncology Diagnostic Assessment'}**
• **Clinical Impression:** ${result.clinicalImpression}
• **Visual screening category:** \`${result.classification}\`
• **Image quality:** ${result.imageQuality}
• **Urgency:** ${result.urgencyLabel || 'Clinical review indicated'}

**1. Clinical observation**
${result.clinicalObservation || result.clinicalCaseDescription}

**2. Possible conditions (differentials, not diagnoses)**
${(result.possibleConditions || result.differentialConsiderations || []).map((item) => `• ${item}`).join('\n')}

**3. Clinical significance**
${result.clinicalSignificance || result.anatomicalSignificance}

**4. Oral cancer risk factors**
${(result.riskFactors || []).map((item) => `• ${item}`).join('\n')}
${result.riskFactorCorrelation || ''}

**5. Warning signs**
${(result.warningSigns || []).map((item) => `• ${item}`).join('\n')}

**6. Recommended examination and next steps**
${(result.clinicalActionPlan || []).map((item, index) => `${index + 1}. ${item}`).join('\n')}

**7. Illustrative image-assessment score**
${score?.riskClassification === 'UNAVAILABLE' && score.totalScore !== null ? 'Partial total' : 'Total'}: ${score?.totalScore ?? 'Unavailable'} — ${score?.riskClassification === 'UNAVAILABLE' ? 'Unavailable because one or more parameters could not be assessed' : score?.riskClassification || 'Unavailable'}
${score ? Object.entries(score).filter(([key, value]) => value && typeof value === 'object' && 'score' in value)
    .map(([key, value]) => `• ${key}: ${value.score ?? 'Unavailable'} — ${value.rationale}`).join('\n') : ''}
${score?.explanation || result.scoreExplanation || 'This score is not a validated diagnostic test. A low score does not rule out cancer.'}

**8. Final clinical summary**
${result.summaryNarrative || 'Unavailable.'}

Image-based screening cannot confirm or rule out cancer. A low visual score also does not rule out cancer; professional examination is required.`;

        const botMessage = {
          sender: 'bot',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: botMsgText,
          citation: `AI-assisted image screening only—not a diagnosis • ${result.modelUsed || 'Model not reported'}`,
          diagnosticResult: result,
        };

        setMessages((prev) => [...prev, botMessage]);
      } catch (err) {
        console.error('Photo analysis error in chat:', err);
        const errorMessage = {
          sender: 'bot',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: `⚠️ No image-based report was generated: ${err.message}. Retry after the live analysis service is configured, or arrange a clinician examination.`,
          citation: 'No screening result available',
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
    citizen_portal: 'Citizen Care Companion AI',
  }[dashboardType] || 'Clinical AI Assistant';
  const aiStatus = responseMode === 'gemini'
    ? (language === 'te' ? 'లైవ్ ఏఐ కనెక్ట్ అయింది' : 'Live AI connected')
    : responseMode === 'offline'
      ? (language === 'te' ? 'ఆఫ్‌లైన్ మార్గదర్శకం' : 'Offline guidance · AI unavailable')
      : (language === 'te' ? 'సహాయం చేయడానికి సిద్ధంగా ఉంది' : 'Ready to help');
  const aiModeLabel = responseMode === 'gemini'
    ? 'Online AI connected'
    : responseMode === 'offline'
      ? 'Offline answers'
      : 'Google AI · Omit personal identifiers';

  const quickChips = getQuickChips(dashboardType);

  const formatSafeChatHtml = (rawText) => {
    const escaped = String(rawText || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    return escaped
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/•/g, '&bull;')
      .replace(
        /`([^`]+)`/g,
        '<code style="background: rgba(0,0,0,0.06); padding: 1px 4px; border-radius: 4px; font-weight: 600;">$1</code>'
      );
  };

  return (
    <>
      <div className="ai-chatbot-wrapper">
        {/* Floating Waving 3D Robot Doctor Mascot Trigger (Source Image 2 - Draggable anywhere on desktop) */}
        {!isOpen && (
          <div
            className={`ai-robot-mascot-trigger ${isDraggingMascot ? 'is-dragging' : ''}`}
            style={
              isMobileViewport
                ? undefined
                : {
                    left: `${mascotPos.x}px`,
                    top: `${mascotPos.y}px`,
                  }
            }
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
            style={
              isMobileViewport
                ? undefined
                : {
                    left: `${windowPos.x}px`,
                    top: `${windowPos.y}px`,
                  }
            }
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
                    <span className={`ai-status-dot ${responseMode === 'gemini' ? 'is-connected' : responseMode === 'offline' ? 'is-offline' : ''}`}></span>
                    <span>{aiStatus}</span>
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
                  onClick={() => {
                    setMessages(getInitialMessages(dashboardType));
                    setResponseMode('unknown');
                  }}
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
              <span className={`ai-model-tag ${responseMode === 'offline' ? 'is-offline' : ''}`} title={aiStatus}>
                {responseMode === 'gemini' ? '✨ Online AI' : responseMode === 'offline' ? '⚠ Offline' : '✨ AI assistant'}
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
                        __html: formatChatMessage(m.sender === "bot" ? displayAiLabel(m.text) : m.text),
                      }}
                    />

                    {m.citation && (
                      <div className="ai-citation-pill">
                        📑 {displayAiLabel(m.citation)}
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
              <div className="ai-quick-title">
                {language === 'te' ? 'త్వరిత ప్రశ్నలు' : 'Suggested questions'}
              </div>
              <div className="ai-quick-chips">
                {quickChips.map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="ai-chip"
                    onClick={() => handleSend(chip)}
                    disabled={isTyping}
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
                disabled={isTyping}
                title="Upload oral photo for online AI analysis"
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
                disabled={isTyping}
                style={{ flex: 1 }}
              />
              <button
                type="submit"
                className="ai-chat-send-btn"
                disabled={!inputText.trim() || isTyping}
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
