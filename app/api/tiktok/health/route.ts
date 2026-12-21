import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalize(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/** Comprueba el mismo firmador que readtick. En local no hace falta despertarlo. */
export async function GET() {
  const signServer = normalize(process.env.TIKTOK_SIGN_SERVER_URL || '');
  if (!signServer || signServer.includes('localhost') || signServer.includes('127.0.0.1')) {
    return NextResponse.json({ ok: true, signer: 'local', url: signServer || 'http://localhost:8080' });
  }

  for (let i = 1; i <= 4; i++) {
    try {
      const res = await fetch(`${signServer}/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) {
        return NextResponse.json({ ok: true, signer: true, url: signServer, attempt: i });
      }
    } catch (err) {
      console.warn(`[health] signer wake ${i}/4 failed:`, err);
    }
  }

  return NextResponse.json(
    { ok: false, signer: false, url: signServer, message: 'El servidor de firmas aún no responde' },
    { status: 503 },
  );
}
