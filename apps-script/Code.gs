/**
 * SEEPL – Factory Acceptance Test (FAT) Certificate Generator
 * Google Apps Script Backend (Work Orders + Database Tabs + Google Drive PDF Storage)
 *
 * SETUP:
 * 1. Open your SEEPL Google Spreadsheet:
 *    https://docs.google.com/spreadsheets/d/1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU/edit?gid=2090056602
 * 2. Extensions -> Apps Script -> Paste this entire file into Code.gs and Save.
 * 3. (Optional) In Project Settings -> Script Properties, add:
 *      - APPS_SCRIPT_SECRET : <same secret you set in Vercel env var APPS_SCRIPT_SECRET>
 *      - DRIVE_FOLDER_ID    : <optional Google Drive Folder ID; auto-creates "SEEPL FAT Certificates" if omitted>
 *      - WORK_ORDER_GID     : 2090056602
 *    Or simply edit the fallback constants below directly.
 * 4. Click Deploy -> New deployment -> Type: Web app
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Authorize Google Sheets & Google Drive permissions when prompted.
 * 6. Copy the Web App URL (ending in /exec) into Vercel as APPS_SCRIPT_URL.
 */

var DEFAULT_SPREADSHEET_ID = "1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU";
var DEFAULT_WORK_ORDER_GID = 2090056602;
var DEFAULT_DRIVE_FOLDER_NAME = "SEEPL FAT Certificates";
var FALLBACK_SHARED_SECRET = "CHANGE_ME_SEEPL_APPS_SCRIPT_SECRET";

var TABS = {
  SETTINGS: "FAT_Settings",
  ASSETS: "FAT_Assets",
  ASSET_CHUNKS: "FAT_Asset_Chunks",
  CERTIFICATES: "FAT_Certificates",
  REVISIONS: "FAT_Revisions",
};

var HEADERS = {
  FAT_Settings: [
    "id",
    "company_name",
    "manufacturer_name",
    "doc_no",
    "quality_assurance_plan",
    "footer_line1",
    "footer_line2",
    "footer_email",
    "default_tested_by",
    "default_witnessed_by",
    "default_tested_signature_id",
    "default_witnessed_signature_id",
    "default_company_seal_id",
    "updated_by",
    "updated_at",
  ],
  FAT_Assets: [
    "id",
    "kind",
    "label",
    "person_name",
    "mime_type",
    "file_name",
    "byte_size",
    "is_default",
    "uploaded_by",
    "created_at",
  ],
  FAT_Asset_Chunks: ["asset_id", "chunk_index", "chunk_data"],
  FAT_Certificates: [
    "id",
    "status",
    "current_revision",
    "doc_no",
    "rep_no",
    "rep_date",
    "work_order_no",
    "panel_description",
    "quantity",
    "client",
    "project",
    "certificate_date",
    "payload_json",
    "tested_signature_id",
    "witnessed_signature_id",
    "company_seal_id",
    "created_by",
    "updated_by",
    "finalized_at",
    "created_at",
    "updated_at",
    "drive_file_id",
    "drive_pdf_url",
  ],
  FAT_Revisions: [
    "id",
    "certificate_id",
    "revision_number",
    "status",
    "rep_no",
    "work_order_no",
    "change_note",
    "payload_json",
    "revised_by",
    "created_at",
    "drive_file_id",
    "drive_pdf_url",
  ],
};

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty("APPS_SCRIPT_SECRET") || FALLBACK_SHARED_SECRET;
  var ssId = props.getProperty("SPREADSHEET_ID") || "";
  var woGid = Number(props.getProperty("WORK_ORDER_GID") || DEFAULT_WORK_ORDER_GID);
  var driveFolderId = props.getProperty("DRIVE_FOLDER_ID") || "";
  return {
    secret: secret,
    ssId: ssId,
    woGid: woGid,
    driveFolderId: driveFolderId,
  };
}

