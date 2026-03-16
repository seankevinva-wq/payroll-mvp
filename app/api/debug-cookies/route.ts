import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const allCookies: Record<string, string> = {};
  request.cookies.getAll().forEach(({ name, value }) => {
    allCookies[name] = value.substring(0, 300);
  });
  return NextResponse.json({ cookies: allCookies });
}
