import { NextResponse } from "next/server";

import { describeFailure, toSchemaResponse } from "@/lib/api/handlers";
import { getServices } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET -> the tables and columns the assistant can query, for the side panel. */
export async function GET() {
  try {
    const { catalog } = await getServices();
    return NextResponse.json(toSchemaResponse(catalog));
  } catch (error) {
    const { httpStatus, body } = describeFailure(error);
    return NextResponse.json(body, { status: httpStatus });
  }
}
