import { useState } from 'react';
import { api } from '../api';
import { act, ActionMenu, confirmAsk, navigate, pressable, Select, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { evDetail, evState, evWho, keyNumbers, ruleSentence, ruleStats, type Ev, type Rule, type Status } from './comment-dm-model';
import { CommentDmFlow } from './CommentDmFlow';
import './comment-dm.css';

/**
 * Bình luận → tin nhắn of shell v2 (route comment-dm, comment-dm/new, comment-dm/<rule id>). Three blocks: the numbers of the last
 * 7 days, the rules as plain sentences with a switch each (like Tự động & AI) and – behind small tabs – the log, a test box and the
 * Meta connection. A rule is made in five short steps (CommentDmFlow.tsx). Same API as the classic page (pages/CommentDm.tsx,
 * still under ?view=full): /api/ig-comments/*. Nothing here sends a message; only Meta's webhook triggers the rules.
 */

type Tab = 'rules' | 'log' | 'test' | 'meta';
const num = (n: number) => n.toLocaleString('vi-VN');
const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function CommentDmHome({ id }: { id?: string }) {
  if (id) return <CommentDmFlow key={id} id={id === 'new' ? '' : id} />;
  return <RuleList />;
}

function RuleList() {
  const status = useLoad<Status>(() => api.get('/api/ig-comments/status'), []);
  const rules = useLoad<Rule[]>(() => api.get('/api/ig-comments/rules'), []);
  const events = useLoad<Ev[]>(() => api.get('/api/ig-comments/events?limit=100'), []);
  const [tab, setTab] = useState<Tab>('rules');
  const [on, setOn] = useState<Record<string, boolean>>({});
  const s = status.data;
  if (!s || !rules.data) return <div className="s2-today cdm" aria-busy="true" />;
  const connected = s.instagram.configured || s.facebook.configured;
  const list = rules.data.map((r) => (r.id && r.id in on ? { ...r, enabled: on[r.id] } : r));
  const active = list.filter((r) => r.enabled).length;
  const k = keyNumbers(s, events.data);
  const log = (events.data ?? []).slice(0, 30);
  const where = [s.instagram.configured ? `@${s.instagram.username || s.instagram.account_id}` : '', s.facebook.configured ? s.facebook.page_name || s.facebook.page_id : ''].filter(Boolean).join(' và ');

  const toggle = async (r: Rule) => {
    const next = !r.enabled;
    setOn((m) => ({ ...m, [r.id!]: next }));
    const ok = await act(() => api.patch(`/api/ig-comments/rules/${r.id}`, { enabled: next }), next ? `Đã bật “${r.name}”` : `Đã tắt “${r.name}”`);
    if (!ok) setOn((m) => ({ ...m, [r.id!]: r.enabled }));
  };
  const remove = async (r: Rule) => {
    if (!confirmAsk(`Xóa quy tắc “${r.name}”? Nhật ký vẫn được giữ.`)) return;
    if (await act(() => api.del(`/api/ig-comments/rules/${r.id}`), 'Đã xóa quy tắc')) {
      rules.reload();
      events.reload();
    }
  };

  const head = (
    <header className="t2-head">
      <div>
        <h1>Bình luận → tin nhắn</h1>
        <p>
          {!connected ? (
            'Tự trả lời bình luận và nhắn riêng cho người hỏi.'
          ) : active ? (
            <>
              <b>{active} quy tắc đang bật</b> trên {where}.
            </>
          ) : (
            `Chưa có quy tắc nào đang bật trên ${where}.`
          )}
        </p>
      </div>
      <div className="t2-acts">
        <ActionMenu tour="cdm-more">
          <A to="settings/channels" className="btn secondary">
            Cài đặt kênh
          </A>
          <A to="comment-dm?view=full" className="btn secondary">
            Bản đầy đủ
          </A>
        </ActionMenu>
        {connected && (
          <button className="btn" data-tour="cdm-new igc-new" onClick={() => navigate('comment-dm/new')}>
            + Quy tắc
          </button>
        )}
      </div>
    </header>
  );

  if (!connected && !list.length)
    return (
      <div className="s2-today cdm">
        {head}
        <section className="cdm-empty" aria-label="Chưa kết nối" data-tour="igc-connect">
          <h2>Kết nối Trang Facebook hoặc Instagram</h2>
          <p>Khi có người bình luận “giá” hay “inbox”, hệ thống trả lời công khai và nhắn riêng cho họ ngay.</p>
          <A to="settings/channels" className="btn">
            Kết nối trang
          </A>
        </section>
      </div>
    );

  return (
    <div className="s2-today cdm">
      {head}

      <dl className="t2-kpis cdm-kpis" aria-label="7 ngày qua" data-tour="igc-stats">
        <div>
          <dt>Bình luận đã bắt</dt>
          <dd>{num(k.caught)}</dd>
          <small className="t2-sub">7 ngày qua</small>
        </div>
        <div>
          <dt>Tin nhắn đã gửi</dt>
          <dd>{num(k.sent)}</dd>
          {k.failed || k.limited ? (
            <button type="button" className="cdm-warn" onClick={() => setTab('log')}>
              {[k.failed ? `${num(k.failed)} lỗi` : '', k.limited ? `${num(k.limited)} chờ giới hạn` : ''].filter(Boolean).join(' · ')}
            </button>
          ) : (
            <small className="t2-sub">Không có lỗi</small>
          )}
        </div>
        <div>
          <dt>Khách mới</dt>
          <dd>{num(k.people)}</dd>
          <small className="t2-sub">thành liên hệ trong 7 ngày</small>
        </div>
      </dl>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Bình luận → tin nhắn">
          <button role="tab" aria-selected={tab === 'rules'} data-tour-holds={tab === 'rules' ? undefined : 'igc-rules'} onClick={() => setTab('rules')}>
            Quy tắc <span className="num">{list.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'log'} data-tour-holds={tab === 'log' ? undefined : 'igc-events'} onClick={() => setTab('log')}>
            Nhật ký <span className="num">{log.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'test'} data-tour-holds={tab === 'test' ? undefined : 'igc-test'} onClick={() => setTab('test')}>
            Thử
          </button>
          <button role="tab" aria-selected={tab === 'meta'} data-tour-holds={tab === 'meta' ? undefined : 'igc-connection igc-subscribe'} onClick={() => setTab('meta')}>
            Kết nối
          </button>
        </div>
      </div>

      {!connected && (
        <p className="cdm-note" data-tour="igc-connect">
          Trang Facebook / Instagram chưa được kết nối nên các quy tắc đang không chạy. <A to="settings/channels">Kết nối trang</A>
        </p>
      )}

      {tab === 'rules' &&
        (list.length ? (
          <>
            <ul className="t2-rows cdm-rules" data-tour="igc-rules">
              {list.map((r) => {
                const t = ruleSentence(r);
                return (
                  <li key={r.id} className={`t2-row${r.enabled ? '' : ' cdm-off'}`}>
                    <span className="t2-t cdm-open" {...pressable(() => navigate(`comment-dm/${r.id}`))}>
                      <b className="cdm-name">{r.name}</b>
                      <span className="cdm-say">
                        {t.when} <span className="cdm-arrow">→</span> {t.then}
                      </span>
                      <small>
                        {ruleStats(r, dayMonth)}
                        {r.stats?.failed ? <span className="cdm-bad"> · {num(r.stats.failed)} lỗi</span> : null}
                      </small>
                    </span>
                    <button className="a2-switch" role="switch" aria-checked={r.enabled} aria-label={`${r.enabled ? 'Tắt' : 'Bật'} ${r.name}`} onClick={() => void toggle(r)} />
                    <ActionMenu label={`Thao tác cho ${r.name}`}>
                      <button className="btn secondary" onClick={() => navigate(`comment-dm/${r.id}`)}>
                        Sửa
                      </button>
                      <button className="btn secondary danger-text" onClick={() => void remove(r)}>
                        Xóa
                      </button>
                    </ActionMenu>
                  </li>
                );
              })}
            </ul>
            <p className="cdm-foot">Quy tắc khớp đầu tiên được dùng; quy tắc cho một bài cụ thể được ưu tiên hơn quy tắc cho mọi bài.</p>
          </>
        ) : (
          <p className="t2-empty" data-tour="igc-rules">
            Chưa có quy tắc nào.{' '}
            <button type="button" className="cdm-link" onClick={() => navigate('comment-dm/new')}>
              Tạo quy tắc đầu tiên
            </button>
            , ví dụ ai bình luận “giá” thì nhắn riêng bảng giá.
          </p>
        ))}

      {tab === 'log' &&
        (log.length ? (
          <ul className="t2-rows cdm-log" data-tour="igc-events">
            {log.map((e) => {
              const st = evState(e);
              return (
                <li key={e.id} className="t2-row">
                  <span className="cdm-when">
                    <b>{dayMonth(e.created_at)}</b>
                    <small>{hm(e.created_at)}</small>
                  </span>
                  <span className="t2-t">
                    <span className="cdm-say">
                      <b>{evWho(e)}</b> “{e.text.length > 90 ? `${e.text.slice(0, 89)}…` : e.text}”
                    </span>
                    <small>{evDetail(e)}</small>
                    {e.error && <small className="cdm-bad">{e.error}</small>}
                  </span>
                  <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="t2-empty" data-tour="igc-events">Chưa có bình luận nào khớp quy tắc.</p>
        ))}

      {tab === 'test' && <TestBox rules={list.length} />}
      {tab === 'meta' && <MetaBox s={s} connected={connected} />}
    </div>
  );
}

function TestBox({ rules }: { rules: number }) {
  const [text, setText] = useState('');
  const [platform, setPlatform] = useState('instagram');
  const [res, setRes] = useState<any>(null);
  const run = async () => {
    const r = await act(() => api.post('/api/ig-comments/test', { text, platform }));
    if (r) setRes(r);
  };
  return (
    <section className="cdm-test" aria-label="Thử quy tắc" data-tour="igc-test">
      <p className="cdm-foot">Gõ một bình luận mẫu để xem quy tắc nào khớp. Không có gì được gửi đi.</p>
      <div className="cdm-testrow">
        <input className="grow" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && rules && void run()} placeholder="Cho mình xin giá với ạ" aria-label="Bình luận mẫu" />
        <Select value={platform} onChange={setPlatform} options={[['instagram', 'Instagram'], ['facebook', 'Facebook']]} aria="Nền tảng" />
        <button className="btn secondary" disabled={!text.trim() || !rules} onClick={() => void run()}>
          Thử
        </button>
      </div>
      {res &&
        (res.match ? (
          <div className="cdm-result ok" aria-live="polite">
            <b>
              Khớp “{res.rule.name}” · từ khóa “{res.keyword}”
            </b>
            {res.public_reply && <p>Trả lời công khai: “{res.public_reply}”</p>}
            <p>
              Tin nhắn riêng: “{res.dm.text}”{res.dm.buttons.length ? ` · nút: ${res.dm.buttons.map((b: any) => b.title).join(', ')}` : ''}
            </p>
            {res.tags.length > 0 && <p>Thẻ: {res.tags.join(', ')}</p>}
          </div>
        ) : (
          <div className="cdm-result" aria-live="polite">
            Không khớp – bình luận này không kích hoạt quy tắc nào.
          </div>
        ))}
    </section>
  );
}

function MetaBox({ s, connected }: { s: Status; connected: boolean }) {
  const [sub, setSub] = useState<Record<string, { ok: boolean; info?: string; error?: string }> | null>(null);
  const subscribe = async () => {
    const r = await act(() => api.post<{ results: typeof sub }>('/api/ig-comments/subscribe'));
    if (r) setSub(r.results);
  };
  return (
    <section className="cdm-meta" aria-label="Kết nối Meta" data-tour="igc-connection">
      <ul className="t2-rows">
        <li className="t2-row">
          <span className="t2-t">
            <b>Instagram</b>
            <small>{s.instagram.username ? `@${s.instagram.username}` : s.instagram.account_id || '—'}</small>
          </span>
          <span className={`t2-st ${s.instagram.configured ? 'ok' : ''}`}>{s.instagram.configured ? 'Đã kết nối' : 'Chưa kết nối'}</span>
        </li>
        <li className="t2-row">
          <span className="t2-t">
            <b>Trang Facebook</b>
            <small>{s.facebook.page_name || s.facebook.page_id || '—'}</small>
          </span>
          <span className={`t2-st ${s.facebook.configured ? 'ok' : ''}`}>{s.facebook.configured ? 'Đã kết nối' : 'Chưa kết nối'}</span>
        </li>
      </ul>
      <div className="cdm-acts">
        <button className="btn secondary" data-tour="igc-subscribe" disabled={!connected} onClick={() => void subscribe()}>
          Đăng ký nhận bình luận
        </button>
        <A to="settings/channels" className="btn secondary">
          Cài đặt kênh
        </A>
      </div>
      {sub && (
        <div className={`cdm-result${Object.values(sub).every((x) => x.ok) ? ' ok' : ''}`} aria-live="polite">
          {Object.entries(sub).map(([key, v]) => (
            <p key={key}>
              <b>{key === 'instagram' ? 'Instagram' : 'Facebook'}:</b> {v.ok ? v.info : v.error}
            </p>
          ))}
        </div>
      )}
      <details className="cc-fold">
        <summary>Webhook và quyền</summary>
        <div className="cc-fold-body cdm-small">
          <p>
            URL callback trong ứng dụng Meta: <code className="cdm-code">{s.webhook_url}</code>
          </p>
          <p>
            <b>Instagram:</b> trường {s.webhook_fields.instagram.join(', ')} · quyền {s.permissions.instagram.join(', ')}
          </p>
          <p>
            <b>Trang Facebook:</b> trường {s.webhook_fields.page.join(', ')} · quyền {s.permissions.facebook.join(', ')}
          </p>
          <p className="t2-sub">Tài khoản của người khác cần “Advanced Access” (App Review). Tài khoản của chính bạn chỉ cần chế độ nhà phát triển.</p>
        </div>
      </details>
      <details className="cc-fold">
        <summary>Quy định của Meta</summary>
        <ul className="cc-fold-body cdm-small cdm-policy">
          {s.policy.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
