"""Refresh the default directory, or its optional --smaller-towns supplement."""
import argparse
import hashlib
import io
import json
from datetime import datetime, timezone
from pathlib import Path
import urllib.request
import zipfile

root = Path(__file__).resolve().parent.parent
base = 'https://download.geonames.org/export/dump/'
parser = argparse.ArgumentParser()
parser.add_argument('--smaller-towns', action='store_true', help='Refresh only cities1000 rows absent from the current default directory')
args = parser.parse_args()
dataset = 'cities1000' if args.smaller_towns else 'cities5000'
with urllib.request.urlopen(base + dataset + '.zip', timeout=60) as response:
    archive = zipfile.ZipFile(io.BytesIO(response.read()))
with urllib.request.urlopen(base + 'admin1CodesASCII.txt', timeout=60) as response:
    admins = {row[0]: row[1] for line in response.read().decode().splitlines()
              if len(row := line.split('\t')) > 1}
admins['IT.02'] = 'Basilicata'  # GeoNames has the French name
rows = []
for line in archive.read(dataset + '.txt').decode().splitlines():
    c = line.split('\t')
    rows.append([c[0], c[1], c[2], admins.get(c[8] + '.' + c[10], c[10]), c[8],
                 round(float(c[4]), 5), round(float(c[5]), 5), int(c[14])])
base_payload = (root / 'public/cities.json').read_bytes() if args.smaller_towns else None
if base_payload:
    existing = {row[0] for row in json.loads(base_payload)}
    rows = [row for row in rows if row[0] not in existing]
rows.sort(key=lambda row: -row[7])
payload = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
retrieved = datetime.now(timezone.utc).isoformat(timespec='seconds')
metadata = {'dataset': dataset, 'count': len(rows), 'retrievedAt': retrieved,
            'sha256': hashlib.sha256(payload).hexdigest()}
if args.smaller_towns:
    metadata['baseSha256'] = hashlib.sha256(base_payload).hexdigest()
    import gzip
    metadata['gzipBytes'] = len(gzip.compress(payload))
    (root / 'public/towns.json').write_bytes(payload)
    (root / 'src/data/town-directory.json').write_text(json.dumps(metadata, indent=2) + '\n')
    (root / 'docs/geonames-towns-attribution.txt').write_text(
        'Optional town directory derived from GeoNames (https://www.geonames.org/), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).\n'
        f'Sources: {base}{dataset}.zip and {base}admin1CodesASCII.txt\nDownloaded: {retrieved}\n'
        'Modified: same compact columns as cities.json; exclude IDs already in the current cities5000 directory; Basilicate spelled Basilicata.\n'
        'Coverage: population above 1,000 or selected administrative seats; not every settlement.\n'
        f'{len(rows):,} supplemental records; SHA-256: {metadata["sha256"]}\n')
    print(f'Updated {len(rows):,} optional towns; default directory unchanged.')
    raise SystemExit(0)
(root / 'public/cities.json').write_bytes(payload)
(root / 'src/data/city-directory.json').write_text(json.dumps(metadata, indent=2) + '\n')
(root / 'docs/geonames-attribution.txt').write_text(
    'City directory derived from GeoNames (https://www.geonames.org/), licensed under Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/).\n'
    f'Sources: {base}{dataset}.zip and {base}admin1CodesASCII.txt\n'
    f'Downloaded: {retrieved}\n'
    'Modified: reduced to geoname ID, display name, ASCII name, administrative region, country code, latitude, longitude and population; coordinates rounded to five decimal places and sorted by population; Basilicate spelled Basilicata. '
    f'{len(rows):,} records.\n'
    'Coverage: cities5000 includes places above 5,000 population and selected administrative seats; it is not every settlement.\n'
    f'Compact directory SHA-256: {metadata["sha256"]}\n')
print(f'Updated {len(rows):,} GeoNames cities and towns; manifest and attribution updated together.')
