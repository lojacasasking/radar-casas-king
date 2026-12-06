import { NextResponse } from "next/server";
import { COOKIE, expectedCookie, passwordHash } from "@/lib/auth";

export async function POST(req: Request) {
  const { senha } = await req.json().catch(() => ({ senha: "" }));
  const exp = await expectedCookie();
  if (!exp || typeof senha !== "string" || (await passwordHash(senha)) !== exp) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, exp, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90 });
  return res;
}
