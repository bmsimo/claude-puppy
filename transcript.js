'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const TRANSCRIPT_ROOT = path.join(os.homedir(), '.claude', 'projects') + path.sep;
const TAIL_BYTES = 256 * 1024;

// Fallback when the Stop payload has no last_assistant_message: tail-read the
// session transcript JSONL and pull the last assistant text block. The
// transcript is flushed asynchronously, so retry once if it's not there yet.
async function lastAssistantText(transcriptPath) {
  if (!transcriptPath) return null;
  const p = path.resolve(String(transcriptPath));
  if (!p.startsWith(TRANSCRIPT_ROOT) || !p.endsWith('.jsonl')) return null;
  for (const delay of [0, 200]) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const text = await readLastAssistant(p).catch(() => null);
    if (text) return text;
  }
  return null;
}

async function readLastAssistant(p) {
  const fh = await fs.open(p, 'r');
  try {
    const { size } = await fh.stat();
    const start = Math.max(0, size - TAIL_BYTES);
    const buf = Buffer.alloc(size - start);
    await fh.read(buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift(); // first line may be cut mid-record
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (entry.type !== 'assistant') continue;
      const content = entry.message && entry.message.content;
      if (!Array.isArray(content)) continue;
      const texts = content.filter((b) => b && b.type === 'text' && b.text && b.text.trim());
      if (texts.length) return texts[texts.length - 1].text;
    }
    return null;
  } finally {
    await fh.close();
  }
}

module.exports = { lastAssistantText };
