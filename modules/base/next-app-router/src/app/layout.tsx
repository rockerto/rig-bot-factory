import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';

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

export function generateMetadata(): Metadata {
  const botConfig = loadBotConfig();
  return { title: botConfig.slots?.brand_name || 'Rigbot' };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
