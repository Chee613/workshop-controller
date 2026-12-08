import {
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  runTransaction,
  serverTimestamp,
  set,
  update
} from 'firebase/database';
import { db, serverNow, signedIn } from './firebase';
import { SPECIES_IDS } from './characters';

export type StatusKind = 'work' | 'help' | 'done';
export type Step = { t: string; b: string; c?: string };
export type Meta = { hostUid: string; title: string; rows: number; cols: number; createdAt: number };
export type State = { step: number; stepStartedAt: number; finished?: boolean };
export type Person = { name: string; sp: string; seat: number; online?: boolean; joinedAt?: number; bot?: boolean };
/** `k` ties a status to one run of a step (the step's start time), so old answers never leak into a new step. */
export type Status = { s: StatusKind; k: number; at: number; claimedBy?: string; claimedAt?: number };
export type LogEntry = { step: number; n: number; done: number; skipped: boolean; took: number; at: number };
export type Room = {
  meta?: Meta;
  steps?: Step[];
  state?: State;
  people?: Record<string, Person>;
  status?: Record<string, Status>;
  seats?: Record<string, string>;
  log?: Record<string, LogEntry>;
};

/** One participant as everyone should see them right now. */
export type Seated = {
  uid: string;
  p: Person;
  s: StatusKind;
  since: number;
  took: number;
  claimed: boolean;
  online: boolean;
  lv: number;
};

export const SIZES = [
  { id: '3x4', label: 'Small · 12 seats', rows: 3, cols: 4 },
  { id: '4x6', label: 'Medium · 24 seats', rows: 4, cols: 6 },
  { id: '5x8', label: 'Large · 40 seats', rows: 5, cols: 8 },
  { id: '6x10', label: 'Hall · 60 seats', rows: 6, cols: 10 }
];

/** Minutes on a step before a character gets annoyed, frustrated, then melts down. */
const WORK_LEVELS = [5, 9, 13];
/** Minutes with a hand up, unanswered, before the same. */
const HELP_LEVELS = [2, 4, 6];

/** Dev only: `?warp=20` makes the clock 20 times faster, to see moods change quickly. */
const warp = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('warp')) || 1 : 1;
export const elapsed = (from: number): number => Math.max(0, serverNow() - from) * warp;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
export const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const joinLink = (code: string) => `${location.origin}/r/${code}`;
export const seatName = (seat: number, cols: number) =>
  `Row ${String.fromCharCode(65 + Math.floor(seat / cols))}, seat ${(seat % cols) + 1}`;

const roomRef = (code: string, path = '') => ref(db, `rooms/${code}${path ? '/' + path : ''}`);

export function watchRoom(code: string, cb: (room: Room | null) => void): () => void {
  return onValue(roomRef(code), (snap) => cb(snap.val()));
}

export async function createRoom(title: string, rows: number, cols: number, steps: Step[]): Promise<string> {
  const user = await signedIn();
  for (let tries = 0; tries < 6; tries++) {
    const code = newCode();
    if ((await get(roomRef(code, 'meta'))).exists()) continue;
    await update(roomRef(code), {
      meta: { hostUid: user.uid, title, rows, cols, createdAt: serverTimestamp() },
      steps,
      state: { step: 0, stepStartedAt: serverTimestamp() }
    });
    return code;
  }
  throw new Error('Could not find a free room code. Try again.');
}

/** Everyone in the room with their live status and mood. */
export function seated(room: Room): Seated[] {
  const k = room.state?.stepStartedAt ?? 0;
  const list: Seated[] = [];
  for (const [uid, p] of Object.entries(room.people ?? {})) {
    if (!p || typeof p.name !== 'string' || typeof p.seat !== 'number') continue;
    const st = room.status?.[uid];
    const current = st && st.k === k;
    list.push({
      uid,
      p,
      s: current ? st.s : 'work',
      since: current ? st.at : Math.max(k, p.joinedAt ?? k),
      took: current && st.s === 'done' ? st.at - k : 0,
      claimed: !!(current && st.s === 'help' && st.claimedBy),
      online: p.online !== false,
      lv: 0
    });
  }
  const present = list.filter((x) => x.online);
  const frac = present.length ? present.filter((x) => x.s === 'done').length / present.length : 0;
  for (const x of list) x.lv = mood(x, frac);
  return list;
}

function mood(x: Seated, fracDone: number): number {
  if (x.s === 'done') return 0;
  const min = elapsed(x.since) / 60000;
  const t = x.s === 'help' ? HELP_LEVELS : WORK_LEVELS;
  let lv = min >= t[2] ? 3 : min >= t[1] ? 2 : min >= t[0] ? 1 : 0;
  // Being behind most of the room stings more.
  if (x.s === 'work' && fracDone >= 0.6 && min >= 2 && lv < 3) lv++;
  if (x.claimed) lv = Math.min(lv, 1);
  return lv;
}