function getSpreadsheet_() {
  var cfg = getConfig_();
  if (cfg.ssId) {
    return SpreadsheetApp.openById(cfg.ssId);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  return SpreadsheetApp.openById(DEFAULT_SPREADSHEET_ID);
}

function getOrCreateTab_(ss, tabName) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    var headers = HEADERS[tabName];
    if (headers && headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  } else if (sheet.getLastRow() === 0 && HEADERS[tabName]) {
    var h = HEADERS[tabName];
    sheet.getRange(1, 1, 1, h.length).setValues([h]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readDataRows_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
  return values;
}

function getTargetDriveFolder_() {
  var cfg = getConfig_();
  if (cfg.driveFolderId) {
    return DriveApp.getFolderById(cfg.driveFolderId);
  }
  var folders = DriveApp.getFoldersByName(DEFAULT_DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DEFAULT_DRIVE_FOLDER_NAME);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet() {
  return jsonOut_({
    ok: true,
    service: "SEEPL FAT Certificate Apps Script Backend",
    timestamp: new Date().toISOString(),
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var cfg = getConfig_();

    if (!cfg.secret || cfg.secret === FALLBACK_SHARED_SECRET) {
      if (body.secret !== cfg.secret) {
        return jsonOut_({ ok: false, error: "Unauthorized: invalid APPS_SCRIPT_SECRET." });
      }
    } else if (body.secret !== cfg.secret) {
      return jsonOut_({ ok: false, error: "Unauthorized: invalid APPS_SCRIPT_SECRET." });
    }

    var action = body.action;
    var ss = getSpreadsheet_();

    // Read-only actions don't need write lock
    if (action === "ping") {
      var woSheet = findWorkOrderSheet_(ss, cfg.woGid);
      var folder = getTargetDriveFolder_();
      return jsonOut_({
        ok: true,
        data: {
          spreadsheetId: ss.getId(),
          spreadsheetName: ss.getName(),
          workOrderSheetTitle: woSheet ? woSheet.getName() : null,
          driveFolderId: folder.getId(),
          driveFolderName: folder.getName(),
        },
      });
    }

    if (action === "getWorkOrders") {
      var sheet = findWorkOrderSheet_(ss, cfg.woGid);
      if (!sheet) {
        return jsonOut_({ ok: false, error: "Work Order worksheet not found." });
      }
      var range = sheet.getDataRange();
      var values = range.getDisplayValues();
      return jsonOut_({
        ok: true,
        data: {
          spreadsheetId: ss.getId(),
          worksheetTitle: sheet.getName(),
          worksheetGid: String(sheet.getSheetId()),
          values: values,
        },
      });
    }

    if (action === "readTab") {
      var tab = getOrCreateTab_(ss, body.tab);
      return jsonOut_({ ok: true, data: { rows: readDataRows_(tab) } });
    }

    // Mutating actions use ScriptLock for concurrency safety
    lock.waitLock(25000);

    if (action === "appendRows") {
      var appendSheet = getOrCreateTab_(ss, body.tab);
      var rowsToAdd = body.rows || [];
      if (rowsToAdd.length > 0) {
        var startRow = appendSheet.getLastRow() + 1;
        appendSheet
          .getRange(startRow, 1, rowsToAdd.length, rowsToAdd[0].length)
          .setNumberFormat("@")
          .setValues(rowsToAdd);
      }
      return jsonOut_({ ok: true, data: { appended: rowsToAdd.length } });
    }

    if (action === "updateRowById") {
      var updSheet = getOrCreateTab_(ss, body.tab);
      var idCol = Number(body.idCol || 0);
      var matchId = String(body.matchId || "");
      var existingRows = readDataRows_(updSheet);
      var foundIdx = -1;
      for (var i = 0; i < existingRows.length; i++) {
        if (String(existingRows[i][idCol]) === matchId) {
          foundIdx = i;
          break;
        }
      }
      var newRow = body.row;
      if (foundIdx >= 0) {
        updSheet
          .getRange(foundIdx + 2, 1, 1, newRow.length)
          .setNumberFormat("@")
          .setValues([newRow]);
      } else if (body.insertIfMissing) {
        var insRow = updSheet.getLastRow() + 1;
        updSheet
          .getRange(insRow, 1, 1, newRow.length)
          .setNumberFormat("@")
          .setValues([newRow]);
      }
      return jsonOut_({ ok: true, data: { updated: foundIdx >= 0 } });
    }

    if (action === "updateRevisionRow") {
      var revSheet = getOrCreateTab_(ss, TABS.REVISIONS);
      var revRows = readDataRows_(revSheet);
      var certId = String(body.certificateId || "");
      var revNum = Number(body.revisionNumber || 0);
      for (var r = 0; r < revRows.length; r++) {
        if (
          String(revRows[r][1]) === certId &&
          Number(revRows[r][2]) === revNum
        ) {
          var rowVals = body.row;
          revSheet
            .getRange(r + 2, 1, 1, rowVals.length)
            .setNumberFormat("@")
            .setValues([rowVals]);
          return jsonOut_({ ok: true, data: { updated: true } });
        }
      }
      return jsonOut_({ ok: true, data: { updated: false } });
    }

    if (action === "clearDefaultAssetKind") {
      var assetSheet = getOrCreateTab_(ss, TABS.ASSETS);
      var aRows = readDataRows_(assetSheet);
      var targetKind = String(body.kind || "");
      var targetId = body.targetId ? String(body.targetId) : "";
      for (var a = 0; a < aRows.length; a++) {
        if (String(aRows[a][1]) === targetKind) {
          var nextVal = targetId && String(aRows[a][0]) === targetId ? "TRUE" : "FALSE";
          assetSheet.getRange(a + 2, 8).setValue(nextVal);
        }
      }
      return jsonOut_({ ok: true, data: { ok: true } });
    }

    if (action === "deleteRowsByCol") {
      var delSheet = getOrCreateTab_(ss, body.tab);
      var colIdx = Number(body.colIdx || 0);
      var val = String(body.value || "");
      var dRows = readDataRows_(delSheet);
      for (var d = dRows.length - 1; d >= 0; d--) {
        if (String(dRows[d][colIdx]) === val) {
          delSheet.deleteRow(d + 2);
        }
      }
      return jsonOut_({ ok: true, data: { ok: true } });
    }

    if (action === "uploadPdfToDrive") {
      var folderOut = getTargetDriveFolder_();
      var pdfBytes = Utilities.base64Decode(String(body.pdfBase64 || ""));
      var pdfBlob = Utilities.newBlob(
        pdfBytes,
        "application/pdf",
        String(body.fileName || "SEEPL_FAT_Certificate.pdf")
      );
      var file = folderOut.createFile(pdfBlob);
      var fileId = file.getId();
      var webViewLink = file.getUrl();

      // Update Drive link on FAT_Certificates and FAT_Revisions if provided
      if (body.certificateId) {
        var certSheet = getOrCreateTab_(ss, TABS.CERTIFICATES);
        var cRows = readDataRows_(certSheet);
        for (var ci = 0; ci < cRows.length; ci++) {
          if (String(cRows[ci][0]) === String(body.certificateId)) {
            certSheet
              .getRange(ci + 2, 22, 1, 2)
              .setNumberFormat("@")
              .setValues([[fileId, webViewLink]]);
            break;
          }
        }
        if (body.revisionNumber) {
          var rSheet = getOrCreateTab_(ss, TABS.REVISIONS);
          var rRows = readDataRows_(rSheet);
          for (var ri = 0; ri < rRows.length; ri++) {
            if (
              String(rRows[ri][1]) === String(body.certificateId) &&
              Number(rRows[ri][2]) === Number(body.revisionNumber)
            ) {
              rSheet
                .getRange(ri + 2, 11, 1, 2)
                .setNumberFormat("@")
                .setValues([[fileId, webViewLink]]);
              break;
            }
          }
        }
      }

      return jsonOut_({
        ok: true,
        data: {
          fileId: fileId,
          webViewLink: webViewLink,
          fileName: file.getName(),
          folderId: folderOut.getId(),
          folderName: folderOut.getName(),
        },
      });
    }

    if (action === "deleteDriveFiles") {
      var ids = body.fileIds || [];
      var trashed = 0;
      var errors = [];
      for (var df = 0; df < ids.length; df++) {
        var fId = String(ids[df] || "").trim();
        if (!fId) continue;
        try {
          var targetFile = DriveApp.getFileById(fId);
          targetFile.setTrashed(true);
          trashed++;
        } catch (driveErr) {
          errors.push(
            fId + ": " + (driveErr && driveErr.message ? driveErr.message : String(driveErr))
          );
        }
      }
      return jsonOut_({ ok: true, data: { trashed: trashed, errors: errors } });
    }

    if (action === "saveCertificateBundle") {
      var certSheetB = getOrCreateTab_(ss, TABS.CERTIFICATES);
      var revSheetB = getOrCreateTab_(ss, TABS.REVISIONS);
      var certRowB = body.certificateRow;
      var revRowB = body.revisionRow;
      var certIdB = String(body.certificateId || "");
      var revNumB = Number(body.revisionNumber || 1);
      var revAction = String(body.revisionAction || "append");

      var cRowsB = readDataRows_(certSheetB);
      var cFound = -1;
      for (var ciB = 0; ciB < cRowsB.length; ciB++) {
        if (String(cRowsB[ciB][0]) === certIdB) {
          cFound = ciB;
          break;
        }
      }
      if (cFound >= 0) {
        certSheetB
          .getRange(cFound + 2, 1, 1, certRowB.length)
          .setNumberFormat("@")
          .setValues([certRowB]);
      } else {
        var cIns = certSheetB.getLastRow() + 1;
        certSheetB
          .getRange(cIns, 1, 1, certRowB.length)
          .setNumberFormat("@")
          .setValues([certRowB]);
      }

      if (revAction === "update") {
        var rRowsB = readDataRows_(revSheetB);
        var rFound = -1;
        for (var riB = 0; riB < rRowsB.length; riB++) {
          if (
            String(rRowsB[riB][1]) === certIdB &&
            Number(rRowsB[riB][2]) === revNumB
          ) {
            rFound = riB;
            break;
          }
        }
        if (rFound >= 0) {
          revSheetB
            .getRange(rFound + 2, 1, 1, revRowB.length)
            .setNumberFormat("@")
            .setValues([revRowB]);
        } else {
          var rInsU = revSheetB.getLastRow() + 1;
          revSheetB
            .getRange(rInsU, 1, 1, revRowB.length)
            .setNumberFormat("@")
            .setValues([revRowB]);
        }
      } else {
        var rInsA = revSheetB.getLastRow() + 1;
        revSheetB
          .getRange(rInsA, 1, 1, revRowB.length)
          .setNumberFormat("@")
          .setValues([revRowB]);
      }

      return jsonOut_({ ok: true, data: { saved: true } });
    }

    return jsonOut_({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

function findWorkOrderSheet_(ss, targetGid) {
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === targetGid) {
      return sheets[i];
    }
  }
  return sheets.length > 0 ? sheets[0] : null;
}
