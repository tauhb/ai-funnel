import type { BuiltinTemplate } from './hq-template.js';
import type { IndustryKey } from './industry-model.js';
import type { SnapshotData } from './snapshots.js';

/**
 * The ready-made set-up of each industry (shell v2, the welcome wizard): a pipeline, one form, a booking calendar where people
 * book, message templates and three workflows – plain data in the snapshot format, loaded by modules/hq-template.ts.
 *
 * Two kinds of workflows: the internal one (a form comes in → a deal and a task for the team, nothing is sent) is switched on;
 * everything that writes to customers arrives as a draft for the owner to read first. No prices, no invented customers.
 */
interface Spec {
  key: IndustryKey;
  name: string;
  description: string;
  pipeline: string;
  stages: string[];
  fields: { key: string; label: string; options?: string[] }[];
  tags: string[];
  form: { name: string; title: string; submit: string; thanks: string; tag: string };
  /** The task the team gets for a new enquiry. */
  task: string;
  deal: string;
  calendar?: { name: string; description: string; duration: number; days: string[]; from: string; to: string };
  messages: { name: string; body: string }[];
  flows: ('review' | 'noshow' | 'follow' | 'won')[];
}

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const HI = 'Chào {{contact.first_name|bạn}},';
const BYE = '{{location.name}}';