export async function joinRoom(code: string, room: Room, name: string, sp: string): Promise<number> {
  const user = await signedIn();
  const meta = room.meta!;
  const total = meta.rows * meta.cols;
  // Front row first: seat 0 is row A, nearest the host.
  for (let seat = 0; seat < total; seat++) {
    if (room.seats?.[seat]) continue;
    const res = await runTransaction(roomRef(code, `seats/${seat}`), (cur) => (cur === null ? user.uid : undefined));
    if (!res.committed) continue;
    await set(roomRef(code, `people/${user.uid}`), { name, sp, seat, online: true, joinedAt: serverTimestamp() });
    return seat;
  }
  throw new Error('This classroom is full. Ask the host for a bigger room.');
}

/** Marks this participant online, and offline when their connection drops. */
export function keepPresence(code: string, uid: string): () => void {
  const online = roomRef(code, `people/${uid}/online`);
  const off = onValue(ref(db, '.info/connected'), (snap) => {
    if (!snap.val()) return;
    onDisconnect(online).set(false).then(() => set(online, true));
  });
  return () => {
    off();
    onDisconnect(online).cancel();
  };
}

export function setStatus(code: string, room: Room, uid: string, s: StatusKind, prev: StatusKind): Promise<void> {
  const k = room.state!.stepStartedAt;
  // Undoing "done" goes back to working since the step began, not since now.
  const at = s === 'work' && prev === 'done' ? k : serverTimestamp();
  return set(roomRef(code, `status/${uid}`), { s, k, at });
}

export function claimHelp(code: string, room: Room, x: Seated): Promise<void> {
  return set(roomRef(code, `status/${x.uid}`), {
    s: 'help',
    k: room.state!.stepStartedAt,
    at: x.since,
    claimedBy: 'host',
    claimedAt: serverTimestamp()
  });
}

export function goToStep(code: string, step: number): Promise<void> {
  return set(roomRef(code, 'state'), { step, stepStartedAt: serverTimestamp() });
}

export async function finishStep(code: string, room: Room, skipped: boolean): Promise<void> {
  const people = seated(room).filter((x) => x.online);
  const state = room.state!;
  await push(roomRef(code, 'log'), {
    step: state.step,
    n: people.length,
    done: people.filter((x) => x.s === 'done').length,
    skipped,
    took: serverNow() - state.stepStartedAt,
    at: serverTimestamp()
  });
  const last = state.step >= (room.steps?.length ?? 1) - 1;
  if (last) await set(roomRef(code, 'state'), { ...state, finished: true });
  else await goToStep(code, state.step + 1);
}

export function removePerson(code: string, uid: string, seat: number): Promise<void> {
  return update(roomRef(code), { [`people/${uid}`]: null, [`status/${uid}`]: null, [`seats/${seat}`]: null });
}

/** Changes the classroom size, keeping everyone at the same row and column. */
export function resizeRoom(code: string, room: Room, rows: number, cols: number): Promise<void> {
  const oldCols = room.meta!.cols;
  const changes: Record<string, unknown> = { 'meta/rows': rows, 'meta/cols': cols };
  for (const old of Object.keys(room.seats ?? {})) changes[`seats/${old}`] = null;
  for (const x of seated(room)) {
    const seat = Math.floor(x.p.seat / oldCols) * cols + (x.p.seat % oldCols);
    changes[`seats/${seat}`] = x.uid;
    changes[`people/${x.uid}/seat`] = seat;
  }
  return update(roomRef(code), changes);
}

/** Whether everyone seated still fits after a resize. Returns who doesn't. */
export function outsideSize(room: Room, rows: number, cols: number): Seated | undefined {
  const oldCols = room.meta!.cols;
  return seated(room).find((x) => Math.floor(x.p.seat / oldCols) >= rows || x.p.seat % oldCols >= cols);
}

const BOT_NAMES = ['Aina', 'Ben', 'Chloe', 'Dev', 'Ema', 'Farah', 'Hiro', 'Jia', 'Kai', 'Lina', 'Mei', 'Omar', 'Priya', 'Raj', 'Sara', 'Theo', 'Wei', 'Yusuf', 'Zara', 'Leo'];

/** Dev only: fills empty seats with test people the host can control. */
export async function addTestPeople(code: string, room: Room, count: number): Promise<void> {
  const total = room.meta!.rows * room.meta!.cols;
  const changes: Record<string, unknown> = {};
  let added = 0;
  for (let seat = 0; seat < total && added < count; seat++) {
    if (room.seats?.[seat]) continue;
    const uid = `test-${Math.random().toString(36).slice(2, 9)}`;
    changes[`seats/${seat}`] = uid;
    changes[`people/${uid}`] = {
      name: BOT_NAMES[(seat + added) % BOT_NAMES.length],
      sp: SPECIES_IDS[Math.floor(Math.random() * SPECIES_IDS.length)],
      seat,
      online: true,
      bot: true,
      joinedAt: serverTimestamp()
    };
    added++;
  }
  if (added) await update(roomRef(code), changes);
}
