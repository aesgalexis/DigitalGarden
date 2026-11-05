// DigitalGarden — lightweight, client-side discovery prototype.
// No accounts, server, API keys, or photo uploads. Model weights are downloaded from Hugging Face.
const FLOWERS = [
  { id: 'sunflower', name: 'Sunflower', latin: 'Helianthus annuus', icon: '🌻', prompt: 'a close-up photo of a sunflower flower' },
  { id: 'poppy', name: 'Red poppy', latin: 'Papaver rhoeas', icon: '🏵️', prompt: 'a close-up photo of a red poppy flower' },
  { id: 'tulip', name: 'Tulip', latin: 'Tulipa gesneriana', icon: '🌷', prompt: 'a close-up photo of a tulip flower' },
  { id: 'lavender', name: 'Lavender', latin: 'Lavandula angustifolia', icon: '🪻', prompt: 'a close-up photo of lavender flowers' },
  { id: 'daisy', name: 'Common daisy', latin: 'Bellis perennis', icon: '🌼', prompt: 'a close-up photo of a small white common daisy flower with yellow center' },
  { id: 'dandelion', name: 'Dandelion', latin: 'Taraxacum officinale', icon: '🌼', prompt: 'a close-up photo of a bright yellow dandelion flower' },
  { id: 'hibiscus', name: 'Hibiscus', latin: 'Hibiscus rosa-sinensis', icon: '🌺', prompt: 'a close-up photo of a tropical hibiscus flower' },
  { id: 'daffodil', name: 'Daffodil', latin: 'Narcissus pseudonarcissus', icon: '🌼', prompt: 'a close-up photo of a yellow daffodil narcissus flower' },
  { id: 'hydrangea', name: 'Hydrangea', latin: 'Hydrangea macrophylla', icon: '🪻', prompt: 'a close-up photo of a round cluster of hydrangea flowers' },
  { id: 'foxglove', name: 'Foxglove', latin: 'Digitalis purpurea', icon: '🌸', prompt: 'a close-up photo of foxglove purple bell shaped flowers on a tall stem' },
  { id: 'marigold', name: 'Pot marigold', latin: 'Calendula officinalis', icon: '🏵️', prompt: 'a close-up photo of an orange calendula pot marigold flower' },
  { id: 'calla', name: 'Calla lily', latin: 'Zantedeschia aethiopica', icon: '🌷', prompt: 'a close-up photo of a white calla lily flower' },
  { id: 'bluebell', name: 'Bluebell', latin: 'Hyacinthoides non-scripta', icon: '🪻', prompt: 'a close-up photo of bluebell flowers hanging from a curved stem' },
  { id: 'strelitzia', name: 'Bird of paradise', latin: 'Strelitzia reginae', icon: '🌺', prompt: 'a close-up photo of an orange and blue bird of paradise strelitzia flower' },
];
const STORAGE_KEY = 'digitalgarden.discoveries.v1';
const root = document.getElementById('flower-grid');
const input = document.getElementById('photo-input');
const dropzone = document.getElementById('dropzone');
const preview = document.getElementById('dropzone-preview');
const empty = document.getElementById('dropzone-empty');
const status = document.getElementById('scan-status');
const suggestions = document.getElementById('suggestions');
let discoveries = readDiscoveries();
let classifierPromise;
let photoUrl;
let scanNumber = 0;

