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

export type StatusML = { estado: "conectado" | "nao_conectado" | "aguardando" | "erro"; detalhe: string; ultimaSync?: string | null; conta?: string | null };

// Estado real da conexão com o Mercado Livre: só "conectado" depois de uma chamada autenticada bem-sucedida.
export async function statusML(testar: boolean): Promise<StatusML> {
  const { data } = await db().from("config").select("valor").eq("chave", "ml_status").maybeSingle();
  const ant = (data?.valor as { quando?: string; conta?: string } | null) ?? null;
  if (!process.env.ML_CLIENT_ID || !process.env.ML_CLIENT_SECRET) {
    return { estado: "aguardando", detalhe: "O aplicativo do Radar no Mercado Livre ainda não foi aprovado/criado (pedido enviado em 06/12; resposta até ~16/12).", ultimaSync: ant?.quando ?? null };
  }
  const tok = await lerToken();
  if (!tok) return { estado: "nao_conectado", detalhe: "Aplicativo configurado, falta autorizar a sua conta.", ultimaSync: ant?.quando ?? null };
  if (!testar) return { estado: "conectado", detalhe: "Conexão registrada (não testada agora).", ultimaSync: ant?.quando ?? null, conta: ant?.conta ?? null };
  try {
    const t = await tokenML();
    const me = await getML("/users/me", t!);
    const st = { quando: new Date().toISOString(), conta: String(me.nickname || me.id), ok: true };
    await db().from("config").upsert({ chave: "ml_status", valor: st });
    return { estado: "conectado", detalhe: "Conexão testada agora com sucesso.", ultimaSync: st.quando, conta: st.conta };
  } catch (e) {
    await db().from("config").upsert({ chave: "ml_status", valor: { ...(ant || {}), ok: false, erro: (e as Error).message, testadoEm: new Date().toISOString() } });
    return { estado: "erro", detalhe: "O Mercado Livre recusou o acesso (autorização expirada ou revogada). Reconecte.", ultimaSync: ant?.quando ?? null, conta: ant?.conta ?? null };
  }
}

// Revoga só a credencial; relatórios, monitor e histórico continuam no banco.
export async function revogarML() {
  await db().from("config").delete().eq("chave", "ml_token");
  const { data } = await db().from("config").select("valor").eq("chave", "ml_status").maybeSingle();
  await db().from("config").upsert({ chave: "ml_status", valor: { ...((data?.valor as object) || {}), ok: false, revogadoEm: new Date().toISOString() } });
}
