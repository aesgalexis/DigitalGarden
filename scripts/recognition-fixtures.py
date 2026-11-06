"""Download attributed, openly licensed smoke-test photographs (not training).

Run manually with Python; network is required only to reproduce fixtures.
Photos are never exposed as an upload path in the application.
"""
import hashlib
import html
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request
import urllib.error
import time
import sys

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'tests' / 'fixtures' / 'recognition'
CASES = [
    ('sunflower', 'Helianthus annuus', 'sunflower'),
    ('poppy', 'Papaver rhoeas', 'poppy'),
    ('daisy', 'Bellis perennis', 'daisy'),
    ('foxglove', 'Digitalis purpurea', 'foxglove'),
    ('marigold', 'Calendula officinalis', 'marigold'),
    ('calla', 'Zantedeschia aethiopica', 'calla'),
    ('bluebell', 'Hyacinthoides non-scripta', 'bluebell'),
    ('strelitzia', 'Strelitzia reginae', 'strelitzia'),
    ('unknown-dandelion', 'Taraxacum officinale', None),
    ('unknown-daffodil', 'Narcissus pseudonarcissus', None),
    ('unknown-hibiscus', 'Hibiscus rosa-sinensis', None),
    ('object-chair', 'wooden chair', None),
    ('object-mug', 'coffee mug', None),
    ('object-dog', 'Labrador retriever', None),
    ('sunflower-bloom', 'Helianthus annuus flower -seed -fruit', 'sunflower'),
    ('poppy-bloom', 'Papaver rhoeas flower -seed -fruit', 'poppy'),
    ('daisy-bloom', 'Bellis perennis flower -root -fruit', 'daisy'),
    ('foxglove-bloom', 'Digitalis purpurea flowers -seed -fruit', 'foxglove'),
    ('marigold-bloom', 'Calendula officinalis flower -seed -fruit', 'marigold'),
    ('calla-bloom', 'Zantedeschia aethiopica flower -seed -fruit', 'calla'),
    ('bluebell-bloom', 'Hyacinthoides non-scripta flowers -seed -fruit', 'bluebell'),
    ('strelitzia-bloom', 'Strelitzia reginae flower -seed -fruit', 'strelitzia'),
    ('holdout-sunflower', 'Helianthus annuus flower closeup -seed -fruit -root', 'sunflower'),
    ('holdout-poppy', 'Papaver rhoeas flower closeup -seed -fruit -root', 'poppy'),
    ('holdout-daisy', 'Bellis perennis flower closeup -seed -fruit -root', 'daisy'),
    ('holdout-foxglove', 'Digitalis purpurea flower closeup -seed -fruit -root', 'foxglove'),
    ('holdout-marigold', 'Calendula officinalis flower -seed -fruit -root', 'marigold'),
    ('holdout-calla', 'Zantedeschia aethiopica flower -seed -fruit -root', 'calla'),
    ('holdout-bluebell', 'Hyacinthoides non-scripta flower -seed -fruit -root', 'bluebell'),
    ('holdout-strelitzia', 'Strelitzia reginae flower -seed -fruit -root', 'strelitzia'),
    ('holdout-lookalike-daisy', 'Leucanthemum vulgare flower -seed -fruit', None),
    ('holdout-lookalike-marigold', 'Calendula arvensis flower -seed -fruit', None),
    ('holdout-lookalike-poppy', 'Papaver dubium flower -seed -fruit', None),
    ('holdout-lookalike-foxglove', 'Digitalis lutea flower -seed -fruit', None),
    ('holdout-lookalike-calla', 'Zantedeschia rehmannii flower -seed -fruit', None),
    ('holdout-lookalike-strelitzia', 'Strelitzia nicolai flower -seed -fruit', None),
    ('holdout-object-plastic-flower', 'plastic artificial flowers', None),
]

def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'DigitalGarden-validation/1.0 (open source local MVP)'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=45) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 2:
                raise
            time.sleep(15)

def strip(text):
    return html.unescape(re.sub('<[^>]+>', '', text)).strip()

def main():
    DEST.mkdir(parents=True, exist_ok=True)
    manifest_path = DEST / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8')) if manifest_path.exists() else []
    cases = list(CASES)
    if '--catalog' in sys.argv:
        source = (ROOT / 'src/catalog-data.js').read_text(encoding='utf-8')
        entries = json.loads(source.split('export const FLOWER_ENTRIES = ', 1)[1].strip().removesuffix(';'))
        existing_taxa = {' '.join(item['query'].split()[:2]) for item in manifest}
        cases.extend(('catalog-' + flower['id'], flower['latin'], flower['id'])
                     for flower in entries if flower['latin'] not in existing_taxa)
    for name, query, expected in cases:
        if any(item['id'] == name and (DEST / item['file']).exists() for item in manifest):
            continue
        params = dict(action='query', format='json', generator='search', gsrnamespace=6,
                      gsrsearch=query, gsrlimit=12, prop='imageinfo', iiprop='url|extmetadata', iiurlwidth=960)
        data = json.loads(fetch('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(params)))
        pages = sorted(data.get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 999))
        for page in pages:
            if not page['title'].lower().endswith(('.jpg', '.jpeg', '.png')):
                continue
            info = page['imageinfo'][0]
            meta = info['extmetadata']
            license_name = meta.get('LicenseShortName', {}).get('value', '')
            if not (license_name.startswith(('CC BY ', 'CC BY-SA ', 'CC0')) or license_name == 'Public domain'):
                continue
            species_query = ' '.join(query.split()[:2])
            if (expected or name.startswith('holdout-lookalike')) and species_query.lower() not in (page['title'] + ' ' + meta.get('Categories', {}).get('value', '') + ' ' + meta.get('ImageDescription', {}).get('value', '')).lower():
                continue
            if any(item['source'] == info['descriptionurl'] for item in manifest):
                continue
            source = info.get('thumburl') or info['url']
            photo = fetch(source)
            extension = '.png' if page['title'].lower().endswith('.png') else '.jpg'
            filename = name + extension
            (DEST / filename).write_bytes(photo)
            entry = dict(id=name, query=query, expected=expected, file=filename, source=info['descriptionurl'],
                         download=source, title=page['title'], author=strip(meta.get('Artist', {}).get('value', 'Unknown')),
                         license=license_name, licenseUrl=meta.get('LicenseUrl', {}).get('value', ''),
                         sha256=hashlib.sha256(photo).hexdigest(), note='Wikimedia thumbnail; resized by Wikimedia, no local edits.')
            manifest.append(entry)
            print(f'{name}: {filename} ({len(photo)} bytes), {license_name}', flush=True)
            break
        else:
            raise RuntimeError(f'No suitable openly licensed photograph: {query}')
        (DEST / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        time.sleep(2)

if __name__ == '__main__':
    main()
