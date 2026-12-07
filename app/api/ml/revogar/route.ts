import { NextResponse } from "next/server";
import { revogarML } from "@/lib/ml";

export async function POST() {
  await revogarML();
  return NextResponse.json({ ok: true });
}
