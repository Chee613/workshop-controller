export const esc = (s: unknown): string =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function fmt(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** Finds an element inside a view, typed. */
export function q<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Missing ${sel}`);
  return el;
}

/** Sets text only when it changed, so timers don't thrash the DOM. */
export function text(el: Element, value: string): void {
  if (el.textContent !== value) el.textContent = value;
}

export function setClass(el: Element, value: string): void {
  if (el.getAttribute('class') !== value) el.setAttribute('class', value);
}

export function go(path: string): void {
  history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}

/** Parses steps written as blocks: a title line, a description, and an optional `$ command` line. */
export function parseSteps(raw: string): { t: string; b: string; c?: string }[] {
  return raw
    .split(/\n\s*\n/)
    .map((block) => block.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length)
    .map((lines) => {
      const cmd = lines.find((l) => l.startsWith('$ '));
      const rest = lines.slice(1).filter((l) => l !== cmd);
      return { t: lines[0].slice(0, 80), b: rest.join(' ').slice(0, 400), ...(cmd ? { c: cmd.slice(2).slice(0, 300) } : {}) };
    });
}

export const SAMPLE_STEPS = `Open Cloud Shell
Sign in with your Google account and open Cloud Shell in a new tab.
$ shell.cloud.google.com

Install the Agent Development Kit
Make a virtual environment, then install the ADK package.
$ python -m venv .venv && source .venv/bin/activate && pip install google-adk

Create your first agent
Scaffold a new agent, then open agent.py in the editor.
$ adk create my_agent

Give your agent a tool
Write a small Python function and add it to the agent's tools list.

Chat with it in the dev UI
Start the web UI and send your agent its first message.
$ adk web`;

/** "2d 4h", "3h 10m" or "12m": time left until something starts. */
export function countdown(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${min}m` : `${min}m`;
}

/** A timestamp as a datetime-local input value, in the viewer's time zone. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
