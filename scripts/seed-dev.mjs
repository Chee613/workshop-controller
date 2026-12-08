// Seeds the local Database emulator with a host access code ("dev-host"),
// so /host can be unlocked during `npm run dev`. The "owner" token is the
// emulator's admin bypass; it does nothing against a real database.
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000';
const url = `http://${host}/config/hostPasscode.json?ns=demo-workshop-room-default-rtdb`;
const res = await fetch(url, {
  method: 'PUT',
  headers: { Authorization: 'Bearer owner' },
  body: JSON.stringify('dev-host')
});
if (!res.ok) {
  console.error(`Could not seed the host access code: ${res.status} ${await res.text()}`);
  process.exit(1);
}
console.log('Local host access code: dev-host');
