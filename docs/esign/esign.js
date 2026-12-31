(function () {
  "use strict";

  var SHIPMENT = window.SHIPMENT;
  if (!SHIPMENT) return;

  var REQUIRE_REPAIR_RECORD = (SHIPMENT.lines || []).some(function (line) {
    function isRepair(text) {
      return /維修|查修|修理|修繕|搶修|檢修|修復|返修|维修/.test(text || "");
    }
    if (line.code === "0006") {
      return isRepair(line.name) || isRepair(line.note);
    }
    return isRepair(line.name) && /工資|工錢|人工|工時|工費|服務費|勞務|工资/.test(line.name);
  });

  var state = {
    photos: [],
    photoMessage: "",
    processingPhotos: false,
    pendingPhotoBatches: 0,
    photoQueue: Promise.resolve(),
    exporting: false,
    detailsChecked: false,
    receiptDownloaded: false,
    hasStroke: false,
    signedAt: null,
    signatureDataUrl: null,
    statusNote: "",
    signerName: "",
    companySignerName: extractHandlerName(SHIPMENT.handler),
    companySignedAt: null,
    customerSignedAt: null,
    repair: {
      date: repairTodayTaipei(),
      start: "",
      end: "",
      people: "",
      staff: "",
    },
    manualRepairHours: null,
    lastPngBlob: null,
    lastPngName: "",
    drawing: false,
    activeCanvas: null,
    lastPoint: null,
  };

  var els = {};

  function extractHandlerName(handler) {
    var match = String(handler || "").match(/[（(]([^）)]+)[）)]/);
    return match ? match[1] : String(handler || "");
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function taipeiParts(date) {
    var fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    var parts = {};
    fmt.formatToParts(date).forEach(function (p) {
      parts[p.type] = p.value;
    });
    return parts;
  }

  function formatNowTaipei() {
    var p = taipeiParts(new Date());
    return p.year + "-" + p.month + "-" + p.day + " " + p.hour + ":" + p.minute + ":" + p.second;
  }

  function repairTodayTaipei() {
    var p = taipeiParts(new Date());
    return p.year + "-" + p.month + "-" + p.day;
  }

  function repairMinutes(value) {
    var parts = String(value || "").split(":");
    if (parts.length < 2) return null;
    var hour = Number(parts[0]);
    var minute = Number(parts[1]);
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return null;
    }
    return hour * 60 + minute;
  }

  function money(n) {
    return Number(n || 0).toLocaleString("zh-TW");
  }

  function withPhotoTimeout(task, ms, discard) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = window.setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error("照片處理逾時"));
      }, ms);
      task.then(
        function (value) {
          if (settled) {
            if (discard) discard(value);
            return;
          }
          settled = true;
          window.clearTimeout(timer);
          resolve(value);
        },
        function (error) {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          reject(error);
        }
      );
    });
  }

  function readPhotoFile(file) {
    var task = new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        if (typeof reader.result === "string" && reader.result) resolve(reader.result);
        else reject(new Error("無法讀取照片"));
      };
      reader.onerror = function () {
        reject(new Error("無法讀取照片"));
      };
      reader.onabort = function () {
        reject(new Error("已取消讀取照片"));
      };
      try {
        reader.readAsDataURL(file);
      } catch (error) {
        reject(error);
      }
    });
    return withPhotoTimeout(task, 10000);
  }

  function loadPhotoElement(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = document.createElement("img");
      var settled = false;
      var finish = function (ok) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        if (ok && img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve({ element: img, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
        } else {
          img.removeAttribute("src");
          reject(new Error("無法解碼照片"));
        }
      };
      var timer = window.setTimeout(function () {
        finish(false);
      }, 5000);
      img.onload = function () {
        finish(true);
      };
      img.onerror = function () {
        finish(false);
      };
      try {
        img.src = dataUrl;
        if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) finish(true);
      } catch (e) {
        finish(false);
      }
    });
  }

  function resizedPhotoCanvas(source, width, height) {
    if (width <= 0 || height <= 0) throw new Error("照片尺寸無效");
    var scale = Math.min(1, 1600 / Math.max(width, height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    var context = canvas.getContext("2d");
    if (!context) throw new Error("無法處理照片");
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function loadPhotoBitmap(blob) {
    if (typeof createImageBitmap !== "function") {
      return Promise.reject(new Error("瀏覽器不支援此照片格式"));
    }
    return withPhotoTimeout(createImageBitmap(blob), 5000, function (late) {
      late.close();
    }).then(function (bitmap) {
      try {
        var canvas = resizedPhotoCanvas(bitmap, bitmap.width, bitmap.height);
        return { element: canvas, naturalWidth: canvas.width, naturalHeight: canvas.height };
      } finally {
        bitmap.close();
      }
    });
  }

  function photoDataUrlToBlob(dataUrl) {
    var comma = dataUrl.indexOf(",");
    if (comma < 0 || dataUrl.indexOf("data:") !== 0) throw new Error("照片資料無效");
    var header = dataUrl.slice(5, comma);
    var mime = header.split(";")[0] || "image/jpeg";
    var binary = atob(dataUrl.slice(comma + 1));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function decodeStoredPhoto(dataUrl) {
    return loadPhotoElement(dataUrl).catch(function () {
      return loadPhotoBitmap(photoDataUrlToBlob(dataUrl));
    });
  }

  function preparePhoto(file) {
    return readPhotoFile(file)
      .then(function (dataUrl) {
        return loadPhotoElement(dataUrl);
      })
      .catch(function () {
        return loadPhotoBitmap(file);
      })
      .then(function (decoded) {
        var canvas = null;
        try {
          canvas = resizedPhotoCanvas(decoded.element, decoded.naturalWidth, decoded.naturalHeight);
          var result = canvas.toDataURL("image/jpeg", 0.82);
          if (result.indexOf("data:image/jpeg") !== 0) throw new Error("無法壓縮照片");
          return result;
        } finally {
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
          if (decoded.element instanceof HTMLCanvasElement) {
            decoded.element.width = 0;
            decoded.element.height = 0;
          } else {
            decoded.element.removeAttribute("src");
          }
        }
      });
  }

  function repairComputed() {
    var start = repairMinutes(state.repair.start);
    var end = repairMinutes(state.repair.end);
    var overnight = start !== null && end !== null && end < start;
    var duration = start !== null && end !== null ? end - start + (overnight ? 24 * 60 : 0) : null;
    var autoHours = duration !== null && duration > 0 ? String(Math.round((duration / 60) * 100) / 100) : "";
    var hours = state.manualRepairHours !== null ? state.manualRepairHours : autoHours;
    var dateValid = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(state.repair.date);
    var peopleValid =
      /^[0-9]+$/.test(String(state.repair.people).trim()) &&
      Number(state.repair.people) >= 1 &&
      Number.isSafeInteger(Number(state.repair.people));
    var hoursValid = String(hours).trim() !== "" && Number.isFinite(Number(hours)) && Number(hours) > 0;
    var missing = [];
    if (!dateValid) missing.push("維修日期");
    if (start === null) missing.push("到場時間");
    if (end === null) missing.push("完工時間");
    if (duration === 0) missing.push("不同於到場時間的完工時間");
    if (duration !== null && duration > 0 && !hoursValid) missing.push("大於 0 的工時");
    if (!peopleValid) missing.push("人數（正整數）");
    return {
      start: start,
      end: end,
      overnight: overnight,
      duration: duration,
      autoHours: autoHours,
      hours: hours,
      missing: missing,
      ready: !REQUIRE_REPAIR_RECORD || missing.length === 0,
      endText: state.repair.end + (overnight ? "（次日）" : ""),
    };
  }

  function hasRequiredPhoto() {
    return !SHIPMENT.requirePhoto || state.photos.length > 0;
  }

  function canSignNow() {
    return state.detailsChecked && hasRequiredPhoto() && repairComputed().ready;
  }

  function bothSigned() {
    return Boolean(
      state.companySignedAt &&
        state.companySignerName.trim() &&
        state.hasStroke &&
        state.customerSignedAt
    );
  }

  function lockMessage() {
    if (!state.detailsChecked) return "請先核對出貨明細，勾選「我已核對明細」後才開放手寫簽收";
    if (!hasRequiredPhoto()) return "請先於上方拍下至少 1 張出貨貨物照片，才開放手寫簽收";
    if (!repairComputed().ready) return "請先於上方完成維修日期、到場時間、完工時間、工時及人數，才開放手寫簽收";
    return "";
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function $(id) {
    return document.getElementById(id);
  }

  function renderShell() {
    var photoRequired = Boolean(SHIPMENT.requirePhoto);
    var headerNotes = SHIPMENT.headerNotes || [];
    var html = "";
    html += '<div class="wrap">';
    html += '<header class="slip-header">';
    html += "<h1>" + escapeHtml(SHIPMENT.company) + "</h1>";
    html += '<p class="doc-title">出貨單（電子簽收）｜' + escapeHtml(SHIPMENT.slipNo) + "</p>";
    html += '<div class="company-meta">';
    html += "<div>TEL " + escapeHtml(SHIPMENT.companyTel) + "　FAX " + escapeHtml(SHIPMENT.companyFax) + "</div>";
    html += "<div>" + escapeHtml(SHIPMENT.companyAddr) + "</div>";
    html += "</div></header>";

    html += '<nav class="card" aria-label="電子簽收步驟" id="guide-nav"></nav>';

    if (photoRequired) {
      html +=
        '<div class="callout warning"><strong>客戶出貨規定</strong>' +
        escapeHtml(SHIPMENT.custName) +
        "（客戶代號 " +
        escapeHtml(SHIPMENT.custCode) +
        "）出貨貨物需現場拍照留存，請於下方拍照或加入照片後再簽收匯出。</div>";
    }

    html += '<section class="card"><h2>出貨單資訊</h2><dl class="props">';
    html += prop("出貨單號", SHIPMENT.slipNo);
    html += prop("出貨日期", SHIPMENT.dateIso + "（民國 " + SHIPMENT.dateRoc + "）");
    html += prop("客戶名稱", "(" + SHIPMENT.custCode + ") " + SHIPMENT.custName);
    html += prop("統一編號", SHIPMENT.taxNo);
    html += prop("聯絡電話", SHIPMENT.tel);
    html += prop("客戶地址", SHIPMENT.addr);
    html += prop("聯絡人／業務", SHIPMENT.salesman);
    html += prop("經辦人", SHIPMENT.handler);
    html += prop("製單人", SHIPMENT.creator);
    html += "</dl></section>";

    html += '<section class="card"><h2>出貨明細</h2>';
    html += '<div id="esign-details" class="anchor" aria-hidden="true"></div>';
    html += '<div id="lines"></div>';
    html +=
      '<div class="totals">未稅合計 NT$ ' +
      money(SHIPMENT.untaxedAmt) +
      "　稅額 NT$ " +
      money(SHIPMENT.tax) +
      "　總計 NT$ " +
      money((SHIPMENT.untaxedAmt || 0) + (SHIPMENT.tax || 0)) +
      "</div>";
    html += '<div id="details-check-2"></div>';
    html += "</section>";

    if (headerNotes.length) {
      html += '<section class="card"><h2>出貨備註（型號與序號）</h2>';
      headerNotes.forEach(function (note) {
        html += "<p>" + escapeHtml(note) + "</p>";
      });
      html += "</section>";
    }

    html += '<section class="card terms"><h2>交易條款</h2>';
    (SHIPMENT.terms || []).forEach(function (term) {
      html += "<p>" + escapeHtml(term) + "</p>";
    });
    html += "</section>";

    html += '<section class="card" id="photo-section">';
    html += '<h2 id="photo-heading"></h2>';
    html += '<p class="muted">可直接呼叫手機相機拍下出貨貨物、銘牌或故障品，照片會自動合併進下載的簽收單 PNG。</p>';
    html += '<div id="esign-photos" class="anchor" aria-hidden="true"></div>';
    html +=
      '<input id="camera-input" class="hidden-input" type="file" accept="image/*" capture="environment">';
    html += '<input id="album-input" class="hidden-input" type="file" accept="image/*" multiple>';
    html += '<div class="actions">';
    html += '<button type="button" class="btn primary" id="btn-camera">現場拍照</button>';
    html += '<button type="button" class="btn" id="btn-album">從相簿加入照片</button>';
    html += "</div>";
    html += '<p id="photo-message" class="muted"></p>';
    html += '<div id="photo-empty"></div>';
    html += '<div id="photo-grid" class="photo-grid"></div>';
    html += "</section>";

    if (REQUIRE_REPAIR_RECORD) {
      html += '<section class="card" id="repair-section">';
      html += "<h2>維修紀錄</h2>";
      html += '<p class="muted" id="repair-caption"></p>';
      html += '<div id="esign-repair" class="anchor" aria-hidden="true"></div>';
      html += '<div class="repair-grid">';
      html += fieldHtml("repair-date", "維修日期（必填）", "date", "span-2");
      html += fieldHtml("repair-start", "到場時間（必填）", "time");
      html += fieldHtml("repair-end", "完工時間（必填）", "time");
      html +=
        '<label class="field">工時（小時）<input id="repair-hours" type="number" inputmode="decimal" min="0.01" step="any" placeholder="自動計算"></label>';
      html += fieldHtml("repair-people", "人數（必填）", "number");
      html += fieldHtml("repair-staff", "維修人員（選填）", "text", "span-2");
      html += "</div>";
      html += '<p class="muted" id="repair-help"></p>';
      html += '<div id="repair-reset-wrap"></div>';
      html += "</section>";
    }

    html += '<section class="card" id="sign-section">';
    html += "<h2>雙方手寫電子簽收</h2>";
    html += '<p class="muted" id="sign-caption"></p>';
    html += '<div id="esign-signature" class="anchor" aria-hidden="true"></div>';
    html += '<div id="details-check-3"></div>';
    html += '<div id="sign-warnings"></div>';
    html += '<p style="font-weight:600">同一支手機：我方先簽，再交給客戶簽</p>';

    html += '<div class="sign-block" id="esign-company-signature">';
    html += '<div class="sign-title">本公司經辦人確認</div>';
    html +=
      '<label class="field">經辦人姓名<input id="company-name" type="text" placeholder="本公司經辦人姓名"></label>';
    html += '<div class="pad-wrap" id="company-pad-wrap">';
    html += '<canvas id="company-canvas" aria-label="本公司經辦人確認簽名"></canvas>';
    html += '<div class="lock-overlay" id="company-lock" hidden></div>';
    html += "</div>";
    html += '<p class="muted" id="company-signed-label"></p>';
    html += "</div>";

    html += '<div class="sign-block" id="esign-customer-signature">';
    html += '<div class="sign-title">客戶簽收</div>';
    html +=
      '<label class="field">簽收人姓名（選填）<input id="customer-name" type="text" placeholder="例如：王小明"></label>';
    html += '<div class="pad-wrap" id="customer-pad-wrap">';
    html += '<canvas id="customer-canvas" aria-label="客戶簽收簽名"></canvas>';
    html += '<div class="lock-overlay" id="customer-lock" hidden></div>';
    html += "</div>";
    html += '<p class="muted" id="customer-signed-label"></p>';
    html += "</div>";

    html += '<div class="actions">';
    html += '<div id="esign-actions" class="anchor" aria-hidden="true"></div>';
    html += '<button type="button" class="btn primary" id="btn-confirm">確認簽收</button>';
    html += '<button type="button" class="btn primary" id="btn-download">下載簽收單 PNG</button>';
    html += '<button type="button" class="btn" id="btn-share" hidden>分享簽收單</button>';
    html += '<button type="button" class="btn" id="btn-clear">清除重簽</button>';
    html += "</div>";
    html += '<div id="status-box"></div>';
    html += '<div id="sign-summary"></div>';
    html += "</section></div>";

    document.getElementById("app").innerHTML = html;
  }

  function prop(label, value) {
    return (
      '<div class="prop"><dt>' +
      escapeHtml(label) +
      "</dt><dd>" +
      escapeHtml(value) +
      "</dd></div>"
    );
  }

  function fieldHtml(id, label, type, extraClass) {
    return (
      '<label class="field' +
      (extraClass ? " " + extraClass : "") +
      '">' +
      escapeHtml(label) +
      '<input id="' +
      id +
      '" type="' +
      type +
      '"' +
      (type === "number" ? ' min="1" step="1" inputmode="numeric" placeholder="幾位人員"' : "") +
      (type === "time" ? ' step="60"' : "") +
      (type === "text" ? ' maxlength="160" placeholder="填寫姓名，多人以頓號分隔"' : "") +
      "></label>"
    );
  }

  function checkControlHtml(id) {
    return (
      '<label class="check-row"><input type="checkbox" id="' +
      id +
      '">我已核對明細</label>'
    );
  }

  function cacheEls() {
    els.guideNav = $("guide-nav");
    els.lines = $("lines");
    els.detailsCheck2 = $("details-check-2");
    els.photoHeading = $("photo-heading");
    els.photoMessage = $("photo-message");
    els.photoEmpty = $("photo-empty");
    els.photoGrid = $("photo-grid");
    els.cameraInput = $("camera-input");
    els.albumInput = $("album-input");
    els.repairDate = $("repair-date");
    els.repairStart = $("repair-start");
    els.repairEnd = $("repair-end");
    els.repairHours = $("repair-hours");
    els.repairPeople = $("repair-people");
    els.repairStaff = $("repair-staff");
    els.repairCaption = $("repair-caption");
    els.repairHelp = $("repair-help");
    els.repairResetWrap = $("repair-reset-wrap");
    els.signCaption = $("sign-caption");
    els.detailsCheck3 = $("details-check-3");
    els.signWarnings = $("sign-warnings");
    els.companyName = $("company-name");
    els.customerName = $("customer-name");
    els.companyCanvas = $("company-canvas");
    els.customerCanvas = $("customer-canvas");
    els.companyPadWrap = $("company-pad-wrap");
    els.customerPadWrap = $("customer-pad-wrap");
    els.companyLock = $("company-lock");
    els.customerLock = $("customer-lock");
    els.companySignedLabel = $("company-signed-label");
    els.customerSignedLabel = $("customer-signed-label");
    els.btnConfirm = $("btn-confirm");
    els.btnDownload = $("btn-download");
    els.btnShare = $("btn-share");
    els.btnClear = $("btn-clear");
    els.statusBox = $("status-box");
    els.signSummary = $("sign-summary");
  }

  function renderLines() {
    els.lines.innerHTML = (SHIPMENT.lines || [])
      .map(function (line) {
        return (
          '<article class="line-card"><div class="line-name">' +
          escapeHtml(line.seq) +
          ". " +
          escapeHtml(line.name) +
          '</div><div class="line-meta">品號 ' +
          escapeHtml(line.code) +
          "　數量 " +
          escapeHtml(line.qty) +
          " " +
          escapeHtml(line.unit) +
          "　單價 " +
          money(line.price) +
          "　金額 " +
          money(line.amt) +
          "</div><div>備註：" +
          escapeHtml(line.note || "—") +
          "</div></article>"
        );
      })
      .join("");
  }

  function guideSteps() {
    var repair = repairComputed();
    var steps = [
      { title: "核對出貨明細（確認品名、數量）", done: state.detailsChecked, optional: false, target: "esign-details" },
      {
        title: SHIPMENT.requirePhoto ? "拍攝出貨貨物照片" : "拍攝出貨貨物照片（選填）",
        done: state.photos.length > 0,
        optional: !SHIPMENT.requirePhoto,
        target: "esign-photos",
      },
    ];
    if (REQUIRE_REPAIR_RECORD) {
      steps.push({
        title: "填寫維修紀錄（日期、到場／完工時間、人數）",
        done: repair.ready,
        optional: false,
        target: "esign-repair",
      });
    }
    steps.push(
      {
        title: "本公司經辦人簽名",
        done: Boolean(state.companySignedAt && state.companySignerName.trim()),
        optional: false,
        target: "esign-company-signature",
      },
      { title: "客戶簽名", done: state.hasStroke, optional: false, target: "esign-customer-signature" },
      {
        title: "確認簽收並下載",
        done: Boolean(state.signedAt) && state.receiptDownloaded,
        optional: false,
        target: "esign-actions",
        detail: state.signedAt && !state.receiptDownloaded ? "已確認簽收，請下載簽收單" : "",
      }
    );
    var current = steps.findIndex(function (step) {
      return !step.done && !step.optional;
    });
    if (
      current > 1 &&
      !steps[1].done &&
      steps[1].optional &&
      !state.signedAt &&
      !state.hasStroke &&
      !state.companySignedAt
    ) {
      var repairIndex = REQUIRE_REPAIR_RECORD ? 2 : -1;
      var startedRepair =
        REQUIRE_REPAIR_RECORD &&
        Boolean(state.repair.start || state.repair.end || state.repair.people || state.repair.staff);
      if (current === (repairIndex >= 0 ? repairIndex : 2) && !startedRepair && !state.signerName.trim()) {
        current = 1;
      }
    }
    return { steps: steps, current: current };
  }

  function renderGuide() {
    var info = guideSteps();
    var html = '<div class="guide-title">電子簽收步驟</div>';
    html += '<div class="guide-help">點選步驟可前往對應位置。同一支手機：我方先簽，再交給客戶簽。</div>';
    html += '<ol class="guide-list">';
    info.steps.forEach(function (step, index) {
      var current = index === info.current;
      var status = step.done ? "✓ 已完成" : current ? "目前步驟" : step.optional ? "選填" : "待完成";
      html +=
        '<li class="guide-item' +
        (current ? " current" : "") +
        (step.done ? " done" : "") +
        '"' +
        (current ? ' aria-current="step"' : "") +
        ">";
      html +=
        '<button type="button" class="guide-btn" data-target="' +
        escapeHtml(step.target) +
        '"><span class="guide-num" aria-hidden="true">' +
        (step.done ? "✓" : String(index + 1)) +
        '</span><span class="guide-text"><span class="guide-name">' +
        (index + 1) +
        ". " +
        escapeHtml(step.title) +
        '</span><span class="guide-status">' +
        escapeHtml(status + (step.detail ? "｜" + step.detail : "")) +
        "</span></span></button>";
      if (index === 0) html += checkControlHtml("details-check-1");
      html += "</li>";
    });
    html += "</ol>";
    els.guideNav.innerHTML = html;
    els.detailsCheck2.innerHTML = checkControlHtml("details-check-2-input");
    els.detailsCheck3.innerHTML = checkControlHtml("details-check-3-input");
    bindCheckboxes();
    Array.prototype.forEach.call(els.guideNav.querySelectorAll(".guide-btn"), function (btn) {
      btn.addEventListener("click", function () {
        var target = document.getElementById(btn.getAttribute("data-target"));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function bindCheckboxes() {
    ["details-check-1", "details-check-2-input", "details-check-3-input"].forEach(function (id) {
      var input = $(id);
      if (!input) return;
      input.checked = state.detailsChecked;
      input.disabled = Boolean(state.signedAt);
      input.addEventListener("change", function () {
        if (state.signedAt) {
          input.checked = state.detailsChecked;
          return;
        }
        state.detailsChecked = input.checked;
        refresh();
      });
    });
  }

  function renderPhotos() {
    var required = Boolean(SHIPMENT.requirePhoto);
    els.photoHeading.textContent =
      (required ? "出貨貨物現場拍照" : "現場照片（選填") +
      (required ? "（已附 " : "，已附 ") +
      state.photos.length +
      " 張）";
    els.photoMessage.textContent = state.processingPhotos
      ? state.photoMessage || "正在處理照片，請稍候…"
      : state.photoMessage;
    if (state.photos.length === 0) {
      els.photoEmpty.innerHTML =
        '<div class="callout info"><strong>尚未附加照片</strong>' +
        (required
          ? escapeHtml(SHIPMENT.custName) + "出貨需留存貨物照片，請點擊「現場拍照」或「從相簿加入照片」。"
          : "可點擊「現場拍照」或「從相簿加入照片」附上現場照片（選填）。") +
        "</div>";
      els.photoGrid.innerHTML = "";
    } else {
      els.photoEmpty.innerHTML = "";
      els.photoGrid.innerHTML = state.photos
        .map(function (photo) {
          return (
            '<div class="photo-card" data-id="' +
            escapeHtml(photo.id) +
            '"><img src="' +
            photo.dataUrl +
            '" alt="' +
            escapeHtml(photo.label) +
            '"><label class="field">照片說明<input type="text" class="photo-label" value="' +
            escapeHtml(photo.label) +
            '"></label><div class="muted">時間：' +
            escapeHtml(photo.capturedAt) +
            '</div><button type="button" class="btn photo-remove">移除照片</button></div>'
          );
        })
        .join("");
      Array.prototype.forEach.call(els.photoGrid.querySelectorAll(".photo-card"), function (card) {
        var id = card.getAttribute("data-id");
        card.querySelector(".photo-label").addEventListener("input", function (e) {
          state.photos = state.photos.map(function (p) {
            return p.id === id ? Object.assign({}, p, { label: e.target.value }) : p;
          });
        });
        card.querySelector(".photo-remove").addEventListener("click", function () {
          handleRemovePhoto(id);
        });
      });
    }
  }

  function renderRepair() {
    if (!REQUIRE_REPAIR_RECORD) return;
    var repair = repairComputed();
    var locked = Boolean(state.signedAt);
    els.repairDate.value = state.repair.date;
    els.repairStart.value = state.repair.start;
    els.repairEnd.value = state.repair.end;
    els.repairHours.value = repair.hours;
    els.repairPeople.value = state.repair.people;
    els.repairStaff.value = state.repair.staff;
    [els.repairDate, els.repairStart, els.repairEnd, els.repairHours, els.repairPeople, els.repairStaff].forEach(
      function (input) {
        input.disabled = locked;
      }
    );
    els.repairCaption.textContent = locked
      ? "維修紀錄已隨簽名鎖定；如需修改，請按「清除重簽」。"
      : "請由現場維修人員或客戶填寫，標示「必填」的欄位完成後才能簽收。";
    els.repairHelp.textContent = repair.overnight
      ? "完工時間早於到場時間，工時已按次日完工計算。工時可手動調整；更改到場或完工時間會重新計算。"
      : "工時依到場及完工時間自動計算，可手動調整（例如扣除休息時間）；更改時間會重新計算。";
    if (!locked && state.manualRepairHours !== null) {
      els.repairResetWrap.innerHTML = '<button type="button" class="btn" id="btn-repair-auto">恢復自動計算</button>';
      $("btn-repair-auto").addEventListener("click", function () {
        state.manualRepairHours = null;
        refresh();
      });
    } else {
      els.repairResetWrap.innerHTML = "";
    }
  }

  function renderSignArea() {
    var repair = repairComputed();
    var canSign = canSignNow();
    var lock = lockMessage();
    els.companyName.value = state.companySignerName;
    els.customerName.value = state.signerName;
    els.companyName.disabled = Boolean(state.signedAt);
    els.customerName.disabled = Boolean(state.signedAt);

    if (!state.detailsChecked) {
      els.signCaption.textContent = "請先勾選「我已核對明細」，再進行簽名。";
    } else if (!hasRequiredPhoto()) {
      els.signCaption.textContent = "尚未拍照前已鎖定簽收區，請先完成上方「出貨貨物現場拍照」步驟。";
    } else if (!repair.ready) {
      els.signCaption.textContent = "請先完成上方維修紀錄，再進行簽名。";
    } else {
      els.signCaption.textContent = "請於下方白色簽名區直接以手指或觸控筆簽名，確認後可下載完整簽收單。";
    }

    var warnings = "";
    if (!repair.ready) {
      warnings +=
        '<div class="callout warning"><strong>維修紀錄未完成，無法簽收</strong>請先填寫：' +
        escapeHtml(repair.missing.join("、")) +
        "。</div>";
    }
    if (!hasRequiredPhoto()) {
      warnings +=
        '<div class="callout warning"><strong>尚未拍照，無法簽收</strong>本客戶出貨須先拍下至少 1 張貨物照片，拍照完成後才會解鎖下方簽名區與簽收按鈕。</div>';
    }
    els.signWarnings.innerHTML = warnings;

    [els.companyPadWrap, els.customerPadWrap].forEach(function (wrap) {
      wrap.classList.toggle("locked", !canSign);
    });
    [els.companyLock, els.customerLock].forEach(function (overlay) {
      if (lock) {
        overlay.hidden = false;
        overlay.textContent = lock;
      } else {
        overlay.hidden = true;
        overlay.textContent = "";
      }
    });

    els.companySignedLabel.textContent = state.companySignedAt
      ? "本公司經辦人簽名時間：" + state.companySignedAt + " (UTC+8)"
      : "本公司經辦人：尚未簽名";
    els.customerSignedLabel.textContent = state.customerSignedAt
      ? "客戶簽名時間：" + state.customerSignedAt + " (UTC+8)"
      : "客戶：尚未簽名";

    els.btnConfirm.textContent = state.signedAt ? "已確認簽收" : "確認簽收";
    els.btnConfirm.disabled = !canSign || Boolean(state.signedAt) || !bothSigned();
    els.btnDownload.disabled = !canSign || !bothSigned();
    els.btnClear.disabled = !hasRequiredPhoto();
    els.btnShare.hidden = !state.lastPngBlob;

    if (state.statusNote) {
      els.statusBox.innerHTML =
        '<div class="callout ' +
        (state.signedAt ? "success" : "info") +
        '"><strong>' +
        (state.signedAt ? "簽收狀態" : "提示") +
        "</strong>" +
        escapeHtml(state.statusNote) +
        (state.signedAt ? "（簽收時間：" + escapeHtml(state.signedAt) + "，UTC+8）" : "") +
        "</div>";
    } else {
      els.statusBox.innerHTML = "";
    }

    var summary = "";
    if (state.signatureDataUrl) {
      summary += '<dl class="props">';
      summary += prop("本公司經辦人確認", state.companySignerName.trim());
      summary += prop("經辦人簽名時間", (state.companySignedAt || "") + " (UTC+8)");
      summary += prop("客戶簽收", state.signerName.trim() || "未填寫姓名");
      summary += prop("客戶簽名時間", (state.customerSignedAt || "") + " (UTC+8)");
      summary += "</dl>";
    }
    if (state.signedAt && REQUIRE_REPAIR_RECORD) {
      summary += '<dl class="props">';
      summary += prop("維修日期", state.repair.date);
      summary += prop("到場時間", state.repair.start);
      summary += prop("完工時間", repair.endText);
      summary += prop("工時", String(repair.hours).trim() + " 小時");
      summary += prop("人數", String(state.repair.people).trim() + " 人");
      summary += prop("維修人員", state.repair.staff.trim() || "未填寫");
      summary += "</dl>";
    }
    els.signSummary.innerHTML = summary;
  }

  function refresh() {
    renderGuide();
    renderPhotos();
    renderRepair();
    renderSignArea();
  }

  function initOneCanvas(canvas) {
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssWidth = canvas.clientWidth || 320;
    var cssHeight = 200;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  function initCanvas() {
    initOneCanvas(els.companyCanvas);
    initOneCanvas(els.customerCanvas);
  }

  function localPoint(e, canvas) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function handlePointerDown(e) {
    if (!state.detailsChecked) {
      state.statusNote = "請先核對出貨明細，並勾選「我已核對明細」。";
      refresh();
      return;
    }
    if (!hasRequiredPhoto()) {
      state.statusNote = "請先拍下或加入至少 1 張貨物照片後再簽名。";
      refresh();
      return;
    }
    if (!repairComputed().ready) {
      state.statusNote = "請先填寫完整的維修紀錄後再簽名。";
      refresh();
      return;
    }
    if (state.signedAt) return;
    var canvas = e.currentTarget;
    if (state.drawing && state.activeCanvas !== canvas) return;
    if (canvas === els.companyCanvas && !state.companySignerName.trim()) {
      state.statusNote = "請先填寫本公司經辦人姓名再簽名。";
      refresh();
      return;
    }
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {}
    var pt = localPoint(e, canvas);
    state.drawing = true;
    state.activeCanvas = canvas;
    state.lastPoint = pt;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = "#111827";
    ctx.fill();
    if (canvas === els.companyCanvas) state.companySignedAt = formatNowTaipei();
    else {
      state.customerSignedAt = formatNowTaipei();
      state.hasStroke = true;
    }
    state.statusNote = "";
    refresh();
  }

  function handlePointerMove(e) {
    if (!state.drawing || !canSignNow() || state.signedAt) return;
    var canvas = e.currentTarget;
    if (!canvas || state.activeCanvas !== canvas) return;
    e.preventDefault();
    var pt = localPoint(e, canvas);
    var last = state.lastPoint;
    var ctx = canvas.getContext("2d");
    if (!ctx || !last) return;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    state.lastPoint = pt;
  }

  function handlePointerUp(e) {
    if (!state.drawing) return;
    var canvas = e.currentTarget;
    if (state.activeCanvas !== canvas) return;
    if (canvas === els.companyCanvas) state.companySignedAt = formatNowTaipei();
    else state.customerSignedAt = formatNowTaipei();
    try {
      if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (err) {}
    state.drawing = false;
    state.activeCanvas = null;
    state.lastPoint = null;
    refresh();
  }

  function bindPad(canvas) {
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointercancel", handlePointerUp);
  }

  function handleClear() {
    state.receiptDownloaded = false;
    state.signedAt = null;
    state.signatureDataUrl = null;
    state.hasStroke = false;
    state.companySignedAt = null;
    state.customerSignedAt = null;
    state.drawing = false;
    state.activeCanvas = null;
    state.lastPoint = null;
    state.lastPngBlob = null;
    state.statusNote = "已清除雙方簽名，請重新手寫。";
    initCanvas();
    refresh();
  }

  function guardsBeforeSignOrDownload(forDownload) {
    if (state.pendingPhotoBatches > 0) {
      state.statusNote = "照片仍在處理中，請稍候再簽收或下載。";
      refresh();
      return false;
    }
    if (!state.detailsChecked) {
      state.statusNote = "請先核對出貨明細，並勾選「我已核對明細」。";
      refresh();
      return false;
    }
    if (!hasRequiredPhoto()) {
      state.statusNote = forDownload
        ? "尚未附加出貨貨物照片，請先拍照後才能簽收及下載。"
        : "尚未附加出貨貨物照片，請先拍照後才能確認簽收。";
      refresh();
      return false;
    }
    var repair = repairComputed();
    if (!repair.ready) {
      state.statusNote = "請先完成維修紀錄：" + repair.missing.join("、") + "。";
      refresh();
      return false;
    }
    if (!bothSigned()) {
      state.statusNote = forDownload
        ? "請完成「本公司經辦人確認」及「客戶簽收」雙方簽名再下載簽收單。"
        : "請完成「本公司經辦人確認」及「客戶簽收」雙方簽名再確認。";
      refresh();
      return false;
    }
    return true;
  }

  function handleConfirmSign() {
    if (!guardsBeforeSignOrDownload(false)) return;
    var ts = formatNowTaipei();
    state.signedAt = ts;
    state.signatureDataUrl = els.customerCanvas.toDataURL("image/png");
    state.statusNote = "已完成電子簽收，可點擊下方按鈕下載簽收單圖檔留存。";
    refresh();
  }

  function handleFilesSelected(fileList) {
    if (!fileList || fileList.length === 0) return;
    var selectedFiles = Array.prototype.slice.call(fileList);
    var stamp = formatNowTaipei();
    if (els.cameraInput) els.cameraInput.value = "";
    if (els.albumInput) els.albumInput.value = "";
    state.pendingPhotoBatches += 1;
    state.processingPhotos = true;
    state.photoMessage = "正在處理照片，請稍候…";
    refresh();
    state.photoQueue = state.photoQueue.then(function () {
      var failed = 0;
      var chain = Promise.resolve();
      selectedFiles.forEach(function (file) {
        chain = chain.then(function () {
          return preparePhoto(file)
            .then(function (dataUrl) {
              state.photos.push({
                id: String(Date.now()) + "-" + String(Math.random()).slice(2),
                dataUrl: dataUrl,
                capturedAt: stamp,
                label: "出貨貨物照片 " + String(state.photos.length + 1),
              });
              refresh();
            })
            .catch(function () {
              failed += 1;
            });
        });
      });
      return chain.then(function () {
        state.photoMessage =
          failed > 0 ? "有 " + String(failed) + " 張照片無法讀取，未加入。請重新拍照或選擇 JPEG 照片。" : "";
        state.pendingPhotoBatches -= 1;
        state.processingPhotos = state.pendingPhotoBatches > 0;
        refresh();
      });
    });
  }

  function handleRemovePhoto(id) {
    state.photos = state.photos.filter(function (p) {
      return p.id !== id;
    });
    if (state.photos.length === 0 && SHIPMENT.requirePhoto) {
      state.signedAt = null;
      state.signatureDataUrl = null;
      state.statusNote = "照片已清空，需重新拍照後才能簽收。";
    }
    refresh();
  }

  function wrapText(ctx, text, width) {
    var result = [];
    String(text || "")
      .split("\n")
      .forEach(function (paragraph) {
        var line = "";
        Array.from(paragraph).forEach(function (ch) {
          if (line && ctx.measureText(line + ch).width > width) {
            result.push(line);
            line = ch;
          } else {
            line += ch;
          }
          if (ch === "；" || ch === ";") {
            result.push(line);
            line = "";
          }
        });
        if (line || result.length === 0) result.push(line);
      });
    return result;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error("無法建立簽收單圖檔"));
        }, "image/png");
      } else {
        try {
          resolve(photoDataUrlToBlob(canvas.toDataURL("image/png")));
        } catch (e) {
          reject(e);
        }
      }
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function handleDownloadReceipt() {
    if (!guardsBeforeSignOrDownload(true)) return Promise.resolve();
    if (!state.signedAt) {
      state.signedAt = formatNowTaipei();
      state.signatureDataUrl = els.customerCanvas.toDataURL("image/png");
    }
    if (state.exporting) return Promise.resolve();
    state.exporting = true;
    var loadedPhotos = [];
    var skippedPhotos = [];
    var drawnPhotoCount = 0;
    var drawFailedPhotos = 0;
    var repair = repairComputed();

    return Promise.allSettled(
      state.photos.map(function (meta) {
        return decodeStoredPhoto(meta.dataUrl).then(function (img) {
          return { img: img, meta: meta };
        });
      })
    )
      .then(function (photoSettlements) {
        photoSettlements.forEach(function (result, index) {
          if (result.status === "fulfilled") loadedPhotos.push(result.value);
          else skippedPhotos.push(String(index + 1));
        });
        if (SHIPMENT.requirePhoto && loadedPhotos.length === 0) {
          state.signedAt = null;
          state.signatureDataUrl = null;
          state.receiptDownloaded = false;
          var message = "貨物照片無法載入，未匯出簽收單。請重新加入照片後再簽收。";
          state.photoMessage = message;
          state.statusNote = message;
          refresh();
          return null;
        }

        var photoRows = loadedPhotos.length > 0 ? Math.ceil(loadedPhotos.length / 2) : 0;
        var photoSectionHeight = photoRows > 0 ? 80 + photoRows * 420 : 0;
        var headerNotes = SHIPMENT.headerNotes || [];
        var staffChars = Array.from("維修人員：" + (state.repair.staff.trim() || "未填寫"));
        var repairExportLines = [];
        if (REQUIRE_REPAIR_RECORD) {
          repairExportLines.push(
            "維修日期：" + state.repair.date,
            "維修時間：" + state.repair.start + " ～ " + repair.endText,
            "工時：" + String(repair.hours).trim() + " 小時　　人數：" + String(state.repair.people).trim() + " 人"
          );
          for (var i = 0; i < staffChars.length; i += 45) {
            repairExportLines.push(staffChars.slice(i, i + 45).join(""));
          }
        }
        var repairBoxHeight = 62 + repairExportLines.length * 34;

        var out = document.createElement("canvas");
        var W = 1240;
        var measureCtx = out.getContext("2d");
        if (!measureCtx) throw new Error("無法建立簽收單圖檔");
        measureCtx.font = "22px sans-serif";
        function maxTextWidth(values) {
          return Math.max.apply(
            null,
            [0].concat(
              values.map(function (value) {
                return measureCtx.measureText(value).width;
              })
            )
          );
        }

        var qtyX = 760;
        var priceX = 870;
        var priceValueX = 875;
        var amtX = 965;
        var amtValueX = 970;
        var noteX = 1060;
        var noteRight = W - 80;
        var hasLongNote = SHIPMENT.lines.some(function (item) {
          return measureCtx.measureText(item.note || "").width > noteRight - noteX || String(item.note || "").indexOf("\n") >= 0;
        });
        if (hasLongNote) {
          var nameWidth = maxTextWidth(
            SHIPMENT.lines.map(function (item) {
              return item.name;
            })
          );
          var qtyWidth = maxTextWidth(
            ["數量"].concat(
              SHIPMENT.lines.map(function (item) {
                return item.qty + " " + item.unit;
              })
            )
          );
          var priceWidth = maxTextWidth(
            ["單價"].concat(
              SHIPMENT.lines.map(function (item) {
                return String(item.price);
              })
            )
          );
          var amtWidth = maxTextWidth(
            ["金額"].concat(
              SHIPMENT.lines.map(function (item) {
                return String(item.amt);
              })
            )
          );
          qtyX = Math.min(760, Math.max(700, Math.ceil(300 + nameWidth + 20)));
          priceX = Math.min(870, Math.ceil(qtyX + qtyWidth + 24));
          priceValueX = priceX;
          amtX = Math.min(965, Math.ceil(priceX + priceWidth + 24));
          amtValueX = amtX;
          noteX = Math.min(1060, Math.max(940, Math.ceil(amtX + amtWidth + 24)));
        }

        var noteWidth = noteRight - noteX;
        var exportNoteLayouts = SHIPMENT.lines.map(function (item) {
          measureCtx.font = "22px sans-serif";
          var note = item.note || "";
          var fits = measureCtx.measureText(note).width <= noteWidth && note.indexOf("\n") < 0;
          var fontSize = fits ? 22 : 20;
          measureCtx.font = fontSize + "px sans-serif";
          var lines = fits ? [note] : wrapText(measureCtx, note, noteWidth);
          if (!fits && lines.length > 1) {
            var count = lines.length;
            for (var width = noteWidth - 4; width >= fontSize * 2; width -= 4) {
              var candidate = wrapText(measureCtx, note, width);
              if (candidate.length !== count) break;
              lines = candidate;
            }
          }
          var rowH = lines.length <= 1 ? 58 : Math.max(58, lines.length * (fontSize + 6) + 20);
          return { lines: lines, fontSize: fontSize, rowH: rowH };
        });
        var extraTableHeight = exportNoteLayouts.reduce(function (sum, row) {
          return sum + row.rowH - 58;
        }, 0);

        var H =
          1520 +
          photoSectionHeight +
          (REQUIRE_REPAIR_RECORD ? repairBoxHeight + 35 : 0) +
          extraTableHeight +
          (skippedPhotos.length > 0 ? 45 : 0) +
          40 +
          headerNotes.length * 32 +
          Math.max(0, SHIPMENT.lines.length - 1) * 58;
        out.width = W;
        out.height = H;
        var ctx = out.getContext("2d");
        if (!ctx) throw new Error("無法建立簽收單圖檔");

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#111827";
        ctx.font = "bold 40px sans-serif";
        ctx.fillText(SHIPMENT.company, 70, 95);
        ctx.font = "bold 36px sans-serif";
        ctx.fillText("出  貨  單（電子簽收）", 430, 95);
        ctx.font = "22px sans-serif";
        ctx.fillText("TEL: " + SHIPMENT.companyTel, 880, 68);
        ctx.fillText("FAX: " + SHIPMENT.companyFax, 880, 100);
        ctx.fillText(SHIPMENT.companyAddr, 820, 132);

        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(70, 155);
        ctx.lineTo(W - 70, 155);
        ctx.stroke();

        ctx.font = "24px sans-serif";
        ctx.fillText("客戶：(" + SHIPMENT.custCode + ") " + SHIPMENT.custName, 70, 205);
        ctx.fillText("出貨單號：" + SHIPMENT.slipNo, 820, 205);
        ctx.fillText("統一編號：" + SHIPMENT.taxNo + "　電話：" + SHIPMENT.tel, 70, 245);
        ctx.fillText("出貨日期：" + SHIPMENT.dateRoc + " (" + SHIPMENT.dateIso + ")", 820, 245);
        ctx.fillText("地址：" + SHIPMENT.addr, 70, 285);
        ctx.fillText(
          "聯絡人／業務：" + SHIPMENT.salesman + "　經辦人：" + SHIPMENT.handler + "　製單人：" + SHIPMENT.creator,
          70,
          325
        );

        var tableTop = 365;
        ctx.fillStyle = "#F3F4F6";
        ctx.fillRect(70, tableTop, W - 140, 48);
        ctx.strokeStyle = "#374151";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(70, tableTop, W - 140, 48);
        ctx.fillStyle = "#111827";
        ctx.font = "bold 22px sans-serif";
        ctx.fillText("項次", 88, tableTop + 32);
        ctx.fillText("品號", 165, tableTop + 32);
        ctx.fillText("產品名稱", 300, tableTop + 32);
        ctx.fillText("數量", qtyX, tableTop + 32);
        ctx.fillText("單價", priceX, tableTop + 32);
        ctx.fillText("金額", amtX, tableTop + 32);
        ctx.fillText("備註", noteX, tableTop + 32);

        var y = tableTop + 48;
        SHIPMENT.lines.forEach(function (item, index) {
          var noteLayout = exportNoteLayouts[index];
          var rowH = noteLayout.rowH;
          var textY = y + rowH / 2 + 8;
          ctx.strokeRect(70, y, W - 140, rowH);
          ctx.font = "22px sans-serif";
          ctx.fillText(String(item.seq), 96, textY);
          ctx.fillText(item.code, 165, textY);
          ctx.fillText(item.name, 300, textY);
          ctx.fillText(item.qty + " " + item.unit, qtyX, textY);
          ctx.fillText(String(item.price), priceValueX, textY);
          ctx.fillText(String(item.amt), amtValueX, textY);
          ctx.font = noteLayout.fontSize + "px sans-serif";
          var noteLineH = noteLayout.fontSize + 6;
          var firstNoteY =
            noteLayout.lines.length === 1
              ? textY
              : y + rowH / 2 - ((noteLayout.lines.length - 1) * noteLineH) / 2 + noteLayout.fontSize / 3;
          noteLayout.lines.forEach(function (noteLine, lineIndex) {
            ctx.fillText(noteLine, noteX, firstNoteY + lineIndex * noteLineH);
          });
          ctx.font = "22px sans-serif";
          y += rowH;
        });

        y += 45;
        ctx.font = "bold 24px sans-serif";
        ctx.fillText(
          "未稅合計：NT$ " +
            money(SHIPMENT.untaxedAmt) +
            "　　稅額：NT$ " +
            money(SHIPMENT.tax) +
            "　　總計：NT$ " +
            money((SHIPMENT.untaxedAmt || 0) + (SHIPMENT.tax || 0)),
          70,
          y
        );

        y += 50;
        ctx.font = "20px sans-serif";
        ctx.fillStyle = "#374151";
        ctx.fillText(SHIPMENT.terms[0], 70, y);
        ctx.fillText("2. 本交易為附條件買賣，在貨款未支付或未兌現前標的物之所有權仍屬賣方所有，", 70, y + 34);
        ctx.fillText("   買受人無異議同意，本公司無須經法律程序可隨時取回標的物或代物清償。", 70, y + 66);

        if (REQUIRE_REPAIR_RECORD) {
          var repairTop = y + 100;
          ctx.strokeStyle = "#9CA3AF";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(70, repairTop, W - 140, repairBoxHeight);
          ctx.fillStyle = "#111827";
          ctx.font = "bold 24px sans-serif";
          ctx.fillText("維修紀錄", 90, repairTop + 36);
          ctx.font = "22px sans-serif";
          repairExportLines.forEach(function (line, index) {
            ctx.fillText(line, 90, repairTop + 72 + index * 34, W - 180);
          });
          y = repairTop + repairBoxHeight - 65;
        }

        y += 125;
        var signatureEntries = [
          {
            title: "本公司經辦人確認",
            name: state.companySignerName.trim(),
            time: state.companySignedAt,
            canvas: els.companyCanvas,
          },
          {
            title: "客戶簽收",
            name: state.signerName.trim() || "未填寫",
            time: state.customerSignedAt,
            canvas: els.customerCanvas,
          },
        ];
        signatureEntries.forEach(function (entry, index) {
          var left = 70 + index * 565;
          var width = 535;
          ctx.fillStyle = "#111827";
          ctx.font = "bold 24px sans-serif";
          ctx.fillText(entry.title, left, y, width);
          ctx.font = "21px sans-serif";
          ctx.fillText("姓名：" + entry.name, left, y + 34, width);
          ctx.fillText("簽名時間：" + (entry.time || "") + " (UTC+8)", left, y + 64, width);
          ctx.strokeStyle = "#9CA3AF";
          ctx.lineWidth = 2;
          ctx.strokeRect(left, y + 80, width, 260);
          var scale = Math.min((width - 20) / entry.canvas.width, 240 / entry.canvas.height);
          var drawWidth = entry.canvas.width * scale;
          var drawHeight = entry.canvas.height * scale;
          ctx.drawImage(
            entry.canvas,
            left + (width - drawWidth) / 2,
            y + 80 + (260 - drawHeight) / 2,
            drawWidth,
            drawHeight
          );
        });

        y += 395;
        ctx.fillStyle = "#111827";
        ctx.font = "22px sans-serif";
        ctx.fillText("經辦人：" + SHIPMENT.handler, 70, y);
        ctx.fillText("製單人：" + SHIPMENT.creator, 480, y);
        ctx.fillText("附貨物照片：" + loadedPhotos.length + " 張", 860, y);

        if (skippedPhotos.length > 0) {
          y += 45;
          ctx.font = "20px sans-serif";
          ctx.fillStyle = "#374151";
          ctx.fillText("第 " + skippedPhotos.join("、") + " 張照片無法載入，匯出時已略過。", 70, y, W - 140);
        }

        if (loadedPhotos.length > 0) {
          y += 65;
          ctx.strokeStyle = "#D1D5DB";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(70, y - 28);
          ctx.lineTo(W - 70, y - 28);
          ctx.stroke();
          ctx.fillStyle = "#111827";
          ctx.font = "bold 26px sans-serif";
          ctx.fillText("出貨貨物現場照片（共 " + loadedPhotos.length + " 張）", 70, y);
          y += 28;
          var cardW = 530;
          var cardH = 380;
          var gapX = 40;
          var gapY = 36;
          loadedPhotos.forEach(function (entry, index) {
            var col = index % 2;
            var row = Math.floor(index / 2);
            var cx = 70 + col * (cardW + gapX);
            var cy = y + row * (cardH + gapY);
            ctx.strokeStyle = "#D1D5DB";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(cx, cy, cardW, cardH);
            var imgBoxW = cardW - 20;
            var imgBoxH = 300;
            if (entry.img.naturalWidth > 0 && entry.img.naturalHeight > 0) {
              var scale = Math.min(imgBoxW / entry.img.naturalWidth, imgBoxH / entry.img.naturalHeight);
              var drawW = entry.img.naturalWidth * scale;
              var drawH = entry.img.naturalHeight * scale;
              var drawX = cx + 10 + (imgBoxW - drawW) / 2;
              var drawY = cy + 10 + (imgBoxH - drawH) / 2;
              try {
                ctx.drawImage(entry.img.element, drawX, drawY, drawW, drawH);
                drawnPhotoCount += 1;
              } catch (e) {
                drawFailedPhotos += 1;
                ctx.font = "20px sans-serif";
                ctx.fillStyle = "#374151";
                ctx.fillText("此照片無法繪製，已略過。", cx + 12, cy + 150);
              }
            }
            ctx.fillStyle = "#111827";
            ctx.font = "bold 19px sans-serif";
            ctx.fillText(entry.meta.label || "貨物照片 " + (index + 1), cx + 12, cy + 338);
            ctx.fillStyle = "#6B7280";
            ctx.font = "16px sans-serif";
            ctx.fillText("拍攝／加入時間：" + entry.meta.capturedAt, cx + 12, cy + 365);
          });
          y += photoRows * (cardH + gapY);
        }

        if (headerNotes.length) {
          y += 45;
          ctx.font = "22px sans-serif";
          ctx.fillStyle = "#111827";
          headerNotes.forEach(function (note, index) {
            ctx.fillText("出貨備註：" + note, 70, y + index * 32);
          });
        }

        if (drawFailedPhotos > 0 && drawnPhotoCount === 0 && SHIPMENT.requirePhoto) {
          state.signedAt = null;
          state.signatureDataUrl = null;
          state.receiptDownloaded = false;
          var failMsg = "貨物照片無法繪製，未匯出簽收單。請重新加入照片後再簽收。";
          state.photoMessage = failMsg;
          state.statusNote = failMsg;
          refresh();
          return null;
        }

        var filename = "電子簽收出貨單_" + SHIPMENT.slipNo + "_" + SHIPMENT.custName + ".png";
        return canvasToBlob(out).then(function (blob) {
          state.lastPngBlob = blob;
          state.lastPngName = filename;
          downloadBlob(blob, filename);
          state.receiptDownloaded = true;
          if (skippedPhotos.length + drawFailedPhotos > 0) {
            var partial =
              "已匯出電子簽收單（PNG），含 " +
              String(drawnPhotoCount) +
              " 張貨物照片；另有 " +
              String(skippedPhotos.length + drawFailedPhotos) +
              " 張照片無法載入或繪製，已略過。";
            state.photoMessage = partial;
            state.statusNote = partial;
          } else {
            state.photoMessage = "";
            state.statusNote =
              loadedPhotos.length > 0
                ? "已匯出含 " + String(loadedPhotos.length) + " 張貨物照片的完整電子簽收單（PNG）。"
                : "已匯出完整電子簽收單圖檔（PNG）。";
          }
          refresh();
          window.__ESIGN_LAST_PNG__ = { blob: blob, name: filename, width: out.width, height: out.height };
          return blob;
        });
      })
      .catch(function () {
        state.statusNote = "匯出簽收單失敗，請再試一次；如仍無法下載，請減少照片數量。";
        refresh();
      })
      .then(function () {
        state.exporting = false;
        loadedPhotos.forEach(function (entry) {
          if (entry.img.element instanceof HTMLCanvasElement) {
            entry.img.element.width = 0;
            entry.img.element.height = 0;
          }
        });
      });
  }

  function handleShare() {
    if (!state.lastPngBlob) {
      state.statusNote = "請先下載簽收單 PNG，再分享。";
      refresh();
      return;
    }
    var file = new File([state.lastPngBlob], state.lastPngName || "簽收單.png", { type: "image/png" });
    var payload = {
      files: [file],
      title: "出貨單電子簽收 " + SHIPMENT.slipNo,
      text: SHIPMENT.company + " 出貨單 " + SHIPMENT.slipNo + " 電子簽收單",
    };
    if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share(payload).catch(function () {
        state.statusNote = "分享已取消或失敗，可改用下載的 PNG 以 LINE 傳送。";
        refresh();
      });
      return;
    }
    if (navigator.share) {
      navigator
        .share({
          title: payload.title,
          text: payload.text + "。此瀏覽器無法直接分享圖檔，請先下載 PNG 後再以 LINE 傳送。",
        })
        .catch(function () {});
      return;
    }
    state.statusNote = "此瀏覽器不支援分享，請下載 PNG 後以 LINE 或其他通訊軟體傳送。";
    refresh();
  }

  function bindRepair() {
    if (!REQUIRE_REPAIR_RECORD) return;
    function update(key, value) {
      if (state.signedAt) return;
      state.repair[key] = value;
      if (key === "start" || key === "end") state.manualRepairHours = null;
      refresh();
    }
    els.repairDate.addEventListener("change", function (e) {
      update("date", e.target.value);
    });
    els.repairStart.addEventListener("change", function (e) {
      update("start", e.target.value);
    });
    els.repairEnd.addEventListener("change", function (e) {
      update("end", e.target.value);
    });
    els.repairPeople.addEventListener("input", function (e) {
      update("people", e.target.value);
    });
    els.repairStaff.addEventListener("input", function (e) {
      update("staff", e.target.value);
    });
    els.repairHours.addEventListener("input", function (e) {
      if (state.signedAt) return;
      state.manualRepairHours = e.target.value;
      refresh();
    });
  }

  function bindUi() {
    $("btn-camera").addEventListener("click", function () {
      els.cameraInput.click();
    });
    $("btn-album").addEventListener("click", function () {
      els.albumInput.click();
    });
    els.cameraInput.addEventListener("change", function () {
      handleFilesSelected(els.cameraInput.files);
    });
    els.albumInput.addEventListener("change", function () {
      handleFilesSelected(els.albumInput.files);
    });
    els.companyName.addEventListener("input", function (e) {
      if (!state.signedAt) {
        state.companySignerName = e.target.value;
        refresh();
      }
    });
    els.customerName.addEventListener("input", function (e) {
      if (!state.signedAt) {
        state.signerName = e.target.value;
        refresh();
      }
    });
    els.btnConfirm.addEventListener("click", handleConfirmSign);
    els.btnDownload.addEventListener("click", function () {
      handleDownloadReceipt();
    });
    els.btnShare.addEventListener("click", handleShare);
    els.btnClear.addEventListener("click", handleClear);
    bindPad(els.companyCanvas);
    bindPad(els.customerCanvas);
    bindRepair();
    window.addEventListener("resize", function () {
      if (!state.companySignedAt && !state.hasStroke) initCanvas();
    });
  }

  function boot() {
    document.title = "出貨單電子簽收｜" + SHIPMENT.slipNo;
    renderShell();
    cacheEls();
    renderLines();
    bindUi();
    initCanvas();
    refresh();
    window.__ESIGN_READY__ = true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
