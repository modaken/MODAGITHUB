# 01-Motor｜馬達規格智慧辨識 V1.1

本模組從檔名擷取候選馬達規格，方便建立尺寸圖索引。不是銘牌 OCR，也不取代原廠型錄與工程審查。

## 支援欄位

- `brand`：從獨立品牌詞辨識 ABB、SIEMENS、MITSUBISHI／三菱、TECO／東元、TATUNG／大同、WEG。
- `model`：只從明確的 `MODEL-`、`MODEL_`、`型號-`、`型號_` 標記擷取，不猜測無標記的字串。
- `hp`、`kw`、`voltage_v`、`poles`、`frame`：原有馬達規格欄位。
- `warnings`：衝突、功率不一致或異常極數提醒。

未找到的欄位輸出 `null`。品牌字典只是辨識別名，**不代表已驗證型號屬於該品牌**。

## 使用

```bash
python Engineering-Automation/01-Motor/motor_recognizer.py TECO_MODEL-AEHF-100HP_440V_4P.pdf
```

輸出 JSON，供後續 Excel 索引匯入。建議用真實檔名建立品牌、型號字典並加入人工覆核欄位。

## 測試

```bash
python -m pytest Engineering-Automation/01-Motor/tests -q
```

## 限制

- 不辨識無明確標記的型號；不會推測品牌與型號的對應關係。
- 尚未整合 OCR、Excel、ERP 或檔案批次掃描。
- 遇到多個品牌或型號時應人工確認。
