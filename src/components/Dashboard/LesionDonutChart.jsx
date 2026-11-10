import React from 'react';

const defaultTriageData = [
  { label: 'White Patch', percentage: 32, color: '#0d9488' },
  { label: 'Red Patch', percentage: 24, color: '#f97316' },
  { label: 'Ulcer', percentage: 18, color: '#eab308' },
  { label: 'Growth', percentage: 15, color: '#0284c7' },
  { label: 'Others', percentage: 11, color: '#94a3b8' },
];

export default function LesionDonutChart({ patients = null, breakdown = null }) {
  let triageData = defaultTriageData;
  let totalCount = 68;

  if (breakdown && typeof breakdown === 'object') {
    const entries = Object.entries(breakdown).filter(([, v]) => Number(v) > 0);
    const sum = entries.reduce((s, [, v]) => s + Number(v), 0);
    if (sum > 0) {
      const palette = ['#0d9488', '#f97316', '#eab308', '#0284c7', '#94a3b8'];
      totalCount = sum;
      triageData = entries.map(([label, val], idx) => ({
        label: label.replace(/\s*\([^)]*\)/g, ''),
        percentage: Math.max(1, Math.round((Number(val) / sum) * 100)),
        color: palette[idx % palette.length],
      }));
    }
  } else if (Array.isArray(patients) && patients.length > 0) {
    const counts = { 'White Patch': 0, 'Red Patch': 0, 'Ulcer / OSMF': 0, Growth: 0, Routine: 0 };
    patients.forEach((p) => {
      const txt = JSON.stringify({ c: p.aiAssessment?.classification, s: p.symptoms }).toLowerCase();
      if (txt.includes('red') || txt.includes('erythro')) counts['Red Patch'] += 1;
      else if (txt.includes('ulcer') || txt.includes('osmf') || txt.includes('fibrosis')) counts['Ulcer / OSMF'] += 1;
      else if (txt.includes('malignan') || txt.includes('growth') || txt.includes('mass')) counts.Growth += 1;
      else if (txt.includes('white') || txt.includes('leuko') || p.aiAssessment?.finding === 'suspicious_finding') counts['White Patch'] += 1;
      else counts.Routine += 1;
    });
    const palette = ['#0d9488', '#f97316', '#eab308', '#0284c7', '#94a3b8'];
    totalCount = patients.length;
    triageData = Object.entries(counts)
      .filter(([, v]) => v > 0)
      .map(([label, val], idx) => ({
        label,
        percentage: Math.max(1, Math.round((val / totalCount) * 100)),
        color: palette[idx % palette.length],
      }));
  }

  const size = 140;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>Diagnostic &amp; Triage Assessment</h3>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', flex: 1, paddingTop: '4px', flexWrap: 'wrap' }}>
        {/* Donut Graphic */}
        <div style={{ position: 'relative', width: `${size}px`, height: `${size}px`, flexShrink: 0 }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            {triageData.map((item, index) => {
              const strokeDasharray = `${(item.percentage / 100) * circumference} ${circumference}`;
              const strokeDashoffset = -((cumulativePercent / 100) * circumference);
              cumulativePercent += item.percentage;

              return (
                <circle
                  key={index}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke={item.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
            })}
          </svg>

          {/* Center Text */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span style={{ fontSize: '9.5px', color: '#64748b', fontWeight: 600 }}>Total</span>
            <span style={{ fontFamily: 'Manrope, sans-serif', fontSize: '20px', fontWeight: 800, color: '#0f172a', lineHeight: 1.1 }}>
              {totalCount}
            </span>
          </div>
        </div>

        {/* Legend Listing */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
          {triageData.map((item, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '10.5px',
                color: '#475569',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    width: '6.5px',
                    height: '6.5px',
                    borderRadius: '50%',
                    backgroundColor: item.color,
                    flexShrink: 0,
                  }}
                />
                <span style={{ fontWeight: 600 }}>{item.label}</span>
              </div>
              <span style={{ fontWeight: 700, color: '#1e293b' }}>{item.percentage}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
