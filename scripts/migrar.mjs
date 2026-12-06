// Envia os relatórios e o monitor atuais do Radar (artifact) para o site novo.
// Uso: SITE=https://seu-site.vercel.app INGEST_TOKEN=... node scripts/migrar.mjs
import { readFileSync } from "node:fs";
const { SITE, INGEST_TOKEN } = process.env;
if (!SITE || !INGEST_TOKEN) throw new Error("defina SITE e INGEST_TOKEN");
const post = async (body) => {
  const r = await fetch(SITE + "/api/ingest", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + INGEST_TOKEN }, body: JSON.stringify(body) });
  console.log(body.tipo, body.id || body.dia, r.status, await r.text());
};
for (const r of JSON.parse(readFileSync(new URL("../seed/relatorios.json", import.meta.url)))) await post({ tipo: "relatorio", id: r.id, dados: r.dados });
const m = JSON.parse(readFileSync(new URL("../seed/monitor.json", import.meta.url)));
const [d, mo, a] = m.data.split("/");
await post({ tipo: "monitor", dia: `${a}-${mo}-${d}`, rotulo: m.data, rows: m.rows });
