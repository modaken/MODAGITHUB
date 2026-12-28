# Engineering-Automation

電氣工程自動化專案，整合馬達、VFD、PLC、配電設計、Excel、Python、AI 文件分析及 ERP 資料處理。

## 目標
- 建立可追溯的工程資料與計算流程。
- 以 Excel 作為操作介面，Python 執行辨識、計算及驗證。
- 保留原廠規格、公式版本、測試案例與人工審核紀錄。

## 模組
| 目錄 | 用途 |
| --- | --- |
| 01-Motor | 馬達規格、效率、尺寸索引 |
| 02-VFD | 變頻器選型、參數、故障與置換 |
| 03-PLC | I/O、控制邏輯、通訊與試車 |
| 04-Electrical | 斷路器、電纜、接地與保護 |
| 05-Excel-Tools | 工程計算與檢查範本 |
| 06-Python-Automation | 資料整理、檔名辨識與報告 |
| 07-AI-Engineering | 提示詞、文件搜尋與規格擷取 |
| 08-Drawings | QElectroTech、電力與控制圖面 |
| 09-Engineering-Documents | SOP、檢查表、驗收報告 |
| 10-ERP-Integration | ERP 欄位對應、匯入匯出與驗證 |
| data | 共用資料格式與示例資料 |

## 開發順序
1. 設備主資料欄位及資料驗證。
2. 馬達尺寸圖檔名辨識與搜尋。
3. VFD 選型計算與工程測試。
4. Excel 報表、圖面索引及 AI 文件搜尋。

## 工程品質與安全
- 所有選型計算需標註適用條件、單位、資料來源及版本。
- AI 結果僅供輔助，正式工程選型須經合格人員審查。
- 不提交客戶機密、ERP 帳密、API 金鑰或未授權原廠文件。
- 使用 GitHub Issues 追蹤需求，Pull Requests 審查變更。

> 目前為基礎架構，功能程式與正式工程資料尚待逐步加入。
