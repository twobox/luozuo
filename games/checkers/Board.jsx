import { useId, useMemo } from 'react';
import { campFor, campNames, connections, seats } from './rules.js';
import { BOARD_HEIGHT, BOARD_WIDTH, boardPoints, campOutline, hitPolygon, polygonPoints, seatsForView, starOutline } from './boardGeometry.js';

export const pieceColors = {
  red: ['#ffad99', '#d9554c', '#973c38'],
  yellow: ['#fff1a4', '#e9be43', '#af781c'],
  green: ['#bde8a7', '#68a66a', '#39734e'],
  blue: ['#b8ddff', '#6096d8', '#345e9b'],
  purple: ['#e6c8fa', '#ab7cc9', '#71499c'],
  orange: ['#ffd2a0', '#e18c48', '#a95b2c'],
};
const labels = Object.fromEntries(seats.map(seat => [seat.id, seat.label]));

function Piece({ color, gradient, moving, offset }) {
  return <g className={moving ? 'checkers-moving-piece' : undefined}
    style={moving ? { '--checkers-dx': offset.x + 'px', '--checkers-dy': offset.y + 'px' } : undefined}
    pointerEvents="none">
    <ellipse cx="1.5" cy="4.2" rx="19.7" ry="19.6" fill="#583c2c" opacity=".28" />
    <circle r="19.8" fill={gradient} stroke={pieceColors[color][2]} strokeWidth="1.4" />
    <circle cx="-5.6" cy="-7" r="5.6" fill="#fffdf4" opacity=".58" />
    <path d="M-13 -4 A14 14 0 0 1 -4 -13" stroke="#fffdf5" strokeWidth="1.9" strokeLinecap="round" fill="none" opacity=".64" />
  </g>;
}

