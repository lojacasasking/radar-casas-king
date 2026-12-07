# Radar Casas King (site)

Next.js no Vercel + Supabase. Página principal = `public/radar/index.html` (mesmo visual do artifact), dados via `/api/*`.

- Login por senha única (`SITE_PASSWORD`), cookie com hash.
- `/api/ingest` (Bearer `INGEST_TOKEN`): coletores enviam relatórios, monitor e status de pedidos; GET lista a fila.
- `/api/cron/diario` (Vercel Cron 23:23 UTC = 19h23 Campo Grande, Bearer `CRON_SECRET`): renova token do ML e grava tendências; mantém o Supabase grátis acordado.
- `/api/ml/conectar` → autoriza a API do ML (depois da aprovação; redirect = `<site>/api/ml/callback`).
- Banco: rodar `supabase/schema.sql`. Migração dos dados atuais: `scripts/migrar.mjs`.

Site: https://radar-casas-king.vercel.app (Vercel, plano Hobby).
