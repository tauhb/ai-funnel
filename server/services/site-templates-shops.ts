import { type B, type SiteTemplate, btn, col, faq, formBlock, h, lead, p, row, section } from './site-templates-kit.js';

/**
 * Three shop websites for Vietnam (docs/store.md#templates), written in Vietnamese: fashion, cosmetics, food. The pages of products,
 * collections, cart and policies come from the store itself; a template adds the look, the home page, one page of advice and contact.
 * No claim about the shop is made up – what only the shop can know is left to the shop. Pictures: server/assets/shops (CC0/public domain).
 */

export interface ShopSample {
  name: string;
  slug: string;
  /** What the buyer pays, in đồng. */
  price: number;
  compare?: number;
  image: string;
  collection: string;
  description: string;
  sizes?: string[];
}

const img = (name: string, alt: string, o: B = {}): B => ({ type: 'image', src: `shop-img:${name}`, alt, ...o });
const products = (heading: string, o: B = {}): B => ({ type: 'store_products', heading, columns: 4, limit: 4, padding: 72, ...o });
const collections = (heading: string, o: B = {}): B => ({ type: 'store_collections', heading, padding: 72, ...o });
const contactPage = {
  name: 'Liên hệ',
  slug: 'lien-he',
  seo: { title: 'Liên hệ – {{firma}}' },
  blocks: [section(row([col(5, [h('Liên hệ {{firma}}', 1), p('Hỏi về sản phẩm, đơn hàng hoặc đổi trả. Nếu đã đặt hàng, hãy ghi mã đơn để được trả lời nhanh hơn.')]), col(7, [formBlock('Gửi tin nhắn')])], { gap: 48 }), { pad_y: 72 })],
};
const orderFaq = (extra: [string, string][]) =>
  faq(
    [
      ['Đặt hàng thế nào?', 'Thêm sản phẩm vào giỏ, mở giỏ hàng rồi bấm Thanh toán. Bạn không cần tạo tài khoản.'],
      ['Xem lại đơn ở đâu?', 'Sau khi đặt, bạn có link xem đơn. Trang này hiện tình trạng đơn và mã vận đơn khi hàng đã gửi.'],
      ...extra,
      ['Hàng không đúng thì sao?', 'Bạn được đổi hoặc trả lại. Điều kiện, thời hạn và cách làm ở trang Đổi trả và hoàn tiền dưới chân trang.'],
    ],
    'Câu hỏi khi mua hàng',
    { pad_y: 72 },
  );
const footer = (guide: [string, string]) => ({
  text: '© {{firma}}',
  columns: [
    { title: 'Mua hàng', links: [['Tất cả sản phẩm', 'site:san-pham'], ['Giỏ hàng', 'site:gio-hang']] as [string, string][] },
    { title: 'Hỗ trợ', links: [guide, ['Liên hệ', 'lien-he']] as [string, string][] },
  ],
});
const base = { category: 'Cửa hàng', kind: 'website' as const, needs: ['form' as const], form: 'contact' as const, legal: [], search: true };
const headline = { fs: { desktop: 135, phone: 130 } };

export const SHOP_TEMPLATES: SiteTemplate[] = [
  {
    ...base,
    id: 'shop-thoi-trang',
    name: 'Cửa hàng thời trang',
    description: 'Ảnh lớn nhỏ xen kẽ, danh mục, hàng mới và trang chọn size.',
    tags: ['Quần áo', 'Phụ kiện', 'Size'],
    tokens: { colors: { brand: '#1f3a5f', accent: '#1f3a5f', bg: '#ffffff', surface: '#e8eef4', text: '#12181f', muted: '#4d5966', line: '#d5dde5' }, fonts: { heading: 'modern', body: 'modern' }, scale: { base: 17, ratio: 1.27 }, radius: { sm: 0, md: 0, lg: 0 } },
    header: { sticky: true, search: true },
    menu: [['Sản phẩm', 'site:san-pham'], ['Chọn size', 'chon-size'], ['Liên hệ', 'lien-he']],
    footer: footer(['Chọn size', 'chon-size']),
    pages: [
      {
        name: 'Trang chủ',
        slug: 'home',
        seo: { title: '{{firma}} – Quần áo và phụ kiện', description: 'Quần áo và phụ kiện tại {{firma}}. Xem giá, chọn size và đặt hàng trên website.' },
        blocks: [
          section(
            [
              row([col(8, [h('Quần áo cho mỗi ngày', 1, headline)]), col(4, [lead('Xem giá, chọn size và đặt hàng ngay trên website của {{firma}}.'), btn('Xem sản phẩm', 'site:san-pham')], { valign: 'bottom' })], { valign: 'bottom', gap: 32 }),
              row([col(8, [img('thoi-trang-1', 'Áo sơ mi vải kẻ sọc xanh nhạt')]), col(4, [img('thoi-trang-2', 'Móc áo gỗ trên giá treo')], { valign: 'bottom' })], { valign: 'bottom', gap: 24 }),
            ],
            { width: 'wide', pad_y: 48 },
          ),
          products('Hàng mới'),
          collections('Mua theo nhóm'),
          section(row([col(5, [h('Chưa chắc size?', 2)]), col(7, [p('Đo một chiếc áo hoặc quần bạn đang mặc vừa, trải phẳng trên bàn, rồi so với số đo ở trang sản phẩm. Cách này đúng hơn chọn theo cân nặng.'), btn('Cách đo và chọn size', 'page:chon-size')])], { gap: 48 }), { bg: 'token:brand', color: '#ffffff', pad_y: 80 }),
          orderFaq([['Mặc không vừa có đổi được không?', 'Giữ nguyên nhãn mác, chưa giặt, rồi liên hệ để đổi size theo trang Đổi trả và hoàn tiền.']]),
        ],
      },
      {
        name: 'Chọn size',
        slug: 'chon-size',
        seo: { title: 'Cách đo và chọn size – {{firma}}', description: 'Cách đo áo, quần đang mặc vừa để chọn đúng size khi mua online.' },
        blocks: [
          section(row([col(5, [h('Đo áo bạn đang mặc vừa', 1)]), col(7, [lead('Trải phẳng áo hoặc quần trên bàn, vuốt thẳng, không kéo giãn. So từng số với số đo ghi ở trang sản phẩm.')])], { gap: 48 }), { pad_y: 72 }),
          section(
            row([
              col(6, [h('Áo', 2), p('- Vai: từ đường may vai trái sang vai phải.\n- Ngực: ngang dưới nách, nhân đôi.\n- Dài áo: từ điểm cao nhất của vai xuống gấu.\n- Dài tay: từ đường may vai tới cổ tay áo.')]),
              col(6, [h('Quần', 2), p('- Eo: ngang cạp quần, nhân đôi.\n- Mông: ngang chỗ rộng nhất, nhân đôi.\n- Dài quần: từ cạp xuống gấu theo đường may ngoài.\n- Đùi: ngang dưới đáy quần, nhân đôi.')]),
            ], { gap: 48 }),
            { bg: 'token:surface', pad_y: 72 },
          ),
          section(row([col(5, [h('Ở giữa hai size', 2)]), col(7, [p('Vải dệt thoi như linen, kaki gần như không giãn: lấy size lớn hơn. Vải thun có giãn: lấy size nhỏ hơn nếu thích ôm. Vải sợi tự nhiên có thể co nhẹ sau lần giặt đầu.'), btn('Hỏi về size', 'page:lien-he')])], { gap: 48 }), { pad_y: 72 }),
        ],
      },
      contactPage,
    ],
    shop: {
      collections: [['ao', 'Áo'], ['ao-am', 'Áo ấm'], ['phu-kien', 'Phụ kiện']],
      samples: [
        { name: 'Áo sơ mi kẻ sọc', slug: 'ao-so-mi-ke-soc', price: 390000, image: 'thoi-trang-so-mi', collection: 'ao', description: 'Sơ mi vải mỏng, kẻ sọc nhỏ, cài nút trước.', sizes: ['S', 'M', 'L'] },
        { name: 'Áo len trơn', slug: 'ao-len-tron', price: 190000, compare: 240000, image: 'thoi-trang-ao-len', collection: 'ao-am', description: 'Áo len dệt kim, nhiều màu.', sizes: ['M', 'L'] },
        { name: 'Áo nỉ xám', slug: 'ao-ni-xam', price: 320000, image: 'thoi-trang-ao-ni', collection: 'ao-am', description: 'Áo nỉ màu xám nhạt, mặc ngoài khi trời lạnh.', sizes: ['S', 'M'] },
        { name: 'Mũ cói vành ngắn', slug: 'mu-coi-vanh-ngan', price: 150000, image: 'thoi-trang-mu', collection: 'phu-kien', description: 'Mũ đan vành ngắn, có dải viền.' },
      ],
    },
  },
  {
    ...base,
    id: 'shop-my-pham',
    name: 'Cửa hàng mỹ phẩm',
    description: 'Màn hình chia đôi ảnh và chữ, chọn theo loại da, cách đọc nhãn.',
    tags: ['Chăm sóc da', 'Nước hoa', 'Thành phần'],
    tokens: { colors: { brand: '#1d5140', accent: '#1d5140', bg: '#ffffff', surface: '#dfece5', text: '#10201a', muted: '#465a51', line: '#cbdcd3' }, fonts: { heading: 'modern', body: 'modern' }, scale: { base: 18, ratio: 1.25 }, radius: { sm: 8, md: 24, lg: 32 } },
    header: { sticky: true, search: true },
    menu: [['Sản phẩm', 'site:san-pham'], ['Chọn theo da', 'chon-theo-da'], ['Liên hệ', 'lien-he']],
    footer: footer(['Chọn theo da', 'chon-theo-da']),
    pages: [
      {
        name: 'Trang chủ',
        slug: 'home',
        seo: { title: '{{firma}} – Mỹ phẩm và chăm sóc da', description: 'Mỹ phẩm tại {{firma}}, có thành phần và hạn dùng ở từng trang sản phẩm.' },
        blocks: [
          section(row([col(6, [img('my-pham-1', 'Chai thủy tinh nâu có ống nhỏ giọt đặt trên kệ gỗ')]), col(6, [h('Mỹ phẩm ghi rõ thành phần', 1), lead('Thành phần, xuất xứ và cách dùng nằm ngay ở trang sản phẩm của {{firma}}.'), btn('Xem sản phẩm', 'site:san-pham', { text2: 'Chọn theo da', url2: 'page:chon-theo-da' })], { valign: 'center' })], { valign: 'center', gap: 56 }), { bg: 'token:surface', width: 'wide', pad_y: 48 }),
          products('Đang bán'),
          section(
            [
              row([col(12, [img('my-pham-2', 'Bánh xà phòng đính hoa vải trên đĩa thủy tinh')])]),
              row([col(5, [h('Đọc nhãn trước khi mua', 2)]), col(7, [p('Thành phần xếp từ nhiều đến ít. Tìm thứ bạn từng dị ứng trước, rồi mới xem công dụng.\n\nKý hiệu hũ mở nắp kèm số, ví dụ 12M, là số tháng nên dùng hết sau khi mở.'), btn('Cách chọn theo loại da', 'page:chon-theo-da')])], { gap: 48 }),
            ],
            { pad_y: 72 },
          ),
          collections('Theo nhóm', { padding: 24 }),
          orderFaq([['Đã mở nắp có trả được không?', 'Hàng lỗi hoặc sai thì được. Hàng đã mở mà chỉ đổi ý thì không, vì lý do vệ sinh.']]),
        ],
      },
      {
        name: 'Chọn theo da',
        slug: 'chon-theo-da',
        seo: { title: 'Chọn mỹ phẩm theo loại da – {{firma}}', description: 'Cách nhận biết loại da và thử mỹ phẩm mới trước khi dùng.' },
        blocks: [
          section(row([col(5, [h('Biết da mình trước', 1)]), col(7, [lead('Rửa mặt, lau khô, không bôi gì. Sau một giờ, xem da ở trán, mũi và má.')])], { gap: 48 }), { bg: 'token:surface', pad_y: 72 }),
          section(
            [
              row([col(6, [h('Bóng cả mặt: da dầu', 2, { fs: { desktop: 80 } }), p('Chọn loại lỏng, nhẹ, ghi không gây bít tắc lỗ chân lông.')]), col(6, [h('Căng, bong nhẹ: da khô', 2, { fs: { desktop: 80 } }), p('Chọn kem đặc hơn. Bôi khi da còn hơi ẩm.')])], { gap: 48 }),
              row([col(6, [h('Chỉ bóng trán và mũi: da hỗn hợp', 2, { fs: { desktop: 80 } }), p('Dùng loại nhẹ cho cả mặt, thêm kem ở hai má.')]), col(6, [h('Dễ đỏ, rát: da nhạy cảm', 2, { fs: { desktop: 80 } }), p('Chọn loại ít thành phần, không hương liệu. Thử từng món một.')])], { gap: 48 }),
            ],
            { pad_y: 72 },
          ),
          section(row([col(5, [h('Thử trước khi bôi lên mặt', 2)]), col(7, [p('Bôi một ít ở mặt trong cánh tay, chờ 24 giờ. Nếu đỏ, ngứa hoặc rát thì không dùng. Đang điều trị da, mang thai hoặc cho con bú thì hỏi bác sĩ trước.')])], { gap: 48 }), { bg: 'token:brand', color: '#ffffff', pad_y: 72 }),
        ],
      },
      contactPage,
    ],
    shop: {
      collections: [['cham-soc-da', 'Chăm sóc da'], ['tam-goi', 'Tắm gội'], ['nuoc-hoa', 'Nước hoa']],
      samples: [
        { name: 'Dầu dưỡng 30 ml', slug: 'dau-duong-30ml', price: 260000, image: 'my-pham-dau', collection: 'cham-soc-da', description: 'Chai thủy tinh nâu, có ống nhỏ giọt.' },
        { name: 'Kem dưỡng 50 g', slug: 'kem-duong-50g', price: 340000, compare: 420000, image: 'my-pham-kem', collection: 'cham-soc-da', description: 'Kem đặc màu trắng, đựng trong hũ có nắp.' },
        { name: 'Xà phòng đính hoa vải', slug: 'xa-phong-dinh-hoa-vai', price: 95000, image: 'my-pham-xa-phong', collection: 'tam-goi', description: 'Bánh xà phòng đính hoa vải, dùng làm quà tặng.' },
        { name: 'Nước hoa 50 ml', slug: 'nuoc-hoa-50ml', price: 690000, image: 'my-pham-nuoc-hoa', collection: 'nuoc-hoa', description: 'Chai thủy tinh, nắp đen.' },
      ],
    },
  },
  {
    ...base,
    id: 'shop-thuc-pham',
    name: 'Cửa hàng thực phẩm',
    description: 'Chữ lớn trên nền vàng lúa, đặc sản theo nhóm và trang bảo quản.',
    tags: ['Đặc sản', 'Đồ khô', 'Bảo quản'],
    tokens: { colors: { brand: '#204d26', accent: '#204d26', bg: '#ffffff', surface: '#f6cf4a', text: '#17200f', muted: '#48523f', line: '#dfe3d8' }, fonts: { heading: 'geometric', body: 'system' }, scale: { base: 18, ratio: 1.3 }, radius: { sm: 4, md: 8, lg: 12 } },
    header: { sticky: true, search: true },
    menu: [['Sản phẩm', 'site:san-pham'], ['Bảo quản', 'bao-quan'], ['Liên hệ', 'lien-he']],
    footer: footer(['Cách bảo quản', 'bao-quan']),
    pages: [
      {
        name: 'Trang chủ',
        slug: 'home',
        seo: { title: '{{firma}} – Gạo, hạt và cà phê', description: 'Gạo, hạt và cà phê tại {{firma}}. Có xuất xứ, khối lượng và cách bảo quản ở từng sản phẩm.' },
        blocks: [
          section(
            [
              row([col(8, [h('Gạo, hạt và cà phê', 1, headline)]), col(4, [lead('Xuất xứ và khối lượng ghi ở từng sản phẩm. Đặt trên website, nhận tại nhà.'), btn('Xem sản phẩm', 'site:san-pham')], { valign: 'bottom' })], { valign: 'bottom', gap: 32 }),
              row([col(12, [img('thuc-pham-1', 'Ruộng bậc thang và bản làng ở Hà Giang')])]),
            ],
            { bg: 'token:surface', width: 'wide', pad_y: 56 },
          ),
          products('Đang bán'),
          section(row([col(5, [img('thuc-pham-2', 'Bông lúa chín trĩu hạt')]), col(7, [h('Mua vừa đủ dùng', 2), p('Gạo mới thơm nhất trong vài tháng đầu. Cà phê rang ngon nhất trong vài tuần. Hạt để lâu dễ hôi dầu.\n\nMua lượng nhỏ, mua lại khi gần hết, bạn luôn có hàng còn thơm.'), btn('Cách bảo quản', 'page:bao-quan')], { valign: 'center' })], { valign: 'center', gap: 56 }), { pad_y: 72 }),
          collections('Theo nhóm'),
          orderFaq([['Hạn dùng xem ở đâu?', 'In trên bao bì từng gói. Khi nhận hàng, hãy xem hạn dùng và niêm phong trước.']]),
        ],
      },
      {
        name: 'Bảo quản',
        slug: 'bao-quan',
        seo: { title: 'Cách bảo quản gạo, hạt và cà phê – {{firma}}', description: 'Cách giữ gạo không mọt, hạt không hôi dầu và cà phê còn thơm.' },
        blocks: [
          section(row([col(5, [h('Khô, mát, kín', 1)]), col(7, [lead('Ẩm, nóng, ánh sáng và không khí làm thực phẩm khô hỏng nhanh. Giữ được cả bốn thứ này là đủ.')])], { gap: 48 }), { bg: 'token:surface', pad_y: 72 }),
          section(
            [
              row([col(4, [img('thuc-pham-gao', 'Hạt gạo trắng')]), col(8, [h('Gạo', 2), p('Đựng trong thùng có nắp, để nơi thoáng. Không đổ gạo mới lên gạo cũ. Trời nồm thì mua ít hơn.')], { valign: 'center' })], { gap: 48 }),
              row([col(4, [img('thuc-pham-hat-dieu', 'Hạt điều rang')]), col(8, [h('Hạt điều và các loại hạt', 2), p('Buộc kín sau mỗi lần lấy. Chưa ăn hết trong hai tuần thì cất ngăn mát. Hạt có mùi dầu cũ thì bỏ.')], { valign: 'center' })], { gap: 48 }),
              row([col(4, [img('thuc-pham-ca-phe', 'Hạt cà phê rang')]), col(8, [h('Cà phê', 2), p('Giữ trong túi có van hoặc hũ kín, tránh nắng. Xay ngay trước khi pha. Không để tủ lạnh vì dễ hút ẩm và mùi.')], { valign: 'center' })], { gap: 48 }),
            ],
            { pad_y: 72 },
          ),
        ],
      },
      contactPage,
    ],
    shop: {
      collections: [['hat', 'Các loại hạt'], ['gao', 'Gạo'], ['ca-phe', 'Cà phê']],
      samples: [
        { name: 'Hạt điều rang 500 g', slug: 'hat-dieu-rang-500g', price: 185000, compare: 210000, image: 'thuc-pham-hat-dieu', collection: 'hat', description: 'Hạt điều rang chín, bóc vỏ.' },
        { name: 'Hạt điều vỏ lụa 500 g', slug: 'hat-dieu-vo-lua-500g', price: 165000, image: 'thuc-pham-dieu-vo', collection: 'hat', description: 'Hạt điều còn vỏ lụa.' },
        { name: 'Gạo trắng 5 kg', slug: 'gao-trang-5kg', price: 145000, image: 'thuc-pham-gao', collection: 'gao', description: 'Gạo trắng đóng túi 5 kg.' },
        { name: 'Cà phê rang nguyên hạt 250 g', slug: 'ca-phe-rang-250g', price: 120000, image: 'thuc-pham-ca-phe', collection: 'ca-phe', description: 'Cà phê rang, chưa xay.' },
      ],
    },
  },
];
