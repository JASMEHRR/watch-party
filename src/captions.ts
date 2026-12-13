// Caption files: .srt and .vtt are turned into WebVTT text the player understands.

export const MAX_CAPTION_BYTES = 900_000;

export interface Captions {
  name: string;
  vtt: string;
}

function srtToVtt(srt: string): string {
  const body = srt
    .replace(/\r\n?/g, '\n')
    .replace(/^﻿/, '')
    // 00:01:02,345 --> 00:01:04,000  becomes  00:01:02.345 --> 00:01:04.000
    .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g, '$1.$2')
    // Drop the numeric counter line before each cue.
    .replace(/(^|\n)\d+\n(?=\d{1,2}:\d{2}:\d{2}\.\d+\s+-->)/g, '$1');
  return `WEBVTT\n\n${body.trim()}\n`;
}

export async function readCaptionFile(file: File): Promise<Captions> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext !== 'srt' && ext !== 'vtt') {
    throw new Error('Captions must be an .srt or .vtt file.');
  }
  if (file.size > MAX_CAPTION_BYTES) {
    throw new Error('That caption file is too big (over 900 KB).');
  }
  const text = await file.text();
  const vtt = ext === 'vtt' ? text.replace(/^﻿/, '') : srtToVtt(text);
  if (!vtt.startsWith('WEBVTT')) throw new Error("That .vtt file doesn't start with WEBVTT, so it isn't a valid caption file.");
  if (!/-->/.test(vtt)) throw new Error('No caption timings found in that file.');
  return { name: file.name.slice(0, 120), vtt };
}
