import React, { useState, useEffect, useRef } from 'react';
import '../../styles/aiChatBot.css';
import { useLanguage } from '../../context/LanguageContext';
import OfflineGuide from '../common/OfflineGuide';

export default function AIChatBot({ dashboardType = 'phc_dashboard', activePatient = null }) {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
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
                : 'Aarogya Drishti Guide - Click to chat or drag anywhere on desktop'
            }
          >
            {/* Animated Floating Speech Bubble saying "Hello!" */}
            <div className="ai-robot-speech-bubble">
              <span className="ai-speech-wave">👋</span>
              <span className="ai-speech-text">
                {language === 'te' ? 'నమస్కారం! సహాయం కావాలా?' : 'Need screening help?'}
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
                  <h4>Drishti</h4>
                  <div className="ai-header-status">{language === 'te' ? 'Offline' : 'Offline guide'}</div>
                </div>
              </div>
              <button type="button" onClick={handleCloseChat} className="ai-btn-ghost" aria-label="Close">X</button>
            </div>
            <div style={{overflowY:'auto', flex:1}}>
              <OfflineGuide key={JSON.stringify([dashboardType,activePatient?.id,language])} language={language} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
