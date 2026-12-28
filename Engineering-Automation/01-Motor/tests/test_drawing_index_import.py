import csv
import sys
import tempfile
import unittest
from pathlib import Path
from openpyxl import load_workbook
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from drawing_index_import import audit, import_csv, FIELDS
A, B = 'A'*64, 'B'*64

class DrawingImportTests(unittest.TestCase):
    def test_same_name_different_hash_kept(self):
        rows = audit([{'drawing_id':'MOT-000001','filename':'same.dwg','sha256':A}, {'drawing_id':'MOT-000002','filename':'SAME.dwg','sha256':B}])
        self.assertEqual(len(rows), 2)
        self.assertEqual([r['duplicate_class'] for r in rows], ['同名不同內容']*2)
        self.assertEqual(rows[0]['related_drawing_ids'], 'MOT-000002')
    def test_same_hash_different_name(self):
        rows = audit([{'drawing_id':'1','filename':'a.dwg','sha256':A}, {'drawing_id':'2','filename':'b.dwg','sha256':A}])
        self.assertEqual(rows[0]['duplicate_class'], '內容相同')
    def test_unknown_hash(self):
        rows = audit([{'drawing_id':'1','filename':'a.dwg','sha256':''}, {'drawing_id':'2','filename':'a.dwg','sha256':A}])
        self.assertEqual(rows[0]['duplicate_class'], '同名待確認SHA256')
    def test_duplicate_id_rejected(self):
        with self.assertRaises(ValueError):
            audit([{'drawing_id':'1','filename':'a'}, {'drawing_id':'1','filename':'b'}])
    def test_excel_roundtrip(self):
        with tempfile.TemporaryDirectory() as directory:
            source, target = Path(directory)/'in.csv', Path(directory)/'out.xlsx'
            with source.open('w', encoding='utf-8-sig', newline='') as f:
                writer = csv.DictWriter(f, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerow({'drawing_id':'MOT-000020','filename':'a.dwg','sha256':A})
                writer.writerow({'drawing_id':'MOT-000021','filename':'a.dwg','sha256':B})
            self.assertEqual(import_csv(source, target)['total'], 2)
            wb = load_workbook(target, read_only=True)
            ws = wb['圖檔索引與審核']
            self.assertEqual((ws['A2'].value, ws['C2'].value, ws['P2'].value), ('MOT-000020', A, '同名不同內容'))
            wb.close()

if __name__ == '__main__':
    unittest.main()
