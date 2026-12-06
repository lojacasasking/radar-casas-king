import { db } from "@/lib/db";

const API = "https://api.mercadolibre.com";

type Tok = { access_token: string; refresh_token: string; expira: number; user_id?: number };

async function lerToken(): Promise<Tok | null> {
  const { data } = await db().from("config").select("valor").eq("chave", "ml_token").maybeSingle();
  return (data?.valor as Tok) ?? null;
}

export async function salvarTokenDe(resp: Record<string, unknown>) {
  const t: Tok = {
    access_token: String(resp.access_token),
    refresh_token: String(resp.refresh_token),
    expira: Date.now() + (Number(resp.expires_in) || 21600) * 1000 - 120000,
    user_id: resp.user_id as number | undefined,
  };
  await db().from("config").upsert({ chave: "ml_token", valor: t });
  return t;
}

export async function trocarCodigo(code: string, redirectUri: string) {
  const r = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.ML_CLIENT_ID!,
      client_secret: process.env.ML_CLIENT_SECRET!,
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!r.ok) throw new Error("ML recusou o código: " + r.status);
  return salvarTokenDe(await r.json());
}

// Devolve um access_token válido (renova sozinho) ou null se a API ainda não foi conectada.
export async function tokenML(): Promise<string | null> {
  if (!process.env.ML_CLIENT_ID || !process.env.ML_CLIENT_SECRET) return null;
  const t = await lerToken();
  if (!t) return null;
  if (Date.now() < t.expira) return t.access_token;
  const r = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.ML_CLIENT_ID,
      client_secret: process.env.ML_CLIENT_SECRET,
      refresh_token: t.refresh_token,
    }),
  });
  if (!r.ok) throw new Error("Falha ao renovar token do ML: " + r.status);
  return (await salvarTokenDe(await r.json())).access_token;
}

export async function getML(path: string, token: string) {
  const r = await fetch(API + path, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`ML ${path}: ${r.status}`);
  return r.json();
}
