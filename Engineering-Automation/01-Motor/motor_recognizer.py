"""Extract candidate motor specifications from filenames without guessing missing values."""
import json
import re
import sys
from pathlib import Path

BRANDS = {
    'ABB': ('ABB',),
    'SIEMENS': ('SIEMENS',),
    'MITSUBISHI': ('MITSUBISHI', '三菱'),
    'TECO': ('TECO', '東元'),
    'TATUNG': ('TATUNG', '大同'),
    'WEG': ('WEG',),
}
SPEC_TOKEN = re.compile(r'^(?:\d+(?:\.\d+)?(?:HP|KW)|\d{3,4}V|\d{1,2}(?:P|POLE|POLES)|(?:FRAME|FR)\d{2,4}[A-Z]?|MOTOR|馬達)$', re.I)


def recognize(filename: str) -> dict:
    name = Path(filename).stem.upper().replace('－', '-').replace('＿', '_')
    result = {'filename': Path(filename).name, 'brand': None, 'model': None,
              'hp': None, 'kw': None, 'voltage_v': None, 'poles': None,
              'frame': None, 'warnings': []}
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
    tokens = [t for t in re.split(r'[_\s]+', name) if t]
    brand_hits = {brand for brand, aliases in BRANDS.items()
                  if any(token in aliases for token in tokens for token in [token])}
    if len(brand_hits) == 1:
        result['brand'] = next(iter(brand_hits))
    elif len(brand_hits) > 1:
        result['warnings'].append('Multiple brands found; verify manually')
    # A model is accepted only with an explicit MODEL / 型號 label.
    model_matches = re.findall(r'(?:^|[_\s])(?:MODEL|型號)[-_ :]+([A-Z0-9]+(?:-[A-Z0-9]+)*)', name)
    if len(set(model_matches)) == 1 and model_matches:
        candidate = model_matches[0]
        if not SPEC_TOKEN.fullmatch(candidate):
            result['model'] = candidate
        else:
            result['warnings'].append('Model label contains a specification, not a model')
    elif len(set(model_matches)) > 1:
        result['warnings'].append('Conflicting models; verify manually')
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
