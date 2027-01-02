/**
 * Strict SSRF guard for validating user- or config-supplied external URLs.
 * Only permits http/https URLs targeting public hostnames.
 */
export function validateSafeExternalUrl(rawUrl: string): URL {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('رابط المصدر فارغ.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('صيغة الرابط غير صالحة.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يُسمح فقط بروابط http أو https.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    throw new Error('غير مسموح بالوصول إلى عناوين داخلية أو محلية.');
  }
  return parsed;
}
