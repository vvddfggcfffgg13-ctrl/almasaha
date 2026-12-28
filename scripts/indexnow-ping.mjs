import fs from 'fs';
import path from 'path';

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const INDEXNOW_KEY = (process.env.INDEXNOW_KEY || 'ac792f5ddcd13d4eecf577e4974dffb9').trim();
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

function extractUrlsFromSitemap(xmlPath) {
  if (!fs.existsSync(xmlPath)) return [];
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const matches = [...xml.matchAll(/<loc>\s*(https:\/\/[^<\s]+)\s*<\/loc>/gi)];
  return Array.from(new Set(matches.map((m) => m[1].trim())));
}

async function main() {
  const siteUrl = (process.env.VITE_SITE_URL || DEFAULT_ORIGIN).trim().replace(/\/+$/, '');
  const host = new URL(siteUrl).hostname;
  const keyLocation = `${siteUrl}/${INDEXNOW_KEY}.txt`;

  const cliUrls = process.argv.slice(2).filter((arg) => /^https:\/\//i.test(arg));
  const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
  const urlList = cliUrls.length > 0 ? cliUrls : extractUrlsFromSitemap(sitemapPath);

  if (urlList.length === 0) {
    console.error('[indexnow] No valid URLs found to submit.');
    process.exit(1);
  }

  const payload = {
    host,
    key: INDEXNOW_KEY,
    keyLocation,
    urlList: urlList.slice(0, 10000),
  };

  console.log(`[indexnow] Submitting ${payload.urlList.length} URL(s) for ${host}...`);
  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  console.log(`[indexnow] Response status: ${res.status} ${res.statusText}`);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (body) console.error('[indexnow] Response body:', body);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[indexnow] Error:', err);
  process.exit(1);
});
