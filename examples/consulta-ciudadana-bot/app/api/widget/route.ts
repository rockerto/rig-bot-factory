import { NextRequest } from 'next/server';
import { renderWidgetJs } from '../../../lib/wiring.generated';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!renderWidgetJs) {
    return new Response('widget no montado en este bot', { status: 404 });
  }
  const url = new URL(req.url);
  const js = renderWidgetJs({
    query: Object.fromEntries(url.searchParams.entries()),
    baseUrl: url.origin,
  });
  return new Response(js, {
    headers: { 'content-type': 'application/javascript; charset=utf-8' },
  });
}
