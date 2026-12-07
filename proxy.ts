import { NextRequest, NextResponse } from "next/server";
import { COOKIE, expectedCookie } from "@/lib/auth";

// Tudo exige login, menos a tela de login e as rotas com token próprio.
const PUBLIC = ["/login", "/api/login", "/api/ingest", "/api/cron/", "/radar/logo-"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const exp = await expectedCookie();
  if (exp && req.cookies.get(COOKIE)?.value === exp) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
