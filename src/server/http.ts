import type { ApiError, ErrorCode } from '../shared/types.ts';

export const BODY_LIMIT = 4096;

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export function apiError(
  status: number,
  code: ErrorCode,
  error: string,
  fields?: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  const body: ApiError = fields ? { error, code, fields } : { error, code };
  return jsonResponse(body, status, extraHeaders);
}

export async function readJsonBody(
  req: Request,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; res: Response }> {
  const lenHeader = req.headers.get('content-length');
  if (lenHeader !== null) {
    const len = Number(lenHeader);
    if (!Number.isFinite(len) || len > BODY_LIMIT) {
      return { ok: false, res: apiError(400, 'bad_request', 'Request body too large') };
    }
  }

  let text: string;
  try {
    const buf = await req.arrayBuffer();
    if (buf.byteLength > BODY_LIMIT) {
      return { ok: false, res: apiError(400, 'bad_request', 'Request body too large') };
    }
    text = new TextDecoder().decode(buf);
  } catch {
    return { ok: false, res: apiError(400, 'bad_request', 'Invalid request body') };
  }

  if (text.trim() === '') {
    return { ok: false, res: apiError(400, 'bad_request', 'Empty JSON body') };
  }

  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, res: apiError(400, 'bad_request', 'Body must be a JSON object') };
    }
    return { ok: true, data: data as Record<string, unknown> };
  } catch {
    return { ok: false, res: apiError(400, 'bad_request', 'Malformed JSON') };
  }
}
