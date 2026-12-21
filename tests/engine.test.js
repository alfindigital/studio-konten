import test from 'node:test';
import assert from 'node:assert/strict';
import { startAudio } from '../js/engine.js';

const never = { state: 'suspended', resume: () => new Promise(() => {}) };

test('suara yang ditahan browser memberi pesan, tidak menggantung', async () => {
  await assert.rejects(startAudio(never, new AbortController().signal, 20), /menahan suara/);
});

test('menunggu suara bisa dibatalkan', async () => {
  const abort = new AbortController();
  const waiting = startAudio(never, abort.signal, 5000);
  abort.abort(new Error('Ekspor dibatalkan.'));
  await assert.rejects(waiting, /dibatalkan/);
});

test('suara yang diizinkan langsung lanjut', async () => {
  const audio = { state: 'suspended', async resume() { this.state = 'running'; } };
  await startAudio(audio, new AbortController().signal, 5000);
});
