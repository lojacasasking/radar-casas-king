import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";

const OK = /^https:\/\/([a-z0-9-]+\.)*(mercadolivre\.com\.br|shopee\.com\.br|magazineluiza\.com\.br)\//i;

export async function GET() {
  const { data, error } = await db().from("pedidos").select("id, url, status, criado").order("criado", { ascending: false }).limit(8);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const { url } = await req.json().catch(() => ({ url: "" }));
  if (typeof url !== "string" || url.length > 600 || !OK.test(url)) {
    return NextResponse.json({ erro: "Use um link do Mercado Livre, Shopee ou Magalu." }, { status: 400 });
  }
  const { error } = await db().from("pedidos").insert({ url, status: "na fila" });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
