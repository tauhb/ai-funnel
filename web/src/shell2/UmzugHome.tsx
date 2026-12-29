import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { act, ActionMenu, Check, Input, Modal, navigate, pressable, Spinner, useLoad } from '../ui';
import { umzugApi, type Conn, type Job, type PartDef, type SourceInfo, type UFile } from '../pages/umzug-format';
import type { CustomField, SourceField } from '../pages/UmzugMapping';
import { Fold } from './Fold';
import { dayMonth } from './parts';
import { existingText, JOB_TONE, jobKind, jobResult, jobState, partName, stepsOf, type UmStep } from './umzug-model';
import './campaign-composer.css';
import './umzug2.css';

/**
 * Chuyển dữ liệu (route umzug) in shell v2: choose the old tool → connect it or upload its exports → see what comes along
 * → import, steps as in the agent setup. The connect form, the field mapping and the running import are the classic parts
 * (loaded on demand); every importer the server knows (Mailchimp, Brevo, Pipedrive …) is a card. Classic under ?view=full.
 */
const { UmzugConnect } = lazyPages(() => import('../pages/UmzugConnect'), 'UmzugConnect');
const { UmzugMapping } = lazyPages(() => import('../pages/UmzugMapping'), 'UmzugMapping');
const { UmzugRun } = lazyPages(() => import('../pages/UmzugRun'), 'UmzugRun');

interface Overview {
  sources: SourceInfo[];
  file_kinds: { key: string; label: string }[];
  connections: Record<string, Conn>;
  jobs: Job[];
  files: UFile[];
  max_upload_mb: number;
}
interface Preview {
  label: string;
  origin: 'api' | 'file';
  counts: { part: string; key: string; label: string; total: number | null; error?: string }[];
  fields: SourceField[];
  mapping: Record<string, string>;
  custom_fields: CustomField[];
  existing: Record<string, number>;
  warnings: string[];
  parts: string[];
}

const live = (j?: Pick<Job, 'status'> | null) => j?.status === 'running' || j?.status === 'undoing';

/** `embedded`: inside Cài đặt → Nhập dữ liệu, which brings its own heading. */
export function UmzugHome({ embedded }: { embedded?: boolean }) {
  const session = useSession();
  const [target, setTarget] = useState(session.locationId);
  const targetName = session.locations.find((l) => l.id === target)?.name ?? '';
  return <Wizard key={target} embedded={embedded} target={target} targetName={targetName} onTarget={session.locations.length > 1 ? setTarget : undefined} />;
}

