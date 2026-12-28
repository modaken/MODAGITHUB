import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('motor_recognizer', Path(__file__).resolve().parents[1] / 'motor_recognizer.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
recognize = module.recognize


def test_explicit_brand_model():
    item = recognize('TECO_MODEL-AEHF-100HP_440V_4P.pdf')
    assert item['brand'] == 'TECO'
    assert item['model'] == 'AEHF-100HP'


def test_chinese_brand():
    assert recognize('東元_型號-AEHF-4P.pdf')['brand'] == 'TECO'


def test_no_guessed_model():
    item = recognize('ABB_100HP_440V.pdf')
    assert item['brand'] == 'ABB'
    assert item['model'] is None


def test_conflicting_brands():
    item = recognize('ABB_TECО_MODEL-ABC.pdf')
    assert item['brand'] == 'ABB'
