import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_HOST =
  /^(.*\.)?(tiktokcdn|tiktok|muscdn|byteoversea|ibyteimg|tiktokv)\.com$/i;

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('url');
  if (!raw) {
    return new NextResponse('Missing url', { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return new NextResponse('Invalid url', { status: 400 });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOST.test(parsed.hostname)) {
    return new NextResponse('Host not allowed', { status: 403 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' },
      next: { revalidate: 3600 },
    });
    if (!upstream.ok) {
      return new NextResponse('Upstream error', { status: 502 });
    }
    const bytes = await upstream.arrayBuffer();
    const type = upstream.headers.get('content-type') || 'image/jpeg';
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch {
    return new NextResponse('Fetch failed', { status: 502 });
  }
}