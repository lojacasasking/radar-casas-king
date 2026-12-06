import { NextResponse } from "next/server";

// Abre a tela de autorização do Mercado Livre (só funciona depois que o app for aprovado).
export async function GET(req: Request) {
  const id = process.env.ML_CLIENT_ID;
  if (!id) return NextResponse.json({ erro: "ML_CLIENT_ID ainda não configurado" }, { status: 400 });
  const redirect = new URL("/api/ml/callback", req.url).toString();
  const u = new URL("https://auth.mercadolivre.com.br/authorization");
  u.search = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: redirect }).toString();
  return NextResponse.redirect(u);
}
