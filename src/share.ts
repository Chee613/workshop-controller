import { formatStart, joinLink, type Room } from './room';
import { siGmail, siTelegram, siWhatsapp, type SimpleIcon } from 'simple-icons';
import { q } from './util';

/** A brand logo from Simple Icons (CC0), drawn in currentColor. */
const brand = (icon: SimpleIcon) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${icon.path}"/></svg>`;

/** Plain action icons, stroked in currentColor. */
const stroke = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  copy: stroke('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
  link: stroke('<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>'),
  mail: stroke('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  share: stroke('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>')
};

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
    <div class="share-btns" role="group" aria-label="Share options">
      <button type="button" class="ico main" id="shCopy" aria-label="Copy message" title="Copy message">${ICON.copy}</button>
      <button type="button" class="ico" id="shLink" aria-label="Copy link only" title="Copy link only">${ICON.link}</button>
      <a class="ico brand" id="shWa" style="--b:#${siWhatsapp.hex}" target="_blank" rel="noopener" aria-label="Share on WhatsApp" title="WhatsApp">${brand(siWhatsapp)}</a>
      <a class="ico brand" id="shTg" style="--b:#${siTelegram.hex}" target="_blank" rel="noopener" aria-label="Share on Telegram" title="Telegram">${brand(siTelegram)}</a>
      <a class="ico gmail" id="shGmail" style="--b:#${siGmail.hex}" target="_blank" rel="noopener" aria-label="Send with Gmail" title="Gmail">${brand(siGmail)}</a>
      <a class="ico" id="shMail" target="_blank" rel="noopener" aria-label="Send with another email app" title="Other email app">${ICON.mail}</a>
      <button type="button" class="ico" id="shMore" hidden aria-label="More apps" title="More apps">${ICON.share}</button>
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
    const subject = encodeURIComponent(`Join ${title}`);
    q<HTMLAnchorElement>(root, '#shGmail').href = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${encodeURIComponent(text)}`;
    q<HTMLAnchorElement>(root, '#shMail').href = `mailto:?subject=${subject}&body=${encodeURIComponent(text)}`;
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
