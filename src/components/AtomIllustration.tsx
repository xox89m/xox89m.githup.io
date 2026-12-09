import React from 'react';
import { PeriodicElement } from '../types';
import { CATEGORY_INFO } from '../data/elements';

interface Props {
  element: PeriodicElement;
  size?: 'sm' | 'md' | 'lg';
  showDetails?: boolean;
}

/**
 * Calculates electron shell counts based on the 2n^2 rule and standard subshell filling
 */
function getElectronShells(atomicNumber: number): number[] {
  // Shell capacities for elements 1-118
  const maxPerShell = [2, 8, 18, 32, 32, 18, 8];
  const shells: number[] = [];
  let remaining = atomicNumber;

  // Simple standard shell distribution approximation for educational display
  for (let i = 0; i < maxPerShell.length; i++) {
    if (remaining <= 0) break;
    const capacity = maxPerShell[i];
    if (remaining <= capacity) {
      shells.push(remaining);
      break;
    } else {
      shells.push(capacity);
      remaining -= capacity;
    }
  }

  // Refine known light elements for precise textbook shells
  if (atomicNumber <= 20) {
    if (atomicNumber === 1) return [1];
    if (atomicNumber === 2) return [2];
    if (atomicNumber <= 10) return [2, atomicNumber - 2];
    if (atomicNumber <= 18) return [2, 8, atomicNumber - 10];
    if (atomicNumber === 19) return [2, 8, 8, 1]; // K
    if (atomicNumber === 20) return [2, 8, 8, 2]; // Ca
  }

  return shells;
}

export const AtomIllustration: React.FC<Props> = ({
  element,
  size = 'md',
  showDetails = true
}) => {
  const cat = CATEGORY_INFO[element.category] || CATEGORY_INFO['nonmetal'];
  const shells = getElectronShells(element.atomicNumber);
  const shellCount = shells.length;

  const dimension = size === 'sm' ? 100 : size === 'lg' ? 220 : 160;
  const center = dimension / 2;
  const nucleusRadius = size === 'sm' ? 14 : size === 'lg' ? 26 : 20;

  // Spacing for orbital rings
  const maxOrbitRadius = center - (size === 'sm' ? 8 : 14);
  const orbitStep = (maxOrbitRadius - nucleusRadius - 6) / Math.max(1, shellCount);

  // Category glow colors for dark mode high visibility
  const glowColors: Record<string, { ring: string; electron: string; nucleus: string }> = {
    'alkali-metal': { ring: '#f43f5e', electron: '#fda4af', nucleus: '#e11d48' },
    'alkaline-earth-metal': { ring: '#f59e0b', electron: '#fde68a', nucleus: '#d97706' },
    'transition-metal': { ring: '#3b82f6', electron: '#bfdbfe', nucleus: '#2563eb' },
    'post-transition-metal': { ring: '#14b8a6', electron: '#99f6e4', nucleus: '#0d9488' },
    'metalloid': { ring: '#10b981', electron: '#a7f3d0', nucleus: '#059669' },
    'nonmetal': { ring: '#84cc16', electron: '#d9f99d', nucleus: '#65a30d' },
    'halogen': { ring: '#a855f7', electron: '#e9d5ff', nucleus: '#9333ea' },
    'noble-gas': { ring: '#06b6d4', electron: '#a5f3fc', nucleus: '#0891b2' }
  };

  const colors = glowColors[element.category] || glowColors['nonmetal'];

  return (
    <div className="flex flex-col items-center justify-center select-none">
      {/* Visual SVG Atom Orbit Model */}
      <div className="relative flex items-center justify-center p-2 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-700 dark:border-slate-800">
        <svg
          width={dimension}
          height={dimension}
          viewBox={`0 0 ${dimension} ${dimension}`}
          className="overflow-visible"
        >
          {/* Electron Orbits */}
          {shells.map((electronCount, sIdx) => {
            const r = nucleusRadius + 8 + (sIdx + 1) * orbitStep;
            return (
              <g key={`orbit-${sIdx}`}>
                <circle
                  cx={center}
                  cy={center}
                  r={r}
                  fill="none"
                  stroke={colors.ring}
                  strokeWidth={size === 'sm' ? 1 : 1.5}
                  strokeDasharray="3 3"
                  strokeOpacity={0.65}
                  className="transition-all duration-300"
                />

                {Array.from({ length: Math.min(electronCount, 12) }).map((_, eIdx) => {
                  const angle = (2 * Math.PI * eIdx) / Math.min(electronCount, 12);
                  const ex = center + r * Math.cos(angle);
                  const ey = center + r * Math.sin(angle);
                  const eRadius = size === 'sm' ? 2 : size === 'lg' ? 4 : 3;

                  return (
                    <circle
                      key={`electron-${sIdx}-${eIdx}`}
                      cx={ex}
                      cy={ey}
                      r={eRadius}
                      fill={colors.electron}
                      stroke="#ffffff"
                      strokeWidth={1}
                    />
                  );
                })}
              </g>
            );
          })}

          {/* Central Nucleus */}
          <circle
            cx={center}
            cy={center}
            r={nucleusRadius}
            fill={colors.nucleus}
            stroke={colors.electron}
            strokeWidth={1.5}
          />

          {/* Symbol in Center */}
          <text
            x={center}
            y={center + (size === 'sm' ? 4 : 6)}
            textAnchor="middle"
            fill="#ffffff"
            fontWeight="800"
            fontSize={size === 'sm' ? 12 : size === 'lg' ? 18 : 14}
            fontFamily="'Sarabun', sans-serif"
            className="pointer-events-none"
          >
            {element.symbol}
          </text>
        </svg>

        {/* Atomic Number Badge */}
        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-100 border border-slate-700">
          Z = {element.atomicNumber}
        </span>

        {/* State of matter tag */}
        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-800 text-slate-200 border border-slate-700">
          {element.period <= 2 && element.group >= 17 ? 'แก๊ส' : element.symbol === 'Hg' || element.symbol === 'Br' ? 'ของเหลว' : 'ของแข็ง'}
        </span>
      </div>

      {/* Electron Configuration Breakdown */}
      {showDetails && (
        <div className="mt-2 text-center">
          <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>อิเล็กตรอนรอบวง:</span>
            <span className="text-blue-600 dark:text-blue-400 font-bold tabular-nums">
              [{shells.join(' · ')}]
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
