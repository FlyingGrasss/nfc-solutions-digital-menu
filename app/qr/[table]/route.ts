import { NextRequest, NextResponse } from "next/server";
import { createTableToken, tableCookieName } from "@/lib/auth";
import { getTableSecret } from "@/lib/store";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ table: string }> }
) {
  const resolvedParams = await params;
  const table_no = resolvedParams.table;
  const key = request.nextUrl.searchParams.get("k");
  const expectedKey = await getTableSecret(table_no);

  // Validate the secret key for this table
  if (!key || expectedKey !== key) {
    // If invalid, just redirect to the menu without giving them a cookie.
    // They will be able to view the menu, but not order.
    return NextResponse.redirect(new URL(`/?table=${table_no}`, request.url));
  }

  // If valid, create a 3-hour token
  const token = createTableToken(table_no);
  
  // Redirect to the actual menu page
  const response = NextResponse.redirect(new URL(`/?table=${table_no}`, request.url));
  
  // Set the signed cookie securely
  response.cookies.set(tableCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 3 // 3 hours
  });

  return response;
}
