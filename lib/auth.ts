// Senha única do site: o cookie guarda um hash da senha, nunca a senha.
export const COOKIE = "ck_radar";

export async function passwordHash(pw: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("radar-ck:" + pw));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function expectedCookie(): Promise<string | null> {
  const pw = process.env.SITE_PASSWORD;
  return pw ? passwordHash(pw) : null;
}

export function bearerOk(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const h = req.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}
