// Small SVG drawings of each lure type, painted in the recommended colours.
// All drawings use viewBox 0 0 240 120, light from the top-left.

const hook = (x, y) => `<path d="M${x} ${y}v12m-6-3q0 7 6 7t6-7" fill="none" stroke="#5a6068" stroke-width="2.2" stroke-linecap="round"/>`;
const eye = (x, y, r = 6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + 1}" cy="${y}" r="${r / 2}" fill="#111"/>`;
const shine = (d) => `<path d="${d}" fill="#fff" opacity=".35"/>`;

const ART = {
  crank: (a, b) => `
    <path d="M178 58 L224 76 L214 88 L170 70Z" fill="#dcebf3" opacity=".75" stroke="#8fa6b4"/>
    <ellipse cx="118" cy="60" rx="62" ry="28" fill="${a}"/>
    <path d="M58 66 Q118 100 180 64 Q118 84 58 66Z" fill="${b}"/>
    ${shine('M80 44 Q118 30 156 42 Q118 38 80 48Z')}
    <path d="M150 40 Q142 60 152 80" fill="none" stroke="#000" opacity=".25" stroke-width="2"/>
    ${eye(162, 52)}${hook(96, 88)}${hook(146, 88)}
    <path d="M56 60 l-8 0" stroke="#8a9096" stroke-width="2"/>`,
  jerk: (a, b) => `
    <path d="M196 60 L222 70 L216 76 L192 66Z" fill="#dcebf3" opacity=".75" stroke="#8fa6b4"/>
    <path d="M30 60 Q40 44 120 44 Q196 46 200 60 Q196 74 120 76 Q40 76 30 60Z" fill="${a}"/>
    <path d="M36 64 Q120 82 198 62 Q120 72 36 64Z" fill="${b}"/>
    <path d="M30 60 L14 50 L18 60 L14 70Z" fill="${a}"/>
    ${shine('M60 50 Q120 44 180 50 Q120 48 60 54Z')}${eye(182, 56, 5)}
    ${hook(80, 76)}${hook(130, 76)}${hook(176, 74)}`,
  top: (a, b) => `
    <g transform="rotate(-6 120 60)">
    <path d="M28 60 Q40 40 140 42 Q206 44 214 60 Q206 76 140 78 Q40 80 28 60Z" fill="${a}"/>
    <path d="M34 66 Q120 88 212 62 Q130 76 34 66Z" fill="${b}"/>
    ${shine('M60 48 Q130 40 196 50 Q130 46 60 54Z')}${eye(194, 55, 6)}</g>
    ${hook(80, 80)}${hook(170, 76)}<path d="M20 62 l-10 -4" stroke="#8a9096" stroke-width="2"/>`,
  frog: (a, b) => `
    <path d="M70 60 Q60 40 110 36 Q170 34 176 60 Q170 86 110 84 Q60 82 70 60Z" fill="${a}"/>
    <path d="M78 66 Q120 90 172 64 Q120 78 78 66Z" fill="${b}"/>
    <circle cx="152" cy="42" r="9" fill="${a}"/><circle cx="152" cy="84" r="9" fill="${a}"/>
    ${eye(154, 42, 5)}${eye(154, 82, 5).replace('cy="82"', 'cy="82"')}
    ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M72 ${54 + i * 3} q-30 ${-14 + i * 6} -52 ${-20 + i * 8}" stroke="${i % 2 ? b : a}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`).join('')}
    <path d="M96 40 q-10 -16 6 -20" stroke="#5a6068" stroke-width="2.5" fill="none"/>`,
  spin: (a, b) => `
    <path d="M70 76 L150 26" stroke="#9aa3ab" stroke-width="2.4" fill="none"/>
    <path d="M70 76 L150 80" stroke="#9aa3ab" stroke-width="2.4" fill="none"/>
    <ellipse cx="170" cy="22" rx="26" ry="10" transform="rotate(-18 170 22)" fill="#d9b44a"/>
    ${shine('M152 22 q16 -10 34 -6 q-16 4 -34 10Z')}
    <circle cx="70" cy="76" r="12" fill="${a}"/>${eye(74, 72, 4)}
    ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M64 ${70 + i * 2} q-26 ${-6 + i * 2} -50 ${-4 + i * 3}" stroke="${i % 3 ? a : b}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`).join('')}
    <path d="M150 80 q10 0 10 -14" stroke="#5a6068" stroke-width="2.5" fill="none"/>`,
  inline: (a, b) => `
    <path d="M24 60 L200 60" stroke="#9aa3ab" stroke-width="2.4"/>
    <ellipse cx="74" cy="48" rx="28" ry="12" transform="rotate(-20 74 48)" fill="${a}"/>
    <ellipse cx="74" cy="48" rx="14" ry="5" transform="rotate(-20 74 48)" fill="${b}"/>
    <rect x="104" y="52" width="40" height="16" rx="7" fill="${b}"/>
    <circle cx="112" cy="60" r="7" fill="#c9ced3"/>
    ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M150 ${56 + i * 2} q30 ${-6 + i * 2} 60 ${-4 + i * 2}" stroke="${i % 2 ? a : '#f2efe6'}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`).join('')}
    ${hook(196, 60)}`,
  jig: (a, b) => `
    <path d="M70 46 q4 -30 22 -30" stroke="#5a6068" stroke-width="2.6" fill="none"/>
    <circle cx="68" cy="58" r="16" fill="${a}"/>${shine('M58 50 q8 -8 18 -6 q-10 2 -16 10Z')}${eye(74, 54, 5)}
    ${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => `<path d="M82 ${50 + i * 2} q40 ${-10 + i * 2.4} 74 ${-8 + i * 2.4}" stroke="${i % 3 ? a : b}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`).join('')}
    <path d="M150 60 q30 -24 64 -24 q-20 10 -36 24 q20 -2 40 16 q-36 -4 -68 -4Z" fill="${b}"/>`,
  worm: (a, b) => `
    <path d="M24 70 Q60 40 100 60 T176 58 Q204 52 222 44" stroke="${a}" stroke-width="15" fill="none" stroke-linecap="round"/>
    <path d="M190 52 Q206 48 222 44" stroke="${b}" stroke-width="11" fill="none" stroke-linecap="round"/>
    <path d="M30 64 Q60 40 98 56" stroke="#fff" opacity=".25" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M60 30 L60 72 q0 14 14 14 q10 0 12 -10" stroke="#5a6068" stroke-width="2.6" fill="none"/>`,
  tube: (a, b) => `
    <path d="M40 60 q0 -16 18 -16 h70 v32 h-70 q-18 0 -18 -16Z" fill="${a}"/>
    ${shine('M52 48 h70 v4 h-70Z')}
    ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<path d="M128 ${46 + i * 3} q34 ${-6 + i} 76 ${-10 + i * 2.4}" stroke="${i % 3 ? a : b}" stroke-width="3" fill="none" stroke-linecap="round"/>`).join('')}
    <path d="M30 60 h18" stroke="#5a6068" stroke-width="2.6"/>`,
  spoon: (a, b) => `
    <path d="M44 60 Q60 34 130 38 Q184 44 196 60 Q184 76 130 82 Q60 86 44 60Z" fill="${a}"/>
    <path d="M70 60 Q100 48 160 54 Q120 60 70 60Z" fill="${b}"/>
    ${shine('M60 52 Q100 38 150 44 Q100 44 60 56Z')}
    <circle cx="42" cy="60" r="5" fill="none" stroke="#9aa3ab" stroke-width="2.2"/>
    <circle cx="200" cy="60" r="5" fill="none" stroke="#9aa3ab" stroke-width="2.2"/>${hook(212, 62)}`,
  swim: (a, b) => `
    <path d="M44 60 Q50 40 110 42 Q160 44 176 56 L206 34 Q214 60 206 86 L176 64 Q160 76 110 78 Q50 80 44 60Z" fill="${a}"/>
    <path d="M50 66 Q110 86 172 62 Q110 74 50 66Z" fill="${b}"/>
    <circle cx="50" cy="58" r="14" fill="#7d858c"/>${eye(48, 54, 4)}
    <path d="M58 44 q0 -18 18 -22" stroke="#5a6068" stroke-width="2.6" fill="none"/>`,
  bobber: (a, b) => `
    <path d="M120 0 V112" stroke="#9aa3ab" stroke-width="1.6"/>
    <path d="M100 38 a20 20 0 0 1 40 0Z" fill="#e8402a"/><path d="M100 38 a20 20 0 0 0 40 0Z" fill="#f4f1ea"/>
    ${shine('M106 30 a12 12 0 0 1 12 -8 a14 14 0 0 0 -10 12Z')}
    <ellipse cx="120" cy="80" rx="5" ry="3" fill="#7d858c"/>
    <path d="M110 98 q-20 -4 -34 4 q14 4 34 0Z" fill="${a}"/><path d="M120 92 v12 q0 6 -6 6" stroke="#5a6068" stroke-width="2.2" fill="none"/>`,
  rig: (a, b) => `
    <path d="M0 104 Q120 96 240 106 V120 H0Z" fill="#b59a6b" opacity=".55"/>
    <path d="M10 40 L100 96 L210 90" stroke="#9aa3ab" stroke-width="1.6" fill="none"/>
    <path d="M86 86 q14 -8 22 6 q-6 12 -22 6Z" fill="#545b62"/>
    <circle cx="120" cy="93" r="3" fill="#8a9096"/>
    <path d="M176 84 q20 -10 36 2 q-6 12 -32 10Z" fill="${a}"/><path d="M196 82 v10 q0 8 8 8" stroke="#5a6068" stroke-width="2.2" fill="none"/>`,
  fly: (a, b) => `
    <path d="M70 44 h70 l10 16 l-10 16 h-70 q-8 -16 0 -32Z" fill="${a}"/>
    <ellipse cx="146" cy="60" rx="6" ry="16" fill="#000" opacity=".25"/>
    ${shine('M76 48 h56 v4 h-56Z')}
    <path d="M70 60 q-30 -16 -56 -10 q24 6 56 14Z" fill="${b}"/>
    ${[0, 1, 2].map(i => `<path d="M${100 + i * 14} 76 q${-4 + i * 4} 20 ${-10 + i * 6} 30" stroke="#f4f1ea" stroke-width="2" fill="none"/>`).join('')}
    <path d="M150 60 q16 0 16 18 q0 10 -10 10" stroke="#5a6068" stroke-width="2.4" fill="none"/>`,
};

export function lureSVG(kind, a, b, label) {
  const draw = ART[kind] || ART.crank;
  return `<svg viewBox="0 0 240 120" role="img" aria-label="${label}">${draw(a, b)}</svg>`;
}
