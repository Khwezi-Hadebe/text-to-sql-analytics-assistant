import { NextResponse } from "next/server";

import { handleAsk } from "@/lib/api/handlers";
import { getAssistant } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { question } -> the generated SQL, its result, or a reason it was declined. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { httpStatus, body: response } = await handleAsk(body, getAssistant);
  return NextResponse.json(response, { status: httpStatus });
}
