import { categories } from './catalogue.js';

const byId = id => document.getElementById(id);
const sidebar = byId('sidebar');
const overlay = byId('overlay');
const menu = byId('menuButton');
const search = byId('searchInput');
const cards = [...document.querySelectorAll('[data-group]')];
const filterButtons = [...document.querySelectorAll('button[data-filter]')];
const intakeStatus = byId('intakeStatus');
const form = byId('orderForm');
const category = byId('customerCategory');
const product = byId('customerProduct');
const formStatus = byId('formStatus');
const submit = form.querySelector('button[type="submit"]');
const trackButton = byId('trackButton');
const trackingStatus = byId('trackingStatus');
const statuses = {
  received: 'Received',
  reviewing: 'Under review',
  offer_sent: 'Offer sent',
  processing: 'Processing',
  delivered: 'Delivered',
  closed: 'Closed',
};
let filter = '';
let pending;

byId('year').textContent = new Date().getFullYear();
for (const [id, name] of Object.entries(categories)) category.add(new Option(name, id));

function setMenu(open) {
  sidebar.classList.toggle('open', open);
  overlay.classList.toggle('show', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
}

menu.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') === 'false';
  setMenu(open);
  if (open) sidebar.querySelector('a').focus();
});
overlay.addEventListener('click', () => {
  setMenu(false);
  menu.focus();
});
sidebar.addEventListener('click', event => {
  if (event.target.closest('a') && sidebar.classList.contains('open')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && sidebar.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
matchMedia('(max-width: 760px)').addEventListener('change', () => setMenu(false));

function showResults() {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let visible = 0;
  for (const card of cards) {
    const haystack = (card.dataset.search + ' ' + categories[card.dataset.group]).toLowerCase();
    card.hidden = Boolean(filter && card.dataset.group !== filter) ||
      !terms.every(term => haystack.includes(term));
    if (!card.hidden) visible++;
  }
  for (const button of filterButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }
  byId('catalogueStatus').textContent = visible
    ? `${visible} ${visible === 1 ? 'result' : 'results'}`
    : 'No matches. Try a different search or category.';
}

for (const control of document.querySelectorAll('[data-filter]')) {
  control.addEventListener('click', () => {
    filter = control.dataset.filter;
    if (control.matches('a')) {
      search.value = '';
      byId('featured').focus({ preventScroll: true });
    }
    showResults();
  });
}
search.addEventListener('input', () => {
  filter = '';
  showResults();
  if (search.value.trim()) byId('featured').scrollIntoView({ block: 'start', behavior: 'instant' });
  else if (location.hash !== '#featured') byId('home').scrollIntoView({ block: 'start', behavior: 'instant' });
});
search.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    byId('featured').focus();
    byId('featured').scrollIntoView({ block: 'start' });
  }
});
showResults();

for (const card of cards) {
  card.querySelector('[data-request]').addEventListener('click', () => {
    category.value = card.dataset.group;
    location.hash = 'order';
    (form.hidden ? intakeStatus : product).focus({ preventScroll: true });
  });
}

async function api(path, payload) {
  const response = await fetch(path, payload ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  } : { signal: AbortSignal.timeout(8000) });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The request service is temporarily unavailable.');
  }
  if (!response.ok) throw new Error(data.error || 'The request service is temporarily unavailable.');
  return data;
}

async function loadIntake() {
  try {
    const { open, contact } = await api('/api/intake');
    form.hidden = !open;
    intakeStatus.textContent = open
      ? 'Share the exact product and a reply email. You will receive a tracking link after your request is saved.'
      : 'Order requests are currently closed. You can still browse the catalogue.';
    if (contact) {
      const link = byId('privacyContact');
      link.href = 'mailto:' + contact;
      link.textContent = contact;
      link.hidden = false;
    }
  } catch {
    intakeStatus.textContent = 'Order requests are currently unavailable. You can still browse the catalogue.';
  }
}
loadIntake();

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (form.hidden || submit.disabled) return;
  const fields = Object.fromEntries(new FormData(form));
  const signature = JSON.stringify(fields);
  if (!pending || pending.signature !== signature) {
    pending = {
      signature,
      id: crypto.randomUUID(),
      key: Array.from(crypto.getRandomValues(new Uint8Array(32)), byte =>
        byte.toString(16).padStart(2, '0')).join(''),
    };
  }
  submit.disabled = true;
  byId('receipt').hidden = true;
  formStatus.textContent = 'Sending request…';
  try {
    const { id } = await api('/api/requests', { ...fields, id: pending.id, key: pending.key });
    if (id !== pending.id) throw new Error('The request could not be verified. Try again.');
    const url = new URL(location.href);
    url.hash = 'track=' + id + '.' + pending.key;
    byId('receiptLink').href = url.hash;
    byId('receiptURL').value = url.href;
    byId('receiptId').textContent = 'Reference ' + id;
    byId('receipt').hidden = false;
    formStatus.textContent = 'Request saved. Keep your private link to check for updates.';
    byId('receiptLink').focus();
    form.reset();
    pending = null;
  } catch (error) {
    formStatus.textContent = error.name === 'TimeoutError' || error instanceof TypeError
      ? 'No confirmation received. Try again with the same details.'
      : error.message;
  } finally {
    submit.disabled = false;
  }
});
byId('receiptURL').addEventListener('focus', event => event.target.select());

async function track() {
  const match = location.hash.match(/^#track=([a-f\d-]{36})\.([a-f\d]{64})$/);
  trackButton.hidden = !match;
  if (!match) {
    trackingStatus.textContent = '';
    return;
  }
  byId('track').scrollIntoView({ block: 'start' });
  trackingStatus.textContent = 'Checking status…';
  try {
    const data = await api('/api/requests/status', { id: match[1], key: match[2] });
    if (location.hash !== match[0]) return;
    const time = new Date(data.updated_at.replace(' ', 'T') + 'Z');
    trackingStatus.textContent = `${statuses[data.status]} · Updated ${time.toLocaleString()}`;
  } catch (error) {
    if (location.hash === match[0]) trackingStatus.textContent = error.message;
  }
}
window.addEventListener('hashchange', track);
trackButton.addEventListener('click', track);
track();
