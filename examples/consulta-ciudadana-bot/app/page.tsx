import fs from 'node:fs';
import path from 'node:path';
import Script from 'next/script';
import { headers } from 'next/headers';

interface BotConfig {
  slots?: { brand_name?: string };
}

function loadBotConfig(): BotConfig {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'bot.config.json'), 'utf8');
    return JSON.parse(raw) as BotConfig;
  } catch {
    return {};
  }
}

export default async function Home() {
  const botConfig = loadBotConfig();
  const brandName = botConfig.slots?.brand_name || 'tu negocio';
  const h = await headers();
  const host = h.get('host') || 'localhost:3000';
  const proto = h.get('x-forwarded-proto') || 'http';
  const snippet = `<script src="${proto}://${host}/api/widget?clientId=demo" defer></script>`;

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh', background: '#f8fafc', color: '#0f172a', margin: 0 }}>
      <header style={{ background: '#0f172a', color: '#fff', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 18 }}>{brandName}</strong>
        <span style={{ fontSize: 13, opacity: 0.7 }}>Demo · sitio del cliente con el bot embebido</span>
      </header>
      <section style={{ maxWidth: 720, margin: '0 auto', padding: '64px 24px' }}>
        <h1 style={{ fontSize: 40, lineHeight: 1.15, margin: 0 }}>{brandName}</h1>
        <p style={{ fontSize: 18, color: '#475569', marginTop: 16 }}>
          Esta página simula el sitio web del cliente. El chatbot vive en la burbuja de la
          esquina inferior derecha — ábrelo y conversa. Los botones de consulta que aparecen
          al abrirlo salen de la configuración del bot, no de esta página.
        </p>
        <div style={{ marginTop: 32, padding: 20, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, fontSize: 14, color: '#475569' }}>
          <strong style={{ color: '#0f172a' }}>Cómo se instala en un sitio real (este es el snippet REAL de este bot):</strong>
          <pre style={{ background: '#f1f5f9', padding: 12, borderRadius: 8, overflowX: 'auto', marginTop: 8 }}>
            {snippet}
          </pre>
          Una línea. Nada más. Cuando el bot esté deployado, el dominio será el público en vez de localhost.
        </div>
      </section>
      <Script src="/api/widget?clientId=demo" strategy="afterInteractive" />
    </main>
  );
}
