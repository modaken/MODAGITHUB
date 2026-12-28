"""Import bridge CSV to a lossless, review-only drawing index XLSX.
Usage: python drawing_index_import.py candidates.csv output.xlsx
Requires: openpyxl. Do not publish outputs containing internal paths.
"""
import argparse
import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from openpyxl import Workbook

FIELDS = ['drawing_id','filename','sha256','source_path','relative_path','brand_hint','series_hint','model_hint','hp_hint','kw_hint','poles_hint','frame_hint','source_document','source_version','source_status']
EXTRA = ['duplicate_class','related_drawing_ids','review_status','review_note']
HASH = re.compile(r'^[a-fA-F0-9]{64}$')

def audit(rows):
    data, ids = [], set()
    for number, raw in enumerate(rows, 2):
        row = {k: str(raw.get(k) or '').strip() for k in FIELDS}
        if not row['drawing_id'] or not row['filename']:
            raise ValueError(f'CSV 第 {number} 列缺少 drawing_id 或 filename')
        if row['drawing_id'] in ids:
            raise ValueError('重複圖檔ID: ' + row['drawing_id'])
        ids.add(row['drawing_id'])
        row['sha256'] = row['sha256'].upper()
        row['_valid_hash'] = bool(HASH.fullmatch(row['sha256']))
        row['_name_key'] = row['filename'].replace('\\', '/').rsplit('/', 1)[-1].casefold()
        data.append(row)
    names, hashes = defaultdict(list), defaultdict(list)
    for row in data:
        names[row['_name_key']].append(row)
        if row['_valid_hash']:
            hashes[row['sha256']].append(row)
    for row in data:
        same_name = [x for x in names[row['_name_key']] if x is not row]
        same_hash = [x for x in hashes.get(row['sha256'], []) if x is not row] if row['_valid_hash'] else []
        different = [x for x in same_name if x['_valid_hash'] and row['_valid_hash'] and x['sha256'] != row['sha256']]
        unknown = [x for x in same_name if not x['_valid_hash'] or not row['_valid_hash']]
        if different:
            category, related = '同名不同內容', different + same_hash + unknown
        elif same_hash:
            category, related = '內容相同', same_hash + unknown
        elif same_name and unknown:
            category, related = '同名待確認SHA256', same_name
        elif not row['_valid_hash']:
            category, related = 'SHA256缺漏或格式錯誤', []
        else:
            category, related = '未發現重複', []
        row['duplicate_class'] = category
        row['related_drawing_ids'] = ', '.join(sorted({x['drawing_id'] for x in related}))
        row['review_status'] = '待人工覆核' if category != '未發現重複' else '待查證'
        row['review_note'] = '索引SHA256尚未與實體檔案重新計算比對；不可自動核准'
    for row in data:
        del row['_valid_hash'], row['_name_key']
    return data

def import_csv(source, output):
    with open(source, encoding='utf-8-sig', newline='') as handle:
        reader = csv.DictReader(handle)
        missing = {'drawing_id','filename','sha256'} - set(reader.fieldnames or [])
        if missing:
            raise ValueError('CSV 缺少必要欄位: ' + ', '.join(sorted(missing)))
        rows = audit(reader)
    wb = Workbook()
    ws = wb.active
    ws.title = '圖檔索引與審核'
    ws.append(FIELDS + EXTRA)
    for row in rows:
        ws.append([row.get(k, '') for k in FIELDS + EXTRA])
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = ws.dimensions
    for col, width in {'A':17,'B':36,'C':67,'P':22,'Q':28,'R':18}.items():
        ws.column_dimensions[col].width = width
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    wb.save(output)
    summary = {'total': len(rows)}
    for row in rows:
        key = row['duplicate_class']
        summary[key] = summary.get(key, 0) + 1
    return summary

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source_csv')
    parser.add_argument('output_xlsx')
    args = parser.parse_args()
    print(json.dumps(import_csv(args.source_csv, args.output_xlsx), ensure_ascii=False))
