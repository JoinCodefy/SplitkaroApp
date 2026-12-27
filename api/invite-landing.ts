function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function handler(
  req: { query?: Record<string, string | string[] | undefined> },
  res: {
    status: (code: number) => { send: (body: string) => void };
    setHeader: (name: string, value: string) => void;
  },
) {
  const rawToken = Array.isArray(req.query?.token) ? req.query?.token[0] : req.query?.token ?? '';
  const safeToken = encodeURIComponent(String(rawToken).trim());
  const redirectTarget = safeToken ? `/join?token=${safeToken}` : '/join';
  const appSchemeUrl = safeToken ? `splitkaro://join?token=${safeToken}` : 'splitkaro://join';

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Join SplitKaro Group</title>
    <meta property="og:title" content="Join my SplitKaro expense group" />
    <meta property="og:description" content="Share expenses effortlessly with friends, roommates, and travel groups. Zero forced signup." />
    <meta http-equiv="refresh" content="0;url=${escapeHtml(redirectTarget)}" />
  </head>
  <body style="font-family:system-ui,sans-serif;padding:32px;text-align:center;background:#f6f8f7;color:#0f172a;">
    <h1 style="color:#059669;">SplitKaro</h1>
    <p>Opening your group invitation...</p>
    <p><a href="${escapeHtml(appSchemeUrl)}" style="color:#059669;font-weight:700;">Open in SplitKaro App</a> · <a href="${escapeHtml(redirectTarget)}" style="color:#0f172a;">Continue in Browser</a></p>
  </body>
</html>`);
}
