# 馬達 Excel 主資料庫整合與審核（V1）

使用既有 `motor_recognizer.py` 與 `model_validator.py`，把檔名候選值匯入與先前 `Motor_Brand_Model_Master_v1.xlsx` 相同的 25 欄結構。**只讀檔名，不讀 PDF/DWG 內容**。原始 Excel 不覆寫，除非自行指定相同輸入與輸出路徑。

## 安裝與測試

`python -m pip install openpyxl pytest`

`python -m pytest Engineering-Automation/01-Motor/tests/test_motor_excel_workflow.py -q`

## 匯入

建立 UTF-8 CSV，第一欄 `filename`，選用欄位 `source_path,source_document,source_version`。例如：

`filename,source_path,source_document,source_version`

`TECO_MODEL-AEHF_100HP_440V_4P.pdf,,,`

在 `01-Motor` 資料夾執行：

`python motor_excel_workflow.py import --master Motor_Brand_Model_Master_v1.xlsx --csv filenames.csv --output Motor_Master_Imported.xlsx`

若 master 不存在會建立標準 25 欄活頁簿；若存在，首列欄位必須完全一致。依檔名去重，產生 MOT-000001 格式 ID。匯入僅標記「待辨識」或「待查證」，絕不自動核准。`MATCH` 只是對照表命中，**不代表工程審核通過**。

## 審核

先由工程人員核對銘牌／原廠型錄，補正 Excel 規格及來源。送審：

`python motor_excel_workflow.py review --master Motor_Master_Imported.xlsx --id MOT-000001 --decision submit --source-document 原廠型錄.pdf --source-version RevA --output Motor_Master_Review.xlsx`

核准（僅限「待審核」）：

`python motor_excel_workflow.py review --master Motor_Master_Review.xlsx --id MOT-000001 --decision approve --reviewer 工程審核人 --source-document 原廠型錄.pdf --source-version RevA --note 已逐項核對原廠規格 --output Motor_Master_Approved.xlsx`

退回：`--decision reject --reviewer 工程審核人 --note 規格需補正`。

## 限制與安全

- 核准是具名人工確認流程，程式**無法驗證審核人身分或原廠文件真偽**；正式系統應搭配權限控管與不可竄改稽核紀錄。
- 目前沒有 PDF/OCR 讀取、資料夾掃描、網頁介面或自動寄送通知。
- 不要把客戶機密圖面、內部網路路徑或未授權型錄直接推送公開 GitHub。
- 需確認來源與規格一致，才可用於工程選型；品牌型號資料庫目前尚無原廠驗證型號。
