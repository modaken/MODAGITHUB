import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from model_validator import load_database, validate


def test_empty_reference_models_not_automatically_verified():
    result = {'brand': 'TECO', 'model': 'AEHF-100HP', 'warnings': []}
    assert validate(result)['status'] == 'UNVERIFIED'


def test_missing_model_requires_review():
    assert validate({'brand': 'ABB', 'model': None})['status'] == 'REVIEW'


def test_verified_pair_matches():
    db = {'brands': [{'brand': 'TECO', 'models': ['AEHF-100HP']}]}
    assert validate({'brand': 'TECO', 'model': 'aehf-100hp', 'warnings': []}, db)['status'] == 'MATCH'


def test_wrong_brand_model_pair_requires_review():
    db = {'brands': [{'brand': 'TECO', 'models': ['AEHF-100HP']}]}
    assert validate({'brand': 'TECO', 'model': 'OTHER', 'warnings': []}, db)['status'] == 'REVIEW'


def test_warning_overrides_match():
    db = {'brands': [{'brand': 'TECO', 'models': ['AEHF-100HP']}]}
    assert validate({'brand': 'TECO', 'model': 'AEHF-100HP', 'warnings': ['conflict']}, db)['status'] == 'REVIEW'


def test_reference_database_loads():
    assert len(load_database()['brands']) == 6
