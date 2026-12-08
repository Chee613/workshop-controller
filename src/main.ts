import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { homeView } from './views/home';
import { hostView } from './views/host';
import { participantView } from './views/participant';
import { normalizeCode } from './room';
import { go } from './util';

const app = document.getElementById('app')!;
let cleanup: () => void = () => {};

function route(): void {
  cleanup();
  const [page, raw] = location.pathname.split('/').filter(Boolean);
  const code = normalizeCode(raw ?? '');
  window.scrollTo(0, 0);
  if (page === 'host' && code) cleanup = hostView(app, code);
  else if ((page === 'r' || page === 'join') && code) cleanup = participantView(app, code);
  else {
    document.title = 'Workshop Room';
    cleanup = homeView(app);
  }
}

// Same-site links switch views without a page reload.
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  go(url.pathname + url.search);
});

addEventListener('popstate', route);
route();
registerSW({ immediate: true });
