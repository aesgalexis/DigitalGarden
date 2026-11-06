import { FLOWERS } from './src/catalog.js';
import { Camera } from './src/camera.js';
import { listDiscoveries, saveCapture } from './src/storage.js';
import { createRecognizer } from './src/recognition/index.js';

const $ = id => document.getElementById(id);
const camera = new Camera($('camera-video'));
const dialog = $('camera-dialog');
const discoveries = new Map();
const photoUrls = new Map();
let capture, candidate, previewUrl, recognizerPromise;
let session = 0;
let saving = false;

function setStatus(id, text, error = false) {
  $(id).textContent = text;
  $(id).classList.toggle('error', error);
}
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function render() {
  for (const url of photoUrls.values()) URL.revokeObjectURL(url);
  photoUrls.clear();
  $('flower-grid').replaceChildren();
  const count = FLOWERS.filter(flower => discoveries.has(flower.id)).length;
  $('found-count').textContent = String(count);
  $('total-count').textContent = String(FLOWERS.length);
  $('progress').setAttribute('aria-valuenow', String(count));
  $('progress').setAttribute('aria-valuemax', String(FLOWERS.length));
  $('progress').setAttribute('aria-valuetext', `${count} of ${FLOWERS.length} flowers discovered`);
  for (const flower of FLOWERS) {
    const record = discoveries.get(flower.id);
    const rarity = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare' }[flower.rarity];
    const card = element('button', 'flower-card' + (record ? ' found' : ''));
    card.type = 'button'; card.dataset.speciesId = flower.id; card.dataset.rarity = flower.rarity;
    card.setAttribute('aria-label', `${flower.name}, ${rarity}. ${record ? 'Discovered. View photograph.' : 'Not yet discovered.'}`);
    if (record) card.setAttribute('aria-pressed', 'false');
    const coin = element('span', 'coin');
    const front = element('span', 'coin-face coin-front');
    front.setAttribute('aria-hidden', 'true'); front.append(element('span', 'flower-emoji', flower.icon)); coin.append(front);
    if (record) {
      const back = element('span', 'coin-face coin-back'); back.setAttribute('aria-hidden', 'true');
      const photo = element('img'); const url = URL.createObjectURL(record.photo);
      photoUrls.set(flower.id, url); photo.src = url; photo.alt = ''; photo.draggable = false;
      back.append(photo); coin.append(back);
    }
    card.append(coin, element('span', 'flower-name', flower.name), element('span', 'flower-latin', flower.latin));
    const date = record ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(record.discoveredAt)) : '';
    card.append(element('span', 'discovery-date', date));
    card.addEventListener('click', () => {
      if (!record) { setStatus('app-status', `${flower.name}: photograph a real flower to discover it.`); return; }
      const flipped = card.classList.toggle('is-flipped'); card.setAttribute('aria-pressed', String(flipped));
      card.setAttribute('aria-label', `${flower.name}. ${flipped ? `Your photograph from ${date}. Return to icon.` : 'View photograph.'}`);
    });
    $('flower-grid').append(card);
  }
}
function clearCapture() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = capture = candidate = undefined;
  $('capture-preview').hidden = true; $('capture-preview').removeAttribute('src');
  $('camera-video').hidden = false; $('viewfinder').classList.remove('has-photo');
  $('match-result').hidden = true; $('retake-photo').hidden = true; $('confirm-discovery').hidden = true;
  $('confirm-discovery').disabled = false; $('capture-photo').hidden = false; $('capture-photo').disabled = true;
}
async function startCamera() {
  const current = ++session;
  clearCapture(); setStatus('camera-status', 'Opening camera…');
  try {
    const started = await camera.start();
    if (!started || current !== session || !dialog.open) return;
    $('capture-photo').disabled = false;
    setStatus('camera-status', 'Move close to a single flower and focus before capturing.');
  } catch (error) {
    if (current !== session || !dialog.open) return;
    setStatus('camera-status', error.message, true); $('capture-photo').hidden = true;
    $('retake-photo').hidden = false; $('retake-photo').textContent = 'Retry camera';
  }
}
function closeCamera() {
  if (saving) return;
  session++; camera.stop(); clearCapture();
  if (dialog.open) dialog.close();
}
$('open-camera').addEventListener('click', () => { dialog.showModal(); startCamera(); });
$('close-camera').addEventListener('click', closeCamera);
dialog.addEventListener('cancel', event => { event.preventDefault(); closeCamera(); });
dialog.addEventListener('close', () => { session++; camera.stop(); clearCapture(); });
$('retake-photo').addEventListener('click', () => { $('retake-photo').textContent = 'Retake photo'; startCamera(); });
$('capture-photo').addEventListener('click', async () => {
  const current = session;
  $('capture-photo').disabled = true; setStatus('camera-status', 'Capturing…');
  try {
    const shot = await camera.capture();
    if (current !== session || !dialog.open) return;
    capture = shot; camera.stop(); previewUrl = URL.createObjectURL(shot.photo);
    $('capture-preview').src = previewUrl; $('capture-preview').hidden = false; $('camera-video').hidden = true;
    $('viewfinder').classList.add('has-photo'); $('capture-photo').hidden = true;
    setStatus('camera-status', 'Preparing recognition…');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (!recognizerPromise) {
      recognizerPromise = createRecognizer({ onProgress: message => {
        if (dialog.open && capture) setStatus('camera-status', typeof message === 'string' ? message : 'Loading recognition…');
      } }).catch(error => { recognizerPromise = undefined; throw error; });
    }
    const recognizer = await recognizerPromise;
    if (current !== session || !dialog.open) return;
    setStatus('camera-status', 'Identifying the flower…');
    const result = await recognizer.identify(shot.canvas);
    if (current !== session || !dialog.open) return;
    candidate = result.status === 'match' ? FLOWERS.find(flower => flower.id === result.candidate?.id) : undefined;
    if (candidate) {
      $('match-icon').textContent = candidate.icon; $('match-name').textContent = candidate.name; $('match-latin').textContent = candidate.latin;
      $('match-result').hidden = false; $('confirm-discovery').hidden = false;
      const repeated = discoveries.has(candidate.id);
      $('confirm-discovery').textContent = repeated ? 'Confirm another sighting' : 'Confirm flower';
      setStatus('camera-status', repeated ? 'Is this your flower? It is already in your collection; your first photograph will be kept.' : 'This looks like a possible match. Confirm only if it matches the flower you see.');
    } else {
      setStatus('camera-status', 'Flower not identified. Try more light and a close view of a single flower. It may not be in the collection.');
    }
  } catch (error) {
    if (current !== session || !dialog.open) return;
    camera.stop(); $('capture-photo').hidden = true;
    setStatus('camera-status', capture ? 'Could not identify the flower. Check your connection and try again.' : error.message, true);
    console.error('DigitalGarden capture:', error);
  } finally {
    if (current === session && dialog.open) $('retake-photo').hidden = false;
  }
});
$('confirm-discovery').addEventListener('click', async () => {
  if (saving || !capture || !candidate) return;
  saving = true; $('confirm-discovery').disabled = true; $('retake-photo').disabled = true; $('close-camera').disabled = true;
  setStatus('camera-status', 'Saving photograph…');
  try {
    const flower = candidate;
    const { record, isNew } = await saveCapture({ speciesId: flower.id, photo: capture.photo, capturedAt: capture.capturedAt });
    discoveries.set(flower.id, record); render(); saving = false; closeCamera();
    setStatus('app-status', isNew ? `${flower.name} discovered. Tap its circle to see your photograph.` : `${flower.name}: another sighting saved. Your first photograph has been kept.`);
  } catch (error) {
    setStatus('camera-status', 'Could not save the photograph. Check your available storage and confirm again. Your collection has not changed.', true);
    console.error('DigitalGarden storage:', error);
  } finally {
    saving = false; $('confirm-discovery').disabled = false; $('retake-photo').disabled = false; $('close-camera').disabled = false;
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open && !saving) closeCamera(); });
window.addEventListener('pagehide', () => {
  session++; camera.stop();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  for (const url of photoUrls.values()) URL.revokeObjectURL(url);
});
// A back/forward-cache restore keeps the DOM but needs fresh Blob URLs.
window.addEventListener('pageshow', event => { if (event.persisted) initialize(); });
async function initialize() {
  render();
  try {
    const saved = await listDiscoveries();
    for (const record of saved) if (record.photo instanceof Blob && FLOWERS.some(flower => flower.id === record.speciesId)) discoveries.set(record.speciesId, record);
    render(); setStatus('app-status', ''); $('open-camera').disabled = false;
  } catch (error) {
    setStatus('app-status', 'Could not open local storage. Allow this site to store data and reload to keep your photographs.', true);
    console.error('DigitalGarden initialization:', error);
  }
}
initialize();
