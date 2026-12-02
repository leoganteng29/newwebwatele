import crypto from 'node:crypto';
import TelegramBot from 'node-telegram-bot-api';
import { prisma, io, log } from '../index.js';
import { generateLicenseKey, hashLicenseKey } from '../licenses/crypto.js';
import { PROVIDERS, FALLBACK, MAX_INPUT, TEXT_EXT, askAi, splitAiArgs, cleanAiText, splitForTelegram, extractCodeBlocks, blockFileName, MODE_INSTRUCTION, detectQuestions, stripQuestionMarker, buildResumeText, wantsExplicitFile, wantsCreateFile, stripCodeBlocks, mentionsFile, guessAnswerFile, isTruncated, closeFence, buildContinuePrompt, mergeContinuation } from './ai.js';
import { buildZip, readZip } from './files.js';

const instances = new Map();

const api = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

// Format pesan Telegram: PLAIN (teks biasa), HTML, atau MARKDOWN (Markdown lama Telegram).
const PARSE_MODES = { HTML: 'HTML', MARKDOWN: 'Markdown' };
const PLACEHOLDER = /\{(pushName|username|number|botName|platform|date|time|args|command|prefix)\}/g;

async function callTelegram(token, method, body = {}) {
  const response = await fetch(api(token, method), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!result.ok) throw Error(result.description || `Telegram ${method} gagal.`);
  return result;
}

const defaultMenu = (botName) => ({
  title: botName,
  formatMode: 'HTML',
  subtitle: 'Selamat datang di bot kami!',
  welcomeMessage: '',
  mainMenuDescription: `<blockquote>Welcome To My Bots</blockquote>
  <i>I am a bot created by the LeoVhalzeth project—previously known as Xerovang; some of you might recognize that name if you’ve been playing for a long time.</i>
  <blockquote><strong>｢✧｣ Information Bot</strong></blockquote>
  - Name Bot : XeroAngel MD
  - Developer : LeoVhalzeth
  - Version : 1.0.0
  - Prefix : (/)
  <blockquote><strong>List Fiture</strong></blockquote>
  ⸸ /menu
  ⸸ /myid
  ⸸ /cekid
  ⸸ /tourl
  ⸸ /whois
  ⸸ /admins
  <blockquote><strong>Admin Grup</strong></blockquote>
  ⸸ /ban /unban /kick
  ⸸ /mute /unmute
  ⸸ /promote /demote
  ⸸ /pin /unpin /purge /del
  <blockquote><strong>AI</strong></blockquote>
  ⸸ /ai /chatbot /chatgpt
  ⸸ /algolia /blackboxai /clara /darkgpt
  ⸸ /deepai /dravynai /ethan /feelbetter
  ⸸ /freeai /grockai
  ⸸ /chatbot session=ID pesan (lanjut sesi)
  ⸸ /ceksession (lihat session AI)
  ⸸ kirim zip/js/html (bot kirim file)
  ⸸ /modeai on|off|reset (owner)`,
  helpMessage: 'Gunakan /menu untuk melihat menu.',
  ownerMessage: 'Hubungi owner bot.',
  informationMessage: 'Informasi bot.',
  productMessage: 'Daftar produk.',
  statusMessage: 'Bot aktif.',
  errorMessage: 'Terjadi kesalahan.',
  unknownCommandMessage: 'Command tidak dikenal.',
  footerMessage: 'LEO BOT CONNECTOR',
  maintenanceMessage: 'Bot sedang maintenance.',
  buttons: ['INFORMASI', 'OWNER', 'PRODUK', 'BANTUAN', 'STATUS BOT'].map((name, i) => ({
    id: `default_${i}`,
    name,
    emoji: ['ℹ️', '👤', '🛍️', '❓', '🟢'][i],
    callbackData: `m:${i}`,
    responseText: ['Informasi bot.', 'Hubungi owner bot.', 'Daftar produk.', 'Gunakan /help untuk bantuan.', 'Bot aktif.'][i],
    actionType: 'TEXT',
    position: i,
    enabled: true,
  })),
});

export function encrypt(text) {
  const key = Buffer.from(process.env.ENCRYPTION_KEY || '', 'hex');
  if (key.length !== 32) throw Error('ENCRYPTION_KEY harus berupa 64 karakter hex.');

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);

  return `${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${data.toString('hex')}`;
}

export function decrypt(value) {
  const [iv, tag, data] = value.split('.');
  const key = Buffer.from(process.env.ENCRYPTION_KEY || '', 'hex');
  const dec = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));

  dec.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([dec.update(Buffer.from(data, 'hex')), dec.final()]).toString('utf8');
}

// Mode format dari konfigurasi menu. Config lama tanpa formatMode tetap PLAIN.
function formatModeOf(cfg) {
  const mode = String(cfg?.formatMode || 'PLAIN').toUpperCase();
  return mode === 'HTML' || mode === 'MARKDOWN' ? mode : 'PLAIN';
}

