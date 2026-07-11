import { NextRequest, NextResponse } from "next/server";
import { listLogs } from "@/lib/store";

export async function GET(request: NextRequest) {
  const logs = await listLogs(new URL(request.url).searchParams.get("restaurant"));
  return NextResponse.json({ logs });
}
