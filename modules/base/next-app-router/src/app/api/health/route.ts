import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

interface BotConfig {
  slots?: { bot_id?: string };
}

function loadBotConfig(): BotConfig {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'bot.config.json'), 'utf8');
    return JSON.parse(raw) as BotConfig;
  } catch {
    return {};
  }
}

export async function GET() {
  const botConfig = loadBotConfig();
  return NextResponse.json({ ok: true, bot: botConfig.slots?.bot_id || null });
}
