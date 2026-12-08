// Original cast of classroom characters. Every character shares one rig:
// a body, a face with six moods, a raisable arm, a desk and status bubbles.
// CSS classes on an ancestor (st-work|help|done, lv-0..3, claimed) pick what shows.

type Species = { n: string; c: string; d: string; body?: string; back?: string; front?: string; e?: string };

const INK = '#1d2433';
const ROUND_BODY = 'M32 100V48a28 28 0 0 1 56 0V100Z';

export const SPECIES: Record<string, Species> = {
  dino: { n: 'Dino', c: '#34A853', d: '#1f7a3a', back: '<path d="M37 33L44 16L51 29ZM53 25L60 9L67 25ZM69 29L76 16L83 33Z" fill="#1f7a3a"/>' },
  bot: {
    n: 'Bot', c: '#4285F4', d: '#2457b8', body: 'M32 100V34q0-8 8-8h40q8 0 8 8V100Z',
    back: '<path d="M60 26V12" stroke="#2457b8" stroke-width="3"/><circle cx="60" cy="10" r="5" fill="#EA4335"/>',
    front: '<rect x="37" y="34" width="46" height="32" rx="9" fill="#dbe8ff"/>'
  },
  ghost: { n: 'Boo', c: '#c6b8ff', d: '#8a72e6', front: '<path d="M57 22q5-9 11-3" stroke="#8a72e6" stroke-width="2.6" fill="none" stroke-linecap="round"/>' },
  cat: {
    n: 'Mochi', c: '#ff9f43', d: '#cf6f12',
    back: '<path d="M33 36L37 9L56 25ZM87 36L83 9L64 25Z" fill="#ff9f43" stroke="#cf6f12" stroke-width="2.5" stroke-linejoin="round"/><path d="M38 17L40 28L48 25ZM82 17L80 28L72 25Z" fill="#ffc6d2"/>',
    front: '<path d="M29 55h10M30 61l9-2M91 55h-10M90 61l-9-2" stroke="#cf6f12" stroke-width="1.8" stroke-linecap="round"/>'
  },
  slime: {
    n: 'Gloop', c: '#26c6da', d: '#0e8ea0', body: 'M60 11C73 30 90 42 90 64V100H30V64C30 42 47 30 60 11Z',
    front: '<path d="M43 44q4-9 10-13" stroke="#fff" stroke-width="3.2" opacity=".65" fill="none" stroke-linecap="round"/>'
  },
  chick: {
    n: 'Peep', c: '#FBBC04', d: '#bf8a00',
    back: '<path d="M57 22q-7-12 2-17q-1 8 5 17" fill="#FBBC04" stroke="#bf8a00" stroke-width="2"/>',
    front: '<path d="M56 50h8l-4 5z" fill="#ff7a1a"/>'
  },
  panda: {
    n: 'Bao', c: '#f6f6f2', d: '#9b9b95', e: '#fff',
    back: '<circle cx="37" cy="24" r="9.5" fill="#2b2b2b"/><circle cx="83" cy="24" r="9.5" fill="#2b2b2b"/>',
    front: '<ellipse cx="49" cy="47" rx="8" ry="9.5" fill="#2b2b2b" transform="rotate(-18 49 47)"/><ellipse cx="71" cy="47" rx="8" ry="9.5" fill="#2b2b2b" transform="rotate(18 71 47)"/>'
  },
  octo: { n: 'Inky', c: '#f06292', d: '#b83b68', front: '<circle cx="42" cy="32" r="3.2" fill="#f9b3cb"/><circle cx="77" cy="29" r="4.2" fill="#f9b3cb"/><circle cx="66" cy="23" r="2.6" fill="#f9b3cb"/>' },
  toast: {
    n: 'Toasty', c: '#e9b26a', d: '#a96d2a', body: 'M32 100V44C21 40 23 17 42 20C50 9 70 9 78 20C97 17 99 40 88 44V100Z',
    front: '<path d="M38 47V100H82V47C90 44 91 26 77 27C70 17 50 17 43 27C29 26 30 44 38 47Z" fill="#fbe0b0"/>'
  },
  alien: {
    n: 'Zib', c: '#9fd35a', d: '#5d8d27',
    back: '<path d="M47 24L39 6M73 24L81 6" stroke="#5d8d27" stroke-width="3" stroke-linecap="round"/><circle cx="39" cy="6" r="5" fill="#4285F4"/><circle cx="81" cy="6" r="5" fill="#EA4335"/>'
  }
};

export const SPECIES_IDS = Object.keys(SPECIES);

