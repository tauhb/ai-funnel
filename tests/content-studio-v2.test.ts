import { describe, expect, it } from 'vitest';
import { canMake, capOfTab, copyText, draftOf, emptyDraft, errorText, jobBody, tabOfCap, usesOf } from '../web/src/shell2/content-studio-model';
import type { GenJob } from '../web/src/pages/GenMediaKit';

/** Nội dung AI of shell v2 (web/src/shell2/ContentStudio.tsx): the pure parts. */

const job = (p: Partial<GenJob>): GenJob => ({
  id: 'j1',
  capability: 'image',
  capability_label: 'Bild',
  provider: 'fal',
  provider_label: 'fal.ai',
  model: 'fal-ai/flux/dev',
  connection_id: 'c1',
  status: 'succeeded',
  progress: null,
  prompt: 'Ảnh cà phê',
  input: { prompt: 'Ảnh cà phê', aspect_ratio: '1:1', seed: 7, params: { steps: 20 } },
  results: [{ url: 'u', download_url: 'd', mime: 'image/jpeg', kind: 'image', size: 1, name: 'a.jpg', upload_id: null, library_url: null }],
  url: null,
  text: null,
  cost: null,
  error: null,
  source: 'studio',
  parent_id: null,
  target_result: null,
  created_at: '2026-12-06T10:00:00Z',
  finished_at: null,
  ...p,
});

describe('content studio model', () => {
  it('keeps the former tabs of ki-studio/<tab> working', () => {
    expect(capOfTab('bild')).toBe('image');
    expect(capOfTab('video')).toBe('video');
    expect(capOfTab('audio')).toBe('audio_music');
    expect(capOfTab('sprache')).toBe('audio_tts');
    expect(capOfTab('chep-loi')).toBe('stt');
    expect(capOfTab('anbieter')).toBe('image');
    expect(capOfTab(undefined)).toBe('image');
    expect(tabOfCap('audio_music')).toBe('audio');
  });

  it('sends the same body as the former page, only the fields of the kind', () => {
    const d = { ...emptyDraft('image', 'c1'), prompt: 'x', seed: '5', duration: '9', voice: 'v', params: '{"a":1}' };
    expect(jobBody('image', d, { custom: false, kie: false, ref: 'f1' })).toMatchObject({ capability: 'image', connection_id: 'c1', prompt: 'x', aspect_ratio: '1:1', seed: 5, duration: undefined, voice: undefined, params: { a: 1 }, image_file: 'f1' });
    expect(jobBody('stt', { ...emptyDraft('stt'), language: 'vi' }, { custom: false, kie: false, ref: 'rec' })).toMatchObject({ capability: 'stt', language: 'vi', audio_file: 'rec' });
    expect(() => jobBody('image', { ...d, params: '{' }, { custom: false, kie: false })).toThrow('JSON');
    expect(jobBody('image', { ...d, kie: true, kie_endpoint: '/x', kie_body: '{"m":1}' }, { custom: false, kie: true }).kie_task).toEqual({ endpoint: '/x', body: { m: 1 }, poll_path: undefined });
  });

  it('needs a prompt, or a recording for a transcription', () => {
    expect(canMake('image', emptyDraft('image'), false)).toBe(false);
    expect(canMake('image', { ...emptyDraft('image'), prompt: 'a' }, false)).toBe(true);
    expect(canMake('stt', emptyDraft('stt'), false)).toBe(false);
    expect(canMake('stt', emptyDraft('stt'), true)).toBe(true);
  });

  it('"Sửa" puts the settings back, "Dùng cho…" offers what fits the kind', () => {
    expect(draftOf(job({}))).toMatchObject({ connection_id: 'c1', model: 'fal-ai/flux/dev', prompt: 'Ảnh cà phê', seed: '7', aspect_ratio: '1:1' });
    expect(usesOf(job({}))).toEqual(['social', 'mail', 'library']);
    expect(usesOf(job({ capability: 'video' }))).toEqual(['social', 'library']);
    expect(usesOf(job({ capability: 'audio_tts' }))).toEqual(['library']);
    expect(usesOf(job({ status: 'running' }))).toEqual([]);
    expect(copyText(job({ capability: 'stt', text: 'Xin chào', results: [] }))).toBe('Xin chào');
  });

  it('shows the provider hints in Vietnamese', () => {
    expect(errorText('fal.ai: Unauthorized (HTTP 401) – Schlüssel prüfen')).toBe('fal.ai: Unauthorized (HTTP 401) – kiểm tra khoá API');
  });
});
