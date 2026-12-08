import qrcode from 'qrcode-generator';
import { characterSVG, SPECIES } from '../characters';
import { createClassroom, STAGE_HTML } from '../classroom';
import { sizePickerHTML, wireSizePicker } from '../sizepicker';
import { SHARE_DIALOG_HTML, wireShare } from '../share';
import { serverNow, signedIn } from '../firebase';
import { forgetHosted, hostedRooms, rememberHosted } from './home';
import {
  addTestPeople,
  claimHelp,
  claimHost,
  deleteRoom,
  endWorkshop,
  formatStart,
  hasSteps,
  hostLink,
  isHostOf,
  setSchedule,
  startWorkshop,
  elapsed,
  finishStep,
  goToStep,
  joinLink,
  outsideSize,
  moveSeat,
  removePerson,
  renameRoom,
  resizeRoom,
  seatName,
  seated,
  setStatus,
  watchRoom,
  type Room,
  type Seated,
  type StatusKind
} from '../room';
import { countdown, esc, fmt, go, q, setClass, text, toLocalInput } from '../util';

const LABEL: Record<StatusKind, string> = { work: 'working', help: 'hand raised', done: 'done' };

export function hostView(root: HTMLElement, code: string): () => void {
  root.innerHTML = `
  <header class="top">
    <div class="brand"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div><div class="title-row"><h1 id="title">Workshop Room</h1><button class="link" id="rename" hidden>Rename</button></div>
      <form class="rename" id="renameForm" hidden><label for="newTitle" class="sr-only">Workshop name</label><input id="newTitle" maxlength="80" autocomplete="off"><button type="submit" class="primary">Save</button><button type="button" id="renameCancel">Cancel</button></form>
      <small><a href="/host">All your rooms</a></small></div></div>
    <div class="room"><div class="qr" id="qr" role="img" aria-label="QR code for the join link"></div>
      <div><small>Room code</small><div class="code">${esc(code)}</div><button class="link" id="copy">Copy join link</button> <button class="link" id="copyHost" hidden>Copy host link</button></div></div>
    <div class="ctrls">
      <button class="primary share-btn" id="shareOpen">Share invite</button>
      ${sizePickerHTML('size')}
      ${import.meta.env.DEV ? '<button id="bots">Add 6 test people</button>' : ''}
    </div>
  </header>
  <p class="banner" id="notHost" hidden>You're not the host of this room, so the controls won't work. <a href="/r/${esc(code)}">Join as a participant</a></p>
  <main class="host">
    <section class="main" aria-label="Classroom">
      ${STAGE_HTML}
      <div class="dock">
        <div>
          <div class="bar" aria-hidden="true"><i id="barG" class="g"></i><i id="barY" class="y"></i><i id="barR" class="r"></i></div>
          <div class="counts"><span class="cg"><b id="nG">0</b>done</span><span class="cr"><b id="nR">0</b>working</span><span class="cy"><b id="nY">0</b>need help</span><span class="ca"><b id="nA">0</b>away</span></div>
        </div>
        <div class="acts" id="runActs">
          <button id="prev">Back a step</button>
          <button id="next" class="locked">Next step</button>
          <button id="skip" class="hold"><span class="fill"></span><span>Hold to force skip</span></button>
          <button id="end" class="danger-text" hidden>End workshop</button>
        </div>
        <div class="lobby" id="lobbyBox" hidden>
          <div><b id="lobbyWhen"></b><small id="lobbyIn"></small></div>
          <form class="resched" id="resched"><label for="newStart">Move to</label><input id="newStart" type="datetime-local"><button type="submit">Save</button></form>
          <button class="primary" id="start">Start workshop</button>
        </div>
        <div class="manage" id="manage" hidden>
          <small id="manageNote"></small>
          <button class="danger-text" id="del">Delete room</button>
        </div>
        <p class="msg" id="msg" aria-live="polite"></p>
      </div>
    </section>
    <aside class="panels">
      <section class="card"><h2>Help queue</h2><ol class="list" id="queue"></ol></section>
      <section class="card"><h2>Selected seat</h2><div id="insp"></div></section>
      <section class="card"><h2>Step log</h2><ol class="list log" id="log"></ol></section>
    </aside>
  </main>
  ${SHARE_DIALOG_HTML}`;

  try {
    const qr = qrcode(0, 'M');
    qr.addData(joinLink(code));
    qr.make();
    q(root, '#qr').innerHTML = qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
  } catch {
    q(root, '#qr').textContent = code;
  }

  let room: Room | null = null;
  /** True once the first answer from the database arrives, even if the room is missing. */
  let loaded = false;
  let uid = '';
  let sel: string | null = null;
  let queueSig = 'init';
  let inspSig = '';
  let logSig = 'init';
  const classroom = createClassroom(q(root, '.main'), { interactive: true, emptySeats: true });
  /** Someone the host is moving: the next empty seat tapped becomes theirs. */
  let moving: string | null = null;
  const floor = classroom.floor;
  const msg = (t: string) => text(q(root, '#msg'), t);
  let hosting: boolean | null = null;
  const isHost = () => hosting === true || (!!room?.meta && room.meta.hostUid === uid);
  const guard = (): boolean => {
    if (isHost()) return true;
    msg("Only the room's host can do that. Open the room from its host link.");
    return false;
  };
  const failed = (e: unknown) => msg(e instanceof Error ? e.message : 'That did not save. Check your connection.');

  // A host link (?key=…) makes this browser a co-host. The key then leaves the
  // address bar, so it doesn't show on a projector or in a screenshot.
  // ?share (added right after a room is created) opens the invite panel once.
  const params = new URLSearchParams(location.search);
  const urlKey = params.get('key');
  let wantShare = params.has('share');
  let hostKey = urlKey ?? hostedRooms().find((r) => r.code === code)?.key ?? '';
  if (urlKey || wantShare) {
    const clean = new URL(location.href);
    clean.searchParams.delete('key');
    clean.searchParams.delete('share');
    history.replaceState(null, '', clean.pathname + clean.search);
  }
  const share = wireShare(root, code, () => room);
  q(root, '#shareOpen').addEventListener('click', () => share.open());

  let unwatch = () => {};
  signedIn().then((u) => {
    uid = u.uid;
    unwatch = watchRoom(code, async (r) => {
      room = r;
      loaded = true;
      if (hosting === null && r?.meta) {
        hosting = false;
        if (r.meta.hostUid !== uid && hostKey) await claimHost(code, hostKey).catch(() => msg("That host link didn't work. Ask the host for a fresh one."));
        hosting = await isHostOf(code, r).catch(() => false);
        if (hosting) rememberHosted({ code, title: r.meta.title, ...(hostKey ? { key: hostKey } : {}), ...(r.meta.startsAt ? { startsAt: r.meta.startsAt } : {}) });
        else hostKey = '';
      }
      render();
      if (wantShare && r?.meta) {
        wantShare = false;
        share.open();
      }
    });
  });
  const tick = setInterval(render, 500);

  function render(): void {
    if (!loaded) return;
    if (!room?.meta || !room.state) {
      root.querySelector('.host')!.innerHTML = `<section class="card notfound"><h2>Room ${esc(code)} doesn't exist</h2><p class="muted">Check the code, or <a href="/host">open a new room</a>.</p></section>`;
      return;
    }
    q(root, '#notHost').hidden = isHost();
    const r = room;
    const steps = r.steps ?? [];
    const state = r.state!;
    const people = seated(r);
    classroom.update(r, people, sel);
    text(q(root, '#title'), r.meta!.title);
    q(root, '#rename').hidden = !isHost() || !q(root, '#renameForm').hidden;
    document.title = `${r.meta!.title} · host`;
    // Follow size changes made elsewhere, unless the host is typing a custom size.
    const sizeNow = `${r.meta!.rows}x${r.meta!.cols}`;
    if (sizeNow !== shownSize && !sizePicker.isCustom()) sizePicker.set({ rows: r.meta!.rows, cols: r.meta!.cols });
    shownSize = sizeNow;

    let g = 0, y = 0, w = 0, away = 0;
    for (const x of people) {
      if (!x.online) away++;
      else if (x.s === 'done') g++;
      else if (x.s === 'help') y++;
      else w++;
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

    const allDone = present > 0 && g === present;
    const next = q(root, '#next');
    const last = hasSteps(r) && state.step >= steps.length - 1;
    setClass(next, allDone ? 'ready' : 'locked');
    text(next, state.finished ? 'Workshop finished' : !present ? 'Next step · nobody here yet' : allDone ? (last ? 'Finish workshop' : 'Next step') : `Next step · waiting for ${present - g}`);

    // Lobby: a scheduled room waits for Start. Rooms without written steps end by hand.
    q(root, '#lobbyBox').hidden = !state.lobby;
    q(root, '#runActs').hidden = !!state.lobby || !!state.finished;
    q(root, '#end').hidden = hasSteps(r);
    q(root, '#copyHost').hidden = !(hosting && hostKey);
    q(root, '#manage').hidden = !isHost() || !(state.finished || state.lobby);
    text(q(root, '#manageNote'), state.finished ? "Workshop finished. Delete the room to clear everyone's seats, statuses and the step log." : 'Not happening after all? Delete the scheduled room.');
    if (state.lobby) {
      const startsAt = r.meta!.startsAt;
      text(q(root, '#lobbyWhen'), startsAt ? `Scheduled for ${formatStart(startsAt)}` : 'Waiting to start');
      const until = startsAt ? startsAt - serverNow() : 0;
      text(q(root, '#lobbyIn'), `${present} seated · ${until > 0 ? 'starts in ' + countdown(until) : 'ready when you are'}`);
      const input = q<HTMLInputElement>(root, '#newStart');
      if (!input.value && startsAt) input.value = toLocalInput(startsAt);
    }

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
           <div class="acts">${x.s === 'done' ? '<button data-act="work">Not done</button>' : '<button data-act="done">Mark done</button>'}${x.s === 'help' ? '<button data-act="work">Lower hand</button>' : '<button data-act="help">Raise hand</button>'}<button data-act="move">Move seat</button><button class="danger-text" data-act="remove">Remove</button></div>`;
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
      ? entries.map((l) => `<li class="plain"><b>Step ${l.step + 1}${r.steps?.[l.step] ? ': ' + esc(r.steps[l.step].t) : ''}</b><small>${l.skipped ? `Force skipped · ${l.n - l.done} of ${l.n} not done` : `All ${l.n} done`} · ${fmt(l.took)}</small></li>`).join('')
      : '<li class="plain"><p class="muted">Finished steps show up here.</p></li>';
  }

  // Events
  q(root, '#start').addEventListener('click', () => {
    if (room && guard()) startWorkshop(code).then(() => msg('The workshop has started.'), failed);
  });

  q<HTMLFormElement>(root, '#resched').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!room || !guard()) return;
    const at = new Date(q<HTMLInputElement>(root, '#newStart').value).getTime();
    if (!Number.isFinite(at)) return msg('Pick a date and time.');
    setSchedule(code, at).then(() => {
      rememberHosted({ code, title: room!.meta!.title, startsAt: at });
      msg(`Moved to ${formatStart(at)}.`);
    }, failed);
  });

  // End workshop asks twice, since it can't be undone from the room.
  let endArmed = 0;
  q(root, '#end').addEventListener('click', () => {
    if (!room || !guard()) return;
    const b = q(root, '#end');
    if (Date.now() - endArmed > 4000) {
      endArmed = Date.now();
      b.textContent = 'Tap again to end';
      setTimeout(() => (b.textContent = 'End workshop'), 4000);
      return;
    }
    endWorkshop(code, room).then(() => msg('Workshop ended.'), failed);
  });

  // Rename: swaps the title for an inline field. Everyone in the room sees the new name at once.
  const renameForm = q<HTMLFormElement>(root, '#renameForm');
  const titleInput = q<HTMLInputElement>(root, '#newTitle');
  const closeRename = () => {
    renameForm.hidden = true;
    q(root, '#title').hidden = false;
    q(root, '#rename').hidden = !isHost();
  };
  q(root, '#rename').addEventListener('click', () => {
    if (!room?.meta || !guard()) return;
    titleInput.value = room.meta.title;
    renameForm.hidden = false;
    q(root, '#title').hidden = true;
    q(root, '#rename').hidden = true;
    titleInput.focus();
    titleInput.select();
  });
  q(root, '#renameCancel').addEventListener('click', closeRename);
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeRename();
  });
  renameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!room?.meta || !guard()) return;
    const title = titleInput.value.trim();
    if (!title) return msg('Give the workshop a name.');
    if (title === room.meta.title) return closeRename();
    renameRoom(code, title).then(() => {
      rememberHosted({ code, title });
      closeRename();
      msg(`Renamed to ${title}.`);
    }, failed);
  });

  // Delete room asks twice: it removes everything for good.
  let delArmed = 0;
  q(root, '#del').addEventListener('click', () => {
    if (!room || !guard()) return;
    const b = q(root, '#del');
    if (Date.now() - delArmed > 4000) {
      delArmed = Date.now();
      b.textContent = 'Tap again to delete for good';
      setTimeout(() => (b.textContent = 'Delete room'), 4000);
      return;
    }
    unwatch();
    deleteRoom(code).then(() => {
      forgetHosted(code);
      go('/host');
    }, (e) => {
      failed(e);
      unwatch = watchRoom(code, (r) => {
        room = r;
      loaded = true;
        render();
      });
    });
  });

  q(root, '#copyHost').addEventListener('click', () => {
    const link = hostLink(code, hostKey);
    navigator.clipboard.writeText(link).then(
      () => msg('Host link copied. Anyone with it can control this room, so share it only with co-hosts.'),
      () => msg(`Host link: ${link}`)
    );
  });

  floor.addEventListener('click', (e) => {
    const empty = (e.target as Element).closest<HTMLElement>('[data-seat]');
    if (empty) {
      if (!moving || !room) return msg('Select someone, then Move seat, to seat them here.');
      if (!guard()) return;
      const target = moving;
      const who = room.people?.[target]?.name ?? 'They';
      const to = Number(empty.dataset.seat);
      moving = null;
      moveSeat(code, room, target, to).then(() => msg(`${who} moved to ${seatName(to, room!.meta!.cols)}.`), failed);
      return;
    }
    const b = (e.target as Element).closest<HTMLElement>('[data-uid]');
    if (!b) return;
    if (moving) msg('');
    moving = null;
    sel = b.dataset.uid!;
    render();
  });

  q(root, '#insp').addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!a || !room || !guard()) return;
    const x = seated(room).find((p) => p.uid === sel);
    if (!x) return;
    const act = a.dataset.act!;
    if (act === 'move') {
      moving = x.uid;
      return msg(`Tap an empty seat to move ${x.p.name}.`);
    }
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

  function applySize(size: { rows: number; cols: number } | string): void {
    if (!room || !guard()) return;
    if (typeof size === 'string') return msg(size);
    if (size.rows === room.meta!.rows && size.cols === room.meta!.cols) return msg('The classroom is already that size.');
    const tooFar = outsideSize(room, size.rows, size.cols);
    if (tooFar) {
      sizePicker.set({ rows: room.meta!.rows, cols: room.meta!.cols });
      return msg(`${tooFar.p.name} sits outside that size. Pick a bigger room, or remove people from the back first.`);
    }
    resizeRoom(code, room, size.rows, size.cols).then(() => msg(`Classroom resized to ${size.rows * size.cols} seats.`), failed);
  }
  const sizePicker = wireSizePicker(root, 'size', { rows: 4, cols: 6 }, applySize);
  let shownSize = '';
  const applyBtn = document.createElement('button');
  applyBtn.textContent = 'Apply';
  applyBtn.addEventListener('click', () => applySize(sizePicker.value()));
  q(root, '#size .sp-slot').append(applyBtn);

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
