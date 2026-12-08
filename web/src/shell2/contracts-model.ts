/**
 * Hợp đồng of the new frame: the pure parts (status words, filter tabs, the steps, the signing timeline, the document's
 * format with its variables). The screens are web/src/shell2/ContractList.tsx and ContractComposer.tsx; the server is
 * server/modules/contracts.ts (one signer: the contact) and server/modules/contract-signers.ts (several signers in order).
 */
import { tokenLabel, tokenize } from './campaign-model';
import type { Tone } from './doc-model';

export const CONTRACT_STATE: Record<string, [string, Tone]> = {
  draft: ['Nháp', ''],
  sent: ['Đã gửi', 'wait'],
  viewed: ['Đã mở', 'wait'],
  signed: ['Đã ký', 'ok'],
  declined: ['Từ chối', 'bad'],
  void: ['Đã huỷ', 'bad'],
};
export const contractState = (status: string): [string, Tone] => CONTRACT_STATE[status] ?? [status, ''];

export type ContractTab = 'all' | 'draft' | 'out' | 'signed' | 'closed' | 'templates';
export const CONTRACT_TABS: [ContractTab, string][] = [
  ['all', 'Tất cả'],
  ['draft', 'Nháp'],
  ['out', 'Chờ ký'],
  ['signed', 'Đã ký'],
  ['closed', 'Đã đóng'],
  ['templates', 'Mẫu'],
];
export function contractTab(status: string): Exclude<ContractTab, 'all' | 'templates'> {
  if (status === 'draft') return 'draft';
  if (status === 'sent' || status === 'viewed') return 'out';
  if (status === 'signed') return 'signed';
  return 'closed';
}

export const STEPS = [
  ['content', 'Nội dung'],
  ['signers', 'Người ký'],
  ['send', 'Gửi'],
] as const;
export type Step = (typeof STEPS)[number][0];

// --- signers -----------------------------------------------------------------------------------------------------------

export interface SignerRow {
  id?: string;
  position?: number;
  role: string;
  name: string;
  email: string;
  status?: string;
  invited_at?: string | null;
  viewed_at?: string | null;
  signed_at?: string | null;
  signed_name?: string | null;
  decline_reason?: string | null;
  url?: string;
}
export const SIGNER_STATE: Record<string, [string, Tone]> = {
  waiting: ['Chờ tới lượt', ''],
  invited: ['Đã mời', 'wait'],
  viewed: ['Đã mở', 'wait'],
  signed: ['Đã ký', 'ok'],
  declined: ['Từ chối', 'bad'],
};

/** "Người ký x/y" of a list row: the signing run when there is one, else the one contact. */
export function signedOf(c: { status: string; contact_id?: string | null; signers_total?: number; signers_signed?: number }): [number, number] {
  if (c.signers_total) return [c.signers_signed ?? 0, c.signers_total];
  return [c.status === 'signed' ? 1 : 0, c.contact_id ? 1 : 0];
}

export type Mark = 'done' | 'now' | 'bad' | '';
export interface Lane {
  key: string;
  name: string;
  role: string;
  email: string;
  status: string;
  url?: string;
  /** Gửi · Mở · Ký – each with its time, or empty when not yet. */
  stops: { label: string; at: string | null; mark: Mark }[];
  note?: string;
  canRemind: boolean;
  signerId?: string;
}

/**
 * The signing timeline: one lane per person – sent, opened, signed (or declined) with the time of each. Without a signing
 * run the contact is the one person and the contract's own times are theirs.
 */
export function lanes(c: any, run: { signers: SignerRow[] } | null | undefined): Lane[] {
  const open = c.status === 'sent' || c.status === 'viewed';
  const stops = (sent: string | null | undefined, viewed: string | null | undefined, signed: string | null | undefined, declined: boolean, waiting = false): Lane['stops'] => {
    const end: Mark = declined ? 'bad' : signed ? 'done' : '';
    return [
      { label: waiting ? 'Chờ tới lượt' : 'Đã gửi', at: sent ?? null, mark: sent ? 'done' : '' },
      { label: 'Đã mở', at: viewed ?? null, mark: viewed ? 'done' : sent && open && !waiting ? 'now' : '' },
      { label: declined ? 'Từ chối' : 'Đã ký', at: signed ?? null, mark: end || (viewed && open ? 'now' : '') },
    ];
  };
  if (run?.signers.length)
    return run.signers.map((s) => ({
      key: s.id ?? s.email,
      name: s.signed_name || s.name,
      role: s.role,
      email: s.email,
      status: s.status ?? 'waiting',
      url: s.url,
      signerId: s.id,
      stops: stops(s.invited_at, s.viewed_at, s.signed_at, s.status === 'declined', s.status === 'waiting'),
      note: s.decline_reason || undefined,
      canRemind: open && (s.status === 'invited' || s.status === 'viewed'),
    }));
  const status = c.status === 'void' ? (c.viewed_at ? 'viewed' : 'invited') : c.status === 'sent' ? 'invited' : c.status;
  return [
    {
      key: 'contact',
      name: c.signer_name || c.contact?.name || '—',
      role: 'Khách hàng',
      email: c.signer_email || c.contact?.email || '',
      status,
      url: c.url,
      stops: stops(c.sent_at, c.viewed_at, c.status === 'signed' || c.status === 'declined' ? c.signed_at : null, c.status === 'declined'),
      note: c.decline_reason || undefined,
      canRemind: open,
    },
  ];
}

