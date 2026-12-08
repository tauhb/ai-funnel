import { describe, expect, it } from 'vitest';
import { contractBlocks, contractState, contractTab, lanes, signedOf, signerOk, usedVars } from '../web/src/shell2/contracts-model';

/** Hợp đồng of the new frame (web/src/shell2/contracts-model.ts): status words, tabs, the signing timeline, the document. */

describe('status and tabs', () => {
  it('has a Vietnamese word and a tone for every status', () => {
    for (const s of ['draft', 'sent', 'viewed', 'signed', 'declined', 'void']) expect(contractState(s)[0]).toMatch(/^[A-ZĐ]/);
    expect(contractState('signed')).toEqual(['Đã ký', 'ok']);
    expect(contractState('declined')[1]).toBe('bad');
  });
  it('puts each status under one tab', () => {
    expect(['draft', 'sent', 'viewed', 'signed', 'declined', 'void'].map(contractTab)).toEqual(['draft', 'out', 'out', 'signed', 'closed', 'closed']);
  });
  it('counts signers: the signing run, else the one contact', () => {
    expect(signedOf({ status: 'viewed', contact_id: 'c', signers_total: 3, signers_signed: 1 })).toEqual([1, 3]);
    expect(signedOf({ status: 'signed', contact_id: 'c' })).toEqual([1, 1]);
    expect(signedOf({ status: 'draft', contact_id: null })).toEqual([0, 0]);
  });
  it('checks a typed signer', () => {
    expect(signerOk({ name: 'Lê Quốc Bảo', email: 'bao@thienphu.vn' })).toBe(true);
    expect(signerOk({ name: '', email: 'bao@thienphu.vn' })).toBe(false);
    expect(signerOk({ name: 'Bảo', email: 'bao@' })).toBe(false);
  });
});

describe('signing timeline', () => {
  it('one contact: sent, opened, waiting for the signature', () => {
    const [l] = lanes({ status: 'viewed', sent_at: '2026-12-01T03:00:00Z', viewed_at: '2026-12-02T03:00:00Z', contact: { name: 'Trần Minh Anh', email: 'a@b.vn' }, url: 'u' }, null);
    expect(l.name).toBe('Trần Minh Anh');
    expect(l.stops.map((s) => s.mark)).toEqual(['done', 'done', 'now']);
    expect(l.canRemind).toBe(true);
  });
  it('a declined contract ends red with the reason', () => {
    const [l] = lanes({ status: 'declined', sent_at: 'a', viewed_at: 'b', signed_at: 'c', decline_reason: 'Cần sửa điều khoản', signer_name: 'Huỳnh Bích Ngọc' }, null);
    expect(l.stops[2]).toMatchObject({ label: 'Từ chối', mark: 'bad' });
    expect(l.note).toBe('Cần sửa điều khoản');
    expect(l.canRemind).toBe(false);
  });
  it('several signers in order: one lane each, only the one signing now can be reminded', () => {
    const run = {
      signers: [
        { id: '1', role: 'Giám đốc', name: 'Lê Quốc Bảo', email: 'a@x.vn', status: 'signed', invited_at: 'a', viewed_at: 'b', signed_at: 'c' },
        { id: '2', role: 'Kế toán', name: 'Trương Mỹ Linh', email: 'b@x.vn', status: 'viewed', invited_at: 'd', viewed_at: 'e' },
        { id: '3', role: '', name: 'Hoàng Bá Long', email: 'c@x.vn', status: 'waiting' },
      ],
    };
    const ls = lanes({ status: 'viewed' }, run);
    expect(ls.map((l) => l.canRemind)).toEqual([false, true, false]);
    expect(ls[2].stops[0].label).toBe('Chờ tới lượt');
    expect(ls[2].stops.map((s) => s.mark)).toEqual(['', '', '']);
    expect(ls[1].signerId).toBe('2');
  });
  it('nobody is reminded on a cancelled contract', () => {
    expect(lanes({ status: 'void', sent_at: 'a' }, null)[0].canRemind).toBe(false);
  });
});

describe('the document', () => {
  const data = { contact: { full_name: 'Võ Ngọc Lan', company: '' }, location: { name: 'Sao Mai Digital' }, contract: { title: 'Website' } };
  it('reads headings, lists, bold and fills the variables', () => {
    const b = contractBlocks('# Hợp đồng\n\ngiữa **{{location.name}}** và {{contact.full_name}}{{contact.company| }}.\n\n## 1. Nội dung\n- Thiết kế\n- Lập trình', data);
    expect(b.map((x) => x.kind)).toEqual(['h1', 'p', 'h2', 'ul']);
    const p = b[1] as { pieces: { text: string; bold?: boolean }[] };
    expect(p.pieces.map((x) => x.text).join('')).toBe('giữa Sao Mai Digital và Võ Ngọc Lan.');
    expect(p.pieces.find((x) => x.text === 'Sao Mai Digital')?.bold).toBe(true);
  });
  it('shows a variable without value as a readable chip', () => {
    const [b] = contractBlocks('Gửi {{contact.full_name}}', { contact: {} });
    expect((b as any).pieces[1]).toEqual({ text: 'Họ tên', bold: false, chip: true });
  });
  it('lists the variables a text uses', () => {
    expect(usedVars('{{contact.full_name}} {{location.name}} {{contact.full_name|bạn}}')).toEqual(['contact.full_name', 'location.name']);
  });
});
