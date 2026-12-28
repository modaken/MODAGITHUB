import importlib.util
from pathlib import Path

module_path = Path(__file__).resolve().parents[1] / 'motor_recognizer.py'
spec = importlib.util.spec_from_file_location('motor_recognizer', module_path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
recognize = module.recognize


def test_complete_filename():
    item = recognize('MOTOR_100HP_75kW_440V_4P_FRAME280M.pdf')
    assert item['hp'] == 100.0
    assert item['kw'] == 75.0
    assert item['voltage_v'] == 440
    assert item['poles'] == 4
    assert item['frame'] == '280M'
    assert item['warnings'] == []


def test_missing_values_not_invented():
    item = recognize('motor-drawing.pdf')
    assert item['hp'] is None and item['voltage_v'] is None


def test_conflicting_values_flagged():
    item = recognize('100HP_200HP_440V.pdf')
    assert item['hp'] is None
    assert item['warnings']


def test_mismatch_flagged():
    assert recognize('100HP_20kW.pdf')['warnings']
