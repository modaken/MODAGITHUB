"""Validate filename recognition against a curated brand/model database."""
import json
from pathlib import Path

DB_PATH = Path(__file__).with_name('brand_model_database.json')


def load_database(path=DB_PATH):
    data = json.loads(Path(path).read_text(encoding='utf-8'))
    if data.get('schema_version') != 1 or not isinstance(data.get('brands'), list):
        raise ValueError('Unsupported brand/model database schema')
    seen = set()
    for row in data['brands']:
        brand = row['brand'].strip().upper()
        if not brand or brand in seen or not isinstance(row['models'], list):
            raise ValueError('Duplicate or invalid brand entry')
        seen.add(brand)
        if len({m.upper() for m in row['models']}) != len(row['models']):
            raise ValueError('Duplicate models for ' + brand)
    return data


def validate(recognized, database=None):
    """Return independent verification status; never silently replace parsed values."""
    db = database if database is not None else load_database()
    brand = recognized.get('brand')
    model = recognized.get('model')
    if not brand:
        return {'status': 'REVIEW', 'reason': 'Brand missing or ambiguous'}
    entry = next((r for r in db['brands'] if r['brand'].upper() == str(brand).upper()), None)
    if entry is None:
        return {'status': 'REVIEW', 'reason': 'Brand not in database'}
    if not model:
        return {'status': 'REVIEW', 'reason': 'Model missing'}
    if not entry['models']:
        return {'status': 'UNVERIFIED', 'reason': 'No verified models recorded for this brand'}
    if model.upper() not in {m.upper() for m in entry['models']}:
        return {'status': 'REVIEW', 'reason': 'Model not in verified list for brand'}
    if recognized.get('warnings'):
        return {'status': 'REVIEW', 'reason': 'Recognition warnings require manual review'}
    return {'status': 'MATCH', 'reason': 'Brand/model pair matches curated database; specifications still require nameplate check'}


if __name__ == '__main__':
    import sys
    from motor_recognizer import recognize
    for name in sys.argv[1:]:
        result = recognize(name)
        result['validation'] = validate(result)
        print(json.dumps(result, ensure_ascii=False))
