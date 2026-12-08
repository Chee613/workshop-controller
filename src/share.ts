import { formatStart, joinLink, type Room } from './room';
import { q } from './util';

/** The invite as plain text, ready to paste into any chat. `withLink: false` leaves the link out (for apps that add it themselves). */
export function inviteText(room: Room, code: string, withLink = true): string {
  const meta = room.meta!;
  const lines = [`You're invited to ${meta.title}!`];
  if (room.state?.lobby && meta.startsAt) lines.push(`Starts ${formatStart(meta.startsAt)}`);
  lines.push('');
  if (withLink) lines.push(`Join here: ${joinLink(code)}`);
  lines.push(`Room code: ${code}`);
  lines.push('');
  lines.push(`Open the link on your phone, pick a character and take a seat. Or go to ${location.origin} and type the code.`);
  return lines.join('\n');
}

export const SHARE_DIALOG_HTML = `
<dialog class="share" id="shareDlg" aria-labelledby="shareTitle">
  <div class="share-in">
    <div class="share-head"><h2 id="shareTitle">Invite participants</h2><button type="button" class="link" id="shClose">Close</button></div>
    <label for="shareText">Message <small>You can edit it before sharing.</small></label>
    <textarea id="shareText" rows="8"></textarea>
    <div class="share-btns">
      <button type="button" class="primary" id="shCopy">Copy message</button>
      <button type="button" id="shLink">Copy link only</button>
      <a class="btn wa" id="shWa" target="_blank" rel="noopener">WhatsApp</a>
      <a class="btn tg" id="shTg" target="_blank" rel="noopener">Telegram</a>
      <a class="btn" id="shMail" target="_blank" rel="noopener">Email</a>
      <button type="button" id="shMore" hidden>More apps…</button>
    </div>
    <p class="muted" id="shMsg" aria-live="polite"></p>
  </div>
</dialog>`;

/**
 * Wires the share dialog. `open()` fills the message from the room's current
 * title and schedule; the WhatsApp, Telegram and email links follow any edits.
 */
export function wireShare(root: HTMLElement, code: string, getRoom: () => Room | null): { open(): void } {
  const dlg = q<HTMLDialogElement>(root, '#shareDlg');
  const box = q<HTMLTextAreaElement>(root, '#shareText');
  const say = (t: string) => (q(root, '#shMsg').textContent = t);
  const link = joinLink(code);
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };

  // Apps that attach the link on their own get the message without it, so it isn't there twice.
  const withoutLink = () => box.value.split('\n').filter((l) => !l.includes(link)).join('\n').replace(/\n{3,}/g, '\n\n');
  const sync = () => {
    const text = box.value;
    q<HTMLAnchorElement>(root, '#shWa').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    q<HTMLAnchorElement>(root, '#shTg').href = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(withoutLink())}`;
    const title = getRoom()?.meta?.title ?? 'Workshop';
    q<HTMLAnchorElement>(root, '#shMail').href = `mailto:?subject=${encodeURIComponent(`Join ${title}`)}&body=${encodeURIComponent(text)}`;
  };
  box.addEventListener('input', sync);

  const copy = (text: string, done: string) =>
    navigator.clipboard.writeText(text).then(
      () => say(done),
      () => {
        box.focus();
        box.select();
        say('Copying was blocked. The message is selected: press Ctrl+C or Cmd+C.');
      }
    );
  q(root, '#shCopy').addEventListener('click', () => copy(box.value, 'Message copied. Paste it into any chat.'));
  q(root, '#shLink').addEventListener('click', () => copy(link, 'Join link copied.'));

  const more = q(root, '#shMore');
  more.hidden = typeof nav.share !== 'function';
  more.addEventListener('click', () => {
    nav.share?.({ title: getRoom()?.meta?.title, text: withoutLink(), url: link }).catch(() => {});
  });

  q(root, '#shClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close(); // a click on the backdrop
  });

  return {
    open() {
      const room = getRoom();
      if (!room?.meta) return;
      box.value = inviteText(room, code);
      sync();
      say('');
      dlg.showModal();
      q<HTMLButtonElement>(root, '#shCopy').focus();
    }
  };
}
