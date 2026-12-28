import csv
import sys
from pathlib import Path
from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from original_index_bridge import convert


def test_convert_preserves_source_fields(tmp_path):
    wb = Workbook()
    ws = wb.active
    ws.title = '馬達圖檔資料庫'
    ws.append(['馬達圖檔主資料庫'])
    ws.append([])
    ws.append(['圖檔ID','廠牌','圖檔名稱','原始路徑','SHA256','機座號'])
    ws.append(['MOT-000020','東元_TECO','31049R289900(112M).dwg',r'\\server\drawings\31049R289900(112M).dwg','abc123','112M'])
    source = tmp_path / 'source.xlsx'
    output = tmp_path / 'output.csv'
    wb.save(source)
    assert convert(source, output) == 1
    with output.open(encoding='utf-8-sig', newline='') as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]['drawing_id'] == 'MOT-000020'
    assert rows[0]['sha256'] == 'abc123'
    assert rows[0]['frame_hint'] == '112M'
    assert rows[0]['brand_hint'] == '東元_TECO'


def test_missing_sheet_rejected(tmp_path):
    wb = Workbook()
    source = tmp_path / 'bad.xlsx'
    wb.save(source)
    try:
        convert(source, tmp_path / 'out.csv')
    except ValueError as error:
        assert '找不到工作表' in str(error)
    else:
        raise AssertionError('missing sheet must fail')
