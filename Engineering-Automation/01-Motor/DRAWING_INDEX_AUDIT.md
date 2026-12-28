# 馬達圖檔索引保留與重複稽核

新增 `drawing_index_import.py`，供 `original_index_bridge.py` 輸出的 CSV 使用。此為**圖檔索引與審核工作簿**，不取代既有 25 欄馬達主資料庫；原先 `motor_excel_workflow.py` 仍有依檔名去重的限制，請勿以它直接匯入完整圖檔索引。

## 操作

1. `python original_index_bridge.py 原始索引.xlsx candidates.csv`
2. `python drawing_index_import.py candidates.csv drawing_audit.xlsx`
3. `python -m unittest discover -s tests -p 'test_drawing_index_import.py' -v`

## 判定

- 同名不同內容：檔名不分大小寫相同，且有效 SHA256 不同，全部保留。
- 內容相同：有效 SHA256 相同，即使檔名不同，全部保留。
- 同名待確認SHA256：同名且任一 SHA256 缺漏或格式錯誤。
- SHA256缺漏或格式錯誤：不能可靠判定內容是否相同。
- 未發現重複：僅表示本批索引未發現，不代表原廠規格已驗證。

每筆保留原始 drawing_id、SHA256、來源路徑、相對路徑及規格提示；重複資料不自動刪除、不自動核准。SHA256 目前僅比較索引內既有值，尚未重新讀取實體圖檔驗算。含內部路徑的 CSV / XLSX 不應提交至公開 GitHub。
