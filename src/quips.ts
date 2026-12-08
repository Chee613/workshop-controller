/** What a character says when someone tries to sit on them. */
const TAKEN = [
  "Ouch!! Hey, I'm here!",
  'Oi! This seat is taken!',
  'Excuse me, I was here first!',
  'Ow, my foot!',
  'Get your own chair!',
  'Personal space, please!',
  "I'm literally sitting here.",
  'Occupied! Try the next one.',
  "Hey! I'm debugging here!",
  'Watch the laptop!',
  'Eh, cannot lah, got people here!',
  'Nice try. Still my seat.',
  'Do I look like an empty chair?',
  'Shoo! Find another desk.',
  'Seat taken. My snacks too.',
  "Careful, I'm compiling!",
  'Ahem. Hello?',
  'This desk is reserved for awesome people. Me.'
];

/** What your own character says when you tap yourself. */
const SELF = [
  "That's you, silly!",
  "You're already sitting here.",
  'Yep, still you.',
  'Hi me!',
  'Comfy seat, right?'
];

let last = '';
function pick(list: string[]): string {
  let line = list[Math.floor(Math.random() * list.length)];
  if (line === last && list.length > 1) line = list[(list.indexOf(line) + 1) % list.length];
  last = line;
  return line;
}

export const takenQuip = () => pick(TAKEN);
export const selfQuip = () => pick(SELF);

/**
 * Shows a speech bubble above a seat for a couple of seconds and gives the
 * character a little jolt. Bubbles near an edge lean inwards so they stay visible.
 */
export function say(seat: HTMLElement, line: string, within: HTMLElement): void {
  seat.querySelector('.say')?.remove();
  const bubble = document.createElement('span');
  bubble.className = 'say';
  bubble.setAttribute('role', 'status');
  bubble.textContent = line;
  const box = within.getBoundingClientRect();
  const r = seat.getBoundingClientRect();
  const mid = (r.left + r.right) / 2 - box.left;
  if (mid < box.width * 0.25) bubble.classList.add('say-l');
  else if (mid > box.width * 0.75) bubble.classList.add('say-r');
  seat.append(bubble);
  seat.classList.remove('poked');
  void seat.offsetWidth;
  seat.classList.add('poked');
  setTimeout(() => bubble.remove(), 2200);
}