function faces(e: string, k: string): string {
  const glint = e === '#fff' ? INK : '#fff';
  return `<g class="f f0"><circle cx="49" cy="47" r="4.2" fill="${e}"/><circle cx="71" cy="47" r="4.2" fill="${e}"/><path d="M54 57q6 5 12 0" stroke="${k}" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>
<g class="f fh"><path d="M44 48q5-7 10 0M66 48q5-7 10 0" stroke="${e}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M51 55q9 12 18 0z" fill="${k}"/><circle cx="41" cy="56" r="4" fill="#ff8aa0" opacity=".75"/><circle cx="79" cy="56" r="4" fill="#ff8aa0" opacity=".75"/></g>
<g class="f fw"><circle cx="49" cy="47" r="5.4" fill="${e}"/><circle cx="71" cy="47" r="5.4" fill="${e}"/><circle cx="50.8" cy="45" r="1.8" fill="${glint}"/><circle cx="72.8" cy="45" r="1.8" fill="${glint}"/><path d="M43 37l10-3M77 37l-10-3" stroke="${k}" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="60" cy="59" rx="3.4" ry="4.3" fill="${k}"/></g>
<g class="f f1"><circle cx="49" cy="48" r="4" fill="${e}"/><circle cx="71" cy="48" r="4" fill="${e}"/><path d="M44 45.5h10M66 45.5h10M43 37l10 2M77 37l-10 2M51 59q3-3 6 0t6 0t6 0" stroke="${k}" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>
<g class="f f2"><path d="M42 36l12 5M78 36l-12 5" stroke="${k}" stroke-width="3.6" stroke-linecap="round"/><circle cx="49" cy="48" r="3.6" fill="${e}"/><circle cx="71" cy="48" r="3.6" fill="${e}"/><rect x="50" y="54" width="20" height="8" rx="2" fill="#fff" stroke="${k}" stroke-width="2"/><path d="M55 54v8M60 54v8M65 54v8" stroke="${k}" stroke-width="1.5"/></g>
<g class="f f3"><path d="M41 34l13 7M79 34l-13 7" stroke="${k}" stroke-width="4" stroke-linecap="round"/><path d="M44 47l9 2M76 47l-9 2" stroke="${e}" stroke-width="4" stroke-linecap="round"/><path d="M48 55q12-6 24 0q-2 13-12 13q-10 0-12-13z" fill="${k}"/><path d="M54 64q6-4 12 0" stroke="#ff6b6b" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
}

function charSVG(id: string): string {
  const s = SPECIES[id] ?? SPECIES.dino;
  const b = s.body ?? ROUND_BODY;
  const { c, d } = s;
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><rect class="chairb" x="24" y="34" width="72" height="64" rx="12"/>
<g class="char">${s.back ?? ''}<path d="${b}" fill="${c}" stroke="${d}" stroke-width="2.5" stroke-linejoin="round"/>${s.front ?? ''}<path class="tint" d="${b}"/>${faces(s.e ?? INK, INK)}
<path class="sweat" d="M89 29q-6 9 0 11q6-2 0-11z" fill="#7cc6ff"/><g class="steam"><circle cx="30" cy="22" r="6"/><circle cx="90" cy="18" r="7"/></g>
<path class="vein" d="M76 27q4 3 8 0M76 35q4-3 8 0M75 28q3 3 0 6M85 28q-3 3 0 6" stroke="#e0261b" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<g class="arm-up"><path d="M84 74Q100 54 97 27" stroke="${d}" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M84 74Q100 54 97 27" stroke="${c}" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="97" cy="22" r="7.5" fill="${c}" stroke="${d}" stroke-width="2.5"/></g></g>
<rect class="dk1" x="12" y="79" width="96" height="9" rx="3"/><rect class="dk2" x="18" y="88" width="84" height="32"/>
<g class="lap"><rect x="43" y="64" width="34" height="16" rx="2.5"/><circle cx="54.5" cy="72" r="1.7" fill="#EA4335"/><circle cx="58.5" cy="72" r="1.7" fill="#FBBC04"/><circle cx="62.5" cy="72" r="1.7" fill="#34A853"/><circle cx="66.5" cy="72" r="1.7" fill="#4285F4"/></g>
<circle cx="34" cy="81" r="6.5" fill="${c}" stroke="${d}" stroke-width="2.5"/><circle class="hand-r" cx="86" cy="81" r="6.5" fill="${c}" stroke="${d}" stroke-width="2.5"/>
<g class="bub-ok"><circle cx="102" cy="16" r="13" fill="#188038" stroke="#fff" stroke-width="3"/><path d="M96 16l4 4.5 8-8.5" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
<g class="bub-q"><circle cx="18" cy="16" r="13" fill="#FBBC04" stroke="#fff" stroke-width="3"/><text x="18" y="22.5" text-anchor="middle" font-size="19" font-weight="700" fill="#3a2a00" font-family="Fredoka,sans-serif">?</text></g>
<g class="bub-c"><circle cx="18" cy="16" r="13" fill="#1a73e8" stroke="#fff" stroke-width="3"/><circle cx="18" cy="11.5" r="3.2" fill="#fff"/><path d="M11.5 24q6.5-10 13 0z" fill="#fff"/></g></svg>`;
}

const cache: Record<string, string> = {};
/** SVG markup for a character, cached per species. */
export function characterSVG(id: string): string {
  return (cache[id] ??= charSVG(id));
}

export const EMPTY_SEAT_SVG =
  '<svg viewBox="0 0 120 120" aria-hidden="true"><rect class="chairb" x="24" y="34" width="72" height="64" rx="12"/><rect class="dk1" x="12" y="79" width="96" height="9" rx="3"/><rect class="dk2" x="18" y="88" width="84" height="32"/></svg>';
