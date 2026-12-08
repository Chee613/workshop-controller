import qrcode from 'qrcode-generator';
import { characterSVG, EMPTY_SEAT_SVG, SPECIES } from '../characters';
import { signedIn } from '../firebase';
import {
  addTestPeople,
  claimHelp,
  elapsed,
  finishStep,
  goToStep,
  joinLink,
  outsideSize,
  removePerson,
  resizeRoom,
  seatName,
  seated,
  setStatus,
  SIZES,
  watchRoom,
  type Room,
  type Seated,
  type StatusKind
} from '../room';
import { esc, fmt, q, setClass, text } from '../util';

const LABEL: Record<StatusKind, string> = { work: 'working', help: 'hand raised', done: 'done' };

export function hostView(root: HTMLElement, code: string): () => void {
  root.innerHTML = `
  <header class="top">
    <div class="brand"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div><h1 id="title">Workshop Room</h1><small>Host view</small></div></div>
    <div class="room"><div class="qr" id="qr" role="img" aria-label="QR code for the join link"></div>
      <div><small>Room code</small><div class="code">${esc(code)}</div><button class="link" id="copy">Copy join link</button></div></div>
    <div class="ctrls">
      <label>Classroom size<select id="size">${SIZES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select></label>
      ${import.meta.env.DEV ? '<button id="bots">Add 6 test people</button>' : ''}
    </div>
  </header>
  <p class="banner" id="notHost" hidden>You're not the host of this room, so the controls won't work. <a href="/r/${esc(code)}">Join as a participant</a></p>
  <main class="host">
    <section class="main" aria-label="Classroom">
      <div class="stage" id="stage">
        <div class="wall">
          <svg class="bunting" aria-hidden="true"><defs><pattern id="bt" width="104" height="28" patternUnits="userSpaceOnUse"><path d="M2 3h22l-11 19z" fill="#EA4335"/><path d="M28 3h22l-11 19z" fill="#FBBC04"/><path d="M54 3h22l-11 19z" fill="#34A853"/><path d="M80 3h22l-11 19z" fill="#4285F4"/></pattern></defs><rect width="100%" height="28" fill="url(#bt)"/><rect width="100%" height="3" fill="#8a6a48"/></svg>
          <div class="win" aria-hidden="true"></div>
          <div class="board"><span id="stepNo"></span><b id="stepTitle"></b></div>
          <div class="clock"><div class="cface" aria-hidden="true"><i class="hm" id="hm"></i><i class="hs" id="hs"></i></div><b id="clockT">00:00</b><small>on this step</small></div>
        </div>
        <div class="floor" id="floor"></div>
        <div class="party">Everyone's green</div>
      </div>
      <div class="dock">
        <div>
          <div class="bar" aria-hidden="true"><i id="barG" class="g"></i><i id="barY" class="y"></i><i id="barR" class="r"></i></div>
          <div class="counts"><span class="cg"><b id="nG">0</b>done</span><span class="cr"><b id="nR">0</b>working</span><span class="cy"><b id="nY">0</b>need help</span><span class="ca"><b id="nA">0</b>away</span></div>
        </div>
        <div class="acts">
          <button id="prev">Back a step</button>
          <button id="next" class="locked">Next step</button>
          <button id="skip" class="hold"><span class="fill"></span><span>Hold to force skip</span></button>
        </div>
        <p class="msg" id="msg" aria-live="polite"></p>
      </div>
    </section>
    <aside class="panels">
      <section class="card"><h2>Help queue</h2><ol class="list" id="queue"></ol></section>
      <section class="card"><h2>Selected seat</h2><div id="insp"></div></section>
      <section class="card"><h2>Step log</h2><ol class="list log" id="log"></ol></section>
    </aside>
  </main>`;

  try {
    const qr = qrcode(0, 'M');
    qr.addData(joinLink(code));
    qr.make();
    q(root, '#qr').innerHTML = qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
  } catch {
    q(root, '#qr').textContent = code;
  }

  let room: Room | null = null;
  let uid = '';
  let sel: string | null = null;
  let layoutSig = '';
  let queueSig = 'init';
  let inspSig = '';
  let logSig = 'init';
  const seatEls = new Map<string, HTMLElement>();
  const floor = q(root, '#floor');
  const msg = (t: string) => text(q(root, '#msg'), t);
  const isHost = () => !!room?.meta && room.meta.hostUid === uid;
  const guard = (): boolean => {
    if (isHost()) return true;
    msg("Only the room's host can do that.");
    return false;
  };
  const failed = (e: unknown) => msg(e instanceof Error ? e.message : 'That did not save. Check your connection.');

  let unwatch = () => {};
  signedIn().then((u) => {
    uid = u.uid;
    unwatch = watchRoom(code, (r) => {
      room = r;
      render();
    });
  });
  const tick = setInterval(render, 500);

  function buildFloor(r: Room, people: Seated[]): void {
    const { rows, cols } = r.meta!;
    const bySeat = new Map(people.map((x) => [x.p.seat, x]));
    const sig = `${rows}x${cols}|` + people.map((x) => `${x.uid}:${x.p.seat}:${x.p.sp}:${x.p.name}`).sort().join();
    if (sig === layoutSig) return;
    layoutSig = sig;
    const fresh = new Set(people.map((x) => x.uid).filter((id) => !seatEls.has(id)));
    seatEls.clear();
    let html = '';
    // Back row on top, front row (A) nearest the host at the bottom.
    for (let r2 = rows - 1; r2 >= 0; r2--) {
      const pad = rows > 1 ? (r2 / (rows - 1)) * 7 : 0;
      html += `<div class="row" style="--c:${cols};--pad:${pad.toFixed(1)}%">`;
      for (let c = 0; c < cols; c++) {
        const x = bySeat.get(r2 * cols + c);
        html += x
          ? `<button class="seat" data-uid="${esc(x.uid)}">${characterSVG(x.p.sp)}<span class="nm">${esc(x.p.name)}</span><span class="tm"></span></button>`
          : `<div class="seat empty" aria-hidden="true">${EMPTY_SEAT_SVG}</div>`;
      }
      html += '</div>';
    }
    floor.innerHTML = html;
    floor.querySelectorAll<HTMLElement>('[data-uid]').forEach((el) => {
      const id = el.dataset.uid!;
      seatEls.set(id, el);
      if (fresh.has(id) && layoutSig) el.dataset.arrive = String(performance.now() + 700);
    });
  }

  function render(): void {
    if (!room) return;
    if (!room.meta || !room.state) {
      root.querySelector('.host')!.innerHTML = `<section class="card notfound"><h2>Room ${esc(code)} doesn't exist</h2><p class="muted">Check the code, or <a href="/">open a new room</a>.</p></section>`;
      return;
    }
    q(root, '#notHost').hidden = isHost();
    const r = room;
    const steps = r.steps ?? [];
    const state = r.state!;
    const people = seated(r);
    buildFloor(r, people);
    text(q(root, '#title'), r.meta!.title);
    document.title = `${r.meta!.title} · host`;
    q<HTMLSelectElement>(root, '#size').value = `${r.meta!.rows}x${r.meta!.cols}`;

    const now = performance.now();
    let g = 0, y = 0, w = 0, away = 0;
    for (const x of people) {
      if (!x.online) away++;
      else if (x.s === 'done') g++;
      else if (x.s === 'help') y++;
      else w++;
      const el = seatEls.get(x.uid);
      if (!el) continue;
      const arriving = Number(el.dataset.arrive ?? 0) > now;
      setClass(el, `seat st-${x.s} lv-${x.online ? x.lv : 0}${x.claimed ? ' claimed' : ''}${x.online ? '' : ' away'}${sel === x.uid ? ' sel' : ''}${arriving ? ' arrive' : ''}`);
      text(el.lastElementChild!, !x.online ? 'away' : x.s === 'done' ? `done ${fmt(x.took)}` : fmt(elapsed(x.since)));
      const label = `${x.p.name}, ${x.online ? LABEL[x.s] : 'away'}${x.lv >= 2 && x.online ? ', frustrated' : ''}`;
      if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    }
    const present = g + y + w;
    text(q(root, '#nG'), String(g));
    text(q(root, '#nY'), String(y));
    text(q(root, '#nR'), String(w));
    text(q(root, '#nA'), String(away));
    const pct = (n: number) => (present ? (n / present) * 100 : 0) + '%';
    q(root, '#barG').style.width = pct(g);
    q(root, '#barY').style.width = pct(y);
    q(root, '#barR').style.width = pct(w);

    const step = steps[state.step];
    const el = elapsed(state.stepStartedAt);
    text(q(root, '#stepNo'), state.finished ? 'All steps finished' : `Step ${state.step + 1} of ${steps.length}`);
    text(q(root, '#stepTitle'), state.finished ? 'Workshop complete' : step?.t ?? '');
    text(q(root, '#clockT'), fmt(el));
    q(root, '#hs').style.transform = `rotate(${((el / 1000) % 60) * 6}deg)`;
    q(root, '#hm').style.transform = `rotate(${((el / 60000) % 60) * 6}deg)`;

    const allDone = present > 0 && g === present;
    q(root, '#stage').classList.toggle('all', allDone && !state.finished);
    const next = q(root, '#next');
    const last = state.step >= steps.length - 1;
    setClass(next, allDone ? 'ready' : 'locked');
    text(next, state.finished ? 'Workshop finished' : !present ? 'Next step · nobody here yet' : allDone ? (last ? 'Finish workshop' : 'Next step') : `Next step · waiting for ${present - g}`);

    renderQueue(r, people);
    renderInspector(r, people);
    renderLog(r);
  }

  function avatar(x: Seated): string {
    return `<span class="av st-${x.s} lv-${x.lv}${x.claimed ? ' claimed' : ''}">${characterSVG(x.p.sp)}</span>`;
  }

  function renderQueue(r: Room, people: Seated[]): void {
    const box = q(root, '#queue');
    const hands = people.filter((x) => x.s === 'help' && x.online).sort((a, b) => a.since - b.since);
    const sig = hands.map((x) => `${x.uid}${x.claimed ? 'c' : ''}${x.lv}`).join();
    if (sig !== queueSig) {
      queueSig = sig;
      box.innerHTML = hands.length
        ? hands.map((x) => `<li>${avatar(x)}<div><b>${esc(x.p.name)}</b><small>${seatName(x.p.seat, r.meta!.cols)} · <span data-wait="${esc(x.uid)}"></span></small></div>${x.claimed ? `<button data-resolve="${esc(x.uid)}">Resolved</button>` : `<button class="primary" data-claim="${esc(x.uid)}">On my way</button>`}</li>`).join('')
        : '<li class="plain"><p class="muted">No hands up right now.</p></li>';
    }
    for (const x of hands) {
      const span = box.querySelector(`[data-wait="${CSS.escape(x.uid)}"]`);
      if (span) text(span, x.claimed ? 'help is on the way' : `waiting ${fmt(elapsed(x.since))}`);
    }
  }

  function renderInspector(r: Room, people: Seated[]): void {
    const box = q(root, '#insp');
    const x = people.find((p) => p.uid === sel);
    const sig = x ? [x.uid, x.s, x.claimed, x.lv, x.online].join() : 'none';
    if (sig !== inspSig) {
      inspSig = sig;
      box.innerHTML = !x
        ? '<p class="muted">Tap a character in the classroom to check on them.</p>'
        : `<div class="insp">${avatar(x)}<div><b>${esc(x.p.name)}</b><small>${SPECIES[x.p.sp]?.n ?? ''} · ${seatName(x.p.seat, r.meta!.cols)}</small><small id="iT"></small></div></div>
           <div class="acts">${x.s === 'done' ? '<button data-act="work">Not done</button>' : '<button data-act="done">Mark done</button>'}${x.s === 'help' ? '<button data-act="work">Lower hand</button>' : '<button data-act="help">Raise hand</button>'}<button class="danger-text" data-act="remove">Remove</button></div>`;
    }
    const t = box.querySelector('#iT');
    if (x && t) text(t, `${x.online ? LABEL[x.s] : 'away'} · ${x.s === 'done' ? 'took ' + fmt(x.took) : fmt(elapsed(x.since))}`);
  }

  function renderLog(r: Room): void {
    const entries = Object.values(r.log ?? {}).sort((a, b) => a.at - b.at);
    const sig = entries.map((l) => l.at).join();
    if (sig === logSig) return;
    logSig = sig;
    q(root, '#log').innerHTML = entries.length
      ? entries.map((l) => `<li class="plain"><b>Step ${l.step + 1}: ${esc(r.steps?.[l.step]?.t ?? '')}</b><small>${l.skipped ? `Force skipped · ${l.n - l.done} of ${l.n} not done` : `All ${l.n} done`} · ${fmt(l.took)}</small></li>`).join('')
      : '<li class="plain"><p class="muted">Finished steps show up here.</p></li>';
  }

  // Events
  floor.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-uid]');
    if (!b) return;
    sel = b.dataset.uid!;
    render();
  });

  q(root, '#insp').addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!a || !room || !guard()) return;
    const x = seated(room).find((p) => p.uid === sel);
    if (!x) return;
    const act = a.dataset.act!;
    if (act === 'remove') {
      sel = null;
      removePerson(code, x.uid, x.p.seat).catch(failed);
    } else setStatus(code, room, x.uid, act as StatusKind, x.s).catch(failed);
  });

  q(root, '#queue').addEventListener('click', (e) => {
    const t = e.target as Element;
    const claim = t.closest<HTMLElement>('[data-claim]');
    const resolve = t.closest<HTMLElement>('[data-resolve]');
    if ((!claim && !resolve) || !room || !guard()) return;
    const x = seated(room).find((p) => p.uid === (claim ?? resolve)!.dataset[claim ? 'claim' : 'resolve']);
    if (!x) return;
    (claim ? claimHelp(code, room, x) : setStatus(code, room, x.uid, 'work', x.s)).catch(failed);
  });

  q(root, '#next').addEventListener('click', () => {
    if (!room || !guard() || room.state?.finished) return;
    const present = seated(room).filter((x) => x.online);
    const left = present.filter((x) => x.s !== 'done').length;
    if (present.length && !left) {
      finishStep(code, room, false).then(() => msg('On to the next step.'), failed);
      return;
    }
    const b = q(root, '#next');
    b.classList.remove('nudge');
    void b.offsetWidth;
    b.classList.add('nudge');
    msg(present.length ? `${left} ${left === 1 ? "person isn't" : "people aren't"} done yet. Help them, or hold Force skip.` : 'Nobody has joined yet. Share the room code.');
  });

  q(root, '#prev').addEventListener('click', () => {
    if (!room || !guard()) return;
    const step = room.state!.step;
    if (!step && !room.state!.finished) return msg("You're already on step 1.");
    goToStep(code, room.state!.finished ? step : step - 1).then(() => msg('Back a step. Everyone starts it again.'), failed);
  });

  const skip = q(root, '#skip');
  let hold: number | undefined;
  let justSkipped = false;
  const holdStart = () => {
    if (hold !== undefined) return;
    skip.classList.add('on');
    hold = window.setTimeout(() => {
      hold = undefined;
      skip.classList.remove('on');
      justSkipped = true;
      if (!room || !guard() || room.state?.finished) return;
      const left = seated(room).filter((x) => x.online && x.s !== 'done').length;
      finishStep(code, room, true).then(() => msg(`Skipped with ${left} not done. Everyone moves on together.`), failed);
    }, 1200);
  };
  const holdStop = () => {
    if (hold === undefined) return;
    clearTimeout(hold);
    hold = undefined;
    skip.classList.remove('on');
  };
  skip.addEventListener('pointerdown', holdStart);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) skip.addEventListener(ev, holdStop);
  skip.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      holdStart();
    }
  });
  skip.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') holdStop();
  });
  skip.addEventListener('click', () => {
    if (justSkipped) justSkipped = false;
    else msg('Press and hold for a second to force skip.');
  });

  q<HTMLSelectElement>(root, '#size').addEventListener('change', (e) => {
    if (!room || !guard()) return;
    const size = SIZES.find((s) => s.id === (e.target as HTMLSelectElement).value)!;
    const tooFar = outsideSize(room, size.rows, size.cols);
    if (tooFar) {
      (e.target as HTMLSelectElement).value = `${room.meta!.rows}x${room.meta!.cols}`;
      return msg(`${tooFar.p.name} sits outside that size. Pick a bigger room, or remove people from the back first.`);
    }
    resizeRoom(code, room, size.rows, size.cols).catch(failed);
  });

  q(root, '#copy').addEventListener('click', () => {
    navigator.clipboard.writeText(joinLink(code)).then(
      () => msg('Join link copied.'),
      () => msg(`Join link: ${joinLink(code)}`)
    );
  });

  root.querySelector('#bots')?.addEventListener('click', () => {
    if (room && guard()) addTestPeople(code, room, 6).catch(failed);
  });

  return () => {
    clearInterval(tick);
    unwatch();
  };
}
