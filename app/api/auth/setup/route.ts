import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, sessionCookieOptions } from "@/lib/auth";
import { createUser, hasAnyUsers } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const alreadyInitialized = await hasAnyUsers();
    if (alreadyInitialized) {
      return NextResponse.json(
        { error: "System already has an administrator account configured." },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      email?: string;
      name?: string;
      password?: string;
    };
    const email = body.email?.trim().toLowerCase() || "";
    const name = body.name?.trim() || "";
    const password = body.password || "";

    if (!email || !name || password.length < 8) {
      return NextResponse.json(
        { error: "Name, valid email, and password (min 8 chars) are required." },
        { status: 400 }
      );
    }

    const admin = await createUser({
      email,
      name,
      role: "ADMIN",
      password,
    });

    const token = createSessionToken(admin);
    const res = NextResponse.json({ user: admin }, { status: 201 });
    res.cookies.set({ ...sessionCookieOptions(), value: token });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Setup failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
