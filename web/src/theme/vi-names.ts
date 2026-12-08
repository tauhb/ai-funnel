import { getLocale } from '../i18n';

/** Vietnamese names of themes and choices on the Darstellung page. Single German words, so they are not in the global dictionary. */
const VI: Record<string, string> = {
  'AI Funnel Standard': 'AI Funnel tiêu chuẩn', Nordlicht: 'Bắc cực', Graphit: 'Than chì', Sand: 'Cát', Wald: 'Rừng', Ozean: 'Đại dương', Aubergine: 'Cà tím', Mitternacht: 'Nửa đêm',
  Papier: 'Giấy', Solar: 'Nắng', Fjord: 'Vịnh', Vampir: 'Ma cà rồng', Mokka: 'Cà phê', 'Rosé': 'Hồng phấn', Neonnacht: 'Đêm neon', Kontrast: 'Tương phản', Pastell: 'Màu phấn',
  'Business Blau': 'Xanh doanh nghiệp', Terrakotta: 'Đất nung',
  Hell: 'Sáng', Dunkel: 'Tối', 'Wie das System': 'Theo hệ thống', Aus: 'Tắt', Dezent: 'Nhẹ', Klar: 'Rõ', Vibrant: 'Rực rỡ', Harmonisch: 'Hài hòa', Regenbogen: 'Cầu vồng', Gedeckt: 'Trầm',
  Linien: 'Nét', Fein: 'Mảnh', 'Kräftig': 'Đậm', Eckig: 'Vuông', Duotone: 'Hai tông', 'Gefüllt': 'Tô đặc', Voll: 'Đầy đủ', Schmal: 'Thu gọn', Kompakt: 'Gọn', Normal: 'Vừa', Komfortabel: 'Thoáng',
  Luftig: 'Thoáng', Klein: 'Nhỏ', 'Groß': 'Lớn', 'Sehr groß': 'Rất lớn',
  'Weiß und Jadegrün, ruhig und klar.': 'Trắng và xanh ngọc, dịu và rõ.',
};
export const viName = (s: string): string => (getLocale() === 'vi' ? (VI[s] ?? s) : s);
