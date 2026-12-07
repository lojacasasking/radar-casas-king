import { NextResponse } from "next/server";

// Abre a tela oficial de autorização do Mercado Livre (OAuth). Só funciona depois que o app for aprovado.
export async function GET(req: Request) {
  const id = process.env.ML_CLIENT_ID;
  if (!id) return NextResponse.redirect(new URL("/?ml=sem_app#marketplaces", req.url));
  const state = crypto.randomUUID();
  const redirect = new URL("/api/ml/callback", req.url).toString();
  const u = new URL("https://auth.mercadolivre.com.br/authorization");
  u.search = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: redirect, state }).toString();
  const res = NextResponse.redirect(u);
  res.cookies.set("ml_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/ml", maxAge: 600 });
  return res;
}
