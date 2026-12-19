"""Rebuild AP essay index. Use PyMuPDF 1.26.6 with its default table detector.

The page index contains 1-based PDF sheet numbers (including correction slips).
The last value is the first sheet after the last question. Titles and page
boundaries have been checked against each booklet. Model answers are extracted
from the official tables; diagrams and broken PDFs have targeted transcriptions.
"""
from pathlib import Path
import hashlib
import json
import re
import unicodedata

import fitz

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / 'public'
PDF = PUBLIC / 'ipa'
TOPICS = '情報セキュリティ 経営戦略 プログラミング システムアーキテクチャ ネットワーク データベース 組込みシステム開発 情報システム開発 プロジェクトマネジメント サービスマネジメント システム監査'.split()
TITLES = {key: titles for key,*titles in (line.split('|') for line in (HERE/'ipa_titles.txt').read_text().splitlines())}
PAGES = json.loads((HERE/'ipa_pages.json').read_text())
SOURCES = json.loads((PDF/'sources.json').read_text())


def term(key):
    era = ('平成' if key[4]=='h' else '令和') + str(int(key[5:7])) + '年'
    return era.replace('令和1年','令和元年')+' '+dict(a='秋期',h='春期',o='10月',tokubetsu='特別')[key[7:]]


def fields(key):
    if key >= '2014':
        return TOPICS
    # In H25 autumn the additional strategy question was dropped;
    # in H26 security moved to the beginning.
    return TOPICS[1:3] + ([] if key=='2013h25a' else ['経営戦略']) + TOPICS[3:8] + [TOPICS[0]] + TOPICS[8:]


def tables():
    out = {}
    for k in PAGES:
        data = []
        with fitz.open(PDF/f'{k}_ap_pm_ans.pdf') as doc:
            for p in doc:
                for t in p.find_tables().tables:
                    rows = t.extract()
                    if '解答' in str(rows[0]):
                        data.append({'p':p.number+1, 'rows':rows})
        out[k]=data
    return out

