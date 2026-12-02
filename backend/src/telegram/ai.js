// Modul AI untuk bot Telegram: daftar provider, pemanggilan API, dan pembacaan jawaban.
// Jawaban selalu diubah menjadi teks biasa; JSON dari API tidak pernah dikirim mentah ke chat.

const BASE = 'https://apiii-xrina.my.id';
export const MAX_INPUT = 4000;

// key = nama command di Telegram (/<key>)
export const PROVIDERS = {
  ai:         { path: '/ai/aicostum', prompt: () => process.env.AI_PROMPT || '' },
  algolia:    { path: '/ai/algolia' },
  blackboxai: { path: '/ai/blackbox-ai' },
  chatbot:    { path: '/ai/chatbot', session: true, search: true },
  chatgpt:    { path: '/ai/chatgpt', image: true },
  clara:      { path: '/ai/clara' },
  darkgpt:    { path: '/ai/darkgpt' },
  deepai:     { path: '/ai/deepai' },
  dravynai:   { path: '/ai/dravyn-ai' },
  ethan:      { path: '/ai/ethan' },
  feelbetter: { path: '/ai/feelbetter' },
  freeai:     { path: '/ai/free-ai' },
  grockai:    { path: '/ai/grockai' },
};

// Urutan cadangan jika provider utama gagal (hanya untuk pesan teks).
export const FALLBACK = ['chatgpt', 'deepai', 'freeai', 'clara', 'grockai', 'ethan', 'dravynai', 'algolia', 'blackboxai', 'darkgpt', 'feelbetter', 'ai'];

// File teks yang boleh dibaca bot.
export const TEXT_EXT = /\.(txt|md|js|mjs|cjs|jsx|ts|tsx|json|csv|py|html|css|xml|log|sql|yml|yaml|java|c|cpp|cs|php|go|rs|rb|sh|ini|toml)$/i;

// Pesan batas pemakaian/upgrade dari provider dianggap gagal agar bot pindah ke provider cadangan.
const LIMIT_PATTERN = /usage limit|upgrade to vip|free limit|limit (has been )?reached|rate limit|quota|batas (pemakaian|penggunaan|harian)/i;

const TEXT_KEYS = ['result', 'answer', 'response', 'reply', 'text', 'message', 'content', 'output', 'data'];
const SESSION_KEYS = ['session', 'session_id', 'sessionId'];

function deepString(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 3) return '';
  for (const k of keys) {
    if (typeof obj[k] === 'string' && obj[k].trim()) return obj[k].trim();
  }
  for (const v of Object.values(obj)) {
    const found = deepString(v, keys, depth + 1);
    if (found) return found;
  }
  return '';
}