function Wizard({ embedded, target, targetName, onTarget }: { embedded?: boolean; target: string; targetName: string; onTarget?: (id: string) => void }) {
  const session = useSession();
  const api = useMemo(() => umzugApi(target), [target]);
  const ov = useLoad(() => api.get<Overview>('/api/umzug'), [target]);
  const [step, setStep] = useState<UmStep>('source');
  const [source, setSource] = useState('');
  const [mode, setMode] = useState<'api' | 'file'>('api');
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [parts, setParts] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [options, setOptions] = useState({ merge: 'fill', tag: '', keep_files: false });
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [adopted, setAdopted] = useState(false);
  const [q, setQ] = useState('');
  const [history, setHistory] = useState(false);
  const [every, setEvery] = useState(false);
  const d = ov.data;
  const src = d?.sources.find((s) => s.key === source);
  const files = (d?.files ?? []).filter((f) => f.source === source);

  const open = (j: Job) => {
    setSource(j.source);
    setJob(j);
    setHistory(false);
    setStep('run');
  };
  // An import that is still running (page reloaded, other tab): show it.
  useEffect(() => {
    if (!d || adopted) return;
    setAdopted(true);
    const running = d.jobs.find(live);
    if (running) open(running);
  }, [d]);

  const pick = (key: string) => {
    const conn = d?.connections[key];
    const there = (d?.files ?? []).filter((f) => f.source === key);
    setSource(key);
    setPreview(null);
    setMapping({});
    setSelected(there.map((f) => f.id));
    setMode(!conn?.connected && there.length ? 'file' : 'api');
    setStep('connect');
  };

  const goPreview = async () => {
    if (!src) return;
    setBusy('preview');
    const ids = selected.filter((id) => files.some((f) => f.id === id));
    const r = await act(() => api.post<Preview>('/api/umzug/preview', mode === 'file' ? { source, origin: 'file', file_ids: ids } : { source, origin: 'api', parts: src.parts.map((p) => p.key) }));
    setBusy('');
    if (!r) return;
    setPreview(r);
    setMapping(r.mapping);
    setParts(mode === 'file' ? r.parts : src.parts.filter((p) => p.on !== false).map((p) => p.key));
    setStep('preview');
  };

  const payload = () => ({
    source,
    origin: mode,
    file_ids: mode === 'file' ? selected.filter((id) => files.some((f) => f.id === id)) : [],
    parts,
    mapping,
    options: { merge: options.merge, tag: options.tag.trim() || undefined, keep_files: mode === 'file' && options.keep_files },
  });
  const launch = async (kind: 'dry-run' | 'jobs') => {
    setBusy(kind);
    const j = await act(() => api.post<Job>(kind === 'dry-run' ? '/api/umzug/dry-run' : '/api/umzug/jobs', payload()));
    setBusy('');
    setConfirm(false);
    if (j) {
      setJob(j);
      setStep('run');
      void ov.reload();
    }
  };
  // "Nhập ngay" after a dry run: the same choices, confirmed once more; otherwise start over at that source.
  const importAfterDry = (j: Job) => (preview && source === j.source ? setConfirm(true) : pick(j.source));
  const restart = () => {
    setJob(null);
    setPreview(null);
    setSource('');
    setStep('source');
  };

  const brand = session.branding?.name || 'AI Funnel';
  const steps = stepsOf({ src: !!src, preview: !!preview, job: !!job });
  const idx = steps.findIndex((s) => s.key === step);
  const head = (
    <header className="t2-head um2-head">
      <div>
        {!embedded && <h1>Chuyển dữ liệu</h1>}
        {embedded ? <h2>Chuyển từ phần mềm khác</h2> : <p>Đưa khách, danh sách, cơ hội và khoá học từ hệ thống cũ sang {brand}. Xem trước, chạy thử, hoàn tác được.</p>}
      </div>
      <div className="t2-acts">
        {onTarget && (
          <label className="um2-target" data-tour="um-target">
            <span>Vào</span>
            <select value={target} onChange={(e) => onTarget(e.target.value)} aria-label="Doanh nghiệp nhận dữ liệu">
              {session.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <ActionMenu label="Thêm thao tác">
          <button type="button" onClick={() => setHistory(true)} disabled={!d?.jobs.length}>
            Các lần chuyển trước
          </button>
          <button type="button" onClick={() => navigate('umzug?view=full')}>
            Bản đầy đủ
          </button>
        </ActionMenu>
      </div>
    </header>
  );

  if (ov.error)
    return (
      <div className="s2-today um2">
        {head}
        <p className="t2-empty t2-bad">{ov.error}</p>
      </div>
    );
  if (!d)
    return (
      <div className="s2-today um2" aria-busy="true">
        {head}
      </div>
    );

  const partDefs: PartDef[] = !preview ? [] : preview.origin === 'api' && src ? src.parts : preview.parts.map((p) => ({ key: p, label: partName(p) }));
  const known = existingText(preview?.existing ?? {});
  const matching = d.sources.filter((s) => !q.trim() || `${s.label} ${s.tagline}`.toLowerCase().includes(q.trim().toLowerCase()));
  // Twelve cards at first (those already connected or with files first); the rest one click away.
  const used = (k: string) => !!d.connections[k]?.connected || d.files.some((f) => f.source === k);
  const sorted = [...matching].sort((a, b) => Number(used(b.key)) - Number(used(a.key)));
  const shownSources = q.trim() || every ? sorted : sorted.slice(0, 12);

  return (
    <div className="s2-today um2" data-tour="um-page">
      {head}

      <ol className="cc-steps um2-steps" aria-label="Các bước" data-tour="um-steps">
        {steps.map((s, i) => (
          <li key={s.key}>
            <button type="button" aria-current={s.key === step ? 'step' : undefined} className={i < idx ? 'done' : ''} disabled={!s.ok || s.key === step} onClick={() => setStep(s.key)}>
              <span className="cc-num">{i < idx ? <Icon name="ok" size={12} /> : i + 1}</span>
              <span className="um2-step-label">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>

      {step === 'source' && (
        <section className="um2-sources" aria-label="Chọn hệ thống cũ">
          <div className="um2-bar">
            <h2>Bạn đang dùng hệ thống nào?</h2>
            <label className="c2-search um2-search">
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm Mailchimp, Pipedrive, Kajabi…" aria-label="Tìm hệ thống" />
            </label>
          </div>
          <div className="um2-grid" data-tour="um-sources">
            {shownSources.map((s) => {
              const c = d.connections[s.key];
              const n = d.files.filter((f) => f.source === s.key).length;
              return (
                <button key={s.key} type="button" className="um2-src" onClick={() => pick(s.key)} data-source={s.key}>
                  <span className="um2-logo" aria-hidden="true">
                    {s.label.slice(0, 1)}
                  </span>
                  <span className="um2-src-t">
                    <b>{s.label}</b>
                    <small>{s.tagline}</small>
                  </span>
                  {(c?.connected || n > 0) && (
                    <span className="um2-src-m">
                      {c?.connected && <span className="um2-pill ok">Đã kết nối</span>}
                      {n > 0 && <span className="um2-pill">{n} tệp</span>}
                    </span>
                  )}
                </button>
              );
            })}
            {!shownSources.length && <p className="t2-empty">Không thấy hệ thống này.</p>}
          </div>
          {shownSources.length < matching.length && (
            <button type="button" className="btn ghost um2-all" onClick={() => setEvery(true)}>
              Xem cả {matching.length} hệ thống
            </button>
          )}
          {d.jobs.length > 0 && <Recent jobs={d.jobs.slice(0, 3)} onOpen={open} more={d.jobs.length > 3 ? () => setHistory(true) : undefined} />}
        </section>
      )}

      {step === 'connect' && src && (
        <section className="cc-card um2-card um2-connect">
          <div className="um2-chosen">
            <span className="um2-logo" aria-hidden="true">
              {src.label.slice(0, 1)}
            </span>
            <b>{src.label}</b>
            <button type="button" className="btn small ghost" onClick={() => setStep('source')}>
              Đổi hệ thống
            </button>
          </div>
          <UmzugConnect
            api={api}
            src={src}
            conn={d.connections[src.key]}
            files={files}
            fileKinds={d.file_kinds}
            maxMb={d.max_upload_mb}
            mode={mode}
            onMode={setMode}
            selected={selected}
            onSelected={setSelected}
            onChanged={() => void ov.reload()}
            onNext={() => void goPreview()}
          />
          {busy === 'preview' && (
            <div className="um2-reading">
              <Spinner />
              <span>Đang đọc dữ liệu từ {src.label}…</span>
            </div>
          )}
        </section>
      )}

      {step === 'preview' && preview && src && (
        <>
          <div className="cc-grid um2-grid2">
            <section className="cc-card um2-card" data-tour="um-parts">
              <h2>
                Mang gì từ {preview.label} sang {targetName}?
              </h2>
              <ul className="um2-parts">
                {partDefs.map((p) => {
                  const on = parts.includes(p.key);
                  const counts = preview.counts.filter((c) => c.part === p.key);
                  return (
                    <li key={p.key} className={on ? 'on' : ''}>
                      <Check checked={on} onChange={(v) => setParts(v ? [...parts, p.key] : parts.filter((x) => x !== p.key))} label={p.label} />
                      {counts.length > 0 && (
                        <span className="um2-counts" data-tour="um-counts">
                          {counts.map((c) => (
                            <span key={c.key} className={c.error ? 't2-bad' : ''} title={c.error}>
                              {c.total == null ? '–' : c.total.toLocaleString('vi-VN')} {(counts.length === 1 ? partName(c.part) : c.label).toLowerCase()}
                            </span>
                          ))}
                        </span>
                      )}
                      {p.note && <small className="um2-note">{p.note}</small>}
                    </li>
                  );
                })}
              </ul>
              {known && <p className="um2-known">Đã có từ lần chuyển trước: {known}. Sẽ được cập nhật, không tạo trùng.</p>}
              {parts.includes('contacts') && preview.fields.length > 0 && (
                <Fold id="umzug-map" holds="um-mapping" label={`Ghép trường (${preview.fields.filter((f) => mapping[f.ref]).length}/${preview.fields.length})`}>
                  <UmzugMapping fields={preview.fields} mapping={mapping} custom={preview.custom_fields} onChange={setMapping} />
                </Fold>
              )}
            </section>

            <section className="cc-card um2-card" data-tour="um-options">
              <h2>Cách nhập</h2>
              <fieldset className="um2-merge">
                <legend>Khách đã có (trùng email hoặc số điện thoại)</legend>
                {(
                  [
                    ['fill', 'Chỉ điền ô còn trống', 'Nên chọn'],
                    ['overwrite', 'Ghi đè giá trị cũ', ''],
                  ] as const
                ).map(([k, l, s]) => (
                  <label key={k} className={`um2-opt${options.merge === k ? ' on' : ''}`}>
                    <input type="radio" name="um2-merge" checked={options.merge === k} onChange={() => setOptions({ ...options, merge: k })} />
                    <span>
                      {l}
                      {s && <small>{s}</small>}
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="um2-field">
                <span>Gắn thẻ cho khách được chuyển (tuỳ chọn)</span>
                <Input value={options.tag} maxLength={80} onChange={(tag) => setOptions({ ...options, tag })} placeholder={`Ví dụ: Từ ${preview.label}`} />
              </label>
              {mode === 'file' && <Check checked={options.keep_files} onChange={(keep_files) => setOptions({ ...options, keep_files })} label="Giữ tệp đã tải lên sau khi nhập (có dữ liệu cá nhân, mặc định: xoá)" />}
              {preview.warnings.length > 0 && (
                <div className="um2-warn" role="note">
                  <b>Lưu ý</b>
                  <ul>
                    {preview.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          <div className="cc-foot um2-foot">
            <span className="um2-hint">Chưa có gì được chuyển.</span>
            <button type="button" className="btn ghost" onClick={() => setStep('connect')}>
              Quay lại
            </button>
            <button type="button" className="btn secondary" disabled={!parts.length || !!busy} onClick={() => void launch('dry-run')} data-tour="um-dryrun">
              {busy === 'dry-run' ? 'Đang chạy…' : 'Chạy thử'}
            </button>
            <button type="button" className="btn" disabled={!parts.length || !!busy} onClick={() => setConfirm(true)} data-tour="um-start-import">
              Nhập ngay
            </button>
          </div>
        </>
      )}

      {step === 'run' && job && (
        <section className="cc-card um2-card um2-run">
          <UmzugRun key={job.id} api={api} jobId={job.id} first={job} onJob={() => void ov.reload()} onImport={importAfterDry} onNew={restart} />
        </section>
      )}

      {confirm && preview && (
        <Modal
          title="Bắt đầu chuyển?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button className="btn secondary" onClick={() => setConfirm(false)}>
                Huỷ
              </button>
              <button className="btn" disabled={!!busy} onClick={() => void launch('jobs')} data-tour="um-confirm-start">
                {busy === 'jobs' ? 'Đang bắt đầu…' : 'Bắt đầu chuyển'}
              </button>
            </>
          }
        >
          <p>
            <b>{preview.label}</b> → <b>{targetName}</b>
          </p>
          <p>Mang theo: {parts.map(partName).join(', ')}.</p>
          <p className="c2-muted">
            Chạy nền, tạm dừng và tiếp tục được. Khách đã có sẽ {options.merge === 'fill' ? 'chỉ được bổ sung' : 'bị ghi đè'}. Tự động hoá luôn vào dạng nháp. Có thể hoàn tác cả lần chuyển.
          </p>
        </Modal>
      )}

      {history && (
        <Modal title="Các lần chuyển trước" onClose={() => setHistory(false)} wide>
          <JobTable jobs={d.jobs} onOpen={open} />
        </Modal>
      )}
    </div>
  );
}

function Recent({ jobs, onOpen, more }: { jobs: Job[]; onOpen: (j: Job) => void; more?: () => void }) {
  return (
    <div className="um2-recent" data-tour="um-history">
      <div className="um2-bar">
        <h2>Lần chuyển gần đây</h2>
        {more && (
          <button type="button" className="btn small ghost" onClick={more}>
            Xem tất cả
          </button>
        )}
      </div>
      <JobTable jobs={jobs} onOpen={onOpen} />
    </div>
  );
}

function JobTable({ jobs, onOpen }: { jobs: Job[]; onOpen: (j: Job) => void }) {
  return (
    <table className="t2-table um2-jobs">
      <thead>
        <tr>
          <th>Ngày</th>
          <th>Hệ thống</th>
          <th className="um2-hm">Loại</th>
          <th>Trạng thái</th>
          <th className="r um2-hm">Kết quả</th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((j) => (
          <tr key={j.id} {...pressable(() => onOpen(j))} aria-label={`Mở lần chuyển từ ${j.source_label}`}>
            <td className="num">{dayMonth(j.created_at)}</td>
            <td>
              <b>{j.source_label}</b>
            </td>
            <td className="um2-hm c2-muted">{jobKind(j)}</td>
            <td>
              <span className={`um2-pill ${JOB_TONE[j.status] ?? ''}`}>{jobState(j.status)}</span>
            </td>
            <td className="r um2-hm c2-muted">{jobResult(j)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
