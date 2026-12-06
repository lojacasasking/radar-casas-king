import { NextResponse } from "next/server";
import { trocarCodigo } from "@/lib/ml";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.json({ erro: "sem código" }, { status: 400 });
  try {
    await trocarCodigo(code, new URL("/api/ml/callback", req.url).toString());
    return NextResponse.redirect(new URL("/?ml=conectado", req.url));
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 502 });
  }
}