const SPECS: Spec[] = [
  {
    key: 'spa',
    name: 'Spa, thẩm mỹ, phòng khám',
    description: 'Từ lúc khách hỏi dịch vụ tới khi quay lại: lịch hẹn, nhắc lịch, xin đánh giá.',
    pipeline: 'Tư vấn dịch vụ',
    stages: ['Mới hỏi', 'Đã tư vấn', 'Đã đặt lịch', 'Đã làm dịch vụ', 'Quay lại'],
    fields: [{ key: 'dich_vu_quan_tam', label: 'Dịch vụ quan tâm' }, { key: 'luu_y_suc_khoe', label: 'Lưu ý sức khỏe' }],
    tags: ['khách mới', 'khách thân thiết', 'cần tái khám'],
    form: { name: 'Đăng ký tư vấn', title: 'Đăng ký tư vấn miễn phí', submit: 'Gửi đăng ký', thanks: 'Cảm ơn bạn. Chúng tôi sẽ gọi lại trong ngày.', tag: 'khách mới' },
    task: 'Gọi tư vấn {{contact.name}}',
    deal: 'Tư vấn {{contact.name}}',
    calendar: { name: 'Lịch hẹn dịch vụ', description: 'Chọn giờ bạn tiện, chúng tôi giữ chỗ cho bạn.', duration: 60, days: [...WEEK, 'sun'], from: '09:00', to: '19:00' },
    messages: [
      { name: 'Trả lời hỏi giá', body: `${HI}\n\ncảm ơn bạn đã quan tâm. Để báo giá đúng với tình trạng của bạn, bạn cho mình xin vài thông tin và thời gian tiện ghé nhé.\n\n${BYE}` },
      { name: 'Dặn dò sau dịch vụ', body: `${HI}\n\ncảm ơn bạn đã ghé hôm nay. Nếu thấy điều gì bất thường, bạn nhắn lại ngay để được hỗ trợ nhé.\n\n${BYE}` },
      { name: 'Mời quay lại', body: `${HI}\n\nđã một thời gian bạn chưa ghé. Bạn muốn đặt lịch tuần này không?\n\n${BYE}` },
    ],
    flows: ['noshow', 'review'],
  },
  {
    key: 'edu',
    name: 'Khóa học & đào tạo',
    description: 'Từ lúc để lại số tới khi ghi danh: tư vấn, nhắc học phí, chào học viên.',
    pipeline: 'Tuyển sinh',
    stages: ['Để lại số', 'Đã tư vấn', 'Học thử', 'Chờ học phí', 'Đã ghi danh'],
    fields: [{ key: 'khoa_hoc_quan_tam', label: 'Khóa học quan tâm' }, { key: 'trinh_do', label: 'Trình độ hiện tại', options: ['Mới bắt đầu', 'Đã biết cơ bản', 'Nâng cao'] }],
    tags: ['quan tâm khóa học', 'học viên', 'cựu học viên'],
    form: { name: 'Đăng ký tư vấn khóa học', title: 'Nhận tư vấn khóa học', submit: 'Nhận tư vấn', thanks: 'Cảm ơn bạn. Tư vấn viên sẽ liên hệ trong ngày.', tag: 'quan tâm khóa học' },
    task: 'Tư vấn khóa học cho {{contact.name}}',
    deal: 'Ghi danh {{contact.name}}',
    messages: [
      { name: 'Trả lời hỏi khóa học', body: `${HI}\n\ncảm ơn bạn đã quan tâm. Bạn đang ở trình độ nào và muốn đạt điều gì để mình tư vấn đúng khóa?\n\n${BYE}` },
      { name: 'Nhắc học phí', body: `${HI}\n\nmình giữ chỗ cho bạn đến hết tuần này. Bạn hoàn tất học phí để mình xếp lớp nhé.\n\n${BYE}` },
      { name: 'Chào học viên mới', body: `${HI}\n\nchào mừng bạn vào lớp. Mình sẽ gửi lịch học và tài liệu trước buổi đầu.\n\n${BYE}` },
    ],
    flows: ['follow', 'won'],
  },
  {
    key: 'realty',
    name: 'Bất động sản',
    description: 'Từ lúc khách hỏi dự án tới khi đặt cọc: lịch xem nhà, theo dõi nhu cầu.',
    pipeline: 'Khách mua',
    stages: ['Mới hỏi', 'Đã xác định nhu cầu', 'Đã xem nhà', 'Thương lượng', 'Đặt cọc'],
    fields: [{ key: 'ngan_sach', label: 'Ngân sách' }, { key: 'khu_vuc', label: 'Khu vực' }, { key: 'loai_bds', label: 'Loại', options: ['Căn hộ', 'Nhà phố', 'Đất nền', 'Cho thuê'] }],
    tags: ['khách mua', 'khách thuê', 'nhà đầu tư'],
    form: { name: 'Nhận thông tin dự án', title: 'Nhận bảng giá và thông tin', submit: 'Nhận thông tin', thanks: 'Cảm ơn bạn. Chuyên viên sẽ gửi thông tin ngay.', tag: 'khách mua' },
    task: 'Gọi {{contact.name}} hỏi nhu cầu',
    deal: 'Nhu cầu của {{contact.name}}',
    calendar: { name: 'Lịch xem nhà', description: 'Chọn giờ xem nhà, chuyên viên sẽ đón bạn tại dự án.', duration: 60, days: [...WEEK, 'sun'], from: '08:00', to: '18:00' },
    messages: [
      { name: 'Hỏi nhu cầu', body: `${HI}\n\nbạn đang tìm ở khu vực nào và khoảng ngân sách bao nhiêu để mình gửi đúng căn phù hợp?\n\n${BYE}` },
      { name: 'Sau buổi xem nhà', body: `${HI}\n\ncảm ơn bạn đã dành thời gian đi xem. Bạn thấy căn hôm nay thế nào, có điểm nào cần mình làm rõ thêm không?\n\n${BYE}` },
    ],
    flows: ['noshow', 'follow'],
  },
  {
    key: 'shop',
    name: 'Bán hàng online',
    description: 'Từ lúc khách nhắn hỏi tới khi mua lại: theo đơn, cảm ơn, xin đánh giá.',
    pipeline: 'Khách hỏi mua',
    stages: ['Nhắn hỏi', 'Đã tư vấn', 'Chờ thanh toán', 'Đã mua'],
    fields: [{ key: 'san_pham_quan_tam', label: 'Sản phẩm quan tâm' }, { key: 'dia_chi_giao', label: 'Địa chỉ giao hàng' }],
    tags: ['khách mới', 'đã mua', 'mua nhiều lần', 'khách sỉ'],
    form: { name: 'Đăng ký mua hàng', title: 'Để lại thông tin, shop gọi lại', submit: 'Gửi', thanks: 'Cảm ơn bạn. Shop sẽ gọi xác nhận sớm.', tag: 'khách mới' },
    task: 'Gọi xác nhận với {{contact.name}}',
    deal: 'Đơn của {{contact.name}}',
    messages: [
      { name: 'Trả lời hỏi hàng', body: `${HI}\n\nsản phẩm này còn hàng. Bạn cho shop xin số điện thoại và địa chỉ để báo phí giao nhé.\n\n${BYE}` },
      { name: 'Cảm ơn sau khi mua', body: `${HI}\n\ncảm ơn bạn đã ủng hộ. Nhận hàng có gì chưa ưng, bạn nhắn shop xử lý ngay nhé.\n\n${BYE}` },
    ],
    flows: ['follow', 'won'],
  },
  {
    key: 'b2b',
    name: 'Dịch vụ B2B',
    description: 'Từ lúc khách liên hệ tới khi ký hợp đồng: lịch trao đổi, báo giá, theo dõi.',
    pipeline: 'Bán hàng B2B',
    stages: ['Mới liên hệ', 'Đã trao đổi', 'Đã gửi báo giá', 'Thương lượng', 'Ký hợp đồng'],
    fields: [{ key: 'quy_mo', label: 'Quy mô công ty', options: ['Dưới 10 người', '10–50 người', '50–200 người', 'Trên 200 người'] }, { key: 'nhu_cau', label: 'Nhu cầu' }],
    tags: ['tiềm năng', 'khách hàng', 'đối tác'],
    form: { name: 'Liên hệ tư vấn', title: 'Trao đổi với chuyên gia', submit: 'Gửi liên hệ', thanks: 'Cảm ơn bạn. Chúng tôi sẽ liên hệ trong một ngày làm việc.', tag: 'tiềm năng' },
    task: 'Liên hệ {{contact.name}} hẹn lịch trao đổi',
    deal: 'Tư vấn {{contact.name}}',
    calendar: { name: 'Lịch trao đổi 30 phút', description: 'Trao đổi trực tuyến về nhu cầu của bạn.', duration: 30, days: WEEK.slice(0, 5), from: '08:30', to: '17:30' },
    messages: [
      { name: 'Sau buổi trao đổi', body: `${HI}\n\ncảm ơn anh chị đã dành thời gian. Chúng tôi sẽ gửi báo giá trong hai ngày làm việc.\n\n${BYE}` },
      { name: 'Theo dõi báo giá', body: `${HI}\n\nanh chị đã xem báo giá chưa, có điểm nào cần điều chỉnh không?\n\n${BYE}` },
    ],
    flows: ['noshow', 'follow'],
  },
  {
    key: 'agency',
    name: 'Agency marketing',
    description: 'Từ lúc nhận brief tới khi chạy dự án: hẹn tư vấn, gửi đề xuất, theo dõi.',
    pipeline: 'Khách dịch vụ',
    stages: ['Nhận brief', 'Đã tư vấn', 'Gửi đề xuất', 'Chốt hợp đồng', 'Đang chạy'],
    fields: [{ key: 'dich_vu', label: 'Dịch vụ cần', options: ['Quảng cáo', 'Website', 'Nội dung', 'Trọn gói'] }, { key: 'ngan_sach_thang', label: 'Ngân sách tháng' }],
    tags: ['brief mới', 'khách đang chạy', 'đối tác'],
    form: { name: 'Gửi brief', title: 'Kể chúng tôi nghe về dự án', submit: 'Gửi brief', thanks: 'Cảm ơn bạn. Chúng tôi sẽ phản hồi trong một ngày làm việc.', tag: 'brief mới' },
    task: 'Đọc brief và gọi {{contact.name}}',
    deal: 'Dự án của {{contact.name}}',
    calendar: { name: 'Lịch tư vấn 45 phút', description: 'Trao đổi về mục tiêu và ngân sách.', duration: 45, days: WEEK.slice(0, 5), from: '08:30', to: '17:30' },
    messages: [
      { name: 'Nhận brief', body: `${HI}\n\nmình đã nhận brief. Mình đọc kỹ và hẹn bạn trao đổi trong một ngày làm việc nhé.\n\n${BYE}` },
      { name: 'Theo dõi đề xuất', body: `${HI}\n\nbạn đã xem đề xuất chưa? Mình sẵn sàng chỉnh theo ngân sách của bạn.\n\n${BYE}` },
    ],
    flows: ['noshow', 'follow'],
  },
];

