import { NextResponse } from "next/server";
import type { ApiErrorCode } from "@/lib/garage/types";

const STATUS: Record<ApiErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  VALIDATION_FAILED: 422,
  LIMIT_REACHED: 402,
  CONFLICT: 409,
  NOT_FOUND: 404,
  INTERNAL: 500,
};

/** SPEC 3.3 error envelope. */
export function apiError(code: ApiErrorCode, message: string, details: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message, details } }, { status: STATUS[code] });
}

export function internalError(err: unknown) {
  console.error("[garage api]", err);
  return apiError("INTERNAL", "Something went wrong");
}
