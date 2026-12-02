import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createUser, listUsers, updateUserRoleOrStatus } from "@/lib/db";
import { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;
  const users = await listUsers();
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      email?: string;
      name?: string;
      role?: UserRole;
      password?: string;
    };
    if (!body.email || !body.name || !body.password || body.password.length < 8) {
      return NextResponse.json(
        { error: "Name, email, and password (min 8 characters) are required." },
        { status: 400 }
      );
    }
    const role: UserRole =
      body.role && ["ADMIN", "ENGINEER", "VIEWER"].includes(body.role)
        ? body.role
        : "ENGINEER";

    const user = await createUser({
      email: body.email,
      name: body.name,
      role,
      password: body.password,
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create user." },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      id?: string;
      role?: UserRole;
      active?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: "User ID is required." }, { status: 400 });
    }
    await updateUserRoleOrStatus(body.id, {
      role: body.role,
      active: body.active,
    });
    const users = await listUsers();
    return NextResponse.json({ users });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update user." },
      { status: 400 }
    );
  }
}
