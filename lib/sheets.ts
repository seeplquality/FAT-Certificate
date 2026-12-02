import {
  callAppsScript,
  getAppsScriptConfig,
  isAppsScriptConfigured,
} from "./apps-script";
import { OFFLINE_WORK_ORDER_CSV } from "./sheets-snapshot";
import { SheetsSyncResult, WorkOrderGroup, WorkOrderRow } from "./types";

const DEFAULT_SPREADSHEET_ID = "1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU";
const DEFAULT_SHEET_GID = "2090056602";

let cachedSync: { data: SheetsSyncResult; expiresAt: number } | null = null;
const CACHE_TTL_MS = 60_000;

export function getSheetsConfigSummary() {
  const cfg = getAppsScriptConfig();
  return {
    spreadsheetId: DEFAULT_SPREADSHEET_ID,
    gid: DEFAULT_SHEET_GID,
    appsScriptUrl: cfg.url ? `${cfg.url.slice(0, 48)}...` : null,
    configured: cfg.configured,
    offlineSnapshotAllowed: process.env.ALLOW_OFFLINE_SHEET_SNAPSHOT !== "false",
  };
}

function cleanSheetText(val: string | undefined | null): string {
  if (!val) return "";
  return val
    .replace(/^\*+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPanelName(val: string | undefined | null): string {
  if (!val) return "";
  return val
    .replace(/^\*+\s*/, "")
    .replace(/^\d+\.\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatQuantity(val: string | undefined | null): string {
  const trimmed = cleanSheetText(val);
  if (!trimmed) return "";
  if (/^\d+$/.test(trimmed)) {
    const num = parseInt(trimmed, 10);
    return num < 10 ? `0${num}` : String(num);
  }
  return trimmed;
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(current);
      current = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

interface ColumnMapping {
  dateIdx: number;
  woIdx: number;
  panelIdx: number;
  clientIdx: number;
  projectIdx: number;
  quantityIdx: number;
  detectedHeaders: SheetsSyncResult["detectedHeaders"];
}

function normalizeHeader(h: string): string {
  return h.trim().toUpperCase().replace(/\s+/g, " ");
}

export function mapHeaderColumns(headerRow: string[]): ColumnMapping {
  const headers = headerRow.map(normalizeHeader);

  const findCol = (matchers: RegExp[]): number =>
    headers.findIndex((h) => matchers.some((rx) => rx.test(h)));

  const dateIdx = findCol([/^DATE$/i, /^ORDER DATE$/i]);
  const woIdx = findCol([
    /^WO[:.\s]?NO$/i,
    /SEEPL[.\s]?WO[.\s]?NO/i,
    /WORK\s*ORDER/i,
    /^JOB[_\s]?NO$/i,
  ]);
  const panelIdx = findCol([
    /^PANEL\s*NAME$/i,
    /^PANEL\s*DESCRIPTION$/i,
    /^PANEL$/i,
  ]);
  const clientIdx = findCol([/^CLIENT(\s*NAME)?$/i, /^CUSTOMER(\s*NAME)?$/i]);
  const projectIdx = findCol([
    /^PROJECT(\s*NAME)?$/i,
    /^CLIENT[_\s]?PROJECT$/i,
  ]);
  const quantityIdx = findCol([/^QUANTITY$/i, /^QTY$/i]);

  return {
    dateIdx,
    woIdx,
    panelIdx,
    clientIdx,
    projectIdx,
    quantityIdx,
    detectedHeaders: {
      dateColumn: dateIdx >= 0 ? headerRow[dateIdx] : null,
      workOrderColumn: woIdx >= 0 ? headerRow[woIdx] : null,
      panelColumn: panelIdx >= 0 ? headerRow[panelIdx] : null,
      clientColumn: clientIdx >= 0 ? headerRow[clientIdx] : null,
      projectColumn: projectIdx >= 0 ? headerRow[projectIdx] : null,
      quantityColumn: quantityIdx >= 0 ? headerRow[quantityIdx] : null,
    },
  };
}

export function parseSheetMatrix(
  rows: string[][],
  meta: {
    source: SheetsSyncResult["source"];
    spreadsheetId: string;
    worksheetTitle: string;
    worksheetGid: string;
  }
): SheetsSyncResult {
  const globalWarnings: string[] = [];

  if (!rows.length) {
    return {
      ...meta,
      detectedHeaders: {
        dateColumn: null,
        workOrderColumn: null,
        panelColumn: null,
        clientColumn: null,
        projectColumn: null,
        quantityColumn: null,
      },
      totalRawRows: 0,
      totalPanels: 0,
      totalWorkOrders: 0,
      duplicateWorkOrders: [],
      warnings: ["Worksheet returned zero rows."],
      fetchedAt: new Date().toISOString(),
      workOrders: [],
    };
  }

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const candidate = mapHeaderColumns(rows[i]);
    if (candidate.woIdx >= 0 || candidate.panelIdx >= 0) {
      headerRowIdx = i;
      break;
    }
  }

  const headerRow = rows[headerRowIdx];
  const mapping = mapHeaderColumns(headerRow);

  if (mapping.woIdx < 0) {
    globalWarnings.push("Could not detect Work Order Number column in sheet headers.");
  }
  if (mapping.clientIdx < 0 && mapping.projectIdx >= 0) {
    globalWarnings.push(
      `Sheet has no separate Client column; Client is auto-filled from "${mapping.detectedHeaders.projectColumn}" and remains manually editable.`
    );
  }

  let currentWo = "";
  let currentProject = "";
  let currentClient = "";
  let currentDate = "";

  const groupMap = new Map<string, WorkOrderGroup>();
  const duplicateWoSet = new Set<string>();
  const woBlockCounts = new Map<string, number>();
  let previousBlockWo = "";
  let totalPanels = 0;

  const dataRows = rows.slice(headerRowIdx + 1);
  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const isCompletelyBlank = row.every((cell) => !cell || !cell.trim());
    if (isCompletelyBlank) {
      currentWo = "";
      currentProject = "";
      currentClient = "";
      currentDate = "";
      previousBlockWo = "";
      continue;
    }

    const rawDate = mapping.dateIdx >= 0 ? cleanSheetText(row[mapping.dateIdx]) : "";
    const rawWo = mapping.woIdx >= 0 ? cleanSheetText(row[mapping.woIdx]) : "";
    const rawProject =
      mapping.projectIdx >= 0 ? cleanSheetText(row[mapping.projectIdx]) : "";
    const rawClient =
      mapping.clientIdx >= 0 ? cleanSheetText(row[mapping.clientIdx]) : "";
    const rawPanel =
      mapping.panelIdx >= 0 ? cleanPanelName(row[mapping.panelIdx]) : "";
    const rawQty =
      mapping.quantityIdx >= 0 ? formatQuantity(row[mapping.quantityIdx]) : "";

    if (rawDate) currentDate = rawDate;
    if (rawWo) {
      currentWo = rawWo;
      if (rawWo !== previousBlockWo) {
        const key = rawWo.toUpperCase();
        woBlockCounts.set(key, (woBlockCounts.get(key) || 0) + 1);
        if ((woBlockCounts.get(key) || 0) > 1) {
          duplicateWoSet.add(rawWo);
        }
        previousBlockWo = rawWo;
      }
      currentProject = rawProject || "";
      currentClient = rawClient || rawProject || "";
    } else {
      if (rawProject) currentProject = rawProject;
      if (rawClient) currentClient = rawClient;
      else if (rawProject && !currentClient) currentClient = rawProject;
    }

    if (!currentWo) continue;

    const rowWarnings: string[] = [];
    if (!currentProject) rowWarnings.push("Project name missing in sheet");
    if (!rawPanel) rowWarnings.push("Panel description missing in sheet");
    if (!rawQty) rowWarnings.push("Quantity missing in sheet");

    const normalizedWo = currentWo.replace(/\s+/g, "").toUpperCase();
    const panelRow: WorkOrderRow = {
      rowIndex: headerRowIdx + 2 + i,
      sheetDate: currentDate,
      workOrderNo: currentWo,
      normalizedWorkOrderNo: normalizedWo,
      project: currentProject,
      client: currentClient || currentProject,
      panelDescription: rawPanel,
      quantity: rawQty || "01",
      hasMissingFields: rowWarnings.length > 0,
      warnings: rowWarnings,
    };

    const existingGroup = groupMap.get(normalizedWo);
    if (!existingGroup) {
      groupMap.set(normalizedWo, {
        workOrderNo: currentWo,
        normalizedWorkOrderNo: normalizedWo,
        sheetDate: currentDate,
        project: currentProject,
        client: currentClient || currentProject,
        panels: [panelRow],
        hasDuplicates: duplicateWoSet.has(currentWo),
        warnings: [...rowWarnings],
      });
    } else {
      const isExactDupPanel = existingGroup.panels.some(
        (p) =>
          p.panelDescription.toUpperCase() === panelRow.panelDescription.toUpperCase() &&
          p.quantity === panelRow.quantity &&
          panelRow.panelDescription !== ""
      );
      if (isExactDupPanel) {
        existingGroup.hasDuplicates = true;
        duplicateWoSet.add(currentWo);
      } else if (panelRow.panelDescription || existingGroup.panels.length === 0) {
        existingGroup.panels.push(panelRow);
      }
      if (!existingGroup.project && panelRow.project) {
        existingGroup.project = panelRow.project;
      }
      if (!existingGroup.client && panelRow.client) {
        existingGroup.client = panelRow.client;
      }
      if (duplicateWoSet.has(currentWo)) {
        existingGroup.hasDuplicates = true;
      }
    }

    if (panelRow.panelDescription) {
      totalPanels++;
    }
  }

  const workOrders = Array.from(groupMap.values()).reverse();

  return {
    ...meta,
    detectedHeaders: mapping.detectedHeaders,
    totalRawRows: dataRows.length,
    totalPanels,
    totalWorkOrders: workOrders.length,
    duplicateWorkOrders: Array.from(duplicateWoSet),
    warnings: globalWarnings,
    fetchedAt: new Date().toISOString(),
    workOrders,
  };
}

export async function getWorkOrdersFromSheets(
  forceRefresh = false
): Promise<SheetsSyncResult> {
  if (!forceRefresh && cachedSync && Date.now() < cachedSync.expiresAt) {
    return cachedSync.data;
  }

  if (isAppsScriptConfigured()) {
    try {
      const res = await callAppsScript<{
        spreadsheetId: string;
        worksheetTitle: string;
        worksheetGid: string;
        values: string[][];
      }>("getWorkOrders");

      const parsed = parseSheetMatrix(res.values || [], {
        source: "GOOGLE_SHEETS_LIVE",
        spreadsheetId: res.spreadsheetId || DEFAULT_SPREADSHEET_ID,
        worksheetTitle: res.worksheetTitle || "Work Orders",
        worksheetGid: res.worksheetGid || DEFAULT_SHEET_GID,
      });
      cachedSync = { data: parsed, expiresAt: Date.now() + CACHE_TTL_MS };
      return parsed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Apps Script error";
      if (process.env.ALLOW_OFFLINE_SHEET_SNAPSHOT !== "false") {
        const fallbackRows = parseCsvRows(OFFLINE_WORK_ORDER_CSV);
        const fallback = parseSheetMatrix(fallbackRows, {
          source: "OFFLINE_SNAPSHOT",
          spreadsheetId: DEFAULT_SPREADSHEET_ID,
          worksheetTitle: "Work Orders (Offline Snapshot Fallback)",
          worksheetGid: DEFAULT_SHEET_GID,
        });
        fallback.warnings.unshift(
          `Apps Script live sync failed (${msg}). Showing cached offline sheet snapshot.`
        );
        return fallback;
      }
      return {
        source: "ERROR",
        spreadsheetId: DEFAULT_SPREADSHEET_ID,
        worksheetTitle: "",
        worksheetGid: DEFAULT_SHEET_GID,
        detectedHeaders: {
          dateColumn: null,
          workOrderColumn: null,
          panelColumn: null,
          clientColumn: null,
          projectColumn: null,
          quantityColumn: null,
        },
        totalRawRows: 0,
        totalPanels: 0,
        totalWorkOrders: 0,
        duplicateWorkOrders: [],
        warnings: [msg],
        fetchedAt: new Date().toISOString(),
        workOrders: [],
      };
    }
  }

  if (process.env.ALLOW_OFFLINE_SHEET_SNAPSHOT !== "false") {
    const snapshotRows = parseCsvRows(OFFLINE_WORK_ORDER_CSV);
    const snapshot = parseSheetMatrix(snapshotRows, {
      source: "OFFLINE_SNAPSHOT",
      spreadsheetId: DEFAULT_SPREADSHEET_ID,
      worksheetTitle: "Work Orders (Cached Snapshot)",
      worksheetGid: DEFAULT_SHEET_GID,
    });
    snapshot.warnings.unshift(
      "APPS_SCRIPT_URL and APPS_SCRIPT_SECRET are not configured yet. Using the synced sheet snapshot; configure Apps Script in Vercel to enable live refresh."
    );
    cachedSync = { data: snapshot, expiresAt: Date.now() + CACHE_TTL_MS };
    return snapshot;
  }

  return {
    source: "ERROR",
    spreadsheetId: DEFAULT_SPREADSHEET_ID,
    worksheetTitle: "",
    worksheetGid: DEFAULT_SHEET_GID,
    detectedHeaders: {
      dateColumn: null,
      workOrderColumn: null,
      panelColumn: null,
      clientColumn: null,
      projectColumn: null,
      quantityColumn: null,
    },
    totalRawRows: 0,
    totalPanels: 0,
    totalWorkOrders: 0,
    duplicateWorkOrders: [],
    warnings: ["APPS_SCRIPT_URL and APPS_SCRIPT_SECRET are not configured."],
    fetchedAt: new Date().toISOString(),
    workOrders: [],
  };
}
