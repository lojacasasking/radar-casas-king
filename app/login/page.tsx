"use client";
import { useState } from "react";

export default function Login() {
  const [erro, setErro] = useState("");
  async function entrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const senha = new FormData(e.currentTarget).get("senha");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ senha }) });
    if (r.ok) location.href = "/";
    else setErro("Senha incorreta.");
  }
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#1b2a4a", fontFamily: "Archivo, system-ui, sans-serif" }}>
      <form onSubmit={entrar} style={{ background: "#fff", padding: 32, borderRadius: 14, width: "min(360px, 90vw)", borderTop: "6px solid #c9a227" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/radar/logo-128.png" alt="Casas King" width={84} height={84} style={{ display: "block", margin: "0 auto 10px" }} />
        <h1 style={{ margin: "0 0 4px", color: "#1b2a4a", textAlign: "center" }}>Radar Casas King</h1>
        <p style={{ margin: "0 0 18px", color: "#5b6275" }}>Digite a senha para entrar.</p>
        <input name="senha" type="password" required autoFocus aria-label="Senha"
          style={{ width: "100%", boxSizing: "border-box", font: "16px system-ui", padding: 12, border: "2px solid #1b2a4a", borderRadius: 10 }} />
        <button style={{ marginTop: 12, width: "100%", font: "600 16px system-ui", padding: 12, border: 0, borderRadius: 10, background: "#c9a227", color: "#141b2d", cursor: "pointer" }}>Entrar</button>
        <p role="status" style={{ color: "#b3261e", minHeight: 20 }}>{erro}</p>
      </form>
    </main>
  );
}