# Values indexed by term, question and 1-based row of the answer table.
# These replace non-text graphics and extraction artifacts.
PATCH = {
  ('2009h21a',6,8): None,
  ('2009h21a',6,11): ['設問３','顧客 → 参加 ← 申込み（解答例PDFの図を参照）'],
  ('2010h22a',6,12): ['l','入金額 > 消込額'],
  ('2010h22h',6,4): ['(2)','出荷店舗番号／Web 売上分\nA01001／36700\nA01002／233000'],
  ('2010h22h',6,7): ['(2)','店舗番号／店舗名／金額\nA01003／渋谷店／null'],
  ('2011h23a',8,1): ['設問１','乗客と運転手の双方に「運賃を確定させる」を関連付ける。「ICバスカードで支払う」から「運賃を支払う」へ汎化の矢印を引く。（解答例PDFの図を参照）'],
  ('2011h23tokubetsu',6,8): ['設問２','(1)','顧客番号／ジャンル／購入冊数\n100010／2／2\n100020／3／3'],
  ('2011h23tokubetsu',8,4): ['設問２','位置登録ボタン → 現在状態「現在位置登録」\n現在状態 → GPS「現在位置問合せ」'],
  ('2011h23tokubetsu',8,5): ['設問３','(1)','現在状態 → 表示「更新」\n表示 → 現在状態「状態問合せ」'],
  ('2012h24a',4,7): ['(2)','f','x(1－(1－x)³)y'],
  ('2012h24a',6,1): ['設問１','a','─○──○→'],
  ('2012h24a',6,2): ['b','←○──●─'],
  ('2012h24a',6,3): ['c','←○──●─'],
  ('2012h24a',8,8): ['設問３','選曲ボタンで停止へ、再生に入ると通常再生へ遷移する。停止ボタン又は全曲再生終了で再生から停止へ、一時停止からは停止ボタンで停止へ遷移する。（解答例PDFの図を参照）'],
  ('2013h25a',1,3): ['設問２','(1)','a','(1＋r)ⁿ'],
  ('2013h25h',6,7): ['設問４','活用シーン → 活用シーンキーワード ← キーワード。主キーは活用シーンIDとキーワードID。（解答例PDFの図を参照）'],
  ('2013h25h',7,5): ['(3)','d','Stop_Power'],
  ('2013h25h',7,6): ['設問３','機器ID がゼロ'],
  ('2013h25h',7,7): ['設問４','Get_Watt 関数を呼び出す'],
  ('2013h25h',8,6): ['設問４','(1)','起動 →「サーバ削除」→ 停止・削除中 →「処理完了」→ 削除中（解答例PDFの図を参照）'],
  ('2013h25h',10,2): ['設問２','(1)','スケジュール：遅れ、大きさ：3,600 千円'],
  ('2013h25h',10,3): ['(2)','コスト：超過、大きさ：1,600 千円'],
  ('2013h25h',10,4): ['(3)','4 月 12 日、指数：SPI、値：0.89'],
  ('2014h26h',6,1): ['設問１','a','──（矢印なし）'],
  ('2015h27a',3,10): ['設問４','根 4 の左に 2、右に 8。2 の左に 1、右に 3。8 の右に 12。（解答例PDFの図を参照）'],
  ('2015h27a',8,6): ['(2)','e','見積取得依頼 1 ◆── 1..＊ 見積取得依頼明細（解答例PDFの図を参照）'],
  ('2015h27a',10,4): ['(2)','VM11／VM12 の順に、案1：SV02／SV03、案2：SV03／SV02、案3：SV03／SV03。'],
  ('2016h28a',3,1): ['設問１','ア','N³'],
  ('2016h28a',3,5): ['オ','N²未満'],
  ('2016h28a',5,8): ['(2)','送信元 10.21.0.0 → 宛先 10.141.0.0 とその逆方向。いずれもサブネットマスク 255.255.0.0。'],
  ('2016h28a',5,9): None,
  ('2016h28a',5,10): None,
  ('2016h28h',4,1): ['設問１','(1)','α²'],
  ('2016h28h',4,2): ['(2)','1－(1－α²)²'],
  ('2018h30a',1,11): ['(2)','危殆化していない暗号化通信方式を採用するため'],
  ('2018h30a',3,10): ['コ','N log₂(σ)'],
  ('2018h30a',4,7): ['設問４','b','4.5（5.7，6，6.75，3log₂3も可）'],
  ('2018h30a',6,1): ['設問１','入室管理用社員と室のそれぞれから、入室許可と入退室ログの双方に矢印を引く。（解答例PDFの図を参照）'],
  ('2018h30a',7,8): ['設問３','“①施錠する”処理中に扉を開き，そのままt₂秒経過したとき。'],
  ('2018h30h',6,2): ['b','──（矢印なし）'],
  ('2018h30h',6,3): ['c','→'],
  ('2018h30h',8,5): ['(2)','e','上の節点から下の節点に向かう 2 本の辺（解答例PDFの図を参照）'],
  ('2019h31h',6,5): ['(2)','e','値を更新する。'],
  ('2021r03h',3,2): ['(2)','P₂，P₃，P₇'],
  ('2021r03h',3,8): ['(2)','キ','Tₛ／Sum'],
  ('2021r03h',8,6): None,
  ('2021r03h',8,7): ['d','a 群：3　／　b 群：3，5'],
  ('2021r03h',8,8): ['e','a 群：4，5　／　b 群：4（d と同じ群を使用）'],
  ('2022r04a',6,6): ['f','↩（自己参照、解答例PDFの図を参照）'],
  ('2022r04h',7,1): ['設問１','(t₂－t₁)＋Ta'],
  ('2023r05a',3,7): ['(2)','根 5 の左に 3、右に 8。3 の左に 1、右に 4。8 の左に 6、右に 9。（解答例PDFの図を参照）'],
  ('2024r06a',1,8): ['(2)','c','70⁴'],
  ('2024r06a',3,1): ['設問１','ア','N²'],
  ('2024r06a',6,1): ['設問１','a','↩（自己参照、解答例PDFの図を参照）'],
  ('2024r06a',6,2): ['b','──（矢印なし）'],
  ('2024r06a',6,4): ['d','→'],
  ('2024r06h',3,9): ['(2)','ク','N²'],
  ('2024r06h',8,3): ['c','△（上向きの白三角の矢印）'],
}
UNDERSCORES = ['ROOM_AP','HR_DBA','status_table','event_index','処方量_大人1','CURRENT_DATE',
               'topimage_w768','min_index','grav_length','sol_num','stack_top','img-dev_dec',
               'check_ok','row_top','column_top','組織ごと_目標実績集計_一時',
               'explore_queue','board_size','new_state','goal_board']


def clean(value):
    if '\n_' in value:
        value = re.sub(r'\n[_ ]+$','',value)
        for token in UNDERSCORES:
            value = value.replace(token.replace('_',' '),token)
    return re.sub(r'\n(?!・|又は)', '', value).strip()


