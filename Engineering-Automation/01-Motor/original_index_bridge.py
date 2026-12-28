"""Convert the original motor drawing index XLSX to the existing filename-import CSV.
Usage: python original_index_bridge.py original.xlsx candidates.csv
The original file is read-only; no source file is changed.
"""
import argparse
import csv
from pathlib import Path
from openpyxl import load_workbook

SHEET = '馬達圖檔資料庫'
FIELDS = ['filename', 'source_path', 'source_document', 'source_version', 'drawing_id', 'brand_hint', 'series_hint', 'model_hint', 'hp_hint', 'kw_hint', 'poles_hint', 'frame_hint', 'sha256', 'relative_path', 'source_status']


def convert(source, destination):
    wb = load_workbook(source, read_only=True, data_only=True)
    try:
        if SHEET not in wb.sheetnames:
            raise ValueError(f'找不到工作表：{SHEET}')
        ws = wb[SHEET]
        headers = {str(cell.value).strip(): i for i, cell in enumerate(next(ws.iter_rows(min_row=3, max_row=3))) if cell.value is not None}
        required = ['圖檔ID', '圖檔名稱', '原始路徑', 'SHA256']
        missing = [name for name in required if name not in headers]
        if missing:
            raise ValueError('原始索引缺少必要欄位：' + ', '.join(missing))
        mapping = {'drawing_id':'圖檔ID','filename':'圖檔名稱','source_path':'原始路徑','brand_hint':'廠牌','series_hint':'馬達系列','model_hint':'馬達型號','hp_hint':'功率HP','kw_hint':'功率kW','poles_hint':'極數','frame_hint':'機座號','sha256':'SHA256','relative_path':'新相對路徑','source_status':'資料狀態'}
        destination = Path(destination)
        destination.parent.mkdir(parents=True, exist_ok=True)
        count = 0
        with destination.open('w', encoding='utf-8-sig', newline='') as out:
            writer = csv.DictWriter(out, fieldnames=FIELDS)
            writer.writeheader()
            for row in ws.iter_rows(min_row=4, values_only=True):
                item = {key: (row[headers[column]] if column in headers and headers[column] < len(row) else None) for key, column in mapping.items()}
                if not item['filename']:
                    continue
                item['source_document'] = Path(source).name
                item['source_version'] = '原始索引；未經原廠驗證'
                writer.writerow({key: '' if item.get(key) is None else str(item[key]) for key in FIELDS})
                count += 1
        return count
    finally:
        wb.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    parser.add_argument('destination')
    args = parser.parse_args()
    print(f'exported={convert(args.source, args.destination)}')
