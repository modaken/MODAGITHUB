# 原始馬達尺寸圖索引匯入橋接

## 來源
OneDrive：`馬達尺寸圖智慧搜尋_已匯入原始索引.xlsx`，工作表 `馬達圖檔資料庫`。來源工作表有 3 列標題，資料從第 4 列開始。來源儀表板顯示 3,254 筆，但尚未在本程式上完成全量執行與核對。

## 使用方式
1. 於授權的本機環境取得原始 XLSX 副本，**不要把含公司路徑或客戶資料的原始 XLSX / CSV 上傳公開 GitHub**。
2. 安裝 `openpyxl`，執行 `python original_index_bridge.py 原始索引.xlsx candidates.csv`。
3. 執行 `python motor_excel_workflow.py import --master Motor_Master_Integrated_v1.xlsx --csv candidates.csv --output Motor_Master_Imported.xlsx`。
4. 核對輸出筆數、圖檔 ID、來源路徑、SHA256、同名不同內容版本，人工審核後才可使用於工程選型。

## 現有限制與改善項目
- 橋接器會將來源 ID、SHA256、品牌提示、機座提示等保留在 CSV；但現有 `motor_excel_workflow.py` 只會使用 `filename`、`source_path`、`source_document`、`source_version`。**其他欄位目前不會進入 25 欄主資料庫**。
- 現有匯入器以檔名去重，可能誤略不同路徑或不同 SHA256 的同名圖檔。正式全量匯入前，必須改用 `SHA256 + 來源路徑 / 圖檔ID` 的圖檔層級鍵，並分離圖檔索引與馬達型號主資料。
- `MOT-000020` 等圖檔 ID 不等於唯一馬達型號 ID，不應覆寫或混用。
- 原始索引未證明原廠規格正確，所有候選值仍須人工覆核。

## 驗收條件
- 原始 XLSX 保持不變；輸出筆數與非空圖檔名稱筆數一致。
- 重複內容與同名不同內容分別列報，不自動刪除。
- 未經來源文件與人工審核不得標示已核准。
