// Notifications for new messages, on this device.
import { call } from './account.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// An iPhone only allows them once Daybook is on the Home Screen.
const needsInstall = () => /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;

export function pushState() {
  if (!supported()) return needsInstall() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' ? 'on' : 'off';
}

const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function subscribe() {
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = bytes((await call('/api/push')).key);
  let subscription = await pushManager.getSubscription();
  // A subscription made with an older server key would never receive anything.
  const old = subscription && new Uint8Array(subscription.options.applicationServerKey);
  if (old && String(old) !== String(key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call('/api/push', { action: 'subscribe', subscription: subscription.toJSON() });
}

// Already allowed: make sure the server still knows this device.
export async function syncPush() {
  if (pushState() === 'on') await subscribe().catch(() => {});
}

// Must be called straight from a tap, or the phone refuses to ask.
export async function enablePush() {
  if ((await Notification.requestPermission()) === 'granted') await subscribe();
  return pushState();
}

export async function disablePush() {
  if (!supported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await call('/api/push', { action: 'unsubscribe', endpoint: subscription.endpoint }).catch(() => {});
  await subscription.unsubscribe();
}

// The line that offers them, shown in chat and on the profile page.
export function notifyHtml({ always = false } = {}) {
  const state = pushState();
  const text = {
    off: 'Get notified of new messages',
    install: 'For notifications on iPhone, add Daybook to your Home Screen first.',
    blocked: 'Notifications are blocked. Allow them for Daybook in your phone settings.',
    on: 'Notifications are on for this device',
    unsupported: 'This browser cannot show notifications.',
  }[state];
  if (!always && !['off', 'install'].includes(state)) return '';
  return `<div class="notify"><span>${text}</span>${state === 'off' ? '<button class="btn small primary" type="button" data-notify>Turn on</button>' : ''}</div>`;
}
