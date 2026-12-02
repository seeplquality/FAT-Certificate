import { NextResponse } from "next/server";
import { UserRole } from "./types";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

const DEFAULT_OPERATOR: SessionPayload = {
  userId: "seepl-qc-operator",
  email: "qc@seepl.in",
  name: "SEEPL Quality Control",
  role: "ADMIN",
};

export async function getSessionUser(): Promise<SessionPayload> {
  return DEFAULT_OPERATOR;
}

export async function requireAuth(
  _allowedRoles?: UserRole[]
): Promise<{ user: SessionPayload } | { error: NextResponse }> {
  return { user: DEFAULT_OPERATOR };
}
