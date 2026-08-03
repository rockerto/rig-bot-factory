import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { engine } from '../../../lib/wiring.generated';

export const dynamic = 'force-dynamic';

// El widget se embebe en sitios de terceros: /api/chat debe aceptar cross-origin.
const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...CORS, 'Access-Control-Allow-Private-Network': 'true' },
  });
}

interface ChatBody {
  clientId?: string;
  sessionId?: string;
  message?: string;
}

interface BotConfig {
  slots?: { bot_id?: string; brand_name?: string; system_prompt?: string };
}

function loadBotConfig(): BotConfig {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'bot.config.json'), 'utf8');
    return JSON.parse(raw) as BotConfig;
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return NextResponse.json({ error: 'bad_json' }, { status: 400, headers: CORS });
  }
  if (!body.message) {
    return NextResponse.json({ error: 'falta "message" en el body' }, { status: 400, headers: CORS });
  }
  if (!engine) {
    return NextResponse.json({ error: 'No hay conversation-engine montado en este bot.' }, { status: 501, headers: CORS });
  }

  const botConfig = loadBotConfig();
  const config: Record<string, unknown> = {
    systemPrompt: botConfig.slots?.system_prompt,
    ...botConfig.slots,
  };
  const messages = [{ role: 'user', content: body.message }];

  try {
    const replyText = await engine.reply({ messages, config });
    return NextResponse.json({
      reply: replyText,
      sessionId: body.sessionId || crypto.randomUUID(),
    }, { headers: CORS });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500, headers: CORS });
  }
}