export function CheckersBoard({ board, rotation, selected, steps, jumps, path, moveKey, canAct, jumping, own, onCell }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = name => `checkers-${uid}-${name}`;
  const url = name => `url(#${id(name)})`;
  const points = useMemo(() => boardPoints(rotation), [rotation]);
  const hitAreas = useMemo(() => points.map(point => hitPolygon(point)), [points]);
  const viewSeats = seatsForView(rotation);
  const ownGoal = own ? campNames[(campNames.indexOf(own) + 3) % campNames.length] : null;
  const stepSet = new Set(steps);
  const jumpSet = new Set(jumps);
  const trail = path.filter(index => points[index]);
  const last = trail.at(-1);
  const origin = trail.length > 1 ? trail.at(-2) : null;

  return (
    <svg className="checkers-board" viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
      role="group" aria-label="六角星跳棋棋盘" data-rotation={rotation}>
      <defs>
        <linearGradient id={id('edge')} x1="0" y1="0" x2=".85" y2="1">
          <stop stopColor="#c19b68" /><stop offset=".55" stopColor="#a27b49" /><stop offset="1" stopColor="#765333" />
        </linearGradient>
        <linearGradient id={id('wood')} x1="0" y1="0" x2=".85" y2="1">
          <stop stopColor="#f1dfb5" /><stop offset=".54" stopColor="#e5c995" /><stop offset="1" stopColor="#cda96f" />
        </linearGradient>
        <radialGradient id={id('hole')} cx=".5" cy=".68" r=".7">
          <stop stopColor="#d8ba87" /><stop offset=".75" stopColor="#bda075" /><stop offset="1" stopColor="#997a50" />
        </radialGradient>
        <pattern id={id('grain')} width="110" height="42" patternUnits="userSpaceOnUse" patternTransform="rotate(-6)">
          <path d="M-20 5 Q35 2 110 5 M-20 19 Q32 13 62 19 T140 19 M-20 33 Q70 37 140 33" fill="none" stroke="#8e653b" strokeWidth="1" opacity=".11" />
          <path d="M-20 9 Q35 6 110 9 M-20 26 Q70 29 140 25" fill="none" stroke="#fff6dc" strokeWidth="1" opacity=".23" />
        </pattern>
        {Object.entries(pieceColors).map(([color, colors]) => <radialGradient key={color} id={id(color)} cx=".32" cy=".24" r=".79">
          <stop stopColor={colors[0]} /><stop offset=".52" stopColor={colors[1]} /><stop offset="1" stopColor={colors[2]} />
        </radialGradient>)}
        <filter id={id('shadow')} x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="7" stdDeviation="7" floodColor="#4b3826" floodOpacity=".25" />
        </filter>
      </defs>
      <g aria-hidden="true" pointerEvents="none">
        <polygon points={starOutline()} fill={url('edge')} stroke={url('edge')} strokeWidth="58" strokeLinejoin="round" filter={url('shadow')} />
        <polygon points={starOutline()} transform="translate(0 -2)" fill="#f7e4b8" stroke="#f7e4b8" strokeWidth="51" strokeLinejoin="round" />
        <polygon points={starOutline()} fill={url('wood')} stroke={url('wood')} strokeWidth="46" strokeLinejoin="round" />
        <polygon points={starOutline()} fill={url('grain')} stroke={url('grain')} strokeWidth="46" strokeLinejoin="round" />
        {viewSeats.map(({ seat }, index) => <polygon key={seat} points={campOutline(index, 22)}
          fill={pieceColors[seat][1]} fillOpacity={seat === ownGoal || seat === own ? '.24' : '.14'}
          stroke={pieceColors[seat][2]} strokeOpacity={seat === ownGoal ? '.78' : '.25'}
          strokeWidth={seat === ownGoal ? '2.8' : '1.4'} strokeDasharray={seat === ownGoal ? '5 5' : undefined}
          strokeLinejoin="round" />)}
        {connections.map(([a, b]) => <line key={a + '-' + b}
          x1={points[a].x} y1={points[a].y} x2={points[b].x} y2={points[b].y}
          stroke="#896e49" strokeWidth="1.6" strokeOpacity=".42" />)}
        {points.map((point, index) => <g key={index} transform={`translate(${point.x} ${point.y})`}>
          <circle cy="1.5" r="15.4" fill="#fff0cb" opacity=".70" />
          <circle r="14.9" fill={url('hole')} stroke="#99784c" strokeWidth=".8" />
          {campFor(index) !== undefined && <circle r="12.1" fill={pieceColors[campNames[campFor(index)]][1]} opacity=".20" />}
        </g>)}
        {trail.length > 1 && <>
          <polyline points={polygonPoints(trail.map(index => points[index]))}
            stroke="#8a592a" strokeWidth="7.4" strokeLinejoin="round" strokeLinecap="round" opacity=".20" fill="none" />
          <polyline points={polygonPoints(trail.map(index => points[index]))}
            stroke="#fff5cf" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" opacity=".92" fill="none" />
          <circle cx={points[trail[0]].x} cy={points[trail[0]].y} r="12" stroke="#754a21" strokeWidth="2.5" fill="none" strokeDasharray="3 3" />
        </>}
        {selected != null && [...steps, ...jumps].map(index => <line key={index}
          x1={points[selected].x} y1={points[selected].y} x2={points[index].x} y2={points[index].y}
          stroke="#26634d" strokeWidth="2.2" strokeOpacity=".48" strokeDasharray={jumpSet.has(index) ? '5 6' : undefined}
          strokeLinecap="round" />)}
      </g>
      {points.map((point, index) => {
        const piece = board[index];
        const step = stepSet.has(index);
        const jump = jumpSet.has(index);
        const isSelected = selected === index;
        const clickable = canAct && (step || jump || (!jumping && piece === own));
        const moving = piece && index === last && origin != null;
        const camp = campNames[campFor(index)];
        const label = `棋位 ${index + 1}${camp ? ' · ' + labels[camp] + '营地' : ''}${piece ? ' · ' + labels[piece] + '棋子' : ' · 空位'}${jump ? ' · 可跳跃' : step ? ' · 可移动' : ''}${index === last ? ' · 上一步终点' : ''}`;
        return <g key={index} className={`checkers-cell${clickable ? ' is-actionable' : ''}${isSelected ? ' is-selected' : ''}`}
          data-position={index} data-piece={piece || undefined} data-target={jump ? 'jump' : step ? 'step' : undefined}
          role="button" aria-label={label} aria-pressed={isSelected} aria-disabled={!clickable} tabIndex={clickable ? 0 : -1}
          onClick={clickable ? () => onCell(index) : undefined}
          onKeyDown={clickable ? event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onCell(index); }
          } : undefined}>
          <polygon points={hitAreas[index]} className="checkers-hit" fill="transparent" pointerEvents="all" />
          <g transform={`translate(${point.x} ${point.y})`} pointerEvents="none">
            {index === last && <circle r="24.1" fill="none" stroke="#fff5ce" strokeWidth="4" />}
            {isSelected && <circle r="24.8" fill="#effde8" fillOpacity=".32" stroke="#1b674e" strokeWidth="3.8" />}
            {step && <><circle r="13" stroke="#164e39" strokeWidth="2.5" fill="#e2f3c9" /><circle r="4.8" fill="#164e39" /></>}
            {jump && <><circle r="14.5" stroke="#164e39" strokeWidth="2.8" fill="#e3f2c9" />
              <path d="M-7 4 L0 -4 L7 4" fill="none" stroke="#164e39" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></>}
            {piece && <Piece key={moving ? moveKey : 'rest'} color={piece} gradient={url(piece)} moving={moving}
              offset={moving ? { x: points[origin].x - point.x, y: points[origin].y - point.y } : null} />}
          </g>
        </g>;
      })}
    </svg>
  );
}
