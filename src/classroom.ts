import { characterSVG, EMPTY_SEAT_SVG } from './characters';
import { serverNow } from './firebase';
import { elapsed, hasSteps, seatName, stepLabel, type Room, type Seated, type StatusKind } from './room';
import { countdown, esc, fmt, q, setClass, text } from './util';

const LABEL: Record<StatusKind, string> = { work: 'working', help: 'hand raised', done: 'done' };

/** The classroom scene: back wall with the step on the board, then rows of desks. */
export const STAGE_HTML = `
<div class="stage">
  <div class="wall">
    <svg class="bunting" aria-hidden="true"><defs><pattern id="bt" width="104" height="28" patternUnits="userSpaceOnUse"><path d="M2 3h22l-11 19z" fill="#EA4335"/><path d="M28 3h22l-11 19z" fill="#FBBC04"/><path d="M54 3h22l-11 19z" fill="#34A853"/><path d="M80 3h22l-11 19z" fill="#4285F4"/></pattern></defs><rect width="100%" height="28" fill="url(#bt)"/><rect width="100%" height="3" fill="#8a6a48"/></svg>
    <div class="win" aria-hidden="true"></div>
    <div class="board"><span class="stepNo"></span><b class="stepTitle"></b></div>
    <div class="clock"><div class="cface" aria-hidden="true"><i class="hm"></i><i class="hs"></i></div><b class="clockT">00:00</b><small class="clockS">on this step</small></div>
  </div>
  <div class="floor"></div>
  <div class="party">Everyone's green</div>
</div>`;

export type Classroom = {
  floor: HTMLElement;
  update(room: Room, people: Seated[], sel?: string | null): void;
  /** Outlines one empty seat (the one about to be moved to), or none. */
  markSeat(seat: number | null): void;
};

/**
 * Draws and updates a classroom inside an element holding STAGE_HTML.
 * `interactive` makes seats buttons (host); otherwise they are read-only.
 * `meUid` marks the viewer's own seat. `emptySeats` makes empty seats tappable
 * buttons (data-seat), for moving someone there.
 */
export function createClassroom(
  holder: HTMLElement,
  opts: { interactive: boolean; meUid?: () => string; emptySeats?: boolean }
): Classroom {
  const stage = q(holder, '.stage');
  const floor = q(stage, '.floor');
  const seatEls = new Map<string, HTMLElement>();
  let layoutSig = '';

  function build(room: Room, people: Seated[]): void {
    const { rows, cols } = room.meta!;
    const me = opts.meUid?.() ?? '';
    const bySeat = new Map(people.map((x) => [x.p.seat, x]));
    const sig = `${rows}x${cols}|${me}|` + people.map((x) => `${x.uid}:${x.p.seat}:${x.p.sp}:${x.p.name}`).sort().join();
    if (sig === layoutSig) return;
    const firstBuild = !layoutSig;
    layoutSig = sig;
    const fresh = new Set(people.map((x) => x.uid).filter((id) => !seatEls.has(id)));
    seatEls.clear();
    const tag = opts.interactive ? 'button' : 'div';
    let html = '';
    // Back row on top, front row (A) nearest the host at the bottom.
    for (let r = rows - 1; r >= 0; r--) {
      const pad = rows > 1 ? (r / (rows - 1)) * 7 : 0;
      html += `<div class="row" style="--c:${cols};--pad:${pad.toFixed(1)}%">`;
      for (let c = 0; c < cols; c++) {
        const x = bySeat.get(r * cols + c);
        html += x
          ? `<${tag} class="seat" data-uid="${esc(x.uid)}"${opts.interactive ? '' : ' role="img"'}>${characterSVG(x.p.sp)}<span class="nm">${x.uid === me ? 'You' : esc(x.p.name)}</span><span class="tm"></span></${tag}>`
          : opts.emptySeats
            ? `<button class="seat empty" data-seat="${r * cols + c}" aria-label="Empty seat, ${seatName(r * cols + c, cols)}">${EMPTY_SEAT_SVG}</button>`
            : `<div class="seat empty" aria-hidden="true">${EMPTY_SEAT_SVG}</div>`;
      }
      html += '</div>';
    }
    floor.innerHTML = html;
    floor.querySelectorAll<HTMLElement>('[data-uid]').forEach((el) => {
      const id = el.dataset.uid!;
      seatEls.set(id, el);
      if (fresh.has(id) || firstBuild) el.dataset.arrive = String(performance.now() + 700);
    });
  }

  function update(room: Room, people: Seated[], sel: string | null = null): void {
    build(room, people);
    const me = opts.meUid?.() ?? '';
    const now = performance.now();
    let present = 0;
    let done = 0;
    for (const x of people) {
      if (x.online) {
        present++;
        if (x.s === 'done') done++;
      }
      const el = seatEls.get(x.uid);
      if (!el) continue;
      const arriving = Number(el.dataset.arrive ?? 0) > now;
      setClass(el, `seat st-${x.s} lv-${x.online ? x.lv : 0}${x.claimed ? ' claimed' : ''}${x.online ? '' : ' away'}${x.uid === me ? ' me' : ''}${sel === x.uid ? ' sel' : ''}${arriving ? ' arrive' : ''}`);
      text(el.lastElementChild!, !x.online ? 'away' : x.s === 'done' ? `done ${fmt(x.took)}` : fmt(elapsed(x.since)));
      const label = `${x.uid === me ? 'You' : x.p.name}, ${x.online ? LABEL[x.s] : 'away'}${x.lv >= 2 && x.online ? ', frustrated' : ''}`;
      if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    }

    const steps = room.steps ?? [];
    const state = room.state!;
    const el = state.lobby ? 0 : elapsed(state.stepStartedAt);
    const until = (room.meta!.startsAt ?? 0) - serverNow();
    text(q(stage, '.stepNo'), stepLabel(room));
    text(
      q(stage, '.stepTitle'),
      state.finished ? 'Workshop complete'
        : state.lobby ? room.meta!.title
        : hasSteps(room) ? steps[state.step]?.t ?? ''
        : 'Follow along with the host'
    );
    text(q(stage, '.clockT'), state.lobby ? (until > 0 ? countdown(until) : 'Soon') : fmt(el));
    text(q(stage, '.clockS'), state.lobby ? 'to start' : 'on this step');
    q(stage, '.hs').style.transform = `rotate(${((el / 1000) % 60) * 6}deg)`;
    q(stage, '.hm').style.transform = `rotate(${((el / 60000) % 60) * 6}deg)`;
    stage.classList.toggle('all', present > 0 && done === present && !state.finished && !state.lobby);
  }

  function markSeat(seat: number | null): void {
    floor.querySelectorAll('.seat.empty.mark').forEach((el) => el.classList.remove('mark'));
    if (seat !== null) floor.querySelector(`[data-seat="${seat}"]`)?.classList.add('mark');
  }

  return { floor, update, markSeat };
}
