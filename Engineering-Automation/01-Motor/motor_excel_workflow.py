"""Import filename candidates into the motor Excel master; approval requires human evidence.
Requires: pip install openpyxl
"""
import argparse
import csv
import json
from datetime import date
from pathlib import Path
from openpyxl import Workbook, load_workbook
from motor_recognizer import recognize
from model_validator import validate

HEADERS = ['Motor_ID','品牌代碼','品牌別名','原廠型號','系列','HP','kW','額定電壓(V)','頻率(Hz)','極數','機座號','效率等級','圖面檔名','資料來源類型','來源文件名稱','來源網址或路徑','來源文件版本','資料擷取日期','辨識方式','辨識信心','資料狀態','審核人','審核日期','審核意見','最後更新日期']
STATES = {'待辨識','待查證','待審核','已核准','退回修正'}


def open_master(path):
    path = Path(path)
    wb = load_workbook(path) if path.exists() else Workbook()
    ws = wb['馬達主資料'] if '馬達主資料' in wb.sheetnames else (wb.active if len(wb.sheetnames) == 1 and wb.active.max_row == 1 and wb.active['A1'].value is None else wb.create_sheet('馬達主資料'))
    ws.title = '馬達主資料'
    if ws.max_row == 1 and ws['A1'].value is None:
        ws.append(HEADERS)
    actual = [ws.cell(1, i).value for i in range(1, len(HEADERS)+1)]
    if actual != HEADERS:
        raise ValueError('主資料表第1列欄位與25欄標準不符；停止以避免覆寫')
    return wb, ws


def records(ws):
    for row in range(2, ws.max_row + 1):
        yield row, {name: ws.cell(row, col).value for col, name in enumerate(HEADERS, 1)}


def import_names(master, input_csv, output):
    wb, ws = open_master(master)
    known = {str(r['圖面檔名']).casefold() for _, r in records(ws) if r['圖面檔名']}
    ids = {str(r['Motor_ID']) for _, r in records(ws) if r['Motor_ID']}
    n = 1
    inserted = 0
    with open(input_csv, newline='', encoding='utf-8-sig') as handle:
        reader = csv.DictReader(handle)
        if 'filename' not in (reader.fieldnames or []):
            raise ValueError('CSV 必須有 filename 欄；可選 source_path、source_document、source_version')
        for entry in reader:
            filename = Path((entry.get('filename') or '').strip()).name
            if not filename or filename.casefold() in known:
                continue
            while f'MOT-{n:06d}' in ids:
                n += 1
            identifier = f'MOT-{n:06d}'
            ids.add(identifier)
            parsed = recognize(filename)
            verdict = validate(parsed)
            status = '待查證' if parsed.get('brand') and parsed.get('model') and not parsed['warnings'] else '待辨識'
            note = f"{verdict['status']}: {verdict['reason']}" + ('; ' + '; '.join(parsed['warnings']) if parsed['warnings'] else '')
            data = {'Motor_ID':identifier,'品牌代碼':parsed['brand'],'原廠型號':parsed['model'],
                    'HP':parsed['hp'],'kW':parsed['kw'],'額定電壓(V)':parsed['voltage_v'],
                    '極數':parsed['poles'],'機座號':parsed['frame'],'圖面檔名':filename,
                    '資料來源類型':'檔名推測','來源文件名稱':entry.get('source_document') or '',
                    '來源網址或路徑':entry.get('source_path') or '',
                    '來源文件版本':entry.get('source_version') or '',
                    '資料擷取日期':date.today().isoformat(),'辨識方式':'Python 檔名解析',
                    '辨識信心':'待人工確認','資料狀態':status,'審核意見':note,
                    '最後更新日期':date.today().isoformat()}
            ws.append([data.get(h) for h in HEADERS])
            known.add(filename.casefold())
            inserted += 1
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    wb.save(output)
    return inserted


def review(master, identifier, decision, reviewer, source_document, source_version, note, output):
    if decision not in ('submit','approve','reject'):
        raise ValueError('decision 必須為 submit、approve、reject')
    wb, ws = open_master(master)
    matches = [(i,r) for i,r in records(ws) if str(r['Motor_ID']) == identifier]
    if len(matches) != 1:
        raise ValueError('Motor_ID 不存在或重複')
    row, rec = matches[0]
    if rec['資料狀態'] == '已核准':
        raise ValueError('已核准紀錄不可直接覆寫；請另行建立修訂程序')
    if decision == 'approve':
        if rec['資料狀態'] != '待審核':
            raise ValueError('只能核准待審核紀錄')
        if not (reviewer.strip() and source_document.strip() and source_version.strip() and note.strip()):
            raise ValueError('核准需審核人、來源文件、版本與審核意見')
        if not rec['品牌代碼'] or not rec['原廠型號']:
            raise ValueError('缺少品牌或型號')
        state = '已核准'
    elif decision == 'submit':
        if rec['資料狀態'] not in ('待辨識','待查證','退回修正'):
            raise ValueError('目前狀態不可送審')
        if not (source_document.strip() and source_version.strip() and rec['品牌代碼'] and rec['原廠型號']):
            raise ValueError('送審前須補齊品牌、型號、來源文件及版本')
        state = '待審核'
    else:
        if not (reviewer.strip() and note.strip()):
            raise ValueError('退回需審核人與理由')
        state = '退回修正'
    updates = {'資料狀態':state,'最後更新日期':date.today().isoformat(),
               '審核意見':note or rec['審核意見']}
    if source_document: updates['來源文件名稱'] = source_document
    if source_version: updates['來源文件版本'] = source_version
    if decision in ('approve','reject'):
        updates.update({'審核人':reviewer,'審核日期':date.today().isoformat()})
    for key, value in updates.items():
        ws.cell(row, HEADERS.index(key)+1).value = value
    wb.save(output)
    return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='action', required=True)
    imp = sub.add_parser('import')
    for flag in ('master','csv','output'): imp.add_argument('--'+flag, required=True)
    rev = sub.add_parser('review')
    for flag in ('master','id','decision','output'): rev.add_argument('--'+flag, required=True)
    for flag in ('reviewer','source-document','source-version','note'): rev.add_argument('--'+flag, default='')
    args = parser.parse_args()
    if args.action == 'import':
        print(json.dumps({'inserted':import_names(args.master,args.csv,args.output)}, ensure_ascii=False))
    else:
        print(json.dumps({'state':review(args.master,args.id,args.decision,args.reviewer,args.source_document,args.source_version,args.note,args.output)},ensure_ascii=False))

if __name__ == '__main__':
    main()
