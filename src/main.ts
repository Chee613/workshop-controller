import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { homeView } from './views/home';
import { hostView } from './views/host';
import { participantView } from './views/participant';
import { normalizeCode } from './room';
import { go } from './util';
import { backendReady } from './firebase';

const app = document.getElementById('app')!;
let cleanup: () => void = () => {};

function setupNotice(): void {
  app.innerHTML = `<main class="home"><header class="hero"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span><h1>Workshop Room</h1>
    <p>This deployment isn't connected to Firebase yet, so rooms can't open.</p></header>
    <section class="card"><h2>Finish the setup</h2><ol class="setup">
      <li>Create a Firebase project, turn on Anonymous sign-in and create a Realtime Database.</li>
      <li>Add the web app's keys as environment variables named VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_DATABASE_URL, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID.</li>
      <li>Deploy database.rules.json to the project, then redeploy this site.</li>
    </ol><p class="muted">The README in the repository has the full steps.</p></section></main>`;
}

function route(): void {
  if (!backendReady) return setupNotice();
  cleanup();
  const [page, raw] = location.pathname.split('/').filter(Boolean);
  const code = normalizeCode(raw ?? '');
  window.scrollTo(0, 0);
  if (page === 'host' && code) cleanup = hostView(app, code);
  else if ((page === 'r' || page === 'join') && code) cleanup = participantView(app, code);
  else if (page === 'host') {
    document.title = 'Host a workshop · Workshop Room';
    cleanup = homeView(app, 'host');
  } else {
    // Everything else, including /, is the participant-facing join page.
    document.title = 'Workshop Room';
    cleanup = homeView(app, 'join');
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
