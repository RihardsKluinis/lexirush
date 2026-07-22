import { NextRequest } from "next/server";

/**
 * Native-voice TTS proxy.
 *
 * The browser's SpeechSynthesis only has whatever voices the OS ships, so
 * many devices can't speak Japanese or Chinese at all. This route fetches
 * real native audio server-side (no CORS wall) and streams it back as MP3,
 * so the client always has a fallback voice for the collected word set.
 *
 * Text is capped and the language is whitelisted so the route can't be
 * abused as an open proxy. Responses are immutable and long-cached — a
 * given word is only ever fetched upstream once.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TL: Record<string, string> = { ja: "ja", zh: "zh-CN", fr: "fr" };
const MAX_LEN = 500;
const CHUNK = 100; // upstream per-request soft limit

/** split into ≤CHUNK pieces, breaking on punctuation/space where possible */
function chunkText(text: string): string[] {
  const chars = [...text];
  if (chars.length <= CHUNK) return [text];
  const out: string[] = [];
  let buf = "";
  for (const ch of chars) {
    buf += ch;
    const atBreak = /[\s。．！？、，,.!?；;：:]/.test(ch);
    if (buf.length >= CHUNK || (atBreak && buf.length >= CHUNK * 0.6)) {
      out.push(buf);
      buf = "";
    }
  }
  if (buf) out.push(buf);
  return out;
}

async function fetchClip(chunk: string, tl: string, idx: number, total: number, textlen: number): Promise<ArrayBuffer> {
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob" +
    `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}` +
    `&total=${total}&idx=${idx}&textlen=${textlen}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
      "Accept-Language": tl,
      Referer: "https://translate.google.com/",
    },
  });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.arrayBuffer();
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lang = searchParams.get("lang") ?? "";
  const text = (searchParams.get("text") ?? "").trim().slice(0, MAX_LEN);

  const tl = TL[lang];
  if (!tl || !text) {
    return new Response("bad request", { status: 400 });
  }

  try {
    const chunks = chunkText(text);
    const textlen = [...text].length;
    const buffers = await Promise.all(chunks.map((c, i) => fetchClip(c, tl, i, chunks.length, textlen)));
    // ADTS/MP3 frames concatenate cleanly for playback
    const total = buffers.reduce((n, b) => n + b.byteLength, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const b of buffers) {
      merged.set(new Uint8Array(b), offset);
      offset += b.byteLength;
    }
    return new Response(merged, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Length": String(total),
      },
    });
  } catch {
    return new Response("tts upstream failed", { status: 502 });
  }
}
