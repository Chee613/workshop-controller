import { characterSVG, SPECIES, SPECIES_IDS } from '../characters';
import { createClassroom, STAGE_HTML } from '../classroom';
import { serverNow, signedIn } from '../firebase';
import {
  elapsed,
  formatStart,
  hasSteps,
  joinRoom,
  keepPresence,
  moveSeat,
  removePerson,
  seatName,
  seated,
  setStatus,
  stepLabel,
  watchRoom,
  type Room,
  type Seated
} from '../room';
import { countdown, esc, q, setClass, text } from '../util';

const NAME_KEY = 'workshop-room:name';
const SP_KEY = 'workshop-room:sp';

export function participantView(root: HTMLElement, code: string): () => void {
  let savedSp = SPECIES_IDS[0];
  let savedName = '';
  try {
    savedSp = localStorage.getItem(SP_KEY) ?? savedSp;
    savedName = localStorage.getItem(NAME_KEY) ?? '';
  } catch { /* private mode */ }

  root.innerHTML = `
  <main class="phone-page">
    <div class="phone" id="phone">
      <div class="scr" id="loading"><p class="muted">Finding room ${esc(code)}…</p></div>
      <div class="scr" id="join" hidden>
        <form id="joinForm" novalidate>
          <h1>Join <span id="jTitle">the workshop</span></h1>
          <p class="muted" id="jWhen">Room <b>${esc(code)}</b></p>
          <label for="jName">Your name</label>
          <input id="jName" maxlength="24" autocomplete="nickname" placeholder="Alex Tan" value="${esc(savedName)}">
          <fieldset><legend>Pick your character</legend><div class="picker">${SPECIES_IDS.map((id) => `<label class="pick"><input type="radio" name="sp" value="${id}"${id === savedSp ? ' checked' : ''}><span class="av st-work lv-0">${characterSVG(id)}</span>${SPECIES[id].n}</label>`).join('')}</div></fieldset>
          <p class="err" id="jErr" aria-live="polite"></p>
          <button class="big primary" type="submit" id="jBtn">Take a seat</button>
        </form>
      </div>
      <div class="scr room-scr" id="roomV" hidden>
        <div class="hazard" aria-hidden="true"></div>
        <div class="ph-top"><span id="pTitle"></span><span id="pStep"></span></div>
        <div class="prog" id="pProgBar" aria-hidden="true"><i id="pProg"></i></div>
        <div class="status-row">
          <span class="av" id="pAv"></span>
          <div class="alert" id="pAlert" aria-live="polite"></div>
        </div>
        <article class="step" id="pStepCard"><h3 id="sTitle"></h3><p id="sBody"></p><code id="sCode"></code></article>
        <div class="mini-room" id="pRoom">${STAGE_HTML}</div>
        <div class="movebar" id="moveBar" hidden><span id="moveTxt"></span><div><button class="primary" id="moveYes">Move here</button><button id="moveNo">Cancel</button></div></div>
        <p class="legend"><span><i class="lg-g"></i>Done</span><span><i class="lg-y"></i>Hand up</span><span><i class="lg-r"></i>Stuck a while</span><span id="pClass"></span></p>
        <small class="center">Tap an empty seat to move there.</small>
        <button class="leave" id="leave">Leave room</button>
        <div class="actions" id="actions">
          <button class="undo" id="bUndo" hidden>Undo, I'm not finished yet</button>
          <div class="act-row">
            <button class="b-done" id="bDone">I'm done</button>
            <button class="b-hand" id="bHand">Raise hand</button>
          </div>
        </div>
      </div>
      <div class="scr" id="ended" hidden>
        <h1>That's a wrap</h1>
        <p class="muted">The workshop is finished. Thanks for building along.</p>
        <span class="av st-done lv-0 big-av" id="eAv"></span>
      </div>
      <div class="confetti" id="conf" aria-hidden="true"></div>
    </div>
  </main>`;

  let room: Room | null = null;
  let uid = '';
  let wasSeated = false;
  let stopPresence: (() => void) | null = null;
  let avatarSp = '';
  let lastLevel = 0;
  let lastClaimed = false;
  let lastStepKey = 0;
  let wakeLock: { release(): Promise<void> } | null = null;
  const phone = q(root, '#phone');
  const classroom = createClassroom(q(root, '#pRoom'), { interactive: false, meUid: () => uid, emptySeats: true });
  let moveTo: number | null = null;
  const show = (id: 'loading' | 'join' | 'roomV' | 'ended') => {
    for (const s of ['loading', 'join', 'roomV', 'ended']) q(root, '#' + s).hidden = s !== id;
  };

  let unwatch = () => {};
  signedIn().then((u) => {
    uid = u.uid;
    unwatch = watchRoom(code, (r) => {
      room = r;
      render();
    });
  });
  const tick = setInterval(render, 500);

  const buzz = (pattern: number[]) => {
    try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
  };

  function me(): Seated | undefined {
    return room ? seated(room).find((x) => x.uid === uid) : undefined;
  }

  function render(): void {
    if (!room || !uid) return;
    if (!room.meta || !room.state) {
      show('loading');
      q(root, '#loading').innerHTML = `<h1>Room not found</h1><p class="muted">There's no room with the code ${esc(code)}. Check the screen at the front.</p><a class="big primary btn" href="/">Try another code</a>`;
      return;
    }
    text(q(root, '#jTitle'), room.meta.title);
    if (room.state.lobby && room.meta.startsAt) text(q(root, '#jWhen'), `Room ${code} · starts ${formatStart(room.meta.startsAt)}`);
    const m = me();
    if (!m) {
      if (wasSeated) {
        wasSeated = false;
        stopPresence?.();
        stopPresence = null;
        phone.className = 'phone';
        text(q(root, '#jErr'), 'You left your seat. Join again to rejoin the class.');
      }
      show('join');
      return;
    }
    if (!wasSeated) {
      wasSeated = true;
      stopPresence = keepPresence(code, uid);
      requestWakeLock();
    }
    if (room.state.finished) {
      if (q(root, '#ended').hidden) {
        q(root, '#eAv').innerHTML = characterSVG(m.p.sp);
        confetti();
      }
      phone.className = 'phone vd';
      show('ended');
      return;
    }
    show('roomV');
    updateRoom(room, m);
  }

  function updateRoom(r: Room, m: Seated): void {
    const steps = r.steps ?? [];
    const state = r.state!;
    const lobby = !!state.lobby;
    const step = steps[state.step];
    const all = seated(r);
    const everyone = all.filter((x) => x.online);
    const done = everyone.filter((x) => x.s === 'done').length;
    const hands = everyone.filter((x) => x.s === 'help');
    classroom.update(r, all);
    // A seat picked to move to, unless someone else has taken it meanwhile.
    if (moveTo !== null && r.seats?.[moveTo]) cancelMove();
    classroom.markSeat(moveTo);

    if (state.stepStartedAt !== lastStepKey) {
      lastStepKey = state.stepStartedAt;
      lastLevel = 0;
    }
    if (m.lv === 3 && lastLevel < 3) buzz([200, 100, 200, 100, 400]);
    else if (m.lv > lastLevel && m.lv >= 2) buzz([150]);
    lastLevel = m.lv;
    if (m.claimed && !lastClaimed) buzz([80, 60, 80]);
    lastClaimed = m.claimed;

    const vibe = lobby ? 'v0' : m.s === 'done' ? 'vd' : m.s === 'help' ? 'vh' : `v${m.lv}`;
    setClass(phone, `phone ${vibe}`);
    if (avatarSp !== m.p.sp) {
      avatarSp = m.p.sp;
      q(root, '#pAv').innerHTML = characterSVG(m.p.sp);
    }
    setClass(q(root, '#pAv'), `av st-${m.s} lv-${m.lv}${m.claimed ? ' claimed' : ''}`);
    text(q(root, '#pTitle'), `${m.p.name} · ${seatName(m.p.seat, r.meta!.cols)}`);
    text(q(root, '#pStep'), stepLabel(r));
    q(root, '#pProgBar').hidden = lobby || !hasSteps(r);
    q(root, '#pProg').style.width = `${((state.step + (m.s === 'done' ? 1 : 0)) / Math.max(1, steps.length)) * 100}%`;

    // The written step, when there is one. Without one the board says it all.
    q(root, '#pStepCard').hidden = lobby || !step;
    text(q(root, '#sTitle'), step?.t ?? '');
    text(q(root, '#sBody'), step?.b ?? '');
    const codeEl = q(root, '#sCode');
    text(codeEl, step?.c ?? '');
    codeEl.hidden = !step?.c;

    const left = everyone.length - done;
    const queuePos = hands.filter((x) => !x.claimed).sort((a, b) => a.since - b.since).findIndex((x) => x.uid === m.uid) + 1;
    const mins = Math.floor(elapsed(m.since) / 60000);
    const until = (r.meta!.startsAt ?? 0) - serverNow();
    const doneHint = hasSteps(r) ? "Work through the step, then tap I'm done." : "Follow the host, then tap I'm done when you've finished this step.";
    const alert = lobby
      ? until > 0 ? `You're in. The workshop starts in ${countdown(until)}.` : "You're in. Waiting for the host to start."
      : m.s === 'done'
        ? left ? `Nice work. Waiting for ${left} ${left === 1 ? 'other' : 'others'}.` : 'Everyone is done. The next step is coming.'
        : m.s === 'help'
          ? m.claimed ? 'Help is on the way to your seat.' : `Hand up. You're number ${queuePos} in the help queue.`
          : [
              doneHint,
              "Taking a while? That's normal. Raise your hand if you're stuck.",
              `You're falling behind: ${done} of ${everyone.length} are done.`,
              `SOS: stuck for ${mins} minutes. Raise your hand now.`
            ][m.lv];
    text(q(root, '#pAlert'), alert);

    q(root, '#actions').hidden = lobby;
    // Once done, the green button steps aside for a quiet undo.
    q(root, '#bDone').hidden = m.s === 'done';
    q(root, '#bUndo').hidden = m.s !== 'done';
    text(q(root, '#bHand'), m.s === 'help' ? 'Lower my hand' : 'Raise hand');
    text(q(root, '#pClass'), lobby ? `${everyone.length} seated` : `${done} of ${everyone.length} done`);
  }

  async function requestWakeLock(): Promise<void> {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
      wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
    } catch { /* not supported or denied */ }
  }

  function confetti(): void {
    const box = q(root, '#conf');
    const colors = ['#EA4335', '#FBBC04', '#34A853', '#4285F4'];
    box.innerHTML = Array.from({ length: 36 }, (_, i) => {
      const a = Math.random() * Math.PI * 2;
      const d = 90 + Math.random() * 170;
      return `<i style="background:${colors[i % 4]};--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d - 60)}px;--r:${Math.round(Math.random() * 720)}deg;animation-delay:${(Math.random() * 0.15).toFixed(2)}s"></i>`;
    }).join('');
    setTimeout(() => (box.innerHTML = ''), 1600);
  }

  const fail = (e: unknown) => text(q(root, '#pAlert'), e instanceof Error ? e.message : 'That did not save. Check your connection.');

  q<HTMLInputElement>(root, '#jName').addEventListener('input', () => text(q(root, '#jErr'), ''));
  q<HTMLFormElement>(root, '#joinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!room?.meta) return;
    const name = q<HTMLInputElement>(root, '#jName').value.trim();
    const sp = root.querySelector<HTMLInputElement>('input[name=sp]:checked')?.value ?? SPECIES_IDS[0];
    if (!name) return text(q(root, '#jErr'), 'Enter your name so mentors can find you.');
    try {
      localStorage.setItem(NAME_KEY, name);
      localStorage.setItem(SP_KEY, sp);
    } catch { /* private mode */ }
    const btn = q<HTMLButtonElement>(root, '#jBtn');
    btn.textContent = 'Finding a seat…';
    try {
      await joinRoom(code, room, name, sp);
    } catch (x) {
      text(q(root, '#jErr'), x instanceof Error ? x.message : 'Could not join. Try again.');
    }
    btn.textContent = 'Take a seat';
  });

  q(root, '#bDone').addEventListener('click', () => {
    const m = me();
    if (!m || !room || m.s === 'done' || room.state?.lobby) return;
    confetti();
    setStatus(code, room, uid, 'done', m.s).catch(fail);
  });
  q(root, '#bUndo').addEventListener('click', () => {
    const m = me();
    if (m && room && m.s === 'done') setStatus(code, room, uid, 'work', m.s).catch(fail);
  });
  q(root, '#bHand').addEventListener('click', () => {
    const m = me();
    if (m && room && !room.state?.lobby) setStatus(code, room, uid, m.s === 'help' ? 'work' : 'help', m.s).catch(fail);
  });
  // Changing seats: tap an empty seat, then confirm.
  function cancelMove(): void {
    moveTo = null;
    q(root, '#moveBar').hidden = true;
    classroom.markSeat(null);
  }
  classroom.floor.addEventListener('click', (e) => {
    const seat = (e.target as Element).closest<HTMLElement>('[data-seat]');
    if (!seat || !room?.meta || !me()) return;
    moveTo = Number(seat.dataset.seat);
    text(q(root, '#moveTxt'), `Move to ${seatName(moveTo, room.meta.cols)}?`);
    q(root, '#moveBar').hidden = false;
    classroom.markSeat(moveTo);
  });
  q(root, '#moveNo').addEventListener('click', cancelMove);
  q(root, '#moveYes').addEventListener('click', () => {
    if (moveTo === null || !room) return;
    const to = moveTo;
    cancelMove();
    moveSeat(code, room, uid, to).catch(fail);
  });

  q(root, '#leave').addEventListener('click', () => {
    const m = me();
    if (!m) return;
    stopPresence?.();
    stopPresence = null;
    removePerson(code, uid, m.p.seat).catch(fail);
  });

  const onVisible = () => {
    if (document.visibilityState === 'visible' && wasSeated) requestWakeLock();
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    clearInterval(tick);
    unwatch();
    stopPresence?.();
    wakeLock?.release().catch(() => {});
    document.removeEventListener('visibilitychange', onVisible);
  };
}