def parts(key, number, rows):
    group, sub = '', ''
    out = []
    for index,row in enumerate(rows[1:],1):
        cells = PATCH.get((key,number,index),[s for s in row if s])
        if cells is None: continue
        cells = list(cells)
        if cells[0].startswith('設問'):
            group = unicodedata.normalize('NFKC', cells.pop(0)).replace(' ','')
            sub = ''
        if len(cells)>1 and re.fullmatch(r'\(\d+\)',cells[0]):
            sub = cells.pop(0)
        note = cells.pop() if cells[-1].endswith('順不同') else ''
        if (key,number,index) in {('2009h21h',12,2),('2009h21h',12,4),('2012h24a',3,4),
                                  ('2012h24a',3,6),('2012h24a',10,3),('2012h24a',10,5),
                                  ('2018h30h',3,9),('2018h30h',3,11),('2019r01a',4,7),
                                  ('2019r01a',4,9),('2023r05h',7,5),('2023r05h',7,7),('2023r05h',7,9)}:
            cells.insert(0, out[-1]['label'].split()[-2])
        answer = cells.pop()
        if (key,number,index) not in PATCH and (key,number,index)!=('2016h28a',3,8):
            answer = clean(answer)
        labels = [group,sub]+[clean(v) for v in cells]
        if key=='2015h27a' and number==6 and index in (4,5):
            labels.append('正規形' if index==4 else '理由')
        label = ' '.join(v for v in labels if v)
        item = dict(label=label, answer=answer)
        if note: item['explanation']=note
        if 'PDF' in answer:
            item['explanation']='図表は公式の解答例PDFも参照してください。'
        assert label.startswith('設問') and answer and len(label)<75, (key,number,index,item)
        out.append(item)
    return out


def separate_blanks(answers):
    """Some table rows give several numbered answers with a limit per blank."""
    for item in answers:
        prefix, _, suffix = item['label'].rpartition(' ')
        if suffix not in ('①②','①②③'):
            yield item
            continue
        choices = item['answer'].splitlines()
        assert len(choices)==len(suffix), item
        for marker,answer in zip(suffix,choices):
            yield dict(item,label=f'{prefix} {marker}',answer=answer.removeprefix('・'),
                       explanation=f'{suffix}は順不同')


def build(all_tables):
    index = []
    # 1-based answer positions after PATCH, before expanding numbered blanks.
    limits = json.loads((HERE/'ipa_limits.json').read_text())
    for k in sorted(PAGES,key=lambda t:(int(t[:4]), t.endswith('a')),reverse=True):
        qs = [t for t in all_tables[k] if '解答' in str(t['rows'][0])]
        assert len(PAGES[k])-1 == len(TITLES[k]) == len(fields(k)) == len(qs), k
        stem = f'{k}_ap_pm_'
        for i,t in enumerate(qs):
            n=i+1
            question_id = f'{k}-pm-{n}'
            answers = parts(k,n,t['rows'])
            for slot, limit in limits.get(question_id,{}).items():
                assert 1<=int(slot)<=len(answers) and isinstance(limit,int) and limit>0
                answers[int(slot)-1]['limit']=limit
            answers = list(separate_blanks(answers))
            assert all(p['label'].count('設問')==1 for p in answers), question_id
            assert len({p['label'] for p in answers})==len(answers), question_id
            question=dict(id=question_id,mode='written',title=TITLES[k][i],field=fields(k)[i],
                          term=term(k),year=int(k[:4]),number=n,
                          pdf=f'/ipa/{stem}qs.pdf',page=PAGES[k][i],endPage=PAGES[k][i+1]-1,
                          answerPdf=f'/ipa/{stem}ans.pdf',answerPage=t['p'],commentPdf=f'/ipa/{stem}cmnt.pdf',
                          source=SOURCES[f'{stem}qs.pdf'],parts=answers)
            index.append(question)
    assert set(limits) <= {q['id'] for q in index}
    return index


def audit(index):
    audit = {}
    for k in PAGES:
        entry = {'term':term(k),'pdfs':{}}
        for suffix in ('am_qs','am_ans','pm_qs','pm_ans','pm_cmnt'):
            filename=f'{k}_ap_{suffix}.pdf'
            path=PDF/filename
            assert filename in SOURCES and SOURCES[filename].startswith('https://www.ipa.go.jp/')
            with fitz.open(path) as doc:
                count=len(doc)
                if suffix=='pm_qs':
                    assert PAGES[k]==sorted(set(PAGES[k])) and PAGES[k][-1]<=count
                assert count>0
                for page in doc:
                    assert page.rect.width > 0
            entry['pdfs'][suffix]={'pages':count,'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
        qs=[q for q in index if q['id'].startswith(k+'-')]
        entry['questions']=len(qs)
        entry['parts']=sum(len(q['parts']) for q in qs)
        entry['limits']=sum('limit' in part for q in qs for part in q['parts'])
        audit[k]=entry
    assert len(SOURCES)==len(PAGES)*5
    return audit


if __name__=='__main__':
    data = tables()
    index=build(data)
    report=audit(index)
    (PUBLIC/'written.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':'))+'\n')
    (PDF/'audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(f"{len(report)} terms, {len(index)} questions, {sum(len(q['parts']) for q in index)} parts")
