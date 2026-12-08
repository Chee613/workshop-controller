import { createRoom, formatStart, isApprovedHost, normalizeCode, unlockHosting } from '../room';
import { sizePickerHTML, wireSizePicker } from '../sizepicker';
import { usingEmulators } from '../firebase';
import { characterSVG, SPECIES_IDS } from '../characters';
import { esc, go, parseSteps, q, SAMPLE_STEPS } from '../util';

const HOSTED_KEY = 'workshop-room:hosted';

export type HostedRoom = { code: string; title: string; key?: string; startsAt?: number };

export function hostedRooms(): HostedRoom[] {
  try {
    return JSON.parse(localStorage.getItem(HOSTED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

/** Remembers a room this browser hosts, so it shows under "Rooms you host". */
export function rememberHosted(room: HostedRoom): void {
  try {
    const old = hostedRooms().find((r) => r.code === room.code);
    const rest = hostedRooms().filter((r) => r.code !== room.code);
    localStorage.setItem(HOSTED_KEY, JSON.stringify([{ ...old, ...room }, ...rest].slice(0, 12)));
  } catch { /* private mode */ }
}

/** Drops a room from "Rooms you host" (this browser only). */
export function forgetHosted(code: string): void {
  try {
    localStorage.setItem(HOSTED_KEY, JSON.stringify(hostedRooms().filter((r) => r.code !== code)));
  } catch { /* private mode */ }
}

/** Value for a datetime-local input: tomorrow at 9:00 in the viewer's time zone. */
function defaultStart(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
}

/**
 * `join` is the public page at `/`: just the room code box, the one to share.
 * `host` is `/host`: open or schedule a room, and the rooms this browser hosts.
 */
export function homeView(root: HTMLElement, mode: 'join' | 'host'): () => void {
  const parade = SPECIES_IDS.map((id, i) => `<span class="av ${i % 4 === 1 ? 'st-help' : i % 4 === 3 ? 'st-done' : 'st-work'} lv-0">${characterSVG(id)}</span>`).join('');
  const rooms = hostedRooms();
  root.innerHTML = `
  <main class="home">
    <header class="hero">
      <span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <h1>${mode === 'host' ? 'Host a workshop' : 'Workshop Room'}</h1>
      <p>${mode === 'host'
        ? 'Open a classroom now or schedule one, then share its join link or QR code. Only the join link goes to participants.'
        : "Take a seat, work through each step and raise your hand when you're stuck. The room moves on when everyone's green."}</p>
      <div class="parade" aria-hidden="true">${parade}</div>
    </header>
    <div class="home-cards ${mode}">
      ${mode === 'join' ? `<form class="card" id="joinForm" novalidate>
        <h2>Join a room</h2>
        <label for="code">Room code</label>
        <input id="code" class="code-input" maxlength="6" autocomplete="off" spellcheck="false" placeholder="4K7QX2">
        <p class="err" id="joinErr" aria-live="polite"></p>
        <button class="big primary" type="submit">Join</button>
      </form>` : `<form class="card" id="unlockForm" hidden novalidate>
        <h2>Host access</h2>
        <p class="muted">Only workshop hosts can open classrooms. Enter the host access code once on this device.</p>
        <label for="hostCode">Host access code</label>
        <input id="hostCode" autocomplete="off" autocapitalize="off" spellcheck="false">
        <p class="err" id="unlockErr" aria-live="polite"></p>
        <button class="big primary" type="submit" id="unlockBtn">Unlock hosting</button>
        ${import.meta.env.DEV ? '<small>Local emulator code: <code>dev-host</code></small>' : ''}
      </form>
      <p class="muted" id="checking">Checking host access…</p>
      <form class="card" id="hostForm" hidden novalidate>
        <h2>New classroom</h2>
        <label for="title">Workshop name</label>
        <input id="title" maxlength="80" value="Build your first AI agent">
        ${sizePickerHTML('hostSize')}
        <fieldset class="choice"><legend>When</legend>
          <label><input type="radio" name="when" value="now" checked> Open it now</label>
          <label><input type="radio" name="when" value="later"> Schedule it</label>
        </fieldset>
        <div id="laterBox" class="stack" hidden>
          <label for="startsAt">Starts at</label>
          <input id="startsAt" type="datetime-local" value="${defaultStart()}">
          <small>People can take a seat early. The room waits in a lobby until you press Start.</small>
        </div>
        <fieldset class="choice"><legend>Steps</legend>
          <label><input type="radio" name="kind" value="written" checked> Write the steps</label>
          <label><input type="radio" name="kind" value="none"> No written steps</label>
        </fieldset>
        <div id="stepsBox" class="stack">
          <textarea id="steps" rows="9" spellcheck="false" aria-label="Steps">${esc(SAMPLE_STEPS)}</textarea>
          <small>One step per block: a title line, a description, then an optional line starting with $ for a command.</small>
        </div>
        <small id="noStepsNote" hidden>You guide out loud. People tap I'm done after each step and you move the room on.</small>
        <p class="err" id="hostErr" aria-live="polite"></p>
        <button class="big primary" type="submit" id="hostBtn">Open the room</button>
      </form>`}
    </div>
    ${mode === 'host' && rooms.length ? `<section class="card"><h2>Rooms you host</h2><ul class="mine">${rooms.map((r) => `<li><a href="/host/${esc(r.code)}${r.key ? `?key=${esc(r.key)}` : ''}">${esc(r.title)}</a><span>${r.startsAt ? esc(formatStart(r.startsAt)) + ' · ' : ''}<code>${esc(r.code)}</code><button class="link forget" data-forget="${esc(r.code)}" aria-label="Remove ${esc(r.title)} from this list">Remove</button></span></li>`).join('')}</ul></section>` : ''}
    ${usingEmulators ? '<p class="devnote">Running on the local Firebase emulators. Rooms vanish when they stop.</p>' : ''}
  </main>`;

  // Removing from the list keeps the room itself; delete it from its host page.
  root.querySelector('.mine')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-forget]');
    if (!b) return;
    forgetHosted(b.dataset.forget!);
    b.closest('li')?.remove();
    if (!root.querySelector('.mine li')) root.querySelector('.mine')?.closest('section')?.remove();
  });

  if (mode === 'join') wireJoin(root);
  else wireHost(root);
  return () => {};
}

function wireJoin(root: HTMLElement): void {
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
}

function wireHost(root: HTMLElement): void {
  const hostForm = q<HTMLFormElement>(root, '#hostForm');
  const unlockForm = q<HTMLFormElement>(root, '#unlockForm');
  const showForm = (approved: boolean) => {
    q(root, '#checking').hidden = true;
    unlockForm.hidden = approved;
    hostForm.hidden = !approved;
    if (!approved) q<HTMLInputElement>(root, '#hostCode').focus();
  };
  isApprovedHost().then(showForm, () => showForm(false));
  q(root, '#hostCode').addEventListener('input', () => (q(root, '#unlockErr').textContent = ''));
  unlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const accessCode = q<HTMLInputElement>(root, '#hostCode').value;
    if (!accessCode.trim()) return void (q(root, '#unlockErr').textContent = 'Enter the host access code.');
    const btn = q<HTMLButtonElement>(root, '#unlockBtn');
    btn.textContent = 'Checking…';
    try {
      await unlockHosting(accessCode);
      showForm(true);
    } catch {
      q(root, '#unlockErr').textContent = "That code isn't right. Ask the workshop organiser for it.";
    }
    btn.textContent = 'Unlock hosting';
  });

  const sizePicker = wireSizePicker(root, 'hostSize', { rows: 4, cols: 6 });
  const radio = (name: string) => hostForm.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)!.value;
  hostForm.addEventListener('change', () => {
    const later = radio('when') === 'later';
    const written = radio('kind') === 'written';
    q(root, '#laterBox').hidden = !later;
    q(root, '#stepsBox').hidden = !written;
    q(root, '#noStepsNote').hidden = written;
    q(root, '#hostBtn').textContent = later ? 'Schedule the room' : 'Open the room';
    q(root, '#hostErr').textContent = '';
  });

  hostForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = q(root, '#hostErr');
    const title = q<HTMLInputElement>(root, '#title').value.trim();
    const written = radio('kind') === 'written';
    const steps = written ? parseSteps(q<HTMLTextAreaElement>(root, '#steps').value) : [];
    const size = sizePicker.value();
    if (typeof size === 'string') return void (err.textContent = size);
    let startsAt: number | null = null;
    if (radio('when') === 'later') {
      startsAt = new Date(q<HTMLInputElement>(root, '#startsAt').value).getTime();
      if (!Number.isFinite(startsAt)) return void (err.textContent = 'Pick a date and time.');
      if (startsAt < Date.now()) return void (err.textContent = 'That time has passed. Pick a later one, or open it now.');
    }
    if (!title) return void (err.textContent = 'Give the workshop a name.');
    if (written && !steps.length) return void (err.textContent = 'Add at least one step, or choose No written steps.');
    const btn = q<HTMLButtonElement>(root, '#hostBtn');
    const label = btn.textContent;
    btn.textContent = 'Opening…';
    try {
      const { code, key } = await createRoom(title, size.rows, size.cols, steps, startsAt);
      rememberHosted({ code, title, key, ...(startsAt ? { startsAt } : {}) });
      go(`/host/${code}?share`);
    } catch (x) {
      err.textContent = x instanceof Error ? x.message : 'Could not open the room. Try again.';
      btn.textContent = label;
    }
  });
}
