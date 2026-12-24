import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { analyzeSample } from '../services/sampleAi';

it('rejects other paths, uploads, inherited members and unsupported changes before decoding', async () => {
  const Image = vi.fn();
  vi.stubGlobal('Image', Image);
  try {
    for (const key of ['toString', '__proto__', 'data:image/png;base64,AA==', '/api/media/test', '../tongue', ['tongue']]) {
      await expect(analyzeSample(key, 'original')).rejects.toThrow('built-in');
    }
    await expect(analyzeSample('tongue', 'upload')).rejects.toThrow('built-in');
    expect(Image).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('keeps the recorded research outputs tied to their original public samples', () => {
  const checksums = {
    buccal: '317b698a3641f1cfb60c109e800ba36e37cd35f5f69555eb4092f9268baa5d2c',
    tongue: '2214818dade6c1cdf1ea8a3e91d4f09dadae6982f894b295c67342ab5f8eddc1',
    normal: '11570e94369162ebad4e47f3c5500344a44dabfa5cde2e34569840a0dd6e0948',
  };
  for (const [key, expected] of Object.entries(checksums)) {
    const bytes = readFileSync(`public/samples/sample_${key}.jpg`);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(expected);
  }
});