function build(s: Spec): BuiltinTemplate {
  const PIPE = `p-${s.key}`;
  const FORM = `f-${s.key}`;
  const stages = s.stages.map((name, i) => ({ id: `${s.key}-${i + 1}`, name }));
  let n = 0;
  const step = (type: string, rest: Record<string, unknown>) => ({ id: `s${++n}`, type, ...rest });
  const flow = (id: string, name: string, trigger: Record<string, any>, steps: any[]) => ({ id: `${s.key}-${id}`, name, status: 'draft', trigger, steps, settings: {} });
  const mail = (subject: string, text: string) => step('send_email', { subject, body: `${HI}\n\n${text}\n\n${BYE}`, isHtml: false });
  const RECIPES: Record<Spec['flows'][number], () => SnapshotData['workflows'][number]> = {
    noshow: () => flow('noshow', 'Khách không tới: mời đặt lại', { type: 'appointment.status_changed', config: { status: 'noshow' } }, [step('wait', { amount: 2, unit: 'hours' }), mail('Hẹn bạn lịch khác nhé', 'hôm nay mình chưa gặp được bạn. Bạn muốn đổi sang ngày nào?')]),
    review: () => flow('review', 'Xin đánh giá sau dịch vụ', { type: 'appointment.status_changed', config: { status: 'showed' } }, [step('wait', { amount: 1, unit: 'days' }), step('review_request', { channel: 'email' })]),
    follow: () => flow('follow', 'Hỏi lại khách sau 2 ngày', { type: 'form.submitted', config: { form_id: FORM } }, [step('wait', { amount: 2, unit: 'days' }), mail('Bạn còn cần hỗ trợ không?', 'bạn đã nhận được thông tin chưa? Nếu còn điều gì chưa rõ, bạn trả lời thư này nhé.')]),
    won: () => flow('won', 'Cảm ơn khi khách mua', { type: 'opportunity.status_changed', config: { status: 'won' } }, [mail('Cảm ơn bạn', 'cảm ơn bạn đã tin tưởng. Cần gì bạn cứ trả lời thư này.')]),
  };
  const field = (id: string, type: string, label: string, name: string, extra: Record<string, unknown> = {}) => ({ id, type, label, name, required: false, options: [], ...extra });
  const inbound = {
    ...flow('inbound', 'Có đăng ký mới: tạo cơ hội và giao việc gọi', { type: 'form.submitted', config: { form_id: FORM } }, [
      step('move_opportunity', { pipeline_id: PIPE, stage_id: stages[0].id, create_if_missing: true }),
      step('create_task', { title: s.task, description: '', due_in_days: 0 }),
    ]),
    // Nothing is sent to the customer: the one workflow that runs from the first minute. (Reminders before an appointment are the calendar's own.)
    status: 'active',
  };
  return {
    id: `nganh-${s.key}`,
    name: s.name,
    description: s.description,
    snapshot: {
      version: 1,
      custom_fields: s.fields.map((f, i) => ({ key: f.key, label: f.label, type: f.options ? 'select' : 'text', options: f.options ?? [], position: i })),
      tags: s.tags,
      pipelines: [{ id: PIPE, name: s.pipeline, stages }],
      calendars: s.calendar
        ? [{ id: `c-${s.key}`, slug: `lich-${s.key}`, name: s.calendar.name, description: s.calendar.description, duration: s.calendar.duration, interval: s.calendar.duration, min_notice: 2, max_days: 30, availability: Object.fromEntries(s.calendar.days.map((d) => [d, [[s.calendar!.from, s.calendar!.to]]])), settings: { ask_phone: true } }]
        : [],
      forms: [
        {
          id: FORM,
          name: s.form.name,
          kind: 'form',
          fields: [field('f1', 'text', 'Họ tên', 'first_name', { required: true }), field('f2', 'phone', 'Số điện thoại', 'phone', { required: true }), field('f3', 'email', 'Email', 'email'), field('f4', s.fields[0].options ? 'select' : 'text', s.fields[0].label, `custom.${s.fields[0].key}`, { options: s.fields[0].options ?? [] })],
          settings: { title: s.form.title, submit_text: s.form.submit, thank_you: s.form.thanks, tags: [s.form.tag] },
        },
      ],
      funnels: [],
      workflows: [inbound, ...s.flows.map((f) => RECIPES[f]())],
      templates: s.messages.map((m) => ({ name: m.name, channel: 'email', subject: m.name, body: m.body, is_html: 0 })),
      products: [],
    },
    extras: {},
  };
}

export const INDUSTRY_PACKS: BuiltinTemplate[] = SPECS.map(build);
export const packOf = (key: IndustryKey): BuiltinTemplate => INDUSTRY_PACKS.find((p) => p.id === `nganh-${key}`)!;
/** One line per thing a pack brings, for the wizard: pipeline, calendar, form, workflows. */
export const packLines = (p: BuiltinTemplate): string[] => [
  `Quy trình bán hàng: ${p.snapshot.pipelines[0].stages.map((x) => x.name).join(', ')}`,
  ...p.snapshot.calendars.map((c) => `Trang đặt lịch: ${c.name}`),
  `Form: ${p.snapshot.forms[0].name}`,
  `${p.snapshot.workflows.length} quy trình tự động, ${p.snapshot.templates.length} mẫu tin`,
];
