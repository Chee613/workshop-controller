import { createRoom, normalizeCode, SIZES } from '../room';
import { usingEmulators } from '../firebase';
import { characterSVG, SPECIES_IDS } from '../characters';
import { esc, go, parseSteps, q, SAMPLE_STEPS } from '../util';

const HOSTED_KEY = 'workshop-room:hosted';

function hostedRooms(): { code: string; title: string }[] {
  try {
    return JSON.parse(localStorage.getItem(HOSTED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function homeView(root: HTMLElement): () => void {
  const parade = SPECIES_IDS.map((id, i) => `<span class="av ${i % 4 === 1 ? 'st-help' : i % 4 === 3 ? 'st-done' : 'st-work'} lv-0">${characterSVG(id)}</span>`).join('');
  const rooms = hostedRooms();
  root.innerHTML = `
  <main class="home">
    <header class="hero">
      <span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <h1>Workshop Room</h1>
      <p>Everyone takes a seat, works through each step and raises a hand when they're stuck. The room moves on when everyone's green.</p>
      <div class="parade" aria-hidden="true">${parade}</div>
    </header>
    <div class="home-cards">
      <form class="card" id="joinForm" novalidate>
        <h2>Join a room</h2>
        <label for="code">Room code</label>
        <input id="code" class="code-input" maxlength="6" autocomplete="off" spellcheck="false" placeholder="4K7QX2">
        <p class="err" id="joinErr" aria-live="polite"></p>
        <button class="big primary" type="submit">Join</button>
      </form>
      <form class="card" id="hostForm" novalidate>
        <h2>Host a workshop</h2>
        <label for="title">Workshop name</label>
        <input id="title" maxlength="80" value="Build your first AI agent">
        <label for="size">Classroom size</label>
        <select id="size">${SIZES.map((s) => `<option value="${s.id}"${s.id === '4x6' ? ' selected' : ''}>${s.label}</option>`).join('')}</select>
        <label for="steps">Steps</label>
        <textarea id="steps" rows="10" spellcheck="false">${esc(SAMPLE_STEPS)}</textarea>
        <small>One step per block: a title line, a description, then an optional line starting with $ for a command.</small>
        <p class="err" id="hostErr" aria-live="polite"></p>
        <button class="big primary" type="submit" id="hostBtn">Open the room</button>
      </form>
    </div>
    ${rooms.length ? `<section class="card"><h2>Rooms you host</h2><ul class="mine">${rooms.map((r) => `<li><a href="/host/${esc(r.code)}">${esc(r.title)}</a><code>${esc(r.code)}</code></li>`).join('')}</ul></section>` : ''}
    ${usingEmulators ? '<p class="devnote">Running on the local Firebase emulators. Rooms vanish when they stop.</p>' : ''}
  </main>`;

  const joinForm = q<HTMLFormElement>(root, '#joinForm');
  const codeIn = q<HTMLInputElement>(root, '#code');
  codeIn.addEventListener('input', () => {
    codeIn.value = normalizeCode(codeIn.value);
    q(root, '#joinErr').textContent = '';
  });
  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normalizeCode(codeIn.value);
    if (code.length !== 6) {
      q(root, '#joinErr').textContent = 'Room codes have 6 letters and numbers.';
      return;
    }
    go(`/r/${code}`);
  });

  const hostForm = q<HTMLFormElement>(root, '#hostForm');
  hostForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = q(root, '#hostErr');
    const title = q<HTMLInputElement>(root, '#title').value.trim();
    const steps = parseSteps(q<HTMLTextAreaElement>(root, '#steps').value);
    const size = SIZES.find((s) => s.id === q<HTMLSelectElement>(root, '#size').value) ?? SIZES[1];
    if (!title) return void (err.textContent = 'Give the workshop a name.');
    if (!steps.length) return void (err.textContent = 'Add at least one step.');
    const btn = q<HTMLButtonElement>(root, '#hostBtn');
    btn.textContent = 'Opening…';
    try {
      const code = await createRoom(title, size.rows, size.cols, steps);
      localStorage.setItem(HOSTED_KEY, JSON.stringify([{ code, title }, ...hostedRooms()].slice(0, 8)));
      go(`/host/${code}`);
    } catch (x) {
      err.textContent = x instanceof Error ? x.message : 'Could not open the room. Try again.';
      btn.textContent = 'Open the room';
    }
  });

  return () => {};
}
