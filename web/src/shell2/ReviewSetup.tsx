import { Suspense, useState } from 'react';
import { api } from '../api';
import { lazyPages } from '../lazy';
import { QrButton, ShareLink } from '../QrCode';
import { act, CodeBox, Modal, Spinner, Tabs, useLoad } from '../ui';
import { A } from './parts';

// Classic panels, loaded on demand (each keeps its own chunk).
const { GoogleReviewsPanel } = lazyPages(() => import('../pages/GoogleReviews'), 'GoogleReviewsPanel');
const { ReviewSourcesPanel } = lazyPages(() => import('../pages/ReviewSources'), 'ReviewSourcesPanel');
const { VideoTestimonialsPanel } = lazyPages(() => import('../pages/VideoTestimonials'), 'VideoTestimonialsPanel');
const { ReplySettingsPanel } = lazyPages(() => import('../pages/ReviewReplies'), 'ReplySettingsPanel');

export type SetupTab = 'sources' | 'widget' | 'video' | 'ai' | 'ask';
const TABS: [SetupTab, string][] = [
  ['sources', 'Nguồn'],
  ['widget', 'Widget & QR'],
  ['video', 'Video'],
  ['ai', 'Trả lời AI'],
  ['ask', 'Nhắc lại'],
];

/** "Cài đặt đánh giá": everything that is set up once – sources, widget and QR, video testimonials, AI tone, reminders. */
export function ReviewSetup({ tab, onTab, widget, cfg, onCfg, onClose }: { tab: SetupTab; onTab: (t: SetupTab) => void; widget: string; cfg: any; onCfg: () => void; onClose: () => void }) {
  return (
    <Modal title="Cài đặt đánh giá" onClose={onClose} className="drawer rv2-setup-drawer">
      <Tabs tabs={TABS} value={tab} onChange={(v) => onTab(v as SetupTab)} />
      <Suspense fallback={<Spinner />}>
        {tab === 'sources' && (
          <div className="rv2-setup-body">
            <GoogleReviewsPanel list={false} />
            <ReviewSourcesPanel feed={false} />
            <p className="rv2-muted">
              Khoá API Google, hồ sơ doanh nghiệp: <A to="settings/reviews">Cài đặt → Đánh giá</A>
            </p>
          </div>
        )}
        {tab === 'widget' && <WidgetQr widget={widget} />}
        {tab === 'video' && (
          <div className="rv2-setup-body">
            <VideoTestimonialsPanel />
          </div>
        )}
        {tab === 'ai' && (
          <div className="rv2-setup-body rv2-ai-set">
            {cfg ? <ReplySettingsPanel cfg={cfg} onSaved={onCfg} /> : <p className="rv2-muted">Trợ lý AI chưa sẵn sàng cho tài khoản này.</p>}
          </div>
        )}
        {tab === 'ask' && <Reminders />}
      </Suspense>
    </Modal>
  );
}

function WidgetQr({ widget }: { widget: string }) {
  const loc = useLoad(() => api.get<any>('/api/location'), []);
  const url: string = loc.data?.settings?.reviews?.public_url ?? '';
  return (
    <div className="rv2-setup-body">
      <section className="card" data-tour="reviews-widget">
        <h3>Widget cho website</h3>
        <p className="rv2-muted">Hiện đánh giá từ 4★ khách đồng ý công khai, cùng Google và các nền tảng đã nối.</p>
        <CodeBox text={widget} />
      </section>
      <section className="card">
        <h3>Liên kết &amp; mã QR đánh giá</h3>
        {url ? (
          <>
            <ShareLink url={url} title="Liên kết đánh giá" />
            <p>
              <QrButton url={url} title="Liên kết đánh giá" label="Mã QR liên kết đánh giá" />
            </p>
          </>
        ) : (
          <p className="rv2-muted">
            Chưa có liên kết hồ sơ công khai. Thêm ở <A to="settings/reviews">Cài đặt → Đánh giá</A>.
          </p>
        )}
      </section>
    </div>
  );
}

function Reminders() {
  const s = useLoad(() => api.get<{ followup_days: number; skip_days: number }>('/api/reviews/request-settings').catch(() => null), []);
  const [edit, setEdit] = useState<{ followup_days?: string; skip_days?: string }>({});
  if (!s.data) return <Spinner />;
  const v = { followup_days: edit.followup_days ?? String(s.data.followup_days), skip_days: edit.skip_days ?? String(s.data.skip_days) };
  const save = async () => (await act(() => api.put('/api/reviews/request-settings', { followup_days: Number(v.followup_days), skip_days: Number(v.skip_days) }), 'Đã lưu')) && (setEdit({}), s.reload());
  return (
    <div className="rv2-setup-body">
      <section className="card rv2-rem">
        <label className="rv2-field">
          <span>Nhắc lại sau (ngày, 0 = tắt)</span>
          <input className="rv2-input" type="number" min={0} max={30} value={v.followup_days} onChange={(e) => setEdit({ ...edit, followup_days: e.target.value })} />
        </label>
        <label className="rv2-field">
          <span>Không hỏi lại một người trong (ngày)</span>
          <input className="rv2-input" type="number" min={0} max={365} value={v.skip_days} onChange={(e) => setEdit({ ...edit, skip_days: e.target.value })} />
        </label>
        <div>
          <button type="button" className="btn" disabled={!Object.keys(edit).length} onClick={save}>
            Lưu
          </button>
        </div>
      </section>
      <p className="rv2-muted">
        Nội dung tin xin đánh giá, ngưỡng sao chuyển tới trang công khai: <A to="settings/reviews">Cài đặt → Đánh giá</A>
      </p>
    </div>
  );
}