// --- the document --------------------------------------------------------------------------------------------------------

/** The contract's variables beyond the contact and the business (server/modules/contracts.ts → send). */
export const CONTRACT_VARS: { label: string; fields: [string, string][] }[] = [
  {
    label: 'Hợp đồng',
    fields: [
      ['contract.title', 'Tên hợp đồng'],
      ['contract.url', 'Link ký hợp đồng'],
    ],
  },
];

/** A piece of a line in the preview: text (maybe bold) or a variable that has no value yet (shown as a chip). */
export type Piece = { text: string; bold?: boolean; chip?: boolean };
export type DocBlock = { kind: 'h1' | 'h2' | 'h3' | 'p'; pieces: Piece[] } | { kind: 'ul'; items: Piece[][] };

const lookup = (data: Record<string, any>, path: string) => {
  let cur: any = data;
  for (const k of path.split('.')) cur = cur == null ? undefined : cur[k];
  return cur === undefined || cur === null || typeof cur === 'object' ? '' : String(cur);
};

/** One line of text → pieces: **bold** and variables filled from `data` (a variable without value stays a readable chip). */
export function pieces(line: string, data: Record<string, any>): Piece[] {
  const out: Piece[] = [];
  for (const seg of line.split(/(\*\*[^*]+\*\*)/).filter(Boolean)) {
    const bold = seg.length > 4 && seg.startsWith('**') && seg.endsWith('**');
    const body = bold ? seg.slice(2, -2) : seg;
    for (const p of tokenize(body)) {
      if ('text' in p) out.push({ text: p.text, bold });
      else {
        const v = lookup(data, p.path) || (p.fallback ?? '').trim();
        // "{{contact.company| }}" with no company: nothing, as the server's render gives
        if (v) out.push({ text: v, bold });
        else if (p.fallback === undefined) out.push({ text: tokenLabel(p.path, undefined), bold, chip: true });
      }
    }
  }
  return out;
}

/** "# Tiêu đề", "## Mục", "- gạch đầu dòng", "**đậm**" – the format of the signing page (contractHtml). */
export function contractBlocks(text: string, data: Record<string, any>): DocBlock[] {
  const out: DocBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'p', pieces: para.flatMap((l, i) => (i ? [{ text: '\n' }, ...pieces(l, data)] : pieces(l, data))) });
    para = [];
  };
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trimEnd();
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    const li = /^\s*[-*•]\s+(.+)$/.exec(line);
    if (h) {
      flush();
      out.push({ kind: (['h1', 'h2', 'h3'] as const)[h[1].length - 1], pieces: pieces(h[2], data) });
    } else if (li) {
      flush();
      const last = out[out.length - 1];
      if (last?.kind === 'ul') last.items.push(pieces(li[1], data));
      else out.push({ kind: 'ul', items: [pieces(li[1], data)] });
    } else if (!line.trim()) flush();
    else para.push(line.trim());
  }
  flush();
  return out;
}

/** The variables a text uses, once each, in order (for the "Biến trong hợp đồng" line of step 1). */
export function usedVars(text: string): string[] {
  const seen = new Set<string>();
  for (const p of tokenize(text ?? '')) if (!('text' in p)) seen.add(p.path);
  return [...seen];
}

/** A typed signer is ready to save: a name and an e-mail address that looks like one. */
export const signerOk = (s: Pick<SignerRow, 'name' | 'email'>) => !!s.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim());

/** The starter text of a blank contract or template (the classic page's STARTER_VI). */
export const STARTER = `# Hợp đồng dịch vụ

giữa **{{location.name}}** (bên cung cấp) và **{{contact.full_name}}**{{contact.company| }} (khách hàng).

## 1. Nội dung công việc
- Làm website tối đa 5 trang
- Cài đặt biểu mẫu liên hệ và đặt lịch hẹn

## 2. Chi phí
Tổng chi phí là 15.000.000 đ, chưa gồm thuế GTGT. Thanh toán 50 % khi ký hợp đồng, phần còn lại khi nghiệm thu.

## 3. Thời hạn
Hợp đồng có hiệu lực từ ngày ký và kết thúc khi nghiệm thu toàn bộ công việc.

Địa điểm, ngày: ________________`;

/** The default message of "Gửi" (the server's default, in the owner's words). */
export const SEND_SUBJECT = 'Mời ký: {{contract.title}}';
export const SEND_BODY = 'Chào {{contact.first_name|bạn}},\n\n{{location.name}} gửi bạn hợp đồng “{{contract.title}}” để đọc và ký trực tuyến:\n{{contract.url}}\n\nTrân trọng,\n{{location.name}}';
