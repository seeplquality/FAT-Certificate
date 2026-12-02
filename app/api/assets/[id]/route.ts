import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { resolveAssetBuffer } from "@/lib/blob";
import { deleteStoredAsset, setDefaultAsset } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const resolved = await resolveAssetBuffer(id);
  if (!resolved) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(resolved.buffer), {
    status: 200,
    headers: {
      "Content-Type": resolved.mimeType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function PATCH(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  try {
    await setDefaultAsset(id, auth.user.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to set default asset." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  await deleteStoredAsset(id);
  return NextResponse.json({ ok: true });
}