// Nilai dari user (nama, args, dll.) di-escape agar tidak merusak format HTML/Markdown.
// Teks template dari admin tidak di-escape, sehingga admin bisa menulis tag HTML sendiri.
function escapeValue(mode, value) {
  if (mode === 'HTML') {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  if (mode === 'MARKDOWN') {
    return value.replace(/[_*`\[]/g, '\\$&');
  }
  return value;
}

function render(text, ctx, mode = 'PLAIN') {
  let source = String(text || '');
  if (mode !== 'HTML') source = source.replace(/<\/?(?:b|blockquote)>/g, '');
  return source.replace(PLACEHOLDER, (_, key) => escapeValue(mode, String(ctx[key] ?? '')));
}

function plainFallback(text, mode) {
  if (mode === 'HTML') {
    return text
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }
  return text.replace(/\\([_*`\[])/g, '$1');
}

// Kirim pesan dengan parse_mode sesuai format. Jika Telegram menolak format
// (misalnya tag HTML tidak seimbang), pesan dikirim ulang sebagai teks biasa.
async function sendFormatted(bot, chatId, text, mode, options = {}) {
  const parseMode = PARSE_MODES[mode];
  if (!parseMode) return bot.sendMessage(chatId, text, options);

  try {
    return await bot.sendMessage(chatId, text, { ...options, parse_mode: parseMode });
  } catch (error) {
    if (!/can't parse|parse entities|unsupported/i.test(error.message)) throw error;
    console.error('Telegram formatting rejected, sending plain text:', error.message);
    return bot.sendMessage(chatId, plainFallback(text, mode), options);
  }
}

function permitted(permission, senderId, row) {
  if (permission === 'PUBLIC') return true;
  return Boolean(row && isOwner(row, senderId));
}

const telegramId = (value) => String(value ?? '');

function ownerFor(row) {
  return row.telegram?.ownerId || process.env.TELEGRAM_OWNER_ID || '';
}

function isOwner(row, senderId) {
  const expected = ownerFor(row);
  return /^\d{5,20}$/.test(String(expected)) && telegramId(senderId) === String(expected);
}

function fmtDate(date) {
  return date ? new Date(date).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : 'Tidak ada';
}

async function adminOnly(bot, msg, row) {
  if (isOwner(row, msg.from?.id)) return true;

  await bot.sendMessage(msg.chat.id, 'Perintah ini hanya dapat digunakan oleh owner bot.');
  await log(
    row.userId,
    row.id,
    'Admin command ditolak',
    `Telegram /${msg.text?.split(/\s/)[0]?.replace(/^\//, '') || 'command'}`,
  );
  return false;
}

async function createIssuedLicense(botId, subscriber, msg) {
  const expiresDays = Number(process.env.LICENSE_DEFAULT_DAYS || 365);
  if (!Number.isInteger(expiresDays) || expiresDays < 1 || expiresDays > 36500) {
    throw Error('LICENSE_DEFAULT_DAYS harus 1–36500.');
  }
  const expiresAt = new Date(Date.now() + expiresDays * 86400000);

  for (let attempt = 0; attempt < 5; attempt++) {
    const key = generateLicenseKey();
    const username = `LeoUser_${crypto.randomInt(10000, 100000)}`;

    try {
      const license = await prisma.$transaction(async (tx) => {
        const execution = await tx.telegramCommandExecution.create({
          data: {
            botId,
            chatId: telegramId(msg.chat.id),
            messageId: msg.message_id,
            telegramId: subscriber.telegramId,
            command: 'ckey',
          },
        });

        const record = await tx.license.create({
          data: {
            username,
            keyHash: hashLicenseKey(key),
            telegramId: subscriber.telegramId,
            botId,
            status: 'PENDING_DELIVERY',
            expiresAt,
          },
        });

        await tx.telegramCommandExecution.update({
          where: { id: execution.id },
          data: { licenseId: record.id },
        });

        return record;
      });

      return { license, key };
    } catch (error) {
      if (error?.code !== 'P2002') throw error;

      const prior = await prisma.telegramCommandExecution.findUnique({
        where: {
          botId_chatId_messageId: {
            botId,
            chatId: telegramId(msg.chat.id),
            messageId: msg.message_id,
          },
        },
      });
      if (prior) return { duplicate: true };
      if (attempt === 4) throw error;
    }
  }
}

async function handleLicenseCommand(bot, msg, row, command, args) {
  const chatId = msg.chat.id;
  const sender = telegramId(msg.from?.id);

  if (command === 'ckey') {
    const owner = isOwner(row, msg.from?.id);
    const selfService = process.env.LICENSE_SELF_SERVICE === 'true';

    if (!owner && !selfService) {
      await bot.sendMessage(chatId, 'Perintah /ckey hanya tersedia untuk owner bot.');
      await log(row.userId, row.id, 'License issuance ditolak', `Telegram user ${sender}`);
      return true;
    }

    if (!msg.from?.id) {
      await bot.sendMessage(chatId, 'Akun Telegram tidak dapat diverifikasi.');
      return true;
    }

    const subscriber = await prisma.telegramSubscriber.findUnique({
      where: { telegramId_botId: { telegramId: sender, botId: row.id } },
    });

    if (!subscriber) {
      const link = row.telegram?.botUsername ? `\nhttps://t.me/${row.telegram.botUsername}` : '';
      await bot.sendMessage(chatId, `Buka chat pribadi bot ini lalu tekan START sebelum meminta license.${link}`);
      return true;
    }

    await prisma.telegramSubscriber.update({
      where: { id: subscriber.id },
      data: {
        lastActiveAt: new Date(),
        telegramUsername: msg.from.username || subscriber.telegramUsername,
        firstName: msg.from.first_name || subscriber.firstName,
      },
    });

    const since = new Date(Date.now() - 86400000);
    const limit = owner
      ? Math.max(1, Number.parseInt(process.env.LICENSE_OWNER_DAILY_LIMIT || '100', 10) || 100)
      : Math.max(
          1,
          Math.min(10, Number.parseInt(process.env.LICENSE_SELF_SERVICE_DAILY_LIMIT || '1', 10) || 1),
        );

    const count = await prisma.license.count({
      where: { botId: row.id, telegramId: sender, createdAt: { gte: since } },
    });

    if (count >= limit) {
      await log(row.userId, row.id, 'Batas pembuatan license tercapai', `Telegram ${sender}`);
      await bot.sendMessage(
        chatId,
        owner
          ? 'Batas pembuatan license harian owner tercapai.'
          : 'Batas pembuatan license tercapai. Coba lagi setelah 24 jam.',
      );
      return true;
    }

    const privateChat = telegramId(subscriber.privateChatId);
    if (!privateChat || privateChat !== sender) {
      await bot.sendMessage(
        chatId,
        'Chat pribadi belum terverifikasi. Tekan START dari chat pribadi bot terlebih dahulu.',
      );
      return true;
    }

    const issued = await createIssuedLicense(row.id, subscriber, msg);
    if (issued.duplicate) {
      await bot.sendMessage(
        chatId,
        'Perintah ini sudah diproses sebelumnya. Tidak ada license baru yang dibuat.',
      );
      return true;
    }

    const { license, key } = issued;
    const message = `🎉 LICENSE CREATED SUCCESSFULLY!\n\n━━━━━━━━━━━━━━━━━━\n\n👤 USERNAME:\n${license.username}\n\n🔑 LICENSE KEY:\n${key}\n\n━━━━━━━━━━━━━━━━━━\n\nSTATUS: ACTIVE\n\nYour credentials are ready. Enter them on the website to activate your license. Keep them private.`;

    try {
      await bot.sendMessage(privateChat, message);
    } catch (error) {
      await prisma.$transaction([
        prisma.license.update({
          where: { id: license.id },
          data: { status: 'REVOKED', revokedAt: new Date() },
        }),
        prisma.telegramCommandExecution.update({
          where: {
            botId_chatId_messageId: {
              botId: row.id,
              chatId: telegramId(msg.chat.id),
              messageId: msg.message_id,
            },
          },
          data: { status: 'DELIVERY_FAILED' },
        }),
      ]).catch(() => {});

      await log(row.userId, row.id, 'Pengiriman license gagal', `${license.username} · Telegram ${sender}`).catch(() => {});
      await bot
        .sendMessage(
          chatId,
          'Pesan pribadi gagal dikirim. License sementara sudah dinonaktifkan; pastikan Anda sudah menekan START, lalu jalankan /ckey lagi.',
        )
        .catch(() => {});
      return true;
    }

    let finalized = false;
    for (let attempt = 0; attempt < 2 && !finalized; attempt++) {
      try {
        await prisma.$transaction([
          prisma.license.update({ where: { id: license.id }, data: { status: 'ACTIVE' } }),
          prisma.telegramCommandExecution.update({
            where: {
              botId_chatId_messageId: {
                botId: row.id,
                chatId: telegramId(msg.chat.id),
                messageId: msg.message_id,
              },
            },
            data: { status: 'DELIVERED' },
          }),
        ]);
        finalized = true;
      } catch (error) {
        if (attempt === 1) {
          console.error('License delivery finalized but database status update failed:', error.message);
        }
      }
    }

    if (finalized) {
      await log(row.userId, row.id, 'License dibuat dan dikirim', `${license.username} · Telegram ${sender}`).catch(() => {});
      if (telegramId(chatId) !== privateChat) {
        await bot.sendMessage(chatId, 'License berhasil dikirim ke chat pribadi Anda.').catch(() => {});
      }
    } else {
      await bot
        .sendMessage(
          privateChat,
          'Credentials were delivered, but the license status could not be confirmed. Contact the bot owner before activating them.',
        )
        .catch(() => {});
      if (telegramId(chatId) !== privateChat) {
        await bot
          .sendMessage(
            chatId,
            'Pengiriman selesai, tetapi status license belum dapat dikonfirmasi. Hubungi owner bot.',
          )
          .catch(() => {});
      }
    }
    return true;
  }

  if (!['listkey', 'checkkey', 'delkey', 'adddays', 'userlist'].includes(command)) return false;
  if (!(await adminOnly(bot, msg, row))) return true;

  const page = Math.max(1, Math.min(1000, Number.parseInt(args, 10) || 1));
  const take = 10;
  const skip = (page - 1) * take;

  if (command === 'listkey') {
    const rows = await prisma.license.findMany({
      where: { botId: row.id },
      select: { username: true, status: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
    const total = await prisma.license.count({ where: { botId: row.id } });

    await log(row.userId, row.id, 'Daftar license dilihat', `Halaman ${page}`);

    const lines = rows.map((x, i) => {
      const status =
        x.status === 'ACTIVE' && x.expiresAt && x.expiresAt <= new Date() ? 'EXPIRED' : x.status;
      return `${skip + i + 1}. ${x.username} — ${status} — ${fmtDate(x.expiresAt)}`;
    });

    await bot.sendMessage(
      chatId,
      rows.length
        ? `Licenses ${skip + 1}–${skip + rows.length} dari ${total} (halaman ${page}):\n` + lines.join('\n')
        : `Tidak ada license pada halaman ${page}.`,
    );
    return true;
  }

  if (command === 'checkkey') {
    const username = (args.split(/\s+/)[0] || '').slice(0, 64);
    if (!username) {
      await bot.sendMessage(chatId, 'Format: /checkkey USERNAME');
      return true;
    }

    const item = await prisma.license.findFirst({
      where: { username, botId: row.id },
      select: {
        username: true,
        status: true,
        expiresAt: true,
        activatedAt: true,
        revokedAt: true,
        telegramId: true,
        websiteUserId: true,
      },
    });
    const status =
      item?.status === 'ACTIVE' && item.expiresAt && item.expiresAt <= new Date() ? 'EXPIRED' : item?.status;

    await log(row.userId, row.id, 'License diperiksa', username);
    await bot.sendMessage(
      chatId,
      item
        ? `${item.username}\nStatus: ${status}\nBerlaku sampai: ${fmtDate(item.expiresAt)}\nDiaktifkan: ${fmtDate(item.activatedAt)}\nTerhubung ke website: ${item.websiteUserId ? 'Ya' : 'Belum'}`
        : 'Username tidak ditemukan.',
    );
    return true;
  }

  if (command === 'delkey') {
    const username = (args.split(/\s+/)[0] || '').slice(0, 64);
    if (!username) {
      await bot.sendMessage(chatId, 'Format: /delkey USERNAME');
      return true;
    }

    const result = await prisma.license.updateMany({
      where: { botId: row.id, username, status: { not: 'REVOKED' } },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });

    await log(row.userId, row.id, 'License dicabut', username);
    await bot.sendMessage(
      chatId,
      result.count ? 'License dicabut.' : 'License tidak ditemukan atau sudah dicabut.',
    );
    return true;
  }

  if (command === 'adddays') {
    const [username, daysText] = args.split(/\s+/);
    const days = Number.parseInt(daysText, 10);

    if (!username || !/^\d{1,4}$/.test(daysText || '') || days < 1 || days > 3650) {
      await bot.sendMessage(chatId, 'Format: /adddays USERNAME DAYS (1–3650)');
      return true;
    }

    const item = await prisma.license.findFirst({ where: { botId: row.id, username } });
    if (!item || item.status === 'REVOKED') {
      await bot.sendMessage(chatId, 'License tidak ditemukan atau sudah dicabut.');
      return true;
    }

    const base = item.expiresAt && item.expiresAt > new Date() ? item.expiresAt : new Date();
    const expiresAt = new Date(base.getTime() + days * 86400000);

    await prisma.license.update({
      where: { id: item.id },
      data: { expiresAt, status: 'ACTIVE' },
    });

    await log(row.userId, row.id, 'Masa license diperpanjang', `${username} +${days} hari`);
    await bot.sendMessage(chatId, `${username} berlaku sampai ${fmtDate(expiresAt)}.`);
    return true;
  }

  // userlist
  const users = await prisma.telegramSubscriber.findMany({
    where: { botId: row.id },
    select: { telegramId: true, telegramUsername: true, firstName: true, startedAt: true },
    orderBy: { startedAt: 'desc' },
    skip,
    take,
  });
  const total = await prisma.telegramSubscriber.count({ where: { botId: row.id } });

  await log(row.userId, row.id, 'Daftar pengguna Telegram dilihat', `Halaman ${page}`);

  const lines = users.map((u, i) => {
    const username = u.telegramUsername ? `(@${u.telegramUsername})` : '';
    return `${skip + i + 1}. ${u.firstName || '—'} ${username} · ${u.telegramId}`;
  });

  await bot.sendMessage(
    chatId,
    users.length
      ? `Pengguna ${skip + 1}–${skip + users.length} dari ${total} (halaman ${page}):\n` + lines.join('\n')
      : `Tidak ada pengguna pada halaman ${page}.`,
  );
  return true;
}

const PREMIUM_COMMANDS = ['addprem', 'delprem', 'listprem', 'cekprem'];

async function isPremium(botId, senderId) {
  const item = await prisma.telegramPremium.findUnique({
    where: { botId_telegramId: { botId, telegramId: telegramId(senderId) } },
  });
  return Boolean(item && (!item.expiresAt || item.expiresAt > new Date()));
}

// Owner selalu boleh. Permission PREMIUM juga mengizinkan user premium yang masih aktif.
async function canUse(permission, senderId, row) {
  if (permission === 'PREMIUM') return isOwner(row, senderId) || (await isPremium(row.id, senderId));
  return permitted(permission, senderId, row);
}

function premiumStatus(item) {
  if (!item) return 'Bukan premium';
  if (item.expiresAt === null) return 'Premium permanen';
  return item.expiresAt > new Date()
    ? `Premium aktif sampai ${fmtDate(item.expiresAt)}`
    : `Premium habis pada ${fmtDate(item.expiresAt)}`;
}

async function handlePremiumCommand(bot, msg, row, command, args) {
  if (!PREMIUM_COMMANDS.includes(command)) return false;
  const chatId = msg.chat.id;
  if (!(await adminOnly(bot, msg, row))) return true;

  if (command === 'listprem') {
    const page = Math.max(1, Math.min(1000, Number.parseInt(args, 10) || 1));
    const take = 10;
    const skip = (page - 1) * take;

    const items = await prisma.telegramPremium.findMany({
      where: { botId: row.id },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
    const total = await prisma.telegramPremium.count({ where: { botId: row.id } });

    await log(row.userId, row.id, 'Daftar premium dilihat', `Halaman ${page}`);

    const lines = items.map((item, i) => `${skip + i + 1}. ${item.telegramId} — ${premiumStatus(item)}`);
    await bot.sendMessage(
      chatId,
      items.length
        ? `Premium ${skip + 1}–${skip + items.length} dari ${total} (halaman ${page}):\n` + lines.join('\n')
        : `Tidak ada user premium pada halaman ${page}.`,
    );
    return true;
  }

  const [targetText, daysText] = args.split(/\s+/).filter(Boolean);
  const target = /^\d{5,20}$/.test(targetText || '') ? targetText : null;
  const days = daysText === undefined ? null : Number.parseInt(daysText, 10);
  const daysValid = daysText === undefined || (/^\d{1,4}$/.test(daysText) && days >= 1 && days <= 3650);

  if (!target || (command === 'addprem' && !daysValid)) {
    const usage = {
      addprem: 'Format: /addprem TELEGRAM_ID [DAYS]\nKosongkan DAYS untuk premium tanpa batas waktu (1–3650 hari).',
      delprem: 'Format: /delprem TELEGRAM_ID',
      cekprem: 'Format: /cekprem TELEGRAM_ID',
    }[command];
    await bot.sendMessage(chatId, usage);
    return true;
  }

  const where = { botId_telegramId: { botId: row.id, telegramId: target } };

  if (command === 'cekprem') {
    const item = await prisma.telegramPremium.findUnique({ where });
    await bot.sendMessage(chatId, `${target}: ${premiumStatus(item)}`);
    return true;
  }

  if (command === 'delprem') {
    const result = await prisma.telegramPremium.deleteMany({ where: { botId: row.id, telegramId: target } });

    await log(row.userId, row.id, 'Premium dicabut', target);
    await bot.sendMessage(
      chatId,
      result.count ? `${target} dihapus dari daftar premium.` : `${target} bukan user premium.`,
    );
    return true;
  }

  // addprem
  const existing = await prisma.telegramPremium.findUnique({ where });
  const permanent = daysText === undefined || (existing !== null && existing.expiresAt === null);
  const base = existing?.expiresAt && existing.expiresAt > new Date() ? existing.expiresAt : new Date();
  const expiresAt = permanent ? null : new Date(base.getTime() + days * 86400000);

  const saved = await prisma.telegramPremium.upsert({
    where,
    create: { botId: row.id, telegramId: target, expiresAt },
    update: { expiresAt },
  });

  await log(row.userId, row.id, 'Premium ditambahkan', `${target} ${permanent ? 'permanen' : `+${days} hari`}`);
  await bot.sendMessage(chatId, `${target} sekarang premium. ${premiumStatus(saved)}.`);
  return true;
}

// ---------- Info, grup, dan moderasi (gaya Rose) ----------

const GROUP_TYPES = ['group', 'supergroup'];
const ADMIN_STATUSES = ['creator', 'administrator'];
const INFO_COMMANDS = ['myid', 'cekid', 'tourl', 'whois', 'admins'];
const MODERATION_COMMANDS = ['ban', 'unban', 'kick', 'mute', 'unmute', 'promote', 'demote', 'pin', 'unpin', 'purge', 'del'];
const FEATURE_COMMANDS = [...INFO_COMMANDS, ...MODERATION_COMMANDS];

const ALL_PERMISSIONS = {
  can_send_messages: true,
  can_send_audios: true,
  can_send_documents: true,
  can_send_photos: true,
  can_send_videos: true,
  can_send_video_notes: true,
  can_send_voice_notes: true,
  can_send_polls: true,
  can_send_other_messages: true,
  can_add_web_page_previews: true,
  can_invite_users: true,
};
const NO_PERMISSIONS = Object.fromEntries(Object.keys(ALL_PERMISSIONS).map((key) => [key, false]));

const displayName = (user) => [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'Tanpa nama';

// Target: pesan yang di-reply, atau ID numerik sebagai argumen pertama.
function resolveTarget(msg, args) {
  const reply = msg.reply_to_message;
  if (reply?.from) return { user: reply.from, messageId: reply.message_id, rest: args.trim() };

  const [first, ...rest] = args.trim().split(/\s+/).filter(Boolean);
  if (first && /^\d{5,20}$/.test(first)) {
    return { user: { id: Number(first) }, messageId: null, rest: rest.join(' ') };
  }
  return null;
}

function pickMedia(message) {
  if (message.photo?.length) return message.photo[message.photo.length - 1];
  return message.document || message.video || message.audio || message.voice || message.animation || message.sticker || null;
}

async function requireGroup(bot, msg) {
  if (GROUP_TYPES.includes(msg.chat?.type)) return true;
  await bot.sendMessage(msg.chat.id, 'Perintah ini hanya bisa digunakan di grup.');
  return false;
}

async function requireGroupAdmin(bot, token, msg, row) {
  if (!(await requireGroup(bot, msg))) return false;
  if (isOwner(row, msg.from?.id)) return true;

  const member = await callTelegram(token, 'getChatMember', {
    chat_id: msg.chat.id,
    user_id: msg.from?.id,
  }).then((r) => r.result);

  if (ADMIN_STATUSES.includes(member.status)) return true;
  await bot.sendMessage(msg.chat.id, 'Perintah ini hanya untuk admin grup.');
  return false;
}

async function handleFeatureCommand(bot, token, botId, msg, row, command, args) {
  if (!FEATURE_COMMANDS.includes(command)) return false;

  const chatId = msg.chat.id;
  const reply = msg.reply_to_message;
  const usage = async (text) => {
    await bot.sendMessage(chatId, text);
    return true;
  };

  if (command === 'myid') {
    return usage(`ID Telegram Anda: ${msg.from?.id ?? 'tidak diketahui'}`);
  }

  if (command === 'cekid') {
    const lines = [`Chat ID: ${chatId}`, `Tipe chat: ${msg.chat.type}`, `ID Anda: ${msg.from?.id ?? '-'}`];
    if (reply?.from) lines.push(`ID pengguna yang di-reply: ${reply.from.id}`);
    return usage(lines.join('\n'));
  }

  if (command === 'tourl') {
    const media = reply && pickMedia(reply);
    if (!media) return usage('Reply pesan berisi foto, video, audio, dokumen, atau stiker, lalu kirim /tourl.');

    const base = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '');
    if (!base) throw Error('PUBLIC_API_URL belum diatur di server.');

    const file = await callTelegram(token, 'getFile', { file_id: media.file_id }).then((r) => r.result);
    if (!file.file_path) throw Error('File tidak tersedia di server Telegram.');

    return usage(`${base}/api/telegram/file/${botId}/${encodeURIComponent(media.file_id)}`);
  }

  if (command === 'whois') {
    const target = resolveTarget(msg, args);
    const user = target?.user ?? msg.from;
    if (!user?.id) return usage('Pengguna tidak dikenali.');

    const lines = [
      `Nama: ${displayName(user)}`,
      `Username: ${user.username ? `@${user.username}` : '-'}`,
      `ID: ${user.id}`,
    ];
    if (GROUP_TYPES.includes(msg.chat.type)) {
      const member = await callTelegram(token, 'getChatMember', { chat_id: chatId, user_id: user.id })
        .then((r) => r.result)
        .catch(() => null);
      if (member) lines.push(`Status di grup: ${member.status}`);
    }
    return usage(lines.join('\n'));
  }

  if (command === 'admins') {
    if (!(await requireGroup(bot, msg))) return true;
    const list = await callTelegram(token, 'getChatAdministrators', { chat_id: chatId }).then((r) => r.result);
    const lines = list.map((m, i) => {
      const username = m.user.username ? ` (@${m.user.username})` : '';
      const role = m.status === 'creator' ? 'Pemilik grup' : 'Admin';
      return `${i + 1}. ${displayName(m.user)}${username} — ${role}`;
    });
    return usage(lines.length ? `Admin grup:\n${lines.join('\n')}` : 'Tidak ada admin yang terdaftar.');
  }

  // Sisanya adalah command moderasi: harus di grup dan pengirimnya admin grup.
  if (!(await requireGroupAdmin(bot, token, msg, row))) return true;

  if (command === 'del') {
    if (!reply) return usage('Reply pesan yang ingin dihapus, lalu kirim /del.');
    await callTelegram(token, 'deleteMessage', { chat_id: chatId, message_id: reply.message_id });
    await callTelegram(token, 'deleteMessage', { chat_id: chatId, message_id: msg.message_id }).catch(() => {});
    return true;
  }

  if (command === 'purge') {
    if (!reply) return usage('Reply pesan pertama yang ingin dihapus, lalu kirim /purge.');
    const ids = [];
    for (let id = reply.message_id; id <= msg.message_id && ids.length < 100; id++) ids.push(id);
    await callTelegram(token, 'deleteMessages', { chat_id: chatId, message_ids: ids });
    return true;
  }

  if (command === 'unpin') {
    await callTelegram(token, 'unpinChatMessage', reply ? { chat_id: chatId, message_id: reply.message_id } : { chat_id: chatId });
    return usage('Pesan disematkan dilepas.');
  }

  if (command === 'pin') {
    if (!reply) return usage('Reply pesan yang ingin disematkan, lalu kirim /pin.');
    await callTelegram(token, 'pinChatMessage', { chat_id: chatId, message_id: reply.message_id, disable_notification: true });
    return usage('Pesan disematkan.');
  }

  // Command yang membutuhkan target (reply atau USER_ID).
  const target = resolveTarget(msg, args);
  if (!target) return usage(`Format: /${command} dengan reply ke pesan pengguna, atau /${command} USER_ID`);

  const uid = target.user.id;
  if (telegramId(uid) === ownerFor(row)) return usage('Tidak dapat memproses owner bot.');

  const name = `${displayName(target.user)} (${uid})`;
  const base = { chat_id: chatId, user_id: uid };

  if (command === 'ban') {
    await callTelegram(token, 'banChatMember', base);
    return usage(`${name} di-ban dari grup.`);
  }
  if (command === 'unban') {
    await callTelegram(token, 'unbanChatMember', { ...base, only_if_banned: true });
    return usage(`${name} dapat bergabung kembali.`);
  }
  if (command === 'kick') {
    await callTelegram(token, 'banChatMember', base);
    await callTelegram(token, 'unbanChatMember', { ...base, only_if_banned: true });
    return usage(`${name} dikeluarkan dari grup.`);
  }
  if (command === 'mute') {
    await callTelegram(token, 'restrictChatMember', { ...base, permissions: NO_PERMISSIONS });
    return usage(`${name} dibisukan.`);
  }
  if (command === 'unmute') {
    await callTelegram(token, 'restrictChatMember', { ...base, permissions: ALL_PERMISSIONS });
    return usage(`${name} tidak lagi dibisukan.`);
  }
  if (command === 'promote') {
    await callTelegram(token, 'promoteChatMember', {
      ...base,
      can_manage_chat: true,
      can_delete_messages: true,
      can_restrict_members: true,
      can_pin_messages: true,
      can_invite_users: true,
    });
    return usage(`${name} dijadikan admin.`);
  }
  if (command === 'demote') {
    await callTelegram(token, 'promoteChatMember', {
      ...base,
      can_manage_chat: false,
      can_delete_messages: false,
      can_restrict_members: false,
      can_pin_messages: false,
      can_invite_users: false,
    });
    return usage(`${name} tidak lagi menjadi admin.`);
  }

  return false;
}

// Proxy file Telegram: token bot tidak pernah ditampilkan ke pengguna.
export async function handleTelegramFile(req, res) {
  const fileId = String(req.params.fileId || '');
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return res.sendStatus(400);

  const session = await prisma.telegramSession.findUnique({ where: { botId: req.params.botId } });
  if (!session) return res.sendStatus(404);

  const token = decrypt(session.encryptedToken);
  const file = await callTelegram(token, 'getFile', { file_id: fileId })
    .then((r) => r.result)
    .catch(() => null);
  if (!file?.file_path) return res.sendStatus(404);

  const upstream = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
  if (!upstream.ok) return res.sendStatus(502);

  res.set('content-type', upstream.headers.get('content-type') || 'application/octet-stream');
  res.set('cache-control', 'public, max-age=3600');
  res.send(Buffer.from(await upstream.arrayBuffer()));
}

const aiLastUse = new Map();   // `${botId}:${userId}` -> waktu terakhir (cooldown)
const aiMode = new Map();      // `${botId}:${chatId}` -> provider untuk mode AI
const aiSessions = new Map();  // `${botId}:${chatId}` -> { provider, session }
const aiKey = (botId, chatId) => `${botId}:${telegramId(chatId)}`;
// Pertanyaan bot yang menunggu balasan (reply): `${botId}:${chatId}:${messageId}` -> konteks permintaan.
const aiPending = new Map();
const PENDING_TTL = 60 * 60 * 1000;
const pendingKey = (botId, chatId, messageId) => `${aiKey(botId, chatId)}:${messageId}`;
function prunePending() {
  const now = Date.now();
  for (const [k, v] of aiPending) if (now - v.at > PENDING_TTL) aiPending.delete(k);
  while (aiPending.size > 500) aiPending.delete(aiPending.keys().next().value);
}
async function sendFile(bot, chatId, name, buffer, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption.slice(0, 900));
  form.append('document', new Blob([buffer]), name);
  const res = await fetch(api(bot.leoToken, 'sendDocument'), { method: 'POST', body: form });
  const result = await res.json();
  if (!result.ok) throw Error(result.description || 'Gagal mengirim file.');
  return result;
}
// Jawaban dikirim sebagai beberapa pesan bila panjang; sangat panjang dikirim sebagai file.
async function aiReply(bot, chatId, text) {
  const clean = cleanAiText(text) || 'Tidak ada jawaban.';
  const parts = splitForTelegram(clean);
  if (parts.length > 6) return sendFile(bot, chatId, 'jawaban.txt', Buffer.from(clean, 'utf8'), 'Jawaban panjang dikirim sebagai file.');
  for (const part of parts) await bot.sendMessage(chatId, part);
}
// Permintaan "kirim file/zip/js/html": blok kode dijadikan file (atau zip).
async function sendRequestedFiles(bot, chatId, answer, wantZip) {
  const blocks = extractCodeBlocks(answer);
  if (!blocks.length) return sendFile(bot, chatId, guessAnswerFile(answer), Buffer.from(answer, 'utf8'), 'Berikut isinya dalam bentuk file.');
  if (wantZip || blocks.length > 1) {
    const files = blocks.map((b, i) => ({ name: blockFileName(b, i), data: Buffer.from(b.code, 'utf8') }));
    return sendFile(bot, chatId, 'project.zip', buildZip(files), 'Berisi: ' + files.map((f) => f.name).join(', '));
  }
  const [block] = blocks;
  return sendFile(bot, chatId, blockFileName(block, 0), Buffer.from(block.code, 'utf8'), 'Berikut file-nya.');
}

async function telegramFileBuffer(token, fileId) {
  const info = (await callTelegram(token, 'getFile', { file_id: fileId })).result;
  if (!info?.file_path) throw Error('File Telegram tidak ditemukan.');
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${info.file_path}`);
  if (!res.ok) throw Error('Gagal mengunduh file dari Telegram.');
  return Buffer.from(await res.arrayBuffer());
}

// Satu jalur untuk semua provider AI: command, mode AI, gambar, dan file teks.
async function runAi({ bot, token, row, msg, providerKey, raw, fromMode, resume = null }) {
  const chatId = msg.chat.id;
  const key = aiKey(row.id, chatId);
  try {
    if (fromMode && !resume) {
      const last = aiLastUse.get(aiKey(row.id, msg.from?.id)) || 0;
      if (Date.now() - last < 3000) return; // mode AI diam saat cooldown agar tidak spam
    }
    aiLastUse.set(aiKey(row.id, msg.from?.id), Date.now());

    const parsed = splitAiArgs(raw);
    let text = parsed.text;
    let provider = providerKey;
    let session = parsed.session;
    const stored = aiSessions.get(key);
    if (!session && fromMode && stored && stored.provider === provider) session = stored.session;

    let image = '';
    if (resume) {
      // Jawaban atas pertanyaan bot: permintaan awal + jawaban langsung dikerjakan.
      text = buildResumeText(resume, parsed.text);
      provider = resume.provider;
      image = resume.image || '';
    } else {
      const photo = msg.photo?.length ? msg.photo[msg.photo.length - 1] : null;
      const doc = msg.document || null;
      if (doc) {
        const name = doc.file_name || 'file.txt';
        const isZip = /\.zip$/i.test(name);
        const limit = isZip ? 1024 * 1024 : 200 * 1024;
        if ((!isZip && !TEXT_EXT.test(name)) || (doc.file_size || 0) > limit) {
          return aiReply(bot, chatId, 'Format file belum didukung. Kirim file teks (.txt, .js, .json, .html, dll.) maks 200 KB, file .zip maks 1 MB, atau kirim gambar.');
        }
        const buf = await telegramFileBuffer(token, doc.file_id);
        if (isZip) {
          let entries;
          try { entries = readZip(buf); } catch { return aiReply(bot, chatId, 'File zip tidak bisa dibaca. Pastikan file tidak rusak.'); }
          const content = entries
            .filter((f) => TEXT_EXT.test(f.name))
            .slice(0, 20)
            .map((f) => `--- ${f.name} ---\n${f.data.toString('utf8').slice(0, 1500)}`)
            .join('\n\n')
            .slice(0, 3000);
          if (!content) return aiReply(bot, chatId, 'Zip ini tidak berisi file teks yang bisa dibaca (.js, .html, .json, dll.).');
          text = `Isi zip ${name}:\n${content}\n\n${text || 'Jelaskan isi zip ini.'}`;
        } else {
          const content = buf.toString('utf8').slice(0, 3000);
          text = `Isi file ${name}:\n${content}\n\n${text || 'Jelaskan isi file ini.'}`;
        }
      }
      if (photo) {
        if (!process.env.PUBLIC_API_URL) return aiReply(bot, chatId, 'Fitur gambar belum aktif: PUBLIC_API_URL belum diisi di server.');
        image = `${process.env.PUBLIC_API_URL}/api/telegram/file/${row.id}/${encodeURIComponent(photo.file_id)}`;
        provider = 'chatgpt';
        text = text || 'Jelaskan gambar ini.';
      }
      if (!text) return aiReply(bot, chatId, 'Tulis pesan atau pertanyaannya.');
      if (text.length > MAX_INPUT) return aiReply(bot, chatId, `Pesan maksimal ${MAX_INPUT} karakter.`);
    }

    const askText = fromMode && !resume ? MODE_INSTRUCTION + text : text;
    const opts = (p) => ({
      text: askText,
      session: PROVIDERS[p].session ? session : '',
      search: parsed.search,
      image: PROVIDERS[p].image ? image : '',
    });
    let result = null;
    let used = provider;
    // 1) provider yang diminta, dengan percobaan ulang sekali
    for (let attempt = 0; attempt < 2 && !result; attempt++) {
      try { result = await askAi(provider, opts(provider)); } catch (e) { console.error('AI ' + provider + ' gagal:', e.message); }
    }
    // 2) provider cadangan berjalan paralel; yang pertama berhasil dipakai (hanya untuk pesan teks)
    if (!result && !image) {
      const others = FALLBACK.filter((p) => p !== provider);
      try {
        const winner = await Promise.any(others.map((p) => askAi(p, opts(p)).then((r) => ({ r, p }))));
        result = winner.r;
        used = winner.p;
      } catch (e) {
        console.error('Semua provider cadangan gagal.');
      }
    }
    // 3) gambar: coba chatgpt sekali lagi
    if (!result && image) {
      try { result = await askAi('chatgpt', opts('chatgpt')); used = 'chatgpt'; } catch (e) { console.error('AI chatgpt (gambar) gagal:', e.message); }
    }
    if (!result) return aiReply(bot, chatId, 'Maaf, AI sedang sibuk. Pesan kamu sudah diterima, coba kirim lagi sebentar lagi.');

    const request = resume ? `${resume.request} ${parsed.text}` : parsed.text;
    const explicitFile = wantsExplicitFile(request);
    const wantsZip = /\bzip\b/i.test(request);
    let answer = cleanAiText(result.text);
    // Jawaban terpotong di tengah kode: minta lanjutannya otomatis (maks 5 kali) lalu sambung.
    for (let i = 0; i < 5 && isTruncated(answer); i++) {
      let more = null;
      for (let attempt = 0; attempt < 2 && !more; attempt++) {
        try { more = await askAi(used, { text: buildContinuePrompt(answer) }); } catch (e) { console.error('AI lanjutan gagal:', e.message); }
      }
      if (!more) break;
      const merged = mergeContinuation(answer, cleanAiText(more.text));
      if (merged === answer) break;
      answer = merged;
    }
    answer = closeFence(answer);
    const hasSession = Boolean(PROVIDERS[used].session && result.session);
    if (hasSession) aiSessions.set(key, { provider: used, session: result.session });

    // Mode AI: jika AI butuh info tambahan, kirim pertanyaannya; pengguna menjawab dengan reply.
    if (fromMode && !resume) {
      const questions = detectQuestions(answer);
      if (questions) {
        const parts = splitForTelegram(questions + '\n\n↩️ Balas (reply) pesan ini dengan jawabanmu, nanti langsung saya kerjakan.');
        const pending = {
          original: text,
          request: parsed.text,
          questions,
          provider: used,
          image,
          userId: telegramId(msg.from?.id),
          at: Date.now(),
        };
        prunePending();
        for (const part of parts.slice(0, 3)) {
          const sent = await bot.sendMessage(chatId, part);
          const id = sent?.result?.message_id;
          if (id) aiPending.set(pendingKey(row.id, chatId, id), pending);
        }
        await log(row.userId, row.id, 'Command executed', `Telegram AI ${used} (mode, tanya)`).catch((e) => console.error('Log AI gagal:', e.message));
        return;
      }
    }
    if (fromMode) answer = stripQuestionMarker(answer) || answer;
    if (resume) aiPending.delete(resume.key);
    if (hasSession) answer += `\n\nSession: ${result.session}\nLanjutkan dengan: /${used} session=${result.session} <pesan>`;
    // File dikirim sebagai dokumen jika diminta eksplisit, diminta "buatkan ..." dan ada kode,
    // atau (mode AI) kodenya panjang sehingga tidak enak dibaca sebagai pesan.
    const blocks = extractCodeBlocks(answer);
    const codeLen = blocks.reduce((n, b) => n + b.code.length, 0);
    // Selalu file: diminta eksplisit; ada kode + diminta membuat; mode AI dengan kode >= 150 karakter;
    // atau menyebut "file/zip/nama.ext" walau AI menjawab tanpa blok kode.
    const wantsFile = explicitFile
      || (blocks.length > 0 && (wantsCreateFile(request) || (fromMode && codeLen >= 150)))
      || (blocks.length === 0 && mentionsFile(request));
    if (wantsFile) {
      try {
        await sendRequestedFiles(bot, chatId, answer, wantsZip);
        // Penjelasan (di luar blok kode) tetap dikirim sebagai pesan singkat.
        const note = blocks.length ? stripCodeBlocks(answer) : '';
        if (note) await aiReply(bot, chatId, note).catch(() => {});
      } catch (e) {
        console.error('Kirim file gagal:', e.message);
        await aiReply(bot, chatId, answer);
      }
    } else {
      await aiReply(bot, chatId, answer);
    }
    await log(row.userId, row.id, 'Command executed', `Telegram AI ${used}${fromMode ? ' (mode)' : ''}`).catch((e) => console.error('Log AI gagal:', e.message));
  } catch (e) {
    console.error('AI command failed:', e);
    await aiReply(bot, chatId, `Terjadi kesalahan saat memproses AI (${String(e.message || e).slice(0, 120)}). Coba lagi.`).catch(() => {});
  }
}

async function handleModeAi(bot, msg, row, args) {
  if (!(await adminOnly(bot, msg, row))) return true;
  const chatId = msg.chat.id;
  const key = aiKey(row.id, chatId);
  const [action, name] = String(args || '').trim().toLowerCase().split(/\s+/);
  const providers = Object.keys(PROVIDERS).filter((k) => k !== 'ai').join(', ');
  if (action === 'on') {
    const provider = name || 'chatbot';
    if (!PROVIDERS[provider] || provider === 'ai') {
      await bot.sendMessage(chatId, `Provider tidak dikenal. Pilih salah satu: ${providers}`);
      return true;
    }
    aiMode.set(key, provider);
    await bot.sendMessage(chatId, `Mode AI aktif (${provider}). Bot akan membalas pesan tanpa prefix dan langsung mengerjakan. Jika perlu info tambahan, bot bertanya dan kamu jawab dengan reply pesan pertanyaannya. Kirim /modeai off untuk mematikan.`);
    await log(row.userId, row.id, 'Mode AI diaktifkan', `Telegram ${provider}`);
    return true;
  }
  if (action === 'off') {
    aiMode.delete(key);
    await bot.sendMessage(chatId, 'Mode AI dimatikan.');
    await log(row.userId, row.id, 'Mode AI dimatikan', 'Telegram');
    return true;
  }
  if (action === 'reset') {
    aiSessions.delete(key);
    await bot.sendMessage(chatId, 'Session AI di chat ini sudah direset.');
    return true;
  }
  const current = aiMode.get(key);
  await bot.sendMessage(chatId, current
    ? `Mode AI aktif (${current}). Kirim /modeai off untuk mematikan, /modeai reset untuk menghapus session.`
    : `Mode AI nonaktif. Gunakan /modeai on [provider]. Provider: ${providers}`);
  return true;
}

// Dipanggil dari command bot (/ai, /chatbot, /chatgpt, /modeai, dst).
async function handleCekSession(bot, msg, row) {
  const chatId = msg.chat.id;
  const key = aiKey(row.id, chatId);
  const mode = aiMode.get(key);
  const sess = aiSessions.get(key);
  const lines = [`Mode AI: ${mode ? `aktif (${mode})` : 'nonaktif'}`];
  if (sess) {
    lines.push(`Session terakhir: ${sess.session} (provider ${sess.provider})`);
    lines.push(`Lanjutkan: /${sess.provider} session=${sess.session} <pesan>`);
    lines.push(mode ? 'Atau kirim pesan biasa, karena mode AI aktif.' : 'Aktifkan /modeai on untuk melanjutkan otomatis.');
    lines.push('Reset session: /modeai reset');
  } else {
    lines.push('Session: belum ada di chat ini. Mulai dengan /chatbot <pesan>.');
  }
  await aiReply(bot, chatId, lines.join('\n'));
  return true;
}

async function handleAiCommand(bot, token, msg, row, command, args) {
  if (command === 'modeai') return handleModeAi(bot, msg, row, args);
  if (command === 'ceksession') return handleCekSession(bot, msg, row);
  if (!PROVIDERS[command]) return false;
  await runAi({ bot, token, row, msg, providerKey: command, raw: args, fromMode: false });
  return true;
}

// Dipanggil dari event 'message': teks tanpa prefix (mode AI), gambar, dan file.
async function handleIncomingAi(bot, token, botId, msg) {
  if (!msg.from?.id || msg.from.is_bot) return;
  const hasText = typeof msg.text === 'string';
  const hasMedia = Boolean(msg.photo?.length || msg.document);
  const raw = hasText ? msg.text : (msg.caption || '');
  if (!hasText && !hasMedia) return;
  if (hasText && raw.startsWith('/')) return; // command ditangani onText
  const row = await prisma.bot.findUnique({ where: { id: botId }, select: { id: true, userId: true, enabled: true } });
  if (!row?.enabled) return;
  const cmd = raw.match(/^\/([a-z]+)(?:@\w+)?\s*([\s\S]*)$/i);
  if (cmd) {
    const name = cmd[1].toLowerCase();
    if (hasMedia && PROVIDERS[name]) {
      await runAi({ bot, token, row, msg, providerKey: name, raw: cmd[2], fromMode: false });
    }
    return;
  }
  const mode = aiMode.get(aiKey(botId, msg.chat.id));
  if (mode) {
    // Reply ke pertanyaan bot (dari pengguna yang sama) -> langsung dikerjakan dengan konteks awal.
    const repliedId = msg.reply_to_message?.message_id;
    if (hasText && repliedId) {
      const key = pendingKey(botId, msg.chat.id, repliedId);
      const pending = aiPending.get(key);
      if (pending && Date.now() - pending.at <= PENDING_TTL && pending.userId === telegramId(msg.from.id)) {
        return runAi({ bot, token, row, msg, providerKey: pending.provider, raw, fromMode: true, resume: { ...pending, key } });
      }
    }
    return runAi({ bot, token, row, msg, providerKey: mode, raw, fromMode: true });
  }
  // File tanpa command dan tanpa mode AI: beri petunjuk singkat.
  if (msg.document && (/\.zip$/i.test(msg.document.file_name || '') || TEXT_EXT.test(msg.document.file_name || ''))) {
    await bot.sendMessage(msg.chat.id, 'Untuk membaca file ini, kirim dengan caption /chatbot <pertanyaan>, atau aktifkan /modeai on.');
  }
}

async function setupInstance(botId, token) {
  if (instances.has(botId)) return instances.get(botId);

  const bot = new TelegramBot(token, { polling: false, webHook: false });
  bot.leoToken = token;

  // Keep v1 onText/processUpdate dispatch while using Node fetch for outbound calls; the legacy request transport is not invoked.
  bot.sendMessage = (chatId, text, options = {}) =>
    callTelegram(token, 'sendMessage', { chat_id: chatId, text, ...options });
  bot.sendPhoto = (chatId, photo, options = {}) =>
    callTelegram(token, 'sendPhoto', { chat_id: chatId, photo, ...options });
  bot.sendDocument = (chatId, document, options = {}) =>
    callTelegram(token, 'sendDocument', { chat_id: chatId, document, ...options });
  bot.answerCallbackQuery = (id, options = {}) =>
    callTelegram(token, 'answerCallbackQuery', { callback_query_id: id, ...options });

  bot.onText(/^\/([A-Za-z][A-Za-z0-9_]{0,31})(?:@\w+)?(?:\s+([\s\S]*))?$/, async (msg, match) => {
    try {
      const row = await prisma.bot.findUnique({
        where: { id: botId },
        include: { commands: true, settings: true, menu: true, telegram: true },
      });
      if (!row?.enabled) return;

      const command = match[1].toLowerCase();
      const args = (match[2] || '').trim();

      if (msg.from?.id) {
        await prisma.telegramSubscriber.updateMany({
          where: { telegramId: telegramId(msg.from.id), botId },
          data: { lastActiveAt: new Date() },
        });
      }

      if (await handleLicenseCommand(bot, msg, row, command, args)) return;
      if (await handlePremiumCommand(bot, msg, row, command, args)) return;
      if (await handleFeatureCommand(bot, token, botId, msg, row, command, args)) return;
      if (await handleAiCommand(bot, token, msg, row, command, args)) return;

      if (
        command === 'start' &&
        msg.chat?.type === 'private' &&
        telegramId(msg.chat.id) === telegramId(msg.from?.id)
      ) {
        await prisma.telegramSubscriber.upsert({
          where: { telegramId_botId: { telegramId: telegramId(msg.from.id), botId } },
          create: {
            telegramId: telegramId(msg.from.id),
            telegramUsername: msg.from.username || null,
            firstName: msg.from.first_name || null,
            privateChatId: telegramId(msg.chat.id),
            botId,
          },
          update: {
            telegramUsername: msg.from.username || null,
            firstName: msg.from.first_name || null,
            privateChatId: telegramId(msg.chat.id),
            lastActiveAt: new Date(),
          },
        });
      }

      // Menu Telegram diatur dari kode (defaultMenu), tidak dari database.
      const cfg = defaultMenu(row.name);
      const mode = formatModeOf(cfg);
      const ctx = {
        pushName: msg.from?.first_name || '',
        username: msg.from?.username || '',
        number: String(msg.from?.id || ''),
        botName: row.name,
        platform: 'Telegram',
        date: new Date().toLocaleDateString('id-ID'),
        time: new Date().toLocaleTimeString('id-ID'),
        args,
        command,
        prefix: '/',
      };

      let response;
      let responseType = 'TEXT';

      if (['start', 'menu'].includes(command)) {
        const title = render(cfg.title, ctx, mode);
        const subtitle = render(cfg.subtitle || '', ctx, mode);
        const footer = render(cfg.footerMessage || '', ctx, mode);
        response = render((command === 'start' && cfg.welcomeMessage) || cfg.mainMenuDescription, ctx, mode);

        const heading = mode === 'HTML' ? `<b>${title}</b>` : title;
        const menuText = [heading, subtitle, response, '', footer].join('\n');

        const buttons = (cfg.buttons || [])
          .filter((b) => b.enabled)
          .sort((a, b) => a.position - b.position);
        const reply_markup = buttons.length
          ? {
              inline_keyboard: buttons.map((b) => [
                { text: `${b.emoji || ''} ${b.name}`.trim(), callback_data: `m:${b.id}` },
              ]),
            }
          : undefined;

        await sendFormatted(bot, msg.chat.id, menuText, mode, reply_markup ? { reply_markup } : {});
      } else if (['help', 'info', 'owner', 'status', 'ping'].includes(command)) {
        const key = {
          help: 'helpMessage',
          info: 'informationMessage',
          owner: 'ownerMessage',
          status: 'statusMessage',
          ping: 'statusMessage',
        }[command];

        response = command === 'ping' ? 'Pong!' : render(cfg[key] || row.settings?.fallbackMessage, ctx, mode);
        if (response) await sendFormatted(bot, msg.chat.id, response, mode);
      } else {
        const custom = row.commands.find(
          (c) => c.platform === 'TELEGRAM' && c.command === command && c.enabled && c.published,
        );

        if (custom) {
          if (!(await canUse(custom.permission, msg.from?.id, row))) {
            await bot.sendMessage(msg.chat.id, 'Anda tidak memiliki izin untuk command ini.');
            await log(row.userId, row.id, 'Permission denied', `Telegram /${command}`);
            return;
          }

          response = render(custom.response, ctx, mode);
          responseType = custom.commandType || 'TEXT';

          if (responseType === 'ACTION') {
            const actions = {
              PING: 'Pong!',
              SHOW_INFO: render(cfg.informationMessage, ctx, mode),
              SHOW_STATUS: render(cfg.statusMessage, ctx, mode),
              SHOW_MENU: render(cfg.mainMenuDescription, ctx, mode),
            };
            response = actions[response.trim().toUpperCase()] || 'Action tidak terdaftar.';
          }

          if (responseType === 'IMAGE' || responseType === 'DOCUMENT') {
            const media = new URL(response);
            if (media.protocol !== 'https:') throw Error('Media harus menggunakan HTTPS.');

            if (responseType === 'IMAGE') await bot.sendPhoto(msg.chat.id, response);
            else await bot.sendDocument(msg.chat.id, response);
          } else if (responseType === 'MENU') {
            const buttons = (cfg.buttons || [])
              .filter((b) => b.enabled)
              .sort((a, b) => a.position - b.position);

            await sendFormatted(bot, msg.chat.id, response, mode, {
              reply_markup: {
                inline_keyboard: buttons.map((b) => [
                  { text: `${b.emoji || ''} ${b.name}`.trim(), callback_data: `m:${b.id}` },
                ]),
              },
            });
          } else {
            await sendFormatted(bot, msg.chat.id, response, mode);
          }
        } else if (row.settings?.autoReply && row.settings?.fallbackMessage) {
          await sendFormatted(
            bot,
            msg.chat.id,
            render(cfg.unknownCommandMessage || row.settings.fallbackMessage, ctx, mode),
            mode,
          );
        }
      }

      await prisma.bot.update({
        where: { id: botId },
        data: { messageCount: { increment: 1 } },
      });
      await log(row.userId, botId, 'Command executed', `Telegram /${command}`);
    } catch (e) {
      console.error('Telegram command failed:', e.message);
      await bot
        .sendMessage(msg.chat.id, `Gagal menjalankan /${match?.[1] || 'command'}: ${e.message}`)
        .catch(() => {});
    }
  });

  bot.on('message', (msg) => {
    handleIncomingAi(bot, token, botId, msg).catch((e) => console.error('AI message failed:', e.message));
    if (!msg.from?.id) return;

    prisma.telegramSubscriber
      .updateMany({
        where: { telegramId: telegramId(msg.from.id), botId },
        data: { lastActiveAt: new Date() },
      })
      .catch((e) => console.error('Telegram subscriber activity failed:', e.message));
  });

  bot.on('callback_query', async (q) => {
    try {
      const row = await prisma.bot.findUnique({
        where: { id: botId },
        include: { menu: true, telegram: true },
      });

      const data = String(q.data || '');
      if (data.length > 64) {
        await bot.answerCallbackQuery(q.id, { text: 'Pilihan tidak valid.' });
        return;
      }
      await bot.answerCallbackQuery(q.id);

      const cfg = defaultMenu(row?.name || 'Bot');
      const mode = formatModeOf(cfg);
      const id = data.startsWith('m:') ? data.slice(2) : '';
      const button = (cfg.buttons || []).find((b) => b.id === id && b.enabled);
      if (!button || !q.message?.chat?.id) return;

      const sender = q.from || {};
      if (!(await canUse(button.permission || 'PUBLIC', sender.id, row))) {
        await bot.sendMessage(q.message.chat.id, 'Anda tidak memiliki izin untuk menu ini.');
        return;
      }

      const ctx = {
        pushName: sender.first_name || '',
        username: sender.username || '',
        number: String(sender.id || ''),
        botName: row.name,
        platform: 'Telegram',
        date: new Date().toLocaleDateString('id-ID'),
        time: new Date().toLocaleTimeString('id-ID'),
        args: '',
        command: button.name,
        prefix: '/',
      };

      await sendFormatted(bot, q.message.chat.id, render(button.responseText, ctx, mode), mode);
    } catch (e) {
      console.error('Telegram callback failed:', e.message);
    }
  });

  bot.on('polling_error', (e) => console.error('Telegram client error:', e.message));

  instances.set(botId, bot);
  return bot;
}

export async function telegramConnect(userId, name, token, ownerId) {
  if (token.length < 20 || token.length > 256) throw Error('Token Telegram tidak valid.');

  const me = await fetch(api(token, 'getMe')).then((r) => r.json());
  if (!me.ok) throw Error('Telegram menolak token ini.');

  ownerId = String(ownerId || process.env.TELEGRAM_OWNER_ID || '').trim();
  if (!ownerId) throw Error('Owner Telegram ID wajib diisi di form atau TELEGRAM_OWNER_ID.');
  if (!/^\d{5,20}$/.test(ownerId)) throw Error('Owner Telegram ID harus berupa angka 5–20 digit.');
  if (!process.env.PUBLIC_API_URL) {
    throw Error('PUBLIC_API_URL HTTPS diperlukan agar webhook Telegram bisa diaktifkan.');
  }

  const bot = await prisma.bot.create({
    data: {
      name: name.trim().slice(0, 60) || me.result.username,
      type: 'TELEGRAM',
      userId,
      status: 'Connecting',
      settings: { create: {} },
      menu: {
        create: {
          platform: 'TELEGRAM',
          draft: defaultMenu(name),
          publishedConfig: defaultMenu(name),
          published: true,
        },
      },
    },
  });

  try {
    const secret = crypto.randomBytes(24).toString('hex');
    const webhookUrl = `${process.env.PUBLIC_API_URL.replace(/\/$/, '')}/api/telegram/webhook/${bot.id}`;

    const result = await fetch(api(token, 'setWebhook'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secret,
        allowed_updates: ['message', 'callback_query'],
      }),
    }).then((r) => r.json());
    if (!result.ok) throw Error(result.description || 'Webhook Telegram gagal dikonfigurasi.');

    await prisma.telegramSession.create({
      data: {
        botId: bot.id,
        encryptedToken: encrypt(token),
        webhookUrl,
        webhookSecret: encrypt(secret),
        ownerId: ownerId || null,
        botUsername: me.result.username || null,
      },
    });

    await setupInstance(bot.id, token);

    const updated = await prisma.bot.update({
      where: { id: bot.id },
      data: { status: 'Connected' },
    });

    await log(userId, bot.id, 'Telegram terhubung', `@${me.result.username} siap menerima update.`);
    io.to(`user:${userId}`).emit('bot:status', { botId: bot.id, status: 'Connected' });
    return updated;
  } catch (e) {
    instances.delete(bot.id);
    await prisma.bot.delete({ where: { id: bot.id } });
    throw e;
  }
}

export async function restoreTelegram() {
  const rows = await prisma.telegramSession
    .findMany({ where: { bot: { enabled: true } }, include: { bot: true } })
    .catch(() => []);

  for (const row of rows) {
    try {
      await setupInstance(row.botId, decrypt(row.encryptedToken));
    } catch (e) {
      console.error('Telegram restore failed:', e.message);
    }
  }
}

export async function handleTelegramWebhook(req, res) {
  const session = await prisma.telegramSession.findUnique({ where: { botId: req.params.botId } });
  if (!session) return res.sendStatus(404);

  let secret;
  try {
    secret = decrypt(session.webhookSecret);
  } catch {
    return res.sendStatus(403);
  }
  if (req.get('x-telegram-bot-api-secret-token') !== secret) return res.sendStatus(403);

  const bot = instances.get(session.botId);
  if (!bot) return res.sendStatus(503);

  res.sendStatus(200);
  try {
    bot.processUpdate(req.body);
  } catch (e) {
    console.error('Telegram update dispatch failed:', e.message);
  }
}

export async function sendTelegram(botId, to, text) {
  const session = await prisma.telegramSession.findUnique({ where: { botId } });
  if (!session) throw Error('Token Telegram belum terhubung.');

  const result = await fetch(api(decrypt(session.encryptedToken), 'sendMessage'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: to, text }),
  }).then((r) => r.json());

  if (!result.ok) throw Error(result.description || 'Pesan tidak terkirim.');
}
