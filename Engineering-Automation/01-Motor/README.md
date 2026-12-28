# 01-Motor｜馬達規格智慧辨識（初版）

本模組從**檔名**擷取候選馬達規格，方便建立尺寸圖索引。這不是銘牌 OCR，也不會替代原廠型錄或工程審查。

## 支援欄位

- `hp`：馬力（HP）
- `kw`：功率（kW）
- `voltage_v`：電壓（V）
- `poles`：極數（例如 4P）
- `frame`：明確標記 `FRAME`、`FR` 或 `機座` 的機座號
- `warnings`：衝突、功率不一致或異常極數提醒

未找到的欄位輸出 `null`，不猜測；HP 與 kW 同時存在時只進行一致性提示，不自動改寫。

## 使用方式

在儲存庫根目錄執行：

```bash
python Engineering-Automation/01-Motor/motor_recognizer.py MOTOR_100HP_75kW_440V_4P_FRAME280M.pdf
```

輸出每個檔案一行 JSON，可供後續 Excel 匯入程式使用。

## 測試

```bash
python -m pytest Engineering-Automation/01-Motor/tests -q
```

## 限制與下一步

- 僅辨識明確單位及標記，不會把未標示的數字當作規格。
- 暫不辨識廠牌、完整型號、頻率、效率等級及原廠尺寸圖內容。
- 尚未連接 Excel、ERP 或檔案批次掃描。
- 後續應使用實際檔名樣本建立例外規則、信心等級與人工確認流程。
