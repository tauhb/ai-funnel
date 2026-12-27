import { useState } from 'react';
import { api } from '../api';
import { putTo } from '../pages/course-store-upload';
import { act, confirmAsk, Copy, Input, Spinner, useLoad } from '../ui';
import { A } from './parts';
import { num } from './shop-parts';
import './shop2.css';
import './shop-store.css';
import './course-store.css';

/** Cài đặt → Bán hàng → Kho video: the shop's own Cloudflare R2 bucket for course videos (modules/course-store.ts). */

interface Store {
  connected: boolean;
  ready?: boolean;
  endpoint?: string;
  bucket?: string;
  access_key?: string;
  videos?: number;
  bytes?: number;
}
type Tested = { test_url: string; test_body: string };
const CORS = 'Đã kết nối R2, nhưng bucket chưa cho trình duyệt tải lên. Dán đoạn CORS bên dưới vào bucket, đợi khoảng 30 giây rồi bấm “Kiểm tra lại”.';
const cors = () => `[
  {
    "AllowedOrigins": ["${location.origin}"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]`;
const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${num(Math.round(b / 1e6))} MB`);

export function CourseStore() {
  const { data, reload } = useLoad<Store>(() => api.get('/api/courses/store'), []);
  if (!data) return <Spinner />;
  return <StoreForm key={`${data.endpoint}${data.bucket}${data.access_key}`} s={data} reload={reload} />;
}

function StoreForm({ s, reload }: { s: Store; reload: () => Promise<unknown> | void }) {
  const [edit, setEdit] = useState(!s.connected);
  const [f, setF] = useState({ endpoint: s.endpoint ?? '', bucket: s.bucket ?? '', access_key: s.access_key ?? '', secret_key: '' });
  const [busy, setBusy] = useState(false);
  /** The server's part passed; now the browser tries, because only it is bound by CORS. */
  const browserTest = async (r: Tested) => {
    const status = await putTo(r.test_url, new Blob([r.test_body]));
    if (status < 200 || status >= 300) throw new Error(CORS);
    await api.post('/api/courses/store/checked', {});
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    const done = await act(async () => (await fn(), true), ok);
    setBusy(false);
    await reload();
    return done;
  };
  const connect = () => run(async () => browserTest(await api.put<Tested>('/api/courses/store', f)), 'Đã kết nối kho video');
  const field = (k: keyof typeof f, label: string, more: object = {}) => (
    <label>
      <span>{label}</span>
      <Input value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} autoComplete="off" spellCheck={false} {...more} />
    </label>
  );
  const corsBox = (
    <div className="cs-cors">
      <pre tabIndex={0} aria-label="Đoạn CORS">{cors()}</pre>
      <Copy text={cors()} label="Sao chép đoạn CORS" />
    </div>
  );
  return (
    <section className="ss-card cs">
      <h2>Cloudflare R2</h2>
      {s.connected && !edit ? (
        <>
          <p>
            Bucket <b>{s.bucket}</b>: {s.videos ? `${num(s.videos)} video, ${size(s.bytes ?? 0)}` : 'chưa có video nào'}.
          </p>
          {s.ready ? (
            <p className="sp-note">
              Sẵn sàng. Tải video ngay trong bài học hoặc ở Thư viện video của <A to="courses">Khóa học</A>.
            </p>
          ) : (
            <>
              <p className="t2-bad">{CORS}</p>
              <p className="sp-note">Ở Cloudflare: mở bucket → Settings → CORS Policy → Add CORS policy → tab JSON.</p>
              {corsBox}
            </>
          )}
          <div className="sp-chips">
            <button type="button" className={s.ready ? 'btn secondary' : 'btn'} disabled={busy} onClick={() => void run(async () => browserTest(await api.post<Tested>('/api/courses/store/check', {})), 'Kho video hoạt động tốt')}>
              {busy ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
            </button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => setEdit(true)}>
              Đổi khóa hoặc bucket
            </button>
            <button
              type="button"
              className="btn ghost danger-text"
              disabled={busy}
              onClick={() => confirmAsk(s.videos ? `Ngắt kết nối? Học viên sẽ không xem được ${num(s.videos)} video ở kho này cho đến khi kết nối lại. File vẫn còn trong tài khoản Cloudflare của bạn.` : 'Ngắt kết nối kho video?') && void run(() => api.del('/api/courses/store'), 'Đã ngắt kết nối')}
            >
              Ngắt kết nối
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="c2-muted">Video nằm trong tài khoản Cloudflare của bạn. Miễn phí 10 GB đầu, khoảng 8 giờ video 720p, và học viên xem bao nhiêu cũng không tính phí băng thông.</p>
          <ol className="cs-steps">
            <li>
              Vào{' '}
              <a className="sp-link" href="https://dash.cloudflare.com/?to=/:account/r2/overview" target="_blank" rel="noopener noreferrer">
                trang R2 của Cloudflare
              </a>
              , bật R2 rồi tạo một bucket. Để bucket ở chế độ riêng tư.
            </li>
            <li>
              Mở bucket → Settings → CORS Policy → Add CORS policy → tab JSON, dán đoạn này rồi lưu:
              {corsBox}
            </li>
            <li>Về trang R2, mục API Tokens → Manage → Create API token. Chọn quyền “Object Read &amp; Write”, chỉ cho bucket vừa tạo.</li>
            <li>Chép các dòng Cloudflare hiện ra vào đây. Secret chỉ hiện một lần.</li>
          </ol>
          <div className="sp-fields">
            {field('endpoint', 'Địa chỉ S3 (endpoint)', { placeholder: 'https://….r2.cloudflarestorage.com' })}
            {field('bucket', 'Tên bucket')}
            {field('access_key', 'Access Key ID')}
            {field('secret_key', `Secret Access Key${s.connected ? ' (để trống: giữ khóa cũ)' : ''}`, { type: 'password' })}
          </div>
          {!!s.videos && <p className="sp-note">Đổi sang bucket khác thì {num(s.videos)} video ở bucket cũ tạm không xem được cho đến khi bạn nối lại bucket đó.</p>}
          <div className="sp-chips">
            <button type="button" className="btn" disabled={busy || !f.endpoint || !f.access_key || !(f.secret_key || s.connected)} onClick={async () => (await connect()) && setEdit(false)}>
              {busy ? 'Đang kiểm tra…' : 'Kết nối'}
            </button>
            {s.connected && (
              <button type="button" className="btn ghost" onClick={() => setEdit(false)}>
                Thôi
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export const STORE_TEXT = {
  gone: 'Kho đã ngắt kết nối',
  tooBig: 'Video lớn hơn 5 GB. Hãy xuất lại ở 720p hoặc chia thành nhiều bài.',
  links: 'Chỉ học viên đã ghi danh mới lấy được link xem, và link tự hết hạn sau vài giờ. Trong lúc còn hạn, ai có link đó đều mở được.',
  drop: 'hoặc kéo file vào đây. Video tải thẳng lên kho R2 của bạn, tối đa 5 GB. Nên xuất MP4 720p để học viên mạng yếu vẫn xem mượt. Mất mạng giữa chừng thì chọn lại đúng file đó để tải tiếp.',
};

/** Where a video could be chosen, while no store is connected. */
export const StoreHint = () => (
  <p className="cd-hint">
    Muốn tải video lên thay vì dán link? <A to="settings/video-store">Kết nối Cloudflare R2 của bạn</A>, miễn phí 10 GB đầu.
  </p>
);
