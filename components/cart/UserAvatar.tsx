'use client';

import { useMemo, useState } from 'react';

function needsProxy(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return /tiktokcdn|tiktok|muscdn|byteoversea|ibyteimg|tiktokv\.com/i.test(host);
  } catch {
    return false;
  }
}

type LoadMode = 'direct' | 'proxy' | 'fallback';

export default function UserAvatar({
  url,
  name,
  size = 44,
}: {
  url?: string;
  name: string;
  size?: number;
}) {
  const [mode, setMode] = useState<LoadMode>(url ? 'direct' : 'fallback');
  const fallback = useMemo(
    () => `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(name || 'guest')}`,
    [name],
  );

  const src = useMemo(() => {
    if (!url || mode === 'fallback') return fallback;
    if (mode === 'proxy' || needsProxy(url)) {
      return `/api/avatar?url=${encodeURIComponent(url)}`;
    }
    return url;
  }, [url, mode, fallback]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="cart-delivery-avatar"
      referrerPolicy="no-referrer"
      loading="eager"
      onError={() => {
        if (!url) return;
        if (mode === 'direct') setMode('proxy');
        else setMode('fallback');
      }}
    />
  );
}