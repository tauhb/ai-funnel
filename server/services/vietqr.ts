/**
 * AI Funnel (V5): VietQR – the Vietnamese bank-transfer QR (NAPAS, EMVCo merchant-presented). Every banking app in Vietnam
 * scans it and fills in bank, account, amount and transfer content. Pure code: payload, checksum, the bank list.
 *
 *   payload = 00 format · 01 dynamic · 38 { 00 GUID A000000727 · 01 { 00 BIN · 01 account } · 02 QRIBFTTA } · 53 704 (VND)
 *             · 54 amount · 58 VN · 62 { 08 content } · 63 CRC-16/CCITT-FALSE
 */

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) over the payload including "6304", as 4 upper-case hex digits. */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(s, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface VietQrInput {
  /** The bank's 6-digit NAPAS BIN (970436 Vietcombank …). */
  bin: string;
  account: string;
  /** Whole đồng; 0/undefined = the payer types the amount. */
  amount?: number;
  /** Transfer content (ASCII, at most 25 characters – banks cut longer ones). */
  content?: string;
}

/** Content the banks pass on unchanged: upper-case ASCII letters, digits and spaces. */
export const cleanContent = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 25);

export function vietQrPayload(i: VietQrInput): string {
  if (!/^\d{6}$/.test(i.bin)) throw new Error('Mã ngân hàng (BIN) phải có 6 chữ số');
  const account = i.account.replace(/\s+/g, '');
  if (!/^[0-9A-Za-z]{4,19}$/.test(account)) throw new Error('Số tài khoản không hợp lệ');
  const amount = Math.round(Number(i.amount) || 0);
  const content = cleanContent(i.content ?? '');
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', i.bin) + tlv('01', account)) + tlv('02', 'QRIBFTTA');
  const body =
    tlv('00', '01') +
    tlv('01', amount > 0 ? '12' : '11') +
    tlv('38', merchant) +
    tlv('53', '704') +
    (amount > 0 ? tlv('54', String(amount)) : '') +
    tlv('58', 'VN') +
    (content ? tlv('62', tlv('08', content)) : '') +
    '6304';
  return body + crc16(body);
}

/** NAPAS BINs of the common banks (the settings offer them; any other 6-digit BIN works too). */
export const VN_BANKS: [bin: string, name: string][] = [
  ['970436', 'Vietcombank'],
  ['970415', 'VietinBank'],
  ['970418', 'BIDV'],
  ['970405', 'Agribank'],
  ['970407', 'Techcombank'],
  ['970422', 'MB Bank'],
  ['970416', 'ACB'],
  ['970432', 'VPBank'],
  ['970423', 'TPBank'],
  ['970403', 'Sacombank'],
  ['970441', 'VIB'],
  ['970437', 'HDBank'],
  ['970443', 'SHB'],
  ['970426', 'MSB'],
  ['970448', 'OCB'],
  ['970431', 'Eximbank'],
  ['970440', 'SeABank'],
  ['970449', 'LPBank'],
  ['970428', 'Nam A Bank'],
  ['970454', 'BVBank'],
  ['970452', 'KienlongBank'],
  ['970412', 'PVcomBank'],
  ['970425', 'ABBANK'],
  ['970409', 'BacABank'],
  ['970419', 'NCB'],
  ['970427', 'VietABank'],
];
export const bankName = (bin: string) => VN_BANKS.find(([b]) => b === bin)?.[1] ?? `BIN ${bin}`;

/** The code that identifies a payment in the transfer content: AF + 8 characters, without look-alikes (0/O, 1/I). */
export function paymentCode(rand: () => number = Math.random): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'AF';
  for (let i = 0; i < 8; i++) s += A[Math.floor(rand() * A.length)];
  return s;
}
/** Every code in a bank's transfer content (banks may drop spaces or change the case). */
export const codesIn = (content: string) => [...String(content ?? '').toUpperCase().matchAll(/AF[A-HJ-NP-Z2-9]{8}/g)].map((m) => m[0]);
