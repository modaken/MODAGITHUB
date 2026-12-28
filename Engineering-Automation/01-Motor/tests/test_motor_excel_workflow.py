import csv
import sys
from pathlib import Path
import pytest
from openpyxl import load_workbook
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor_excel_workflow import import_names, review


def test_import_deduplicate_and_approval(tmp_path):
    source = tmp_path / 'filenames.csv'
    with source.open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['filename'])
        w.writeheader()
        w.writerow({'filename':'TECO_MODEL-AEHF_100HP_440V_4P.pdf'})
        w.writerow({'filename':'TECO_MODEL-AEHF_100HP_440V_4P.pdf'})
    master = tmp_path / 'master.xlsx'
    assert import_names(master, source, master) == 1
    assert import_names(master, source, master) == 0
    ws = load_workbook(master)['馬達主資料']
    assert ws.max_row == 2
    assert ws['U2'].value != '已核准'
    with pytest.raises(ValueError):
        review(master, 'MOT-000001','approve','engineer','catalog','v1','checked',master)
    assert review(master,'MOT-000001','submit','','catalog','v1','submitted',master) == '待審核'
    assert review(master,'MOT-000001','approve','engineer','catalog','v1','checked',master) == '已核准'
    assert load_workbook(master)['馬達主資料']['U2'].value == '已核准'


def test_missing_source_blocks_submit(tmp_path):
    source = tmp_path / 'files.csv'
    source.write_text('filename\nABB_MODEL-XYZ_440V.pdf\n', encoding='utf-8')
    master = tmp_path / 'master.xlsx'
    import_names(master,source,master)
    with pytest.raises(ValueError):
        review(master,'MOT-000001','submit','','','', '',master)
