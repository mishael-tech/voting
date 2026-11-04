import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_COOKIE,
  ADMIN_RENEW_AFTER_SEC,
  adminCookieOptions,
  signAdminToken,
  verifyAdminToken,
} from "@/lib/admin/token";

// First line of defence for admin routes. Every page, action and handler also
// checks the session itself (see lib/admin/auth.ts).
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/admin/login") return NextResponse.next();

  const tok = await verifyAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);
  const isApi = pathname.startsWith("/api/admin");

  if (!tok) {
    if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = pathname === "/admin" || pathname === "/admin/vote" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  if (tok.mcp && !isApi && pathname !== "/admin/change-password") {
    const url = req.nextUrl.clone();
    url.pathname = "/admin/change-password";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (pathname === "/admin") {
    const url = req.nextUrl.clone();
    url.pathname = "/admin/vote";
    return NextResponse.redirect(url);
  }

  const res = NextResponse.next();
  // Sliding renewal: refresh the 12h cookie while the admin is active.
  if (Date.now() / 1000 - tok.iat > ADMIN_RENEW_AFTER_SEC) {
    res.cookies.set(
      ADMIN_COOKIE,
      await signAdminToken({ sub: tok.sub, role: tok.role, mcp: tok.mcp }),
      adminCookieOptions(),
    );
  }
  return res;
}

export const config = { matcher: ["/admin", "/admin/:path*", "/api/admin/:path*"] };
