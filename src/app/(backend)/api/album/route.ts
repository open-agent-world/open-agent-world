import { homedir } from 'node:os';

import { AlbumError } from '@/libs/album/model';
import { LocalAlbum } from '@/libs/album/server';
import { readUpload, shotId } from '@/libs/album/upload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const album = new LocalAlbum(homedir());
const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
};
const error = (message: string, status: number) =>
  Response.json({ error: message }, { headers, status });

function local(request: Request, url: URL) {
  const host = request.headers.get('host');
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const site = request.headers.get('sec-fetch-site');
  const peer = request.headers.get('x-forwarded-for');
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1])(:\d{1,5})?$/.test(host)) return false;
  if (peer && !/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(peer)) return false;
  if (site && site !== 'same-origin') return false;
  const expected = url.protocol + '//' + host;
  if (referer && !referer.startsWith(expected + '/')) return false;
  // Same-origin image loads and GETs normally carry no Origin header.
  return origin ? origin === expected : request.method === 'GET';
}

async function handle(request: Request) {
  const url = new URL(request.url);
  if (!local(request, url)) return error('仅限本机同源访问相册', 403);
  const query = url.searchParams;
  try {
    if (query.size === 0) {
      if (request.method === 'GET') return Response.json(await album.list(), { headers });
      if (request.method === 'POST') {
        const { shot, png, thumb } = await readUpload(request);
        return Response.json(await album.save(shot, png, thumb), { headers });
      }
    }

    const id = shotId.safeParse(query.get('id'));
    const thumb = query.get('thumb') === '1';
    if (!id.success || query.size !== (thumb ? 2 : 1)) return error('照片编号无效', 400);
    if (request.method === 'GET')
      return new Response(await album.image(id.data, thumb), {
        headers: { ...headers, 'Content-Type': 'image/png' },
      });
    if (request.method === 'DELETE' && !thumb) {
      await album.delete(id.data);
      return Response.json({ ok: true }, { headers });
    }
    return error('不支持的相册请求', 400);
  } catch (cause) {
    if (cause instanceof AlbumError) return error(cause.message, cause.status);
    const code = (cause as { code?: string })?.code;
    if (code === 'ENOSPC' || code === 'EDQUOT') return error('磁盘空间不足，请腾出空间后重试', 507);
    if (code === 'ENOENT') return error('未找到照片，请刷新相册', 404);
    return error('无法读写本机相册，请检查图片文件夹权限后重试', 500);
  }
}

export { handle as DELETE, handle as GET, handle as POST };
