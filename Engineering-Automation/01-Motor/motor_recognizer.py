"""Extract candidate motor specifications from filenames, without guessing missing values."""
import json
import re
import sys
from pathlib import Path


def recognize(filename: str) -> dict:
    name = Path(filename).stem.upper().replace('－', '-').replace('＿', '_')
    result = {'filename': Path(filename).name, 'hp': None, 'kw': None,
              'voltage_v': None, 'poles': None, 'frame': None, 'warnings': []}
    patterns = {
        'hp': r'(?<![A-Z0-9])(?P<value>\d+(?:\.\d+)?)\s*HP\b',
        'kw': r'(?<![A-Z0-9])(?P<value>\d+(?:\.\d+)?)\s*KW\b',
        'voltage_v': r'(?<![A-Z0-9])(?P<value>\d{3,4})\s*V\b',
        'poles': r'(?<![A-Z0-9])(?P<value>\d{1,2})\s*(?:P|POLE|POLES)\b',
        'frame': r'(?:FRAME|FR|機座)[-_ ]?(?P<value>\d{2,4}[A-Z]?)\b',
    }
    for field, pattern in patterns.items():
        matches = [m.group('value') for m in re.finditer(pattern, name)]
        if len(set(matches)) > 1:
            result['warnings'].append(f'Conflicting {field}: {matches}')
            continue
        if matches:
            value = matches[0]
            result[field] = value if field == 'frame' else (float(value) if field in ('hp', 'kw') else int(value))
    if result['hp'] is not None and result['kw'] is not None:
        if abs(result['hp'] * 0.745699872 - result['kw']) > max(0.5, result['kw'] * 0.05):
            result['warnings'].append('HP and kW values differ beyond tolerance; verify nameplate')
    if result['poles'] is not None and result['poles'] not in (2, 4, 6, 8, 10, 12):
        result['warnings'].append('Unusual pole count; verify manually')
    return result


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print('Usage: python motor_recognizer.py <filename> [filename ...]', file=sys.stderr)
        sys.exit(2)
    for filename in sys.argv[1:]:
        print(json.dumps(recognize(filename), ensure_ascii=False))
