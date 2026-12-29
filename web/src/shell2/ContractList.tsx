import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { act, BASE, navigate, pressable, useLoad } from '../ui';
import { dayMonth } from './parts';
import { CONTRACT_TABS, contractState, contractTab, signedOf, STARTER, type ContractTab } from './contracts-model';
import './doc-composer.css';
import './contracts.css';

/**
 * The list of Hợp đồng in the new frame: one sentence, status tabs with counts (the templates as the last tab), five columns
 * (Tên, Khách hàng, Trạng thái, Người ký x/y, Ngày) and "+ Hợp đồng" from a template or blank. A row opens the composer
 * (ContractComposer.tsx). The classic page stays under contracts?view=full.
 */

interface Row {
  id: string;
  title: string;
  status: string;
  name?: string;
  contact_id?: string | null;
  signers_total?: number;
  signers_signed?: number;
  updated_at: string;
  sent_at?: string | null;
  signed_at?: string | null;
}

const num = (n: number) => n.toLocaleString('vi-VN');

/** A row opens its contract; ⌘/Ctrl-click in a new tab; a button inside the row does its own thing. */
const open = (to: string) =>
  pressable((e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if ('metaKey' in e && (e.metaKey || e.ctrlKey)) return void window.open(`${BASE}/${to}`, '_blank');
    navigate(to);
  });

/** "+ Hợp đồng": from one of the templates, blank, or a new template. */
function NewMenu({ templates, onPick }: { templates: Row[]; onPick: (what: { template?: string; kind?: 'template' }) => void }) {
  const [opened, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!opened) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', off), window.removeEventListener('keydown', esc));
  }, [opened]);
  const pick = (w: { template?: string; kind?: 'template' }) => (setOpen(false), onPick(w));
  return (
    <div className="dl-new" ref={ref}>
      <button className="btn" aria-haspopup="menu" aria-expanded={opened} onClick={() => setOpen(!opened)} data-tour="contracts-new">
        <Icon name="plus" size={15} /> Hợp đồng
      </button>
      {opened && (
        <div className="dl-pop" role="menu">
          {templates.slice(0, 6).map((t) => (
            <button key={t.id} role="menuitem" onClick={() => pick({ template: t.id })}>
              <b>{t.title}</b>
              <small>Từ mẫu</small>
            </button>
          ))}
          <button role="menuitem" onClick={() => pick({})}>
            <b>Hợp đồng trống</b>
            <small>Bắt đầu từ bản hợp đồng dịch vụ mẫu</small>
          </button>
          <button role="menuitem" className="kt-new-tpl" onClick={() => pick({ kind: 'template' })}>
            <b>Mẫu mới</b>
            <small>Soạn một lần, dùng cho nhiều khách</small>
          </button>
        </div>
      )}
    </div>
  );
}

export function ContractList() {
  const list = useLoad<Row[]>(() => api.get('/api/contracts?kind=contract'), []);
  const templates = useLoad<Row[]>(() => api.get('/api/contracts?kind=template'), []);
  const [tab, setTab] = useState<ContractTab>(() => (new URLSearchParams(location.search).get('tab') as ContractTab) || 'all');
  if (!list.data || !templates.data) return <div className="s2-today" aria-busy="true" />;
  const rows = list.data;
  const counts: Record<ContractTab, number> = { all: rows.length, draft: 0, out: 0, signed: 0, closed: 0, templates: templates.data.length };
  for (const r of rows) counts[contractTab(r.status)]++;
  const shown = tab === 'all' ? rows : rows.filter((r) => contractTab(r.status) === tab);
  const viewed = rows.filter((r) => r.status === 'viewed').length;

  const create = async (w: { template?: string; kind?: 'template' }) => {
    const body = w.kind === 'template' ? { kind: 'template', title: 'Mẫu hợp đồng mới', content: STARTER } : w.template ? { template_id: w.template } : { title: 'Hợp đồng dịch vụ', content: STARTER };
    const r = await act(() => api.post<{ id: string }>('/api/contracts', body));
    if (r) navigate(`contracts/${r.id}`);
  };

  return (
    <div className="s2-today kt">
      <header className="t2-head">
        <div>
          <h1>Hợp đồng</h1>
          <p>
            {counts.out ? (
              <>
                <b>{num(counts.out)} hợp đồng chờ ký</b>
                {viewed ? `, ${num(viewed)} khách đã mở.` : '.'}
              </>
            ) : rows.length ? (
              'Không có hợp đồng nào đang chờ ký.'
            ) : (
              'Gửi hợp đồng để khách đọc và ký trực tuyến.'
            )}
          </p>
        </div>
        <div className="t2-acts dl-acts">
          <NewMenu templates={templates.data} onPick={(w) => void create(w)} />
        </div>
      </header>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Lọc theo trạng thái">
          {CONTRACT_TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={k === 'templates' ? 'kt-tab-tpl' : undefined} data-tour={k === 'templates' ? 'tab-template' : undefined} onClick={() => setTab(k)}>
              {l}
              <span className="num">{num(counts[k])}</span>
            </button>
          ))}
        </div>
      </div>

      {tab === 'templates' ? (
        templates.data.length ? (
          <table className="t2-table dl-table" data-tour="contracts-list">
            <thead>
              <tr>
                <th>Mẫu</th>
                <th className="dl-hm">Sửa lần cuối</th>
                <th className="r">
                  <span className="kt-sr">Dùng mẫu</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {templates.data.map((t) => (
                <tr key={t.id} {...open(`contracts/${t.id}`)}>
                  <td>
                    <b className="kt-title">{t.title}</b>
                  </td>
                  <td className="dl-hm c2-muted num">{dayMonth(t.updated_at)}</td>
                  <td className="r">
                    <button type="button" className="btn secondary small" onClick={() => void create({ template: t.id })}>
                      Dùng mẫu
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa có mẫu nào – ví dụ hợp đồng website, hợp đồng chăm sóc fanpage, thoả thuận bảo mật.</p>
        )
      ) : shown.length ? (
        <table className="t2-table dl-table" data-tour="contracts-list">
          <thead>
            <tr>
              <th>Tên</th>
              <th className="dl-hm">Khách hàng</th>
              <th>Trạng thái</th>
              <th className="dl-hs">Người ký</th>
              <th className="dl-hm">Ngày</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const [done, total] = signedOf(r);
              const st = contractState(r.status);
              return (
                <tr key={r.id} {...open(`contracts/${r.id}`)}>
                  <td>
                    <div className="dl-who">
                      <b>{r.title}</b>
                      <small className="kt-ph">{r.name || 'Chưa chọn khách'}</small>
                    </div>
                  </td>
                  <td className="dl-hm">{r.name || <span className="c2-muted">—</span>}</td>
                  <td>
                    <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                  </td>
                  <td className="dl-hs">
                    {total ? (
                      <span className="kt-count" aria-label={`${done} trên ${total} người đã ký`}>
                        <span className="kt-dots" aria-hidden="true">
                          {Array.from({ length: Math.min(total, 5) }, (_, i) => (
                            <i key={i} className={i < done ? 'on' : ''} />
                          ))}
                        </span>
                        <span className="num">
                          {done}/{total}
                        </span>
                      </span>
                    ) : (
                      <span className="c2-muted">—</span>
                    )}
                  </td>
                  <td className="dl-hm c2-muted num">{dayMonth(r.signed_at && r.status === 'signed' ? r.signed_at : r.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty" data-tour="contracts-list">{rows.length ? 'Không có hợp đồng nào ở mục này.' : 'Chưa có hợp đồng nào.'}</p>
      )}
    </div>
  );
}
