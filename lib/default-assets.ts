import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_COMPANY_SEAL_ID,
  DEFAULT_TESTED_SIGNATURE_ID,
  DEFAULT_WITNESSED_SIGNATURE_ID,
} from "./defaults";
import { AssetKind, StoredAsset } from "./types";

interface BuiltinAssetDef extends Omit<StoredAsset, "byteSize" | "createdAt"> {
  filePathRel: string;
}

const BUILTIN_DEFS: BuiltinAssetDef[] = [
  {
    id: DEFAULT_TESTED_SIGNATURE_ID,
    kind: "TESTED_SIGNATURE",
    label: "Mr. BALAJI.G (Default Signature)",
    personName: "Mr. BALAJI.G",
    mimeType: "image/png",
    fileName: "tested-balaji.png",
    isDefault: true,
    uploadedBy: "system-default",
    filePathRel: path.join("public", "images", "defaults", "tested-balaji.png"),
  },
  {
    id: DEFAULT_WITNESSED_SIGNATURE_ID,
    kind: "WITNESSED_SIGNATURE",
    label: "Mr. PALANI.A (Default Signature)",
    personName: "Mr. PALANI.A",
    mimeType: "image/png",
    fileName: "witnessed-palani.png",
    isDefault: true,
    uploadedBy: "system-default",
    filePathRel: path.join("public", "images", "defaults", "witnessed-palani.png"),
  },
  {
    id: DEFAULT_COMPANY_SEAL_ID,
    kind: "COMPANY_SEAL",
    label: "SEEPL Official Company Seal (Default)",
    personName: null,
    mimeType: "image/png",
    fileName: "seepl-seal.png",
    isDefault: true,
    uploadedBy: "system-default",
    filePathRel: path.join("public", "images", "defaults", "seepl-seal.png"),
  },
];

export function listBuiltinDefaultAssets(kind?: AssetKind): StoredAsset[] {
  return BUILTIN_DEFS.filter((d) => !kind || d.kind === kind).map((d) => {
    const abs = path.join(process.cwd(), d.filePathRel);
    const size = fs.existsSync(abs) ? fs.statSync(abs).size : 0;
    const { filePathRel: _rel, ...rest } = d;
    return {
      ...rest,
      byteSize: size,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
  });
}

export function getBuiltinDefaultAsset(
  id: string
): (StoredAsset & { dataBase64: string | null }) | null {
  const def = BUILTIN_DEFS.find((d) => d.id === id);
  if (!def) return null;
  const abs = path.join(process.cwd(), def.filePathRel);
  if (!fs.existsSync(abs)) return null;
  const buf = fs.readFileSync(abs);
  const { filePathRel: _rel, ...rest } = def;
  return {
    ...rest,
    byteSize: buf.length,
    dataBase64: buf.toString("base64"),
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

export function isBuiltinDefaultAssetId(id: string): boolean {
  return BUILTIN_DEFS.some((d) => d.id === id);
}