// Mengubah respons API (teks, atau JSON) menjadi { text, session } berupa teks biasa.
export function parseAiAnswer(raw) {
  const trimmed = String(raw || '').trim();
  if (!/^[\[{]/.test(trimmed)) return { text: trimmed, session: '' };
  try {
    const json = JSON.parse(trimmed);
    return { text: deepString(json, TEXT_KEYS), session: deepString(json, SESSION_KEYS) };
  } catch {
    return { text: '', session: '' };
  }
}

// Memanggil satu provider. Melempar error jika gagal atau jawaban kosong.
export async function askAi(key, { text, session = '', search = false, image = '' }) {
  const provider = PROVIDERS[key];
  if (!provider) throw Error('Provider tidak dikenal.');
  const query = { text };
  if (provider.prompt && provider.prompt()) query.prompt = provider.prompt();
  if (provider.session && session) query.session = session;
  if (provider.search && search) query.search = 'true';
  if (provider.image && image) query.image = image;
  const url = BASE + provider.path + '?' + Object.entries(query)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const raw = await res.text();
  if (!res.ok) throw Error(`HTTP ${res.status}`);
  const answer = parseAiAnswer(raw);
  if (!answer.text) throw Error('Jawaban kosong.');
  if (LIMIT_PATTERN.test(raw) || LIMIT_PATTERN.test(answer.text)) throw Error('Provider membatasi pemakaian.');
  return answer;
}

// Memisahkan opsi dari teks: session=ID dan search=true|false.
export function splitAiArgs(raw) {
  let text = String(raw || '');
  let session = '';
  let search = false;
  const s = text.match(/(?:^|\s)session[=:]\s*([\w-]+)/i);
  if (s) { session = s[1]; text = text.replace(s[0], ' '); }
  const q = text.match(/(?:^|\s)search[=:]\s*(true|false)/i);
  if (q) { search = q[1].toLowerCase() === 'true'; text = text.replace(q[0], ' '); }
  return { text: text.replace(/\s+/g, " ").trim(), session, search };
}

// Membersihkan pemisah yang kadang dikirim provider sebagai pengganti baris baru.
export function cleanAiText(text) {
  return String(text || '')
    .replace(/(?:-=-n--)+/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

// Membagi teks menjadi potongan yang muat di satu pesan Telegram (maks 4096 karakter).
export function splitForTelegram(text, max = 3900) {
  const parts = [];
  let current = '';
  for (const line of String(text).split('\n')) {
    let piece = line;
    while (piece.length > max) {
      if (current) { parts.push(current); current = ''; }
      parts.push(piece.slice(0, max));
      piece = piece.slice(max);
    }
    const next = current ? current + '\n' + piece : piece;
    if (next.length > max) { parts.push(current); current = piece; } else current = next;
  }
  if (current || !parts.length) parts.push(current);
  return parts;
}

// Mengambil blok kode ``` dari jawaban, beserta nama file jika disebut tepat sebelumnya.
export function extractCodeBlocks(text) {
  const blocks = [];
  const re = /```([\w+.-]*)[ \t]*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 300), m.index);
    const names = [...before.matchAll(/([\w.-]+\.(?:html|htm|css|js|mjs|jsx|ts|json|txt|md|py|php|xml|sql|yml|yaml))/gi)].map((x) => x[1]);
    blocks.push({ lang: m[1].toLowerCase(), code: m[2].replace(/\n$/, ''), name: names.pop() || '' });
  }
  return blocks;
}

const EXT = { html: 'html', htm: 'html', css: 'css', js: 'js', javascript: 'js', mjs: 'js', jsx: 'jsx', ts: 'ts', typescript: 'ts', json: 'json', py: 'py', python: 'py', php: 'php', xml: 'xml', sql: 'sql', md: 'md', markdown: 'md', txt: 'txt', text: 'txt', sh: 'sh', bash: 'sh', yaml: 'yml', yml: 'yml' };

export function blockFileName(block, index) {
  const raw = block.name || `file${index + 1}.${EXT[block.lang] || 'txt'}`;
  return raw.replace(/[^\w.-]/g, '_');
}

// ---- Mode AI: minim pertanyaan, jawab lewat reply ----

// Ditambahkan di depan pesan saat mode AI aktif agar AI tidak banyak bertanya.
export const MODE_INSTRUCTION =
  'Aturan: jangan banyak bertanya. Kerjakan langsung dengan asumsi yang wajar. ' +
  'Hanya jika benar-benar tidak bisa dikerjakan tanpa info tambahan (misalnya nama, tujuan, atau pilihan penting), ' +
  'tulis baris pertama persis "[PERTANYAAN]" lalu maksimal 3 pertanyaan singkat bernomor, tanpa kode atau hasil apa pun. '+
  'Jika diminta membuat file atau kode, WAJIB tulis isinya lengkap di dalam blok kode ``` (jangan hanya menjelaskan) dan sebutkan nama file sebelum tiap blok (contoh: index.html).\n\n';

const QUESTION_MARKER = /^\s*\[\s*PERTANYAAN\s*\]\s*:?\s*/i;

// Menghapus penanda [PERTANYAAN] dari awal jawaban.
export function stripQuestionMarker(text) {
  return String(text || '').replace(QUESTION_MARKER, '').trim();
}

// Mengembalikan teks pertanyaan jika jawaban AI berupa permintaan info tambahan, atau '' jika bukan.
// Penanda [PERTANYAAN] dipakai utama; cadangannya: tanpa kode, pendek, dan berisi 2+ baris tanya.
export function detectQuestions(answer) {
  const text = String(answer || '').trim();
  if (!text) return '';
  if (QUESTION_MARKER.test(text)) return stripQuestionMarker(text);
  if (text.includes('```') || text.length > 1500) return '';
  const questionLines = text.split('\n').filter((l) => l.includes('?')).length;
  return questionLines >= 2 ? text : '';
}

const clip = (s, n) => String(s || '').slice(0, n);

// Menyusun permintaan akhir dari permintaan awal + pertanyaan bot + jawaban pengguna.
export function buildResumeText({ original, questions }, userAnswer) {
  return `Permintaan awal pengguna:\n${clip(original, 2000)}\n\n` +
    `Pertanyaan yang kamu ajukan:\n${clip(questions, 600)}\n\n` +
    `Jawaban pengguna:\n${clip(userAnswer, 700)}\n\n` +
    'Sekarang langsung kerjakan permintaan awal memakai jawaban tersebut. ' +
    'Jangan bertanya lagi; untuk hal yang belum jelas, pakai asumsi yang wajar.';
}

// ---- Pengiriman file ----

// Permintaan eksplisit: "kirim/kasih/berikan/minta ... file/zip/js/html/..."
const EXPLICIT_FILE = /\b(kirim|kasih|berikan|minta)\b[\s\S]*\b(file|zip|js|html|css|json|txt|kode)\b/i;
// Permintaan membuat sesuatu: "buatkan/bikin ... file/script/web/bot/..." atau menyebut nama file.
const CREATE_FILE = /\b(buat\w*|bikin\w*|generate|tulis\w*|susun\w*|rakit\w*)\b[\s\S]*\b(file|zip|script|skrip|kode|code|html|css|js|json|python|php|bot|web|website|halaman|aplikasi|app|project|proyek|template)\b|\b[\w-]+\.(html|css|js|json|py|php|txt|md|zip)\b|\b(file|zip)\b/i;

export const wantsExplicitFile = (text) => EXPLICIT_FILE.test(String(text || ''));
export const wantsCreateFile = (text) => CREATE_FILE.test(String(text || ''));

// Jawaban tanpa blok kode (penjelasannya saja), untuk dikirim sebagai pesan setelah file.
export function stripCodeBlocks(text) {
  return String(text || '').replace(/```[\w+.-]*[ \t]*\n[\s\S]*?```/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

// Menyebut kata "file"/"zip" atau nama file berekstensi -> pengguna jelas minta dokumen.
export const mentionsFile = (text) => /\b(file|zip)\b|\b[\w-]+\.(html|css|js|json|py|php|txt|md|zip)\b/i.test(String(text || ''));

// Menebak ekstensi untuk jawaban tanpa blok kode (mis. HTML mentah).
export function guessAnswerFile(text) {
  const t = String(text || '').trimStart();
  if (/^<!doctype html|^<html[\s>]/i.test(t)) return 'jawaban.html';
  if (/^[{\[][\s\S]*[}\]]\s*$/.test(t)) { try { JSON.parse(t); return 'jawaban.json'; } catch { /* bukan JSON */ } }
  return 'jawaban.txt';
}

// ---- Jawaban terpotong: lanjutkan otomatis ----

const fenceCount = (t) => (String(t || '').match(/```/g) || []).length;

// Jawaban terpotong jika ada blok kode yang dibuka tetapi tidak pernah ditutup.
export const isTruncated = (text) => fenceCount(text) % 2 === 1;

// Menutup blok kode yang menggantung agar tetap bisa diekstrak jadi file.
export const closeFence = (text) => (isTruncated(text) ? String(text).replace(/\s+$/, '') + '\n```' : String(text || ''));

// Permintaan lanjutan: hanya sisa kode, tanpa mengulang dan tanpa penjelasan.
export function buildContinuePrompt(answer) {
  const tail = String(answer || '').slice(-1200);
  return 'Jawaban sebelumnya terpotong di tengah kode. Lanjutkan PERSIS dari karakter terakhir potongan di bawah ini, ' +
    'tanpa mengulang bagian yang sudah ada, tanpa penjelasan, dan tanpa membuka blok kode baru. ' +
    'Tulis hanya sisa kodenya, lalu tutup dengan ``` jika sudah selesai.\n\nPotongan terakhir:\n' + tail;
}

// Menyambung lanjutan ke jawaban lama; membuang pembuka ```lang dan bagian yang tumpang tindih.
export function mergeContinuation(answer, more) {
  let cont = String(more || '').replace(/^\s*```[\w+.-]*[ \t]*\n/, '').replace(/^\s*\n/, '');
  const base = String(answer || '');
  for (let k = Math.min(300, cont.length, base.length); k >= 8; k--) {
    if (base.endsWith(cont.slice(0, k))) { cont = cont.slice(k); break; }
  }
  return base + cont;
}
