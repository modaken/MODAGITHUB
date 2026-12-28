# 品牌與型號對照資料庫（V1.2）

本模組新增 `brand_model_database.json`、`model_validator.py` 與 `tests/test_model_validator.py`。

## 資料治理

- 六個品牌為辨識別名初始清單，**不是原廠已驗證型號清單**。
- 各品牌 `models` 初始為空，避免虛構原廠型號。必須根據銘牌、原廠型錄或經審核的內部主資料逐筆填入。
- `models` 存放精確型號字串，例如經確認後才加入 `"AEHF-100HP"`；此字串僅為示意，並非已確認產品型號。
- 同一型號的功率、電壓、極數及機座可能因配置不同而異，型號匹配不等於規格驗證。

## 判定狀態

- `MATCH`：品牌與型號同時符合已登錄清單且無辨識警告；仍需核對銘牌與規格。
- `UNVERIFIED`：品牌已登錄，但尚未建置經確認型號清單。
- `REVIEW`：品牌／型號缺漏、不在清單內，或辨識有衝突，需人工確認。

## 使用

在 `01-Motor` 目錄執行：

`python model_validator.py TECO_MODEL-AEHF-100HP_440V_4P.pdf`

測試：`python -m pytest tests/test_model_validator.py`

## 後續建議

將每筆型號增加 `source_document`、`source_revision`、`verified_by`、`verified_at` 與適用規格條件，再進行正式工程選型。
