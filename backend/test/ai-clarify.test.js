import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQuestions, stripQuestionMarker, buildResumeText, MODE_INSTRUCTION } from '../src/telegram/ai.js';

test('penanda [PERTANYAAN] dikenali dan dibuang', () => {
  const q = detectQuestions('[PERTANYAAN]\n1. Nama web?\n2. Warna?');
  assert.equal(q, '1. Nama web?\n2. Warna?');
  assert.equal(stripQuestionMarker('[pertanyaan] halo'), 'halo');
});

test('jawaban biasa atau kode tidak dianggap pertanyaan', () => {
  assert.equal(detectQuestions('Ini kodenya:\n```js\nconsole.log(1)\n```'), '');
  assert.equal(detectQuestions('Halo! Ada lagi yang bisa dibantu?'), '');
  assert.equal(detectQuestions(''), '');
});

test('cadangan: dua baris tanya tanpa penanda dianggap pertanyaan', () => {
  assert.ok(detectQuestions('Boleh tahu:\n1. Untuk apa?\n2. Pakai bahasa apa?'));
});

test('susunan lanjutan memuat permintaan awal, pertanyaan, dan jawaban', () => {
  const t = buildResumeText({ original: 'buatkan web toko', questions: '1. Nama toko?' }, 'Toko Maju');
  assert.match(t, /buatkan web toko/);
  assert.match(t, /1\. Nama toko\?/);
  assert.match(t, /Toko Maju/);
  assert.match(t, /Jangan bertanya lagi/);
  assert.match(MODE_INSTRUCTION, /\[PERTANYAAN\]/);
});

import { wantsExplicitFile, wantsCreateFile, stripCodeBlocks } from '../src/telegram/ai.js';

test('permintaan "buatkan ... file/web" dikenali sebagai minta file', () => {
  assert.ok(wantsCreateFile('buatkan file index.html untuk toko'));
  assert.ok(wantsCreateFile('bikinin website portofolio'));
  assert.ok(wantsCreateFile('buatkan script python hitung diskon'));
  assert.ok(wantsExplicitFile('kirim file zip nya'));
  assert.ok(!wantsCreateFile('apa itu javascript?'));
});

test('stripCodeBlocks membuang blok kode dan menyisakan penjelasan', () => {
  assert.equal(stripCodeBlocks('Ini filenya:\n```html\n<h1>a</h1>\n```\nSelesai.'), 'Ini filenya:\n\nSelesai.');
  assert.equal(stripCodeBlocks('```js\nx\n```'), '');
});

import { mentionsFile, guessAnswerFile } from '../src/telegram/ai.js';

test('menyebut file/ekstensi dikenali, dan ekstensi jawaban mentah ditebak', () => {
  assert.ok(mentionsFile('buatkan file txt isi daftar belanja'));
  assert.ok(mentionsFile('simpan jadi data.json'));
  assert.ok(!mentionsFile('ceritakan tentang kucing'));
  assert.equal(guessAnswerFile('<!DOCTYPE html><html></html>'), 'jawaban.html');
  assert.equal(guessAnswerFile('{"a":1}'), 'jawaban.json');
  assert.equal(guessAnswerFile('halo'), 'jawaban.txt');
});

import { isTruncated, closeFence, buildContinuePrompt, mergeContinuation, extractCodeBlocks } from '../src/telegram/ai.js';

test('jawaban terpotong dikenali, disambung, dan bisa diekstrak penuh', () => {
  const part1 = 'Ini:\n```html\n<html>\n<body>\n<ul style="list-style:';
  assert.ok(isTruncated(part1));
  assert.match(buildContinuePrompt(part1), /Potongan terakhir/);
  const merged = mergeContinuation(part1, '```html\nlist-style: none">\n<li>a</li>\n</ul>\n</body>\n</html>\n```');
  assert.ok(!isTruncated(merged));
  assert.equal(extractCodeBlocks(merged)[0].code.includes('</html>'), true);
  assert.ok(!merged.includes('list-style:list-style'));
  const closed = closeFence(part1);
  assert.equal(extractCodeBlocks(closed).length, 1);
});
