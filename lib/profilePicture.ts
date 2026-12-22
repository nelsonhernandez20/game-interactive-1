/** Extrae la mejor URL de avatar de un payload de TikTok Live. */
export function profileFromLivePayload(data: Record<string, unknown>): string | undefined {
  const user = data.user as Record<string, unknown> | undefined;
  const userDetails = data.userDetails as Record<string, unknown> | undefined;

  const candidates: unknown[] = [
    data.profilePictureUrl,
    data.avatarThumb,
    user?.profilePictureUrl,
    user?.profilePicture,
    user?.avatarThumb,
    user?.avatarMedium,
    user?.avatarLarger,
    userDetails?.profilePictureUrls,
    userDetails?.profilePictureUrl,
  ];

  for (const value of candidates) {
    const url = unwrapPictureUrl(value);
    if (url) return url;
  }
  return undefined;
}

function unwrapPictureUrl(value: unknown): string | undefined {
  if (typeof value === 'string' && value.startsWith('http')) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = unwrapPictureUrl(item);
      if (found) return found;
    }
  }
  if (value && typeof value === 'object') {
    const record = value as { url?: unknown; urlList?: unknown; mUri?: unknown };
    return unwrapPictureUrl(record.urlList) || unwrapPictureUrl(record.url) || unwrapPictureUrl(record.mUri);
  }
  return undefined;
}