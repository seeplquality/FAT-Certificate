import crypto from "node:crypto";
import { put } from "@vercel/blob";
import { createStoredAsset, getAssetWithData } from "./db";
import { AssetKind, StoredAsset } from "./types";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function detectImageSignature(buffer: Buffer): "image/png" | "image/jpeg" | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  return null;
}

export async function uploadImageAsset(input: {
  file: File;
  kind: AssetKind;
  label: string;
  personName?: string | null;
  isDefault: boolean;
  uploadedBy: string;
}): Promise<StoredAsset> {
  if (!ALLOWED_MIME_TYPES.has(input.file.type)) {
    throw new Error("Only PNG or JPG/JPEG image files are supported for signatures and seals.");
  }
  if (input.file.size === 0 || input.file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Image file size must be between 1 byte and 2 MB.");
  }

  const arrayBuffer = await input.file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const detectedMime = detectImageSignature(buffer);
  if (!detectedMime) {
    throw new Error(
      "Invalid image binary content. Please upload a valid PNG or JPG image."
    );
  }

  const id = crypto.randomUUID();
  const ext = detectedMime === "image/png" ? "png" : "jpg";
  const safeFileName = `${input.kind.toLowerCase()}-${id}.${ext}`;
  let blobUrl: string | null = null;

  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    const blob = await put(`seepl-assets/${safeFileName}`, buffer, {
      access: "public",
      contentType: detectedMime,
    });
    blobUrl = blob.url;
  }

  // Always retain base64 in DB when Vercel Blob is not used (and safe fallback for PDFKit)
  const dataBase64 = blobUrl ? null : buffer.toString("base64");

  return createStoredAsset({
    id,
    kind: input.kind,
    label: input.label.trim() || input.file.name,
    personName: input.personName?.trim() || null,
    mimeType: detectedMime,
    fileName: input.file.name || safeFileName,
    byteSize: buffer.length,
    blobUrl,
    dataBase64,
    isDefault: input.isDefault,
    uploadedBy: input.uploadedBy,
  });
}

export async function resolveAssetBuffer(
  assetId: string | null | undefined
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!assetId) return null;
  const asset = await getAssetWithData(assetId);
  if (!asset) return null;

  if (asset.dataBase64) {
    return {
      buffer: Buffer.from(asset.dataBase64, "base64"),
      mimeType: asset.mimeType,
    };
  }

  if (asset.blobUrl) {
    const res = await fetch(asset.blobUrl, { cache: "no-store" });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arr),
      mimeType: asset.mimeType,
    };
  }

  return null;
}
