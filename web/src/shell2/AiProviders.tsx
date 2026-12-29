import { useEffect, useState, type ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { api } from '../api';
import { ownWords } from '../single-business';
import { legacyText } from '../i18n/legacy';
import { PageSuspense, lazyPages } from '../lazy';
import { act, confirmAsk, navigate, pressable, toast, useLoad } from '../ui';
import { SidePanel } from './agency-parts';
import { AiModels } from './AiModels';
import './ai-hub.css';

/**
 * The AI accounts: a list, one panel per connection, "Thêm khóa" with the provider gallery. The same screen serves the agency (AI & tích
 * hợp) and a business (Cài đặt → Kết nối AI, where the person's own ChatGPT/Claude plan can be used too).
 */

const { ConnectionForm } = lazyPages(() => import('../pages/AiConnections'), 'ConnectionForm');
const { Gallery, ModelsModal } = lazyPages(() => import('../pages/AiGallery'), 'Gallery', 'ModelsModal');
const { AiSubscriptions } = lazyPages(() => import('../pages/AiSubscriptions'), 'AiSubscriptions');

type Json = Record<string, any>;
const CAP_VI: Record<string, string> = { text: 'Văn bản', vision: 'Hiểu hình ảnh', image: 'Tạo hình ảnh', video: 'Video', audio_tts: 'Đọc thành tiếng', audio_music: 'Nhạc', stt: 'Chép lời', embeddings: 'Nhúng (embeddings)' };

const ownerOf = (c: Json) => (c.implicit ? 'khóa của Trợ lý AI' : c.scope === 'agency' ? ownWords('khóa chung của agency') : 'khóa của doanh nghiệp này');

function Classic({ children }: { children: ReactNode }) {
  return (
    <div className="ai3-classic">
      <PageSuspense>{children}</PageSuspense>
    </div>
  );
}

const CONN_STATE = (c: Json): [string, string] => (!c.enabled ? ['Tắt', ''] : c.status === 'ok' ? ['Đã kiểm tra', 'ok'] : c.status === 'error' ? ['Lỗi', 'bad'] : c.status === 'warning' ? ['Cần xem', 'wait'] : ['Chưa kiểm tra', '']);

export function Providers({ agency = false }: { agency?: boolean }) {
  const meta = useLoad<Json>(() => api.get('/api/ai-connections/presets'), []);
  const data = useLoad<Json>(() => api.get('/api/ai-connections'), []);
  const [pick, setPick] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  const [form, setForm] = useState<{ preset: Json; conn?: Json } | null>(null);
  const [models, setModels] = useState<Json | null>(null);
  const [more, setMore] = useState(false);
  const [subs, setSubs] = useState(false);
  useEffect(() => {
    const on = () => void data.reload();
    window.addEventListener('pghl:ai-connections', on);
    return () => window.removeEventListener('pghl:ai-connections', on);
  }, []);
  if (!meta.data || !data.data) return <div className="ag3-wait" aria-busy="true" />;
  const capLabels: Record<string, string> = Object.fromEntries(meta.data.capabilities.map((c: Json) => [c.id, CAP_VI[c.id] ?? legacyText(c.label)]));
  const presetOf = (id: string) => meta.data!.presets.find((p: Json) => p.id === id);
  const conns: Json[] = agency ? data.data.connections.filter((c: Json) => c.scope === 'agency') : data.data.connections;
  const usage = data.data.usage ?? {};
  const cur = conns.find((c) => c.id === pick);
  const reload = () => void data.reload();
  const usd = (v: number) => `${(v ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })} $`;
  return (
    <>
      <section className="ag3-sec">
        <div className="ag3-bar ai3-bar">
          <span className="ag3-count">{conns.length ? agency ? ownWords(`${conns.length} khóa dùng chung cho mọi doanh nghiệp`) : `${conns.length} tài khoản đang nối` : 'Chưa có khóa nào'}</span>
          <button className="btn" data-tour="aic-presets aig-filters" onClick={() => setAdd(true)}>
            <KeyRound size={15} aria-hidden="true" /> Thêm khóa
          </button>
        </div>
        {conns.length ? (
          <table className="t2-table ag3-table" data-tour="aic-list">
            <thead>
              <tr>
                <th>Kết nối</th>
                <th className="t2-hm">Khóa</th>
                <th className="t2-hm">Dùng cho</th>
                <th className="t2-hm">Tháng này</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {conns.map((c) => {
                const st = CONN_STATE(c);
                const u = usage[c.id];
                return (
                  <tr key={c.id} className="ag3-row" {...pressable(() => setPick(c.id))} aria-label={`Chi tiết ${c.label}`}>
                    <td>
                      <span className="ag3-two">
                        <b>{c.label}</b>
                        <small>{agency ? c.provider_label : `${c.provider_label} · ${ownerOf(c)}`}</small>
                      </span>
                    </td>
                    <td className="t2-hm">
                      <code className="ai3-key">{c.key_set ? `•••• ${String(c.key_hint ?? '').replace(/^[•.…\s]+/, '')}` : 'không cần khóa'}</code>
                    </td>
                    <td className="t2-hm ai3-caps">{(c.capabilities ?? []).map((k: string) => capLabels[k] ?? k).join(', ')}</td>
                    <td className="t2-hm c2-muted">{u ? `${u.calls} lượt · ${usd(u.cost_usd)}` : '—'}</td>
                    <td>
                      <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="ai3-empty">
            <p>{agency ? ownWords('Thêm khóa của OpenAI, Claude, Gemini, OpenRouter… để nhân viên AI và trợ lý AI của mọi doanh nghiệp dùng chung. Chi phí tính vào tài khoản của bạn ở nhà cung cấp.') : 'Thêm khóa của OpenAI, Claude, Gemini, OpenRouter… để AI trả lời khách, viết nội dung và tạo ảnh. Chi phí tính vào tài khoản của bạn ở nhà cung cấp.'}</p>
          </div>
        )}
      </section>
      {agency ? (
        <section className="ag3-sec">
          <button className="br3-more-h ai3-more" aria-expanded={more} onClick={() => setMore(!more)}>
            <span>
              <b>Khóa nào cho việc gì</b>
              <small>Chọn kết nối và mức suy nghĩ cho trò chuyện, viết nhanh, tóm tắt, hình ảnh, giọng nói…</small>
            </span>
            <span aria-hidden="true">{more ? '−' : '+'}</span>
          </button>
          {more && <AiModels agency />}
        </section>
      ) : (
        <section className="ag3-sec">
          <button className="br3-more-h ai3-more" data-tour-holds={subs ? undefined : 'aisub'} aria-expanded={subs} onClick={() => setSubs(!subs)}>
            <span>
              <b>Dùng gói ChatGPT hoặc Claude của bạn</b>
              <small>Không cần khóa API. Chỉ riêng bạn dùng được, không chạy cho việc tự động.</small>
            </span>
            <span aria-hidden="true">{subs ? '−' : '+'}</span>
          </button>
          {/* stays mounted: the provider gallery opens its dialogs through an event */}
          <div hidden={!subs}>
            <Classic>
              <AiSubscriptions onAddProvider={(id: string) => presetOf(id) && setForm({ preset: presetOf(id) })} />
            </Classic>
          </div>
        </section>
      )}
      {cur && (
        <SidePanel
          label={cur.label}
          onClose={() => setPick(null)}
          head={
            <>
              <h2>{cur.label}</h2>
              <small>{agency ? cur.provider_label : `${cur.provider_label} · ${ownerOf(cur)}`}</small>
            </>
          }
        >
          <ConnDetail
            c={cur}
            capLabels={capLabels}
            usage={usage[cur.id]}
            canModels={!!presetOf(cur.provider)?.list_models}
            onModels={() => setModels(cur)}
            onEdit={() => setForm({ preset: presetOf(cur.provider), conn: cur })}
            onChanged={reload}
            onGone={() => (setPick(null), reload())}
          />
        </SidePanel>
      )}
      {add && (
        <SidePanel
          label="Thêm khóa"
          wide
          onClose={() => setAdd(false)}
          head={
            <>
              <h2>Thêm khóa</h2>
              <small>Chọn nhà cung cấp. Khóa được mã hóa và không hiện lại.</small>
            </>
          }
        >
          <Classic>
            <Gallery presets={meta.data.presets} capLabels={capLabels} onPick={(p: Json) => setForm({ preset: p })} onSubscription={(k: string) => (setAdd(false), setSubs(true), window.dispatchEvent(new CustomEvent('pghl:ai-subscription', { detail: k })))} />
          </Classic>
          <p className="c2-muted ai3-small">Amazon Bedrock, Vertex AI…: nối qua LiteLLM-Proxy (tương thích OpenAI). Địa chỉ tương thích OpenAI khác: chọn “Tùy chỉnh”.</p>
        </SidePanel>
      )}
      {form && (
        <PageSuspense>
          <ConnectionForm
            preset={form.preset}
            conn={form.conn}
            meta={meta.data}
            agency={agency}
            onClose={() => setForm(null)}
            onSaved={() => {
              setForm(null);
              setAdd(false);
              reload();
            }}
          />
        </PageSuspense>
      )}
      {models && (
        <PageSuspense>
          <ModelsModal conn={models} preset={presetOf(models.provider)} onClose={() => setModels(null)} onChanged={reload} />
        </PageSuspense>
      )}
    </>
  );
}

function ConnDetail({ c, capLabels, usage, canModels, onModels, onEdit, onChanged, onGone }: { c: Json; capLabels: Record<string, string>; usage?: Json; canModels: boolean; onModels: () => void; onEdit: () => void; onChanged: () => void; onGone: () => void }) {
  const [busy, setBusy] = useState(false);
  const st = CONN_STATE(c);
  const test = async () => {
    setBusy(true);
    const r = await act(() => api.post<Json>('/api/ai-connections/test', { id: c.id }));
    setBusy(false);
    if (r) toast(legacyText(r.message));
    onChanged();
  };
  const remove = async () => {
    if (!confirmAsk(`Gỡ “${c.label}”? ${c.scope === 'agency' ? 'Mọi doanh nghiệp đang dùng khóa này' : 'Việc đang dùng khóa này'} sẽ không gọi được nữa.`)) return;
    if (await act(() => api.del(`/api/ai-connections/${c.id}`), 'Đã gỡ')) onGone();
  };
  const models = Object.entries(c.models ?? {}).filter(([, m]) => m);
  return (
    <>
      <dl className="ag3-kv">
        <dt>Trạng thái</dt>
        <dd>
          <span className={`t2-st ${st[1]}`}>{st[0]}</span>
          {c.status_message && <div className="c2-muted ai3-small">{legacyText(c.status_message)}</div>}
        </dd>
        <dt>Khóa</dt>
        <dd>
          <code className="ai3-key">{c.key_set ? `•••• ${String(c.key_hint ?? '').replace(/^[•.…\s]+/, '')}` : 'không cần khóa'}</code>
        </dd>
        <dt>Dùng cho</dt>
        <dd>{(c.capabilities ?? []).map((k: string) => capLabels[k] ?? k).join(', ') || '—'}</dd>
        {models.map(([cap, m]) => (
          <FragmentKV key={cap} k={`Model ${capLabels[cap] ?? cap}`} v={String(m)} />
        ))}
        <dt>Tháng này</dt>
        <dd>{usage ? `${usage.calls} lượt gọi · ${(usage.cost_usd ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })} $` : '—'}</dd>
      </dl>
      <div className="ag3-acts">
        <button className="btn" disabled={busy} onClick={() => void test()}>
          {busy ? 'Đang kiểm tra…' : 'Kiểm tra'}
        </button>
        {canModels && (
          <button className="btn secondary" onClick={onModels}>
            Model & giá
          </button>
        )}
        {c.editable && (
          <button className="btn secondary" onClick={onEdit}>
            Sửa
          </button>
        )}
        {c.implicit && (
          <button className="btn secondary" onClick={() => navigate('settings/ai')}>
            Sửa trong Trợ lý AI
          </button>
        )}
      </div>
      {c.editable && (
        <div className="ag3-acts pd3-foot ai3-foot">
          <button className="btn ghost" onClick={() => void remove()}>
            Gỡ khóa
          </button>
        </div>
      )}
    </>
  );
}

function FragmentKV({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}
