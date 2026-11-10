import React, { useState } from 'react';

const defaultMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const defaultCompleted = [19, 24, 23, 27, 30, 35, 34, 29, 31, 30, 32, 36];
const defaultPending = [6, 9, 8, 11, 13, 15, 14, 11, 13, 11, 14, 16];

export default function ScreeningChart({ patients = null, followups = null }) {
  const [hoverIndex, setHoverIndex] = useState(null);

  // Derive live mandal-by-mandal or cohort breakdown from DB records when supplied
  let months = defaultMonths;
  let completedFollowUps = defaultCompleted;
  let pendingFollowUps = defaultPending;

  if (Array.isArray(patients) && patients.length > 0) {
    const bucketMap = new Map();
    patients.forEach((p) => {
      const label = (p.mandal || 'Paderu').split(' ')[0].slice(0, 7);
      if (!bucketMap.has(label)) bucketMap.set(label, { completed: 0, pending: 0 });
      const b = bucketMap.get(label);
      if (p.status === 'biopsy_endorsed' || p.status === 'closed' || (p.appointments && p.appointments.length > 0)) {
        b.completed += 1;
      } else {
        b.pending += 1;
      }
    });
    if (Array.isArray(followups)) {
      followups.forEach((f) => {
        const label = (f.mandal || 'Paderu').split(' ')[0].slice(0, 7);
        if (!bucketMap.has(label)) bucketMap.set(label, { completed: 0, pending: 0 });
        const b = bucketMap.get(label);
        if (f.status === 'completed') b.completed += 1;
        else b.pending += 1;
      });
    }
    const keys = Array.from(bucketMap.keys()).slice(0, 12);
    if (keys.length >= 2) {
      months = keys;
      completedFollowUps = keys.map((k) => bucketMap.get(k).completed);
      pendingFollowUps = keys.map((k) => bucketMap.get(k).pending);
    }
  }

  const width = 480;
  const height = 190;
  const paddingX = 30;
  const paddingY = 20;
  const peakVal = Math.max(5, ...completedFollowUps, ...pendingFollowUps);
  const maxY = Math.ceil(peakVal * 1.25 / 5) * 5;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxY * r));

  const getX = (i) =>
    months.length <= 1 ? width / 2 : paddingX + (i * (width - 2 * paddingX)) / (months.length - 1);
  const getY = (val) => height - paddingY - (val * (height - 2 * paddingY)) / maxY;

  const makeSmoothCurve = (data) => {
    return data.reduce((acc, val, i, arr) => {
      const x = getX(i);
      const y = getY(val);
      if (i === 0) return `M ${x} ${y}`;
      const prevX = getX(i - 1);
      const prevY = getY(arr[i - 1]);
      const cpX = (prevX + x) / 2;
      return `${acc} C ${cpX} ${prevY}, ${cpX} ${y}, ${x} ${y}`;
    }, '');
  };

  const lineCompleted = makeSmoothCurve(completedFollowUps);
  const linePending = makeSmoothCurve(pendingFollowUps);

  const areaCompleted = `${lineCompleted} L ${getX(months.length - 1)} ${height - paddingY} L ${getX(0)} ${height - paddingY} Z`;
  const areaPending = `${linePending} L ${getX(months.length - 1)} ${height - paddingY} L ${getX(0)} ${height - paddingY} Z`;

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>Cumulative Follow-up Volume</h3>
        <div className="chart-legend">
          <div className="legend-item">
            <span className="legend-dot teal"></span>
            <span>Completed Follow-ups</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot orange"></span>
            <span>Pending Follow-ups</span>
          </div>
        </div>
      </div>

      <div style={{ position: 'relative', width: '100%', height: '190px' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: '100%', overflow: 'visible' }}>
          <defs>
            <linearGradient id="chartTealGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0d9488" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0d9488" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="chartOrangeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f97316" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={paddingX}
                y1={getY(tick)}
                x2={width - paddingX}
                y2={getY(tick)}
                stroke="#edf2f7"
                strokeWidth="1"
              />
              <text
                x={paddingX - 6}
                y={getY(tick) + 3}
                fill="#94a3b8"
                fontSize="8.5"
                textAnchor="end"
                fontFamily="sans-serif"
              >
                {tick}
              </text>
            </g>
          ))}

          {/* Area Fills */}
          <path d={areaCompleted} fill="url(#chartTealGrad)" />
          <path d={areaPending} fill="url(#chartOrangeGrad)" />

          {/* Curves */}
          <path d={lineCompleted} fill="none" stroke="#0d9488" strokeWidth="2.2" strokeLinecap="round" />
          <path d={linePending} fill="none" stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" />

          {/* Points */}
          {completedFollowUps.map((val, i) => (
            <circle
              key={`tot-${i}`}
              cx={getX(i)}
              cy={getY(val)}
              r={hoverIndex === i ? 4.5 : 3}
              fill="#0d9488"
              stroke="#ffffff"
              strokeWidth="1.5"
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
              style={{ cursor: 'pointer' }}
            />
          ))}

          {pendingFollowUps.map((val, i) => (
            <circle
              key={`sus-${i}`}
              cx={getX(i)}
              cy={getY(val)}
              r={hoverIndex === i ? 4.5 : 3}
              fill="#f97316"
              stroke="#ffffff"
              strokeWidth="1.5"
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
              style={{ cursor: 'pointer' }}
            />
          ))}

          {/* X Axis Months */}
          {months.map((m, i) => (
            <text
              key={m}
              x={getX(i)}
              y={height - 4}
              fill="#94a3b8"
              fontSize="8.5"
              textAnchor="middle"
              fontFamily="sans-serif"
            >
              {m}
            </text>
          ))}
        </svg>

        {hoverIndex !== null && (
          <div
            style={{
              position: 'absolute',
              left: `${(getX(hoverIndex) / width) * 100}%`,
              top: '10px',
              transform: 'translateX(-50%)',
              background: '#0f172a',
              color: 'white',
              padding: '4px 8px',
              borderRadius: '6px',
              fontSize: '10px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
              pointerEvents: 'none',
              zIndex: 10,
              whiteSpace: 'nowrap',
            }}
          >
            <strong>{months[hoverIndex]}</strong>: Completed {completedFollowUps[hoverIndex]} | Pending {pendingFollowUps[hoverIndex]}
          </div>
        )}
      </div>
    </div>
  );
}
