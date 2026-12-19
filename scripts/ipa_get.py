"""Mirror IPA Applied Information Technology Engineer public question, answer and commentary PDFs."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urljoin, urlparse
import fitz

ROOT = Path(__file__).resolve().parents[1] / 'public' / 'ipa'
MANIFEST = ROOT / 'sources.json'
BASE = 'https://www.ipa.go.jp/shiken/mondai-kaiotu/'

def get(url):
    if urlparse(url).hostname != 'www.ipa.go.jp' or urlparse(url).scheme != 'https':
        raise ValueError('Unrecognized host')
    return subprocess.check_output(['curl', '-sfSL', '--retry', '2', '--max-time', '100', '--proto', '=https', url])

def links(url):
    return [urljoin(url, link) for link in re.findall(r'href="([^"]+)"', get(url).decode('utf-8'))]

def parse_year(url):
    return [pdf for pdf in links(url) if re.search(r'\d{4}[^/]*_ap_[^/]*.pdf$', pdf, re.I)]

def download(item):
    name, url = item
    path = ROOT / name
    if path.is_file(): return
    try:
        data = get(url)
        with fitz.open(stream=data, filetype='pdf') as doc:
            if len(doc) < 1 or not data.startswith(b'%PDF'):
                raise ValueError('Unexpected file')
        path.write_bytes(data)
        print(name, len(data), flush=True)
    except Exception as err:
        print('Unavailable:', name, err, flush=True)
        return name

def main():
    ROOT.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        if '--cached-index' in sys.argv:
            sources = json.loads(MANIFEST.read_text())
        else:
            years = sorted({x for x in links(BASE+'index.html') if re.match(re.escape(BASE)+r'20\d\d[hr]\d\d\.html$', x)}, reverse=True)
            print('Years:', years, flush=True)
            sources = {pdf.rsplit('/',1)[-1]:pdf for year in pool.map(parse_year, years) for pdf in year}
            if not sources: raise SystemExit('No AP PDFs found.')
            MANIFEST.write_text(json.dumps(sources, ensure_ascii=False, indent=2)+'\n')
        print('Sources:', len(sources), flush=True)
        failed = list(filter(None,pool.map(download,sources.items())))
        if failed: raise SystemExit(f'{len(failed)} unavailable: {failed}')
if __name__ == '__main__': main()
