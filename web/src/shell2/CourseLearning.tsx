import { useEffect, useState } from 'react';
import { api, currentLocation, dt } from '../api';
import { Check, Empty, Field, Input, Select, Spinner, act, confirmAsk, useLoad } from '../ui';
import { Icon } from '../icons';
import './course-learning.css';

/** The owner's side of what keeps students learning: to-dos of a lesson, pace and streak of a course, the class and its posts. */

export type LessonTask = { id: string; title: string; required: boolean };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Việc cần làm: the list under a lesson. Saved with the lesson. */
export function TasksField({ value, onChange }: { value: LessonTask[]; onChange: (v: LessonTask[]) => void }) {
  const set = (i: number, p: Partial<LessonTask>) => onChange(value.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const swap = (i: number, j: number) => {
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <section className="crb-block crt" aria-labelledby="crt-h">
      <b id="crt-h">Việc cần làm</b>
      <p className="crt-hint">Học viên tick từng việc. Xong hết việc bắt buộc mới bấm được “Hoàn thành bài”.</p>
      {value.length > 0 && (
        <ul className="crt-list">
          {value.map((x, i) => (
            <li key={x.id}>
              <Input value={x.title} onChange={(v) => set(i, { title: v })} maxLength={200} placeholder="Ví dụ: Chụp lại kết quả" aria-label={`Việc ${i + 1}`} />
              <Check checked={x.required} onChange={(v) => set(i, { required: v })} label="Bắt buộc" />
              <span className="crt-acts">
                <button type="button" className="icon-btn" disabled={!i} onClick={() => swap(i, i - 1)} aria-label={`Đưa việc ${i + 1} lên`} title="Lên">
                  ↑
                </button>
                <button type="button" className="icon-btn" disabled={i === value.length - 1} onClick={() => swap(i, i + 1)} aria-label={`Đưa việc ${i + 1} xuống`} title="Xuống">
                  ↓
                </button>
                <button type="button" className="icon-btn" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Xóa việc ${i + 1}`} title="Xóa">
                  <Icon name="trash" size={15} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn secondary" disabled={value.length >= 20} onClick={() => onChange([...value, { id: newId(), title: '', required: true }])}>
        <Icon name="plus" size={15} /> Thêm việc
      </button>
    </section>
  );
}

const HOURS: [string, string][] = Array.from({ length: 24 }, (_, h) => [String(h), `${h}:00`]);

/** Nhịp học, chuỗi ngày, lớp học, nhắc học – part of the course settings. */
export function LearningSettings({ course, onSaved }: { course: any; onSaved: () => void }) {
  const [s, setS] = useState<any>(course.settings ?? {});
  useEffect(() => setS(course.settings ?? {}), [course]);
  const set = (p: any) => setS((x: any) => ({ ...x, ...p }));
  const save = async () => {
    const { pacing, daily_hour, streak_enabled, class_enabled, class_moderation, idle_days } = s;
    if (await act(() => api.patch(`/api/courses/${course.id}`, { settings: { pacing, daily_hour, streak_enabled, class_enabled, class_moderation, idle_days } }), 'Đã lưu')) onSaved();
  };
  return (
    <div className="card crt-set">
      <h2>Nhịp học và động lực</h2>
      <Field label="Cách mở bài" hint={s.pacing === 'daily' ? 'Bài đầu mở ngay khi vào học. Mỗi ngày sau mở thêm một bài theo thứ tự. Ô “Mở sau … ngày” ở từng bài không còn tác dụng.' : 'Mọi bài mở ngay, trừ bài có đặt “Mở sau … ngày”.'}>
        <Select value={s.pacing ?? 'free'} onChange={(v) => set({ pacing: v })} options={[['free', 'Học tự do'], ['daily', 'Mỗi ngày một bài']]} />
      </Field>
      {s.pacing === 'daily' && (
        <Field label="Giờ mở bài">
          <Select value={String(s.daily_hour ?? 6)} onChange={(v) => set({ daily_hour: Number(v) })} options={HOURS} />
        </Field>
      )}
      <Check checked={s.streak_enabled !== false} onChange={(v) => set({ streak_enabled: v })} label="Đếm chuỗi ngày học liên tiếp" />
      <h2>Lớp học</h2>
      <Check checked={!!s.class_enabled} onChange={(v) => set({ class_enabled: v })} label="Mở lớp học cho khóa này" />
      <p className="crt-hint">Học viên khoe bài, thả tim và xem ai học đều nhất tuần. Bật lên thì học viên cùng khóa thấy tên gọi của nhau.</p>
      {s.class_enabled && <Check checked={s.class_moderation !== false} onChange={(v) => set({ class_moderation: v })} label="Duyệt bài khoe trước khi cả lớp thấy" />}
      <h2>Nhắc học</h2>
      <Field label="Gửi một email khi học viên nghỉ học quá … ngày" hint="Để trống là không gửi. Mỗi lần nghỉ chỉ nhắc một email, và học viên tắt được ở trang của họ.">
        <Input type="number" min={0} max={90} value={s.idle_days || ''} onChange={(v) => set({ idle_days: Number(v) || 0 })} placeholder="Không gửi" />
      </Field>
      <div className="actions">
        <button className="btn" onClick={save}>
          Lưu nhịp học
        </button>
      </div>
    </div>
  );
}

type Share = { id: string; author_name: string; lesson_title: string; body: string; has_image: boolean; status: 'pending' | 'visible' | 'hidden'; likes: number; created_at: string };

function Photo({ path, alt }: { path: string; alt: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let url = '';
    let live = true;
    // The request carries the session; a plain <img src> would not.
    fetch(path, { headers: { 'x-pghl': '1', 'x-location-id': currentLocation() } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => live && setSrc((url = URL.createObjectURL(b))))
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return src ? <img className="crt-photo" src={src} alt={alt} /> : null;
}

/** Bài khoe: approve, hide, delete. */
export function ClassShares({ course, onSettings }: { course: any; onSettings: () => void }) {
  const list = useLoad(() => api.get<{ pending: number; shares: Share[] }>(`/api/courses/${course.id}/shares`), [course.id]);
  const put = async (s: Share, status: Share['status'], ok: string) => (await act(() => api.patch(`/api/courses/${course.id}/shares/${s.id}`, { status }), ok)) && void list.reload();
  const del = async (s: Share) => confirmAsk(`Xóa hẳn bài của ${s.author_name}?`) && (await act(() => api.del(`/api/courses/${course.id}/shares/${s.id}`), 'Đã xóa bài')) && void list.reload();
  if (list.loading && !list.data) return <Spinner />;
  const rows = list.data?.shares ?? [];
  if (!rows.length)
    return course.settings?.class_enabled ? (
      <Empty>Chưa có bài khoe nào. Bài của học viên sẽ hiện ở đây.</Empty>
    ) : (
      <Empty action={<button className="btn" onClick={onSettings}>Mở cài đặt khóa học</button>}>Khóa này chưa mở lớp học.</Empty>
    );
  return (
    <>
      <p className="muted">{list.data!.pending ? `${list.data!.pending} bài đang chờ duyệt.` : 'Không còn bài nào chờ duyệt.'}</p>
      {rows.map((s) => (
        <article key={s.id} className="crt-share">
          <header>
            <b>{s.author_name}</b>
            <span>
              {s.lesson_title}, {dt(s.created_at)}
            </span>
            <span className={`t2-st${s.status === 'visible' ? ' ok' : ''}`}>{s.status === 'pending' ? 'Chờ duyệt' : s.status === 'visible' ? `Đang hiện, ${s.likes} tim` : 'Đã ẩn'}</span>
          </header>
          {s.body && <p>{s.body}</p>}
          {s.has_image && <Photo path={`/api/courses/${course.id}/shares/${s.id}/image`} alt={`Ảnh của ${s.author_name}`} />}
          <div className="crb-row-acts">
            {s.status !== 'visible' && (
              <button className="btn" onClick={() => put(s, 'visible', 'Cả lớp đã thấy bài')}>
                {s.status === 'pending' ? 'Duyệt' : 'Hiện lại'}
              </button>
            )}
            {s.status !== 'hidden' && (
              <button className="btn secondary" onClick={() => put(s, 'hidden', 'Đã ẩn bài')}>
                {s.status === 'pending' ? 'Không đăng' : 'Ẩn'}
              </button>
            )}
            <button className="btn ghost danger-text" onClick={() => del(s)}>
              Xóa
            </button>
          </div>
        </article>
      ))}
    </>
  );
}
