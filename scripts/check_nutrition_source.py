"""Optional evidence audit: python scripts/check_nutrition_source.py (requires openpyxl).
The running app needs Node.js only; Python is not a runtime dependency.
"""
from pathlib import Path
import hashlib
import json
import openpyxl

root = Path(__file__).resolve().parents[1]
data = json.loads((root / 'src/data/nutritionFoods.json').read_text())
workbook = root / 'docs/nutrition/MEXT-Food-Composition-2023-Corrected-2026.xlsx'
assert hashlib.sha256(workbook.read_bytes()).hexdigest() == data['source']['sha256'], 'Workbook digest mismatch'
sheet = openpyxl.load_workbook(workbook, read_only=True, data_only=True).worksheets[0]
rows = {str(row[1]): row for row in sheet.iter_rows(values_only=True) if row[1]}
columns = {'calories': 6, 'proteinG': 9, 'carbsG': 20, 'fatG': 12, 'fiberG': 18, 'sodiumMg': 23}
def number(value):
    if isinstance(value, (int,float)): return value
    if isinstance(value,str):
        try: return float(value.strip('() '))
        except ValueError: pass
    return None
for ingredient, food in data['foods'].items():
    if food['sourceId'] != 'mext': continue
    row = rows[food['foodCode']]
    assert row[3] == food['originalFoodName'], ingredient + ': source food-name mismatch'
    for nutrient,index in columns.items():
        assert row[index] == food['sourceValues'][nutrient], ingredient + ': raw source mismatch'
        assert number(row[index]) == food['per100g'][nutrient], ingredient + ': normalized value mismatch'
mext_count = sum(food['sourceId'] == 'mext' for food in data['foods'].values())
print(f"PASS: {mext_count} food identities and {mext_count*len(columns)} nutrient values match the original MEXT workbook.")
import zipfile
archive = root / 'docs/nutrition/USDA-SR-Legacy-2018.zip'
assert hashlib.sha256(archive.read_bytes()).hexdigest() == data['additionalSources']['usda']['sha256']
with zipfile.ZipFile(archive) as z:
    raw = z.read('NUT_DATA.txt').decode('latin1').splitlines()
    names = {line.split('^')[0].strip('~'): line.split('^')[2].strip('~') for line in z.read('FOOD_DES.txt').decode('latin1').splitlines()}
    for food in data['foods'].values():
        if food['sourceId'] != 'usda': continue
        assert names[food['foodCode']] == food['originalFoodName']
        values = {line.split('^')[1].strip('~'): float(line.split('^')[2]) for line in raw if line.startswith('~'+food['foodCode']+'~^')}
        for nutrient, code in {'calories':'208','proteinG':'203','carbsG':'205','fatG':'204','fiberG':'291','sodiumMg':'307'}.items():
            assert values[code] == food['per100g'][nutrient]
print('PASS: USDA mustard oil identity and 6 nutrient values match the original SR Legacy archive.')
print('Conversions, food proxies and portion assumptions are app choices, not source-certified measurements.')
