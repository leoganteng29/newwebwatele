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