function readDiscoveries() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
function saveDiscoveries() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(discoveries)); }
  catch { setStatus('This browser could not save your collection. Check your storage settings.', 'error'); }
}
function setStatus(message, style = '') {
  status.textContent = message;
  status.className = 'scan-status' + (style ? ' ' + style : '');
}
function makeElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function render() {
  root.replaceChildren();
  const count = FLOWERS.filter(f => discoveries[f.id]).length;
  document.getElementById('found-count').textContent = count;
  document.getElementById('total-count').textContent = FLOWERS.length;
  document.getElementById('progress-track').setAttribute('aria-valuemax', String(FLOWERS.length));
  document.getElementById('progress-track').setAttribute('aria-valuenow', String(count));
  document.getElementById('progress-fill').style.width = (100 * count / FLOWERS.length) + '%';
  document.getElementById('progress-message').textContent = count === 0 ? 'Every garden starts somewhere.' : count === FLOWERS.length ? 'You found every flower. What a garden!' : 'Keep looking. They are out there.';
  for (const flower of FLOWERS) {
    const found = Boolean(discoveries[flower.id]);
    const button = makeElement('button', 'flower-card' + (found ? ' found' : ''));
    button.type = 'button';
    button.setAttribute('aria-label', flower.name + (found ? ': discovered' : ': not discovered'));
    const orb = makeElement('span', 'flower-orb');
    const icon = makeElement('span', 'flower-emoji', flower.icon);
    icon.setAttribute('aria-hidden', 'true');
    orb.append(icon);
    if (found) orb.append(makeElement('span', 'flower-check', '✓'));
    button.append(orb, makeElement('span', 'flower-title', flower.name), makeElement('span', 'flower-latin', flower.latin));
    button.addEventListener('click', () => {
      document.getElementById('flower-note').textContent = found ? flower.name + ' · Discovered ' + new Date(discoveries[flower.id]).toLocaleDateString() : flower.name + ' · Find it outside and scan a photo to unlock it.';
    });
    root.append(button);
  }
}
async function loadClassifier() {
  if (!classifierPromise) {
    classifierPromise = (async () => {
      // Load lazily: a first scan downloads a large quantized model (~190 MB).
      const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2');
      env.allowLocalModels = false;
      return pipeline('zero-shot-image-classification', 'Xenova/clip-vit-base-patch32', { dtype: 'q4' });
    })().catch(error => {
      classifierPromise = undefined; // allow a retry
      throw error;
    });
  }
  return classifierPromise;
}
function showMatches(predictions) {
  suggestions.replaceChildren();
  const title = makeElement('h3', '', 'Does one of these look right?');
  const list = makeElement('div', 'suggestion-list');
  const options = predictions.slice(0, 3);
  for (const option of options) {
    const flower = FLOWERS.find(f => f.prompt === option.label);
    if (!flower) continue;
    const button = makeElement('button', 'suggestion-button');
    button.type = 'button';
    button.append(makeElement('span', 'suggestion-icon', flower.icon));
    const text = makeElement('span');
    text.append(makeElement('strong', '', flower.name), makeElement('small', '', flower.latin));
    button.append(text);
    button.addEventListener('click', () => unlock(flower));
    list.append(button);
  }
  suggestions.append(title, list, makeElement('p', 'suggestions-note', "These are possible matches, not a botanical diagnosis. If none looks right, don't unlock anything."));
  suggestions.hidden = !list.childElementCount;
}
function unlock(flower) {
  if (!discoveries[flower.id]) {
    discoveries[flower.id] = new Date().toISOString();
    saveDiscoveries();
    setStatus('✿ ' + flower.name + ' added to your collection!', 'success');
  } else {
    setStatus('You already discovered ' + flower.name + '. Try another flower!', 'success');
  }
  suggestions.hidden = true;
  document.getElementById('flower-note').textContent = flower.name + ' discovered. Keep exploring.';
  render();
}
async function scanPhoto(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) { setStatus('Please choose an image file.', 'error'); return; }
  if (file.size > 15 * 1024 * 1024) { setStatus('Please use an image smaller than 15 MB.', 'error'); return; }
  const myScan = ++scanNumber;
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = URL.createObjectURL(file);
  document.getElementById('preview-image').src = photoUrl;
  document.getElementById('preview-name').textContent = file.name;
  empty.hidden = true;
  preview.hidden = false;
  suggestions.hidden = true;
  setStatus('Loading local flower recognition. The first scan may download around 190 MB of model files…');
  try {
    const classify = await loadClassifier();
    if (myScan !== scanNumber) return;
    setStatus('Comparing your photo against ' + FLOWERS.length + ' flowers…');
    const result = await classify(photoUrl, FLOWERS.map(f => f.prompt));
    if (myScan !== scanNumber) return;
    const matches = Array.isArray(result[0]) ? result[0] : result;
    if (!Array.isArray(matches) || !matches.length) throw new Error('No recognition results');
    showMatches(matches.slice().sort((a, b) => b.score - a.score));
    setStatus('Here are the closest matches. Confirm only if you recognize the flower.');
  } catch (error) {
    if (myScan !== scanNumber) return;
    console.error('Flower recognition failed:', error);
    setStatus('Recognition could not start. You need an internet connection for the initial model download, and a browser with enough memory. Try again.', 'error');
  }
}
input.addEventListener('change', () => {
  scanPhoto(input.files && input.files[0]);
  // Allow selecting the same photo a second time.
  input.value = '';
});
for (const eventName of ['dragenter', 'dragover']) {
  dropzone.addEventListener(eventName, e => { e.preventDefault(); dropzone.classList.add('drag-over'); });
}
for (const eventName of ['dragleave', 'drop']) {
  dropzone.addEventListener(eventName, e => { e.preventDefault(); dropzone.classList.remove('drag-over'); });
}
dropzone.addEventListener('drop', e => scanPhoto(e.dataTransfer.files[0]));
document.getElementById('clear-collection').addEventListener('click', () => {
  if (!Object.keys(discoveries).length) return;
  if (!confirm('Clear your flower collection from this browser? This cannot be undone.')) return;
  discoveries = {};
  saveDiscoveries();
  render();
  document.getElementById('flower-note').textContent = 'Fresh start. A whole garden to discover.';
});
render();