"""Extract AP morning exercise cards from IPA originals.

Run ipa_get.py first. Dependencies: PyMuPDF, numpy, scipy.
Rasterized question booklets have no text layer. Detect printed 問 glyphs
in their left margin and retain the original crop including formulas and diagrams.
No network/OCR dependencies. Data is written only after all papers pass validation.
"""
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

import fitz
import numpy as np
from scipy.signal import fftconvolve, find_peaks

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
IPA = PUBLIC / 'ipa'
W, H = 1032, 1460
COUNT = 80
FIELDS = [
    '基礎理論', 'アルゴリズムとプログラミング', 'コンピュータ構成要素', 'システム構成要素',
    'ソフトウェア', 'ハードウェア', 'ユーザーインタフェース', '情報メディア',
    'データベース', 'ネットワーク', '情報セキュリティ', 'システム開発技術',
    'ソフトウェア開発管理技術', 'プロジェクトマネジメント', 'サービスマネジメント',
    'システム監査', 'システム戦略', 'システム企画', '経営戦略マネジメント',
    '技術戦略マネジメント', 'ビジネスインダストリ', '企業活動', '法務',
]
# The 2022 spring answer key is an image, unlike the other published keys.
# Copied column by column from 2022r04h_ap_am_ans.pdf, 20 questions per column.
SPRING_2022 = (
    "アアウアアエエエイエ イウアアエウイウイエ"
    "ウウウウアウアウアア イウイアエエイエアイ"
    "エウイウウエイアエア エアウアウエイアイア"
    "アエイウアアウウエエ ウウアウイエエアウエ"
).replace(" ", "")


def term(k):
    era = "平成" if k[4] == 'h' else "令和"
    n = int(k[5:7])
    season = {'h': '春期', 'a': '秋期', 'o': '10月', 'tokubetsu': '特別'}[k[7:]]
    return f"{era}{'元' if n == 1 else n}年 {season}"


def answers(k):
    path = IPA / f'{k}_ap_am_ans.pdf'
    with fitz.open(path) as doc:
        s = unicodedata.normalize('NFKC', ''.join(page.get_text() for page in doc))
    if not s.strip() and k == "2022r04h":
        assert len(SPRING_2022) == COUNT
        return SPRING_2022
    pairs = re.findall(r'問(\d{1,2})([アイウエ])([TMS]?)', re.sub(r'\s+', '', s))
    keyed = {int(n): a for n, a, field in pairs}
    assert len(pairs) == COUNT and sorted(keyed) == list(range(1, COUNT+1)), k
    for n, answer, field in pairs:
        if field:
            assert field == ('T' if int(n) <= 50 else 'M' if int(n) <= 60 else 'S'), (k, n, field)
    return ''.join(keyed[n] for n in sorted(keyed))


def raster(page):
    matrix = fitz.Matrix(W / page.rect.width, H / page.rect.height)
    image = page.get_pixmap(matrix=matrix, colorspace=fitz.csGRAY)
    return np.frombuffer(image.samples, dtype=np.uint8).reshape(image.height, image.width)[:H,:W]


def template(old):
    key, y = ('2009h21h', 237) if old else ('2025r07a', 154)
    with fitz.open(IPA / f'{key}_ap_am_qs.pdf') as doc:
        return raster(doc[3])[y:y+21,112:132].astype(np.float32)


def correlations(a, glyph):
    h, w = glyph.shape
    adjusted = (glyph-glyph.mean()) / glyph.std()
    raw = fftconvolve(a, adjusted[::-1,::-1], mode='valid') / (h*w)

    def mean(m):
        z = np.pad(m.cumsum(0).cumsum(1), ((1,0),(1,0)))
        return (z[h:,w:] + z[:-h,:-w] - z[:-h,w:] - z[h:,:-w]) / (h*w)

    grid = a.astype(np.float64)
    var = mean(grid**2)-mean(grid)**2
    return raw / np.sqrt(np.maximum(var,0)+1e-3)


def boundaries(k, pg, img, glyph):
    # Scan only the margin used for numbers, excluding a boxed section title.
    cutoff = 118 if k.startswith('2010') else 137 if k == '2011h23a' else 139
    scan = img[55:1380,75:cutoff+glyph.shape[1]-1].astype(np.float32)
    scores = correlations(scan, glyph)
    peaks = find_peaks(scores.max(1), distance=45, height=.65)[0]
    yy = [int(y+55) for y in peaks]
    return yy


def crops(page, img, markers, footer):
    for ix, y in enumerate(markers):
        top = max(0, y-25)
        # Trim unused white space at page ends without cutting off small marks.
        end = markers[ix+1]-27 if ix+1 < len(markers) else footer
        rows = ((img[y:end,75:969]<180).sum(axis=1)>4).nonzero()[0]
        assert len(rows) > 10, (page, y, end)
        bottom = min(end, int(rows[-1]+y+30))
        yield page, [.064, round(top/H,6), .954, round(bottom/H,6)]


def locate(k, glyph, get_pages=None):
    if get_pages is None:
        with fitz.open(IPA / f'{k}_ap_am_qs.pdf') as d:
            yield from locate(k, glyph, ((n+1,raster(d[n])) for n in range(2,len(d))))
        return
    # Later papers extend the print area farther down the page.
    footer = 1368 if int(k[:4]) >= 2022 else 1352
    for page, img in get_pages:
        markers = boundaries(k, page, img, glyph)
        yield from crops(page, img, markers, footer)


# Last question in each subfield, in the order of FIELDS (法務 ends at 80).
# These finer classifications are study aids inferred from each paper,
# not part of the IPA answer keys. Repeated boundaries denote empty groups.
LIMITS = {
    '2025r07a': [4,7,10,14,19,23,24,25,29,35,45,48,50,54,57,60,64,66,70,70,73,77],
    '2025r07h': [4,7,10,13,17,21,22,24,28,34,44,47,50,54,57,60,64,66,70,70,72,77],
    '2024r06a': [4,7,11,15,20,24,25,26,31,37,46,48,50,54,57,60,64,66,69,70,72,77],
    '2024r06h': [4,7,11,15,19,23,23,24,29,34,44,47,50,54,57,60,64,66,69,69,72,77],
    '2023r05a': [4,7,11,15,19,23,24,25,30,35,45,48,50,54,57,60,64,66,69,70,73,77],
    '2023r05h': [4,7,12,16,20,24,24,25,30,35,44,47,50,54,57,60,63,66,69,70,73,77],
    '2022r04a': [4,7,11,15,19,23,24,25,30,35,45,48,50,54,57,60,64,66,69,70,73,77],
    '2022r04h': [4,7,11,15,19,23,24,25,30,35,45,48,50,54,57,60,64,66,69,70,73,77],
    '2021r03a': [4,7,11,15,19,23,23,25,30,35,45,48,50,53,56,60,64,66,70,70,73,77],
    '2021r03h': [4,8,12,15,20,25,26,27,31,36,46,48,50,54,57,60,63,66,70,71,74,78],
    '2020r02o': [4,7,11,15,19,24,24,25,30,36,45,47,50,54,57,60,64,66,69,70,73,77],
    '2019r01a': [5,8,12,16,19,23,24,25,30,36,45,48,50,54,57,60,64,66,69,70,73,77],
    '2019h31h': [4,8,11,15,19,23,24,25,30,35,45,48,50,53,56,60,64,66,69,70,73,77],
    '2018h30a': [5,8,11,15,19,23,24,25,30,35,45,48,50,54,57,60,64,66,69,70,72,77],
    '2018h30h': [5,8,12,16,19,23,24,25,30,35,45,47,50,54,57,60,64,66,70,70,73,77],
    '2017h29a': [4,7,11,14,19,23,24,25,30,35,45,47,50,54,57,60,63,66,68,69,73,77],
    '2017h29h': [4,7,11,15,19,23,24,25,30,36,45,48,50,54,57,60,63,65,68,69,72,77],
    '2016h28a': [4,7,11,15,19,23,24,25,30,36,45,47,50,54,57,60,64,66,69,70,73,77],
    '2016h28h': [4,7,11,16,20,24,25,26,31,35,45,49,50,54,57,60,64,66,69,70,73,77],
    '2015h27a': [4,7,11,15,19,23,24,25,30,35,45,48,50,54,57,60,63,66,69,70,73,77],
    '2015h27h': [4,7,11,15,19,23,24,25,30,36,46,48,50,53,56,60,64,66,69,70,74,78],
    '2014h26a': [3,6,11,14,18,22,23,24,29,34,45,48,50,54,57,60,63,66,69,70,73,77],
    '2014h26h': [4,7,11,15,19,22,23,24,30,35,45,48,50,54,57,60,64,66,70,71,73,77],
    '2013h25a': [6,9,13,17,21,24,25,26,31,37,44,49,50,54,57,60,65,66,69,70,73,77],
    '2013h25h': [4,8,12,16,21,24,25,26,31,36,44,48,50,54,57,60,64,66,70,70,73,77],
    '2012h24a': [4,7,12,16,20,22,23,24,29,35,43,45,50,54,56,60,63,65,69,70,74,77],
    '2012h24h': [4,9,13,19,22,24,24,25,31,35,44,49,50,54,57,60,63,65,70,70,73,77],
    '2011h23a': [4,8,13,18,22,25,26,27,33,37,42,48,49,53,56,59,63,65,69,70,73,77],
    '2011h23tokubetsu': [5,9,13,18,23,25,26,27,33,40,44,48,49,53,56,60,63,65,68,69,72,76],
    '2010h22a': [4,8,13,17,22,25,26,27,32,37,43,46,49,54,57,60,65,66,69,70,73,77],
    '2010h22h': [4,8,12,17,22,25,26,28,34,39,43,48,49,53,57,60,64,65,68,69,73,78],
    '2009h21a': [4,8,13,17,21,24,26,29,33,37,42,48,49,53,57,60,64,68,69,70,74,77],
    '2009h21h': [4,8,13,17,21,24,27,30,34,38,42,47,49,53,56,60,64,66,69,70,74,77],
}


def build():
    sources = json.loads((IPA / 'sources.json').read_text())
    found = {name.split('_')[0] for name in sources if name.endswith('_ap_am_qs.pdf')}
    if found != LIMITS.keys():
        raise ValueError('Review field boundaries for sessions ' + str(found ^ LIMITS.keys()))
    old, new = template(True), template(False)
    result = []
    for k in sorted(found, key=lambda k: (int(k[:4]), k.endswith('a')), reverse=True):
        name = f'{k}_ap_am_qs.pdf'
        key = answers(k)
        sections = LIMITS[k] + [COUNT]
        assert len(sections) == len(FIELDS) and sections == sorted(sections), k
        assert sections[12] == (49 if int(k[:4]) <= 2011 else 50), k
        assert sections[15] == (59 if k == "2011h23a" else 60), k
        boxes = list(locate(k, old if int(k[:4]) <= 2010 else new))
        print(k, len(boxes), flush=True)
        if len(boxes) != COUNT:
            raise ValueError(f'Expected 80 crops for {k}, got {len(boxes)}')
        for n, (page, crop) in enumerate(boxes, 1):
            assert 0 <= crop[1] < crop[3] <= 1, (k, n)
            field = FIELDS[next(i for i, limit in enumerate(sections) if n <= limit)]
            result.append(dict(
                id=f'{k}-am-{n}', mode='choice', title=f'{term(k)}　午前 問{n}',
                field=field, term=term(k), year=int(k[:4]), number=n,
                pdf='/ipa/'+name, page=page, endPage=page, crop=crop,
                answerPdf=f'/ipa/{k}_ap_am_ans.pdf', source=sources[name],
                parts=[dict(label=f'問{n}', answer=key[n-1])],
            ))
    print(Counter(q['field'] for q in result))
    temporary = PUBLIC / 'morning.json.tmp'
    temporary.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':'))+'\n')
    temporary.replace(PUBLIC / 'morning.json')


if __name__ == '__main__':
    build()
