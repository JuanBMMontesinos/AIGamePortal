import { NextRequest, NextResponse } from "next/server";

export const config = {
  matcher: ["/"],
};

export function middleware(request: NextRequest) {
  if (!request.nextUrl.searchParams.has("page")) {
    return NextResponse.next();
  }

  const raw = request.nextUrl.searchParams.get("page") || "";
  const parsed = Number.parseInt(raw, 10);
  const target = request.nextUrl.clone();
  target.searchParams.delete("page");

  if (Number.isFinite(parsed) && parsed >= 2) {
    target.pathname = `/pagina/${parsed}`;
  } else {
    target.pathname = "/";
  }

  return NextResponse.redirect(target, 308);
}
