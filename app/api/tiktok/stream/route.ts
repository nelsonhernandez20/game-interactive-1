import { NextRequest } from 'next/server';
import { WebcastPushConnection } from 'tiktok-live-connector/legacy';
import { RouteConfig, SignConfig } from 'tiktok-live-connector';
import { profileFromLivePayload } from '../../../../lib/profilePicture';
import { TikTokLiveEvent } from '../../../../types/tiktok';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Misma firma X-Bogus que readtick: el signer propio, no Eulerstream.
try {
  (RouteConfig as unknown as {
    fetchWebcastSignatureFromProvider: (args: { url: string | URL; userAgent?: string }) => Promise<unknown>;
  }).fetchWebcastSignatureFromProvider = async ({ url, userAgent }) => {
    const signServer = process.env.TIKTOK_SIGN_SERVER_URL || 'http://localhost:8080';
    const targetUrl = typeof url === 'string' ? url : url.toString();
    const ua =
      userAgent ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

    try {
      const res = await fetch(`${signServer}/tiktok/sign_url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl, userAgent: ua }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.response?.signedUrl) {
          return data;
        }
      }
    } catch (err) {
      console.warn(`[Signer] Could not contact sign server at ${signServer}:`, err);
    }

    return {
      code: 200,
      message: 'OK',
      response: {
        signedUrl: targetUrl,
        userAgent: ua,
        tokens: { 'X-Bogus': 'bypass' },
      },
    };
  };
} catch (e) {
  console.warn('Could not override fetchWebcastSignatureFromProvider:', e);
}

function normalizeSignServerUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/** Render Free apaga el signer tras ~15 min; el primer request puede tardar ~30–60s. */
async function ensureSignServerReady(signServerUrl: string): Promise<void> {
  const base = normalizeSignServerUrl(signServerUrl);
  if (base.startsWith('http://localhost') || base.startsWith('http://127.0.0.1')) {
    return;
  }

  const attempts = 4;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(`${base}/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return;
    } catch (err) {
      console.warn(`[Signer] Health check ${i}/${attempts} failed for ${base}:`, err);
    }
    if (i < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  throw new Error(
    'El servidor de firmas no respondió. Si está en Render Free puede tardar hasta 1 minuto en despertar.',
  );
}

function configureSignServerBasePath(signServerUrl: string): void {
  const base = normalizeSignServerUrl(signServerUrl);
  const cfg = SignConfig as { basePath?: string; cachedInstance?: unknown };
  if (cfg.basePath !== base) {
    cfg.basePath = base;
    cfg.cachedInstance = undefined;
  }
}

function readComment(data: Record<string, unknown>): string {
  const direct = data.comment ?? data.content ?? data.text;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const pieces = data.pieces;
  if (Array.isArray(pieces)) {
    const joined = pieces.map((piece) => {
      if (!piece || typeof piece !== 'object') return '';
      const record = piece as { string?: unknown; text?: unknown };
      return typeof record.string === 'string' ? record.string : typeof record.text === 'string' ? record.text : '';
    }).join('');
    if (joined.trim()) return joined.trim();
  }
  return '';
}

function readHandle(data: Record<string, unknown>): string {
  const user = data.user as Record<string, unknown> | undefined;
  const candidates = [data.uniqueId, data.displayId, user?.uniqueId, user?.displayId, user?.display_id];
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return 'anónimo';
}

function pictureUrl(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = pictureUrl(item);
      if (found) return found;
    }
  }
  if (value && typeof value === 'object') {
    const record = value as { url?: unknown; urlList?: unknown };
    return pictureUrl(record.urlList) || pictureUrl(record.url);
  }
  return undefined;
}

const activeStreamCleanupMap = new Map<string, () => void>();

export async function POST(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  let username = searchParams.get('username') || '';
  username = username.trim().replace(/^@/, '');

  if (username && activeStreamCleanupMap.has(username)) {
    const cleanup = activeStreamCleanupMap.get(username);
    if (cleanup) {
      try {
        cleanup();
      } catch (err) {
        console.warn(`Error cleaning up stream for ${username}:`, err);
      }
    }
    activeStreamCleanupMap.delete(username);
    return new Response(JSON.stringify({ success: true, message: `Desconectado @${username}` }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } else if (!username) {
    activeStreamCleanupMap.forEach((cleanup, user) => {
      try {
        cleanup();
      } catch (err) {
        console.warn(`Error cleaning up stream for ${user}:`, err);
      }
    });
    activeStreamCleanupMap.clear();
    return new Response(JSON.stringify({ success: true, message: 'Todas las transmisiones desconectadas' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ success: true, message: 'No había conexiones activas' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  let username = searchParams.get('username') || '';
  username = username.trim().replace(/^@/, '');

  if (!username) {
    return new Response(JSON.stringify({ error: 'Username is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (activeStreamCleanupMap.has(username)) {
    try {
      activeStreamCleanupMap.get(username)!();
    } catch (e) {
      console.warn('Error closing existing stream for user:', username, e);
    }
    activeStreamCleanupMap.delete(username);
  }

  const encoder = new TextEncoder();
  let tiktokConnection: WebcastPushConnection | null = null;
  let heartbeatInterval: NodeJS.Timeout | null = null;
  let isClosed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const onUnhandledRejection = (reason: unknown) => {
        console.warn('[TikTok] Parser non-fatal (top viewer / proto):', reason);
      };
      process.on('unhandledRejection', onUnhandledRejection);

      const cleanup = () => {
        if (isClosed) return;
        isClosed = true;
        process.off('unhandledRejection', onUnhandledRejection);
        if (activeStreamCleanupMap.get(username) === cleanup) {
          activeStreamCleanupMap.delete(username);
        }
        if (heartbeatInterval) {
          clearInterval(heartbeatInterval);
          heartbeatInterval = null;
        }
        if (tiktokConnection) {
          try {
            tiktokConnection.removeAllListeners();
            (tiktokConnection as unknown as { wsClient?: { terminate?: () => void } }).wsClient?.terminate?.();
            tiktokConnection.disconnect().catch(() => {});
          } catch (e) {
            console.warn('Error disconnecting TikTok client:', e);
          }
        }
        try {
          controller.close();
        } catch {
          // ignore
        }
      };

      activeStreamCleanupMap.set(username, cleanup);

      const sendEvent = (event: TikTokLiveEvent) => {
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          cleanup();
        }
      };

      const sendComment = (comment: string) => {
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(`: ${comment}\n\n`));
        } catch {
          cleanup();
        }
      };

      heartbeatInterval = setInterval(() => {
        sendComment('heartbeat');
      }, 15000);

      sendEvent({
        type: 'status',
        status: 'connecting',
        message: `Conectando con el directo de @${username}...`,
        timestamp: Date.now(),
      });

      try {
        const signServerUrl = process.env.TIKTOK_SIGN_SERVER_URL || 'http://localhost:8080';
        configureSignServerBasePath(signServerUrl);

        sendEvent({
          type: 'status',
          status: 'connecting',
          message: 'Preparando servidor de firmas...',
          timestamp: Date.now(),
        });
        await ensureSignServerReady(signServerUrl);

        const apiKey = process.env.EULERSTREAM_API_KEY || searchParams.get('apiKey') || '';
        const sessionId = process.env.TIKTOK_SESSION_ID || searchParams.get('sessionId') || '';

        if (apiKey) {
          SignConfig.apiKey = apiKey;
        }

        const connectionConfig: Record<string, unknown> = {
          processInitialData: false,
          enableExtendedGiftInfo: false,
          fetchRoomInfoOnConnect: false,
        };

        if (apiKey) {
          connectionConfig.signApiKey = apiKey;
        }

        if (sessionId) {
          connectionConfig.session = {
            cookie: {
              type: 'cookie',
              value: {
                sessionId,
                ttTargetIdc: 'useast1a',
              },
            },
          };
        }

        tiktokConnection = new WebcastPushConnection(username, connectionConfig);

        const isNumericRoomId = /^\d{15,}$/.test(username);
        const connectPromise = isNumericRoomId
          ? tiktokConnection.connect(username)
          : tiktokConnection.connect();

        connectPromise
          .then((state) => {
            sendEvent({
              type: 'status',
              status: 'connected',
              roomId: state.roomId,
              message: `Conectado al directo de @${username}`,
              timestamp: Date.now(),
            });
          })
          .catch((err: { message?: string }) => {
            const errMsg = err?.message || 'No se pudo conectar a la transmisión';
            let friendlyMsg = `Error al conectar: ${errMsg}`;

            if (
              errMsg.includes("isn't online") ||
              errMsg.includes('offline') ||
              errMsg.includes('Failed to retrieve Room ID') ||
              errMsg.includes('LIVE has ended')
            ) {
              friendlyMsg = `@${username} no está transmitiendo en vivo. Inicia el directo y vuelve a intentar, o usa el Room ID numérico.`;
            } else if (errMsg.includes('Business plan') || errMsg.includes('PremiumFeature') || errMsg.includes('Failed to sign')) {
              friendlyMsg = 'No se pudo verificar la firma de la transmisión. Revisa que el signer esté encendido y que el directo sea público.';
            } else if (errMsg.includes('Rate Limited') || errMsg.includes('Too many connections')) {
              friendlyMsg = 'Límite de solicitudes temporales. Espera unos momentos y vuelve a conectar.';
            } else if (errMsg.includes('502') || errMsg.includes('Bad Gateway')) {
              friendlyMsg = 'El servidor de firmas está despertando o no está disponible. Espera un minuto y vuelve a conectar.';
            }

            sendEvent({
              type: 'status',
              status: 'error',
              message: friendlyMsg,
              timestamp: Date.now(),
            });
          });

        tiktokConnection.on('member', (data: Record<string, unknown>) => {
          const user = data.user as { nickname?: string; displayId?: string } | undefined;
          const handle = readHandle(data);
          sendEvent({
            type: 'join',
            id: String(data.msgId || `join-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
            uniqueId: handle,
            nickname: String(data.nickname || user?.nickname || handle),
            profilePictureUrl:
              profileFromLivePayload(data) ||
              pictureUrl(
                data.profilePictureUrl ||
                  (data.userDetails as { profilePictureUrls?: unknown } | undefined)?.profilePictureUrls,
              ),
            timestamp: Date.now(),
          });
        });

        tiktokConnection.on('like', (data: Record<string, unknown>) => {
          const user = data.user as { nickname?: string; displayId?: string } | undefined;
          const handle = readHandle(data);
          const likeCount = Number(data.likeCount ?? data.count ?? 1);
          sendEvent({
            type: 'like',
            id: String(data.msgId || `like-${Date.now()}-${likeCount}`),
            uniqueId: handle,
            nickname: String(data.nickname || user?.nickname || handle),
            profilePictureUrl: profileFromLivePayload(data),
            likeCount: likeCount > 0 ? likeCount : 1,
            totalLikeCount: Number(data.totalLikeCount ?? data.total) || undefined,
            timestamp: Date.now(),
          });
        });

        tiktokConnection.on('chat', (data: Record<string, unknown>) => {
          const user = data.user as { nickname?: string } | undefined;
          const handle = readHandle(data);
          const commentText = readComment(data);
          sendEvent({
            type: 'chat',
            id: String(data.msgId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
            uniqueId: handle,
            nickname: String(data.nickname || user?.nickname || handle),
            comment: commentText,
            profilePictureUrl:
              profileFromLivePayload(data) ||
              pictureUrl(
                data.profilePictureUrl ||
                  (data.userDetails as { profilePictureUrls?: unknown } | undefined)?.profilePictureUrls,
              ),
            timestamp: Date.now(),
          });
        });

        tiktokConnection.on('gift', (data: Record<string, unknown>) => {
          const user = data.user as { displayId?: string; nickname?: string } | undefined;
          const giftDetails = data.giftDetails as { giftName?: string; diamondCount?: number; giftImage?: { url?: unknown } } | undefined;
          const extended = data.extendedGiftInfo as { name?: string; diamond_count?: number; image?: { url_list?: unknown } } | undefined;
          const gift = data.gift as { name?: string; diamond_count?: number; repeat_count?: number; gift_id?: number | string; picture_url?: string } | undefined;

          const giftName = String(data.giftName || giftDetails?.giftName || extended?.name || gift?.name || 'Regalo');
          const diamondUnit = Number(data.diamondCount ?? giftDetails?.diamondCount ?? extended?.diamond_count ?? gift?.diamond_count ?? 1);
          const repeatCount = Number(data.repeatCount || gift?.repeat_count || 1);
          const giftType = typeof data.giftType === 'number' ? data.giftType : null;
          // Ausente cuenta como cierre (regalo de un solo envío). Durante un combo, repeatEnd llega en false.
          const repeatEnd = data.repeatEnd !== false;

          sendEvent({
            type: 'gift',
            id: `${data.msgId || Date.now()}-${data.giftId || gift?.gift_id || 'gift'}-${repeatCount}-${repeatEnd ? 'end' : 'tick'}`,
            uniqueId: String(data.uniqueId || user?.displayId || 'anónimo'),
            nickname: String(data.nickname || user?.nickname || data.uniqueId || 'Anónimo'),
            profilePictureUrl:
              profileFromLivePayload(data) ||
              pictureUrl(
                data.profilePictureUrl ||
                  (data.userDetails as { profilePictureUrls?: unknown } | undefined)?.profilePictureUrls,
              ),
            giftId: (data.giftId as number | string) || gift?.gift_id || '0',
            giftName,
            diamondCount: diamondUnit * repeatCount,
            repeatCount,
            repeatEnd,
            giftType,
            timestamp: Date.now(),
          });
        });

        tiktokConnection.on('streamEnd', () => {
          sendEvent({
            type: 'status',
            status: 'ended',
            message: `El directo de @${username} ha finalizado.`,
            timestamp: Date.now(),
          });
        });

        tiktokConnection.on('disconnected', () => {
          sendEvent({
            type: 'status',
            status: 'disconnected',
            message: 'Desconectado de TikTok Live.',
            timestamp: Date.now(),
          });
        });

        tiktokConnection.on('error', (err: { message?: string; info?: string; exception?: { message?: string } }) => {
          const info = typeof err?.info === 'string' ? err.info : '';
          const detail = err?.exception?.message || err?.message || '';
          const text = [info, detail].filter(Boolean).join(': ') || 'Error en la conexión con TikTok';
          console.error('TikTok connection error:', text);
          // Un mensaje mal decodificado no tumba el directo. El socket sigue abierto.
          const keepsLive = /decoded data|decoding failed|websocket data/i.test(info);
          if (keepsLive) return;
          sendEvent({
            type: 'status',
            status: 'error',
            message: text,
            timestamp: Date.now(),
          });
        });
      } catch (err: unknown) {
        const error = err as Error;
        console.error('Failed to initialize TikTok connection:', error);
        sendEvent({
          type: 'status',
          status: 'error',
          message: error?.message || 'Error al inicializar la conexión',
          timestamp: Date.now(),
        });
      }

      req.signal.addEventListener('abort', () => {
        cleanup();
      });
    },
    cancel() {
      isClosed = true;
      activeStreamCleanupMap.delete(username);
      if (heartbeatInterval) clearInterval(heartbeatInterval);
      if (tiktokConnection) {
        try {
          tiktokConnection.removeAllListeners();
          (tiktokConnection as unknown as { wsClient?: { terminate?: () => void } }).wsClient?.terminate?.();
          tiktokConnection.disconnect().catch(() => {});
        } catch {
          // ignore
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
