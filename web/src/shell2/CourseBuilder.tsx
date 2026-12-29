import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Icon } from '../icons';
import { api } from '../api';
import { act, ActionMenu, Check, confirmAsk, Empty, Field, Input, Link, Modal, navigate, Select, Spinner, toast, useLoad } from '../ui';
import { PageSuspense, lazyPages } from '../lazy';
import { SortableGrid } from '../sortable/Sortable';
import { BuilderTop } from '../pages/BuilderTop';
import { DownloadsField, MarkdownEditor } from '../pages/ContentKit';
import { CourseAiButton } from '../pages/CourseAi';
import { CourseSettings, Members, PortalSettings } from '../pages/Courses';
import { ClassShares, LearningSettings, TasksField, type LessonTask } from './CourseLearning';
import { Head } from './parts';
import { canStep, courseMeta, dripLabel, lessonKind, moveLessonTo, moveModuleTo, reorderBody, stepLesson, type BModule, type LessonKind } from './course-builder-model';
import '../pages/site/site.css';
import './course-builder.css';

/**
 * Khóa học in shell v2. The list: course cards (cover, title, lessons, students, status) with "+ Khóa học" and "Tạo bằng AI";
 * learning paths and the member area as the other two views. The builder: the page builder's frame (BuilderTop: back, name,
 * Sửa / Xem trước and the course-level views, Lưu / Xuất bản), then three columns – the chapter/lesson tree (drag & drop,
 * add), the lesson in the middle (video, text or quiz) and its settings on the right (visibility, drip, length, chapter,
 * attachments). On a phone the tree and the lesson are two stacked views. Same API as the classic editor (pages/Courses.tsx).
 */

const { LessonVideoFields, VideoLibrary } = lazyPages(() => import('../pages/CourseVideo'), 'LessonVideoFields', 'VideoLibrary');
const { CourseDiscussion, CourseReviews, CourseCohorts, CourseAnalytics } = lazyPages(() => import('../pages/CourseTabs'), 'CourseDiscussion', 'CourseReviews', 'CourseCohorts', 'CourseAnalytics');
const { LearningPaths } = lazyPages(() => import('../pages/CoursePaths'), 'LearningPaths');
const { QuizDialog, AttemptsDialog } = lazyPages(() => import('../pages/Quizzes'), 'QuizDialog', 'AttemptsDialog');
const { CertificatesTab } = lazyPages(() => import('../pages/Certificates'), 'CertificatesTab');

type Lesson = { id: string; module_id: string; title: string; video_url: string; body: string; downloads: { upload_id: string; name: string }[]; duration_min: number; drip_days: number; published: number; video_id?: string | null; chapters?: { t: number; title: string }[]; complete_percent?: number; tasks?: LessonTask[] };
type Mod = BModule<Lesson>;
type Sel = { kind: 'lesson' | 'module'; id: string } | null;

const chaptersText = (list?: { t: number; title: string }[]) =>
  (list ?? []).map((c) => `${Math.floor(c.t / 3600) ? `${Math.floor(c.t / 3600)}:${String(Math.floor((c.t % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(c.t / 60)}`}:${String(c.t % 60).padStart(2, '0')} ${c.title}`).join('\n');
const hhmm = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const vnd = (cents: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Math.round(cents / 100));

function videoKind(url: string): string {
  if (!url) return '';
  if (/youtu\.?be/i.test(url)) return 'YouTube';
  if (/vimeo\.com/i.test(url)) return 'Vimeo';
  if (/loom\.com/i.test(url)) return 'Loom';
  if (/mediadelivery\.net\/(embed|play)\//i.test(url)) return 'Bunny';
  if (/\.(mp4|webm|m4v|mov|ogg)(\?|$)/i.test(url)) return 'Tệp video';
  return '';
}

const status = (s: string) => (s === 'published' ? <span className="t2-st ok">Đã xuất bản</span> : <span className="t2-st">Bản nháp</span>);

// --- the list ---------------------------------------------------------------------------------------------------------

export function CourseList() {
  const list = useLoad(() => api.get<any[]>('/api/courses'), []);
  const [view, setView] = useState<'courses' | 'paths' | 'portal'>('courses');
  const [creating, setCreating] = useState(false);
  const [library, setLibrary] = useState(false);
  const [title, setTitle] = useState('');
  const create = async () => {
    const r = await act(() => api.post('/api/courses', { title }));
    if (r) navigate(`courses/${r.id}`);
  };
  const n = list.data?.length ?? 0;
  return (
    <div className="crl">
      <Head
        title="Khóa học"
        actions={
          <>
            <CourseAiButton />
            <button className="btn" data-tour="courses-new" onClick={() => setCreating(true)}>
              + Khóa học
            </button>
          </>
        }
      >
        {n ? `${n} khóa học, học viên vào học ở khu học viên của bạn.` : 'Bài giảng video, bài viết và quiz cho học viên của bạn.'}
      </Head>
      <div className="crl-bar">
        <div className="se3-seg crl-views" role="tablist" aria-label="Xem">
          {(
            [
              ['courses', 'Khóa học'],
              ['paths', 'Lộ trình học'],
              ['portal', 'Khu học viên'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} role="tab" data-tour={`tab-${k}`} aria-selected={view === k} aria-pressed={view === k} onClick={() => setView(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="grow" />
        <ActionMenu tour="courses-more" holds="course-videos">
          <button className="btn secondary" data-tour="course-videos" onClick={() => setLibrary(true)}>
            <Icon name="video" size={15} /> Thư viện video
          </button>
          <Link to="quizzes" className="btn secondary">
            <Icon name="award" size={15} /> Quiz & chứng chỉ
          </Link>
        </ActionMenu>
      </div>
      {library && (
        <PageSuspense>
          <VideoLibrary onClose={() => setLibrary(false)} />
        </PageSuspense>
      )}
      {view === 'portal' ? (
        <PortalSettings />
      ) : view === 'paths' ? (
        <PageSuspense>
          <LearningPaths />
        </PageSuspense>
      ) : list.loading && !list.data ? (
        <Spinner />
      ) : n ? (
        <SortableGrid id="courses-list" className="crl-grid" data-tour="courses-list">
          {list.data!.map((c) => (
            <a
              key={c.id}
              href={`courses/${c.id}`}
              className="crl-card"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey) return;
                e.preventDefault();
                navigate(`courses/${c.id}`);
              }}
            >
              <div className="crl-cover" style={c.cover_image ? { backgroundImage: `url("${c.cover_image}")` } : undefined}>
                {!c.cover_image && <Icon name="courses" size={30} />}
              </div>
              <div className="crl-body">
                <b>{c.title}</b>
                <span className="crl-meta">
                  {c.modules} chương · {courseMeta(c.lessons, c.minutes ?? 0)}
                </span>
                <span className="crl-foot">
                  <span>
                    <Icon name="contacts" size={14} /> {c.members} học viên{c.completed ? ` · ${c.completed} hoàn thành` : ''}
                  </span>
                  {status(c.status)}
                </span>
              </div>
            </a>
          ))}
        </SortableGrid>
      ) : (
        <Empty action={<button className="btn" onClick={() => setCreating(true)}>Tạo khóa học đầu tiên</button>}>Chưa có khóa học nào.</Empty>
      )}
      {creating && (
        <Modal
          title="Khóa học mới"
          onClose={() => setCreating(false)}
          footer={
            <button className="btn" disabled={!title.trim()} onClick={create}>
              Tạo
            </button>
          }
        >
          <Field label="Tên khóa học" hint="Bắt đầu là bản nháp, có sẵn một chương và một bài." tour="course-title">
            <Input value={title} onChange={setTitle} autoFocus placeholder="Ví dụ: Bán hàng online thực chiến" onKeyDown={(e) => e.key === 'Enter' && title.trim() && void create()} />
          </Field>
        </Modal>
      )}
    </div>
  );
}

// --- the builder ------------------------------------------------------------------------------------------------------

export function CourseBuilder({ id }: { id: string }) {
  const course = useLoad(() => api.get(`/api/courses/${id}`), [id]);
  if (course.error) return <Empty action={<Link to="courses" className="btn">Về Khóa học</Link>}>{String(course.error)}</Empty>;
  if (!course.data) return <Spinner />;
  return <Builder course={course.data} reload={course.reload} />;
}

type View = 'edit' | 'preview' | 'members' | 'pricing' | 'certs' | 'paths' | 'discussion' | 'reviews' | 'class' | 'cohorts' | 'analytics' | 'settings';
const SHEET: Partial<Record<View, string>> = { members: 'Học viên', pricing: 'Giá & ưu đãi', certs: 'Chứng chỉ', paths: 'Lộ trình học', discussion: 'Thảo luận', reviews: 'Đánh giá', class: 'Bài khoe của lớp', cohorts: 'Khóa học viên (cohort)', analytics: 'Phân tích', settings: 'Cài đặt khóa học' };

const lessonSnap = (l: Lesson, chapters: string) => JSON.stringify([l.title, l.module_id, l.video_url, l.body, l.downloads, l.duration_min, l.drip_days, !!l.published, l.video_id ?? null, chapters, l.complete_percent ?? 0, l.tasks ?? []]);
const modSnap = (m: Mod) => JSON.stringify([m.title, m.drip_days, !!m.published]);

function Builder({ course: c, reload }: { course: any; reload: () => Promise<void> }) {
  const [mods, setMods] = useState<Mod[]>(c.modules);
  useEffect(() => setMods(c.modules), [c]);
  const quizzes = useLoad(() => api.get<any[]>(`/api/quizzes?course_id=${c.id}`).catch(() => []), [c.id]);
  const quizOf = (lessonId: string) => (quizzes.data ?? []).find((q) => q.lesson_id === lessonId);
  const quizSet = new Set((quizzes.data ?? []).map((q) => q.lesson_id as string));

  const [view, setView] = useState<View>('edit');
  const [phone, setPhone] = useState<'tree' | 'editor'>('tree');
  const [sel, setSelState] = useState<Sel>(() => (c.modules[0]?.lessons[0] ? { kind: 'lesson', id: c.modules[0].lessons[0].id } : null));
  const allLessons = mods.flatMap((m) => m.lessons);
  const daily = c.settings?.pacing === 'daily';
  const lesson = sel?.kind === 'lesson' ? allLessons.find((l) => l.id === sel.id) : undefined;
  const dayOf = mods.filter((x) => x.published).flatMap((x) => x.lessons.filter((y) => y.published)).findIndex((x) => x.id === sel?.id) + 1;
  const mod = sel?.kind === 'module' ? mods.find((m) => m.id === sel.id) : undefined;

  // drafts of the selected lesson / chapter; "Lưu" saves whichever is open
  const [l, setL] = useState<Lesson | null>(lesson ?? null);
  const [chapters, setChapters] = useState(chaptersText(lesson?.chapters));
  const [lBase, setLBase] = useState(lesson ? lessonSnap(lesson, chaptersText(lesson.chapters)) : '');
  const [m, setM] = useState<Mod | null>(mod ?? null);
  const [kindPick, setKindPick] = useState<LessonKind | null>(null);
  const [savedAt, setSavedAt] = useState('');
  useEffect(() => {
    setL(lesson ?? null);
    setChapters(chaptersText(lesson?.chapters));
    setLBase(lesson ? lessonSnap(lesson, chaptersText(lesson.chapters)) : '');
    setM(mod ?? null);
    setKindPick(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.id]);
  const dirty = (l && sel?.kind === 'lesson' && lessonSnap(l, chapters) !== lBase) || (m && mod && sel?.kind === 'module' && modSnap(m) !== modSnap(mod)) || false;
  const setSel = (next: Sel, toEditor = true) => {
    if (next?.id !== sel?.id) {
      if (dirty && !confirmAsk('Bài đang có thay đổi chưa lưu. Bỏ thay đổi?')) return;
      setSelState(next);
    }
    if (toEditor) setPhone('editor');
  };
  const setLesson = (patch: Partial<Lesson>) => setL((x) => (x ? { ...x, ...patch } : x));

  const save = async () => {
    if (sel?.kind === 'lesson' && l) {
      const r = await act(() => api.patch(`/api/courses/${c.id}/lessons/${l.id}`, { title: l.title, module_id: l.module_id, video_url: l.video_url, body: l.body, downloads: l.downloads, duration_min: l.duration_min, drip_days: l.drip_days, published: !!l.published, video_id: l.video_id ?? null, chapters, complete_percent: l.complete_percent ?? 0, tasks: l.tasks ?? [] }), 'Đã lưu bài học');
      if (!r) return;
      setL(r);
      setChapters(chaptersText(r.chapters));
      setLBase(lessonSnap(r, chaptersText(r.chapters)));
    } else if (sel?.kind === 'module' && m) {
      if (!(await act(() => api.patch(`/api/courses/${c.id}/modules/${m.id}`, { title: m.title, drip_days: m.drip_days, published: !!m.published }), 'Đã lưu chương'))) return;
    } else return;
    setSavedAt(hhmm());
    await reload();
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') (e.preventDefault(), dirtyRef.current && void saveRef.current());
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => (e.preventDefault(), (e.returnValue = ''));
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // --- structure: reorder, add, delete --------------------------------------------------------------------------------
  const reorder = async (next: Mod[]) => {
    setMods(next);
    const r = await act(() => api.post(`/api/courses/${c.id}/reorder`, reorderBody(next)));
    if (r) setMods(r.modules);
  };
  const addLesson = async (mo: Mod) => {
    const r = await act(() => api.post(`/api/courses/${c.id}/lessons`, { module_id: mo.id, title: `Bài ${mo.lessons.length + 1}` }));
    if (r) (await reload(), setSel({ kind: 'lesson', id: r.id }));
  };
  const addModule = async () => {
    const r = await act(() => api.post(`/api/courses/${c.id}/modules`, { title: `Chương ${mods.length + 1}` }));
    if (r) (await reload(), setSel({ kind: 'module', id: r.id }));
  };
  const delLesson = async () => {
    if (!l || !confirmAsk(`Xóa bài “${l.title}”? Tiến độ của học viên ở bài này cũng mất.`)) return;
    if (await act(() => api.del(`/api/courses/${c.id}/lessons/${l.id}`), 'Đã xóa bài')) (setSelState(null), setPhone('tree'), void reload());
  };
  const delModule = async () => {
    if (!m || !mod || !confirmAsk(`Xóa chương “${m.title}” cùng ${mod.lessons.length} bài?`)) return;
    if (await act(() => api.del(`/api/courses/${c.id}/modules/${m.id}`), 'Đã xóa chương')) (setSelState(null), setPhone('tree'), void reload());
  };
  const publish = async (s: string) => (await act(() => api.patch(`/api/courses/${c.id}`, { status: s }), s === 'published' ? 'Đã xuất bản khóa học' : 'Khóa học về bản nháp')) && void reload();

  // --- drag & drop in the tree ------------------------------------------------------------------------------------------
  const drag = useRef<{ type: 'lesson' | 'module'; id: string } | null>(null);
  const [hint, setHint] = useState<{ id: string; after: boolean } | null>(null);
  const over = (e: DragEvent, type: 'lesson' | 'module', overId: string) => {
    if (!drag.current || (drag.current.type === 'module' && type === 'lesson')) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    if (hint?.id !== overId || hint.after !== after) setHint({ id: overId, after });
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const d = drag.current;
    const h = hint;
    drag.current = null;
    setHint(null);
    if (!d || !h || d.id === h.id) return;
    if (d.type === 'module') {
      const from = mods.findIndex((x) => x.id === d.id);
      let to = mods.findIndex((x) => x.id === h.id) + (h.after ? 1 : 0);
      if (from < to) to--;
      if (to !== from) void reorder(moveModuleTo(mods, d.id, to));
      return;
    }
    // a lesson: onto a lesson (before/after it) or onto a chapter head (first or, below the head's middle, into it at the top)
    const target = mods.find((x) => x.id === h.id);
    if (target) return void reorder(moveLessonTo(mods, d.id, target.id, 0));
    const mo = mods.find((x) => x.lessons.some((y) => y.id === h.id))!;
    const src = mo.lessons.findIndex((y) => y.id === d.id);
    let to = mo.lessons.findIndex((y) => y.id === h.id) + (h.after ? 1 : 0);
    if (src >= 0 && src < to) to--;
    if (!(src === to && src >= 0)) void reorder(moveLessonTo(mods, d.id, mo.id, to));
  };
  const dragProps = (type: 'lesson' | 'module', itemId: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation();
      drag.current = { type, id: itemId };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', itemId);
    },
    onDragOver: (e: DragEvent) => over(e, type, itemId),
    onDrop: drop,
    onDragEnd: () => ((drag.current = null), setHint(null)),
  });
  const hintClass = (itemId: string) => (hint?.id === itemId ? (hint.after ? ' crb-drop-after' : ' crb-drop-before') : '');

  // --- preview ------------------------------------------------------------------------------------------------------------
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [html, setHtml] = useState('');
  useEffect(() => {
    if (view !== 'preview' || !l) return setHtml('');
    let live = true;
    api.text('POST', `/api/courses/${c.id}/lessons/${l.id}/preview`, { ...l, chapters }).then((h) => live && setHtml(h), () => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, l?.id, c.id]);

  const leave = (e: React.MouseEvent) => {
    if (dirty && !confirmAsk('Bỏ các thay đổi chưa lưu?')) e.preventDefault();
  };
  const goView = (v: string) => {
    setView(v as View);
    if (v !== 'edit' && v !== 'preview') setPhone('tree');
  };
  const tabs: [string, ReactNode][] = [
    ['edit', 'Sửa'],
    ['preview', 'Xem trước'],
    ['members', <>Học viên<small>{c.members}</small></>],
    ['pricing', 'Giá & ưu đãi'],
    ['certs', 'Chứng chỉ'],
    ['paths', 'Lộ trình'],
  ];
  const sheet = SHEET[view];

  return (
    <div className={`bld crb crb-on-${phone}`}>
      <BuilderTop
        className="crb-top"
        back={
          <span onClickCapture={leave}>
            <Link to="courses" className="icon-btn" label="Về Khóa học">
              <Icon name="back" />
            </Link>
          </span>
        }
        title={c.title}
        sub={
          <span className="bld-sub crb-sub">
            {status(c.status)} · {c.lessons} bài · {c.members} học viên
          </span>
        }
        tabs={tabs}
        tab={view}
        onTab={goView}
        tabsLabel="Phần của khóa học"
      >
        {(view === 'edit' || view === 'preview') && <span className="se3-stamp">{dirty ? 'Chưa lưu' : savedAt ? `Đã lưu lúc ${savedAt}` : 'Đã lưu hết'}</span>}
        {(view === 'edit' || view === 'preview') && (
          <button className="btn secondary se3-save" onClick={save} disabled={!dirty} data-tour="course-save">
            Lưu
          </button>
        )}
        {c.status === 'published' ? (
          <button className="btn secondary" onClick={() => publish('draft')}>
            Về nháp
          </button>
        ) : (
          <button className="btn" data-tour="course-publish" onClick={() => publish('published')}>
            Xuất bản
          </button>
        )}
        <ActionMenu tour="course-more" holds="tab-discussion tab-reviews tab-cohorts tab-analytics tab-settings">
          <a className="btn secondary" href={c.url} target="_blank" rel="noreferrer">
            Mở khu học viên <Icon name="external" size={13} />
          </a>
          {(
            [
              ['discussion', 'Thảo luận'],
              ['reviews', 'Đánh giá'],
              ['class', 'Bài khoe của lớp'],
              ['cohorts', 'Khóa học viên (cohort)'],
              ['analytics', 'Phân tích'],
              ['settings', 'Cài đặt khóa học'],
            ] as const
          ).map(([k, lb]) => (
            <button key={k} className="btn secondary" data-tour={`tab-${k}`} onClick={() => goView(k)}>
              {lb}
            </button>
          ))}
          <Link to="quizzes" className="btn secondary">
            Quiz & chứng chỉ
          </Link>
        </ActionMenu>
      </BuilderTop>

      {sheet ? (
        <div className="bld-sheet">
          <div className="bld-sheet-in crb-sheet">
            <h2 className="crb-h">{sheet}</h2>
            {view === 'members' && <Members course={c} onChange={() => void reload()} compact />}
            {view === 'pricing' && <Pricing course={c} reload={reload} />}
            {view === 'settings' && (
              <div className="crb-stack">
                <CourseSettings course={c} onSaved={() => void reload()} part="course" />
                <LearningSettings course={c} onSaved={() => void reload()} />
              </div>
            )}
            {view === 'class' && <ClassShares course={c} onSettings={() => goView('settings')} />}
            <PageSuspense key={view}>
              {view === 'certs' && <CertificatesTab />}
              {view === 'paths' && <LearningPaths />}
              {view === 'discussion' && <CourseDiscussion course={c} />}
              {view === 'reviews' && <CourseReviews course={c} />}
              {view === 'cohorts' && <CourseCohorts course={c} />}
              {view === 'analytics' && <CourseAnalytics course={c} />}
            </PageSuspense>
          </div>
        </div>
      ) : (
        <div className="bld-work">
          <div className={`site-editor se3 crb-work${view === 'preview' ? ' crb-previewing' : ''}`}>
            {/* the tree */}
            <aside className="se3-panel se3-left crb-tree" aria-label="Mục lục" data-tour="course-outline">
              <div className="se3-scroll">
                {mods.map((mo, mi) => (
                  <section key={mo.id} className="crb-mod">
                    <div className={`crb-row crb-head${sel?.id === mo.id ? ' on' : ''}${hintClass(mo.id)}`} {...dragProps('module', mo.id)}>
                      <span className="crb-grip" aria-hidden>
                        <Icon name="grip" size={14} />
                      </span>
                      <button className="crb-pick" onClick={() => setSel({ kind: 'module', id: mo.id })} aria-current={sel?.id === mo.id || undefined}>
                        <span className="crb-name">{mo.title}</span>
                        <small>{[dripLabel(mo.drip_days), mo.published ? '' : 'nháp'].filter(Boolean).join(' · ') || `${mo.lessons.length} bài`}</small>
                      </button>
                      {sel?.id === mo.id && (
                        <>
                          <button className="icon-btn" disabled={!mi} onClick={() => void reorder(moveModuleTo(mods, mo.id, mi - 1))} aria-label="Chương lên" title="Chương lên">
                            <Icon name="up" size={15} />
                          </button>
                          <button className="icon-btn" disabled={mi === mods.length - 1} onClick={() => void reorder(moveModuleTo(mods, mo.id, mi + 1))} aria-label="Chương xuống" title="Chương xuống">
                            <Icon name="down" size={15} />
                          </button>
                        </>
                      )}
                    </div>
                    {mo.lessons.map((x) => {
                      const k = lessonKind(x, quizSet);
                      return (
                        <div key={x.id} className={`crb-row crb-lesson${sel?.id === x.id ? ' on' : ''}${hintClass(x.id)}`} {...dragProps('lesson', x.id)}>
                          <span className="crb-grip" aria-hidden>
                            <Icon name="grip" size={14} />
                          </span>
                          <button className="crb-pick" onClick={() => setSel({ kind: 'lesson', id: x.id })} aria-current={sel?.id === x.id || undefined}>
                            <Icon name={k === 'quiz' ? 'award' : k === 'video' ? 'play' : 'text'} size={14} />
                            <span className="crb-name">{x.title}</span>
                            {x.drip_days > 0 && <Icon name="lock" size={13} aria-label={dripLabel(x.drip_days)} />}
                            <small>{!x.published ? 'nháp' : x.duration_min ? `${x.duration_min}′` : ''}</small>
                          </button>
                          {sel?.id === x.id && (
                            <>
                              <button className="icon-btn" disabled={!canStep(mods, x.id, -1)} onClick={() => void reorder(stepLesson(mods, x.id, -1))} aria-label="Bài lên" title="Bài lên">
                                <Icon name="up" size={15} />
                              </button>
                              <button className="icon-btn" disabled={!canStep(mods, x.id, 1)} onClick={() => void reorder(stepLesson(mods, x.id, 1))} aria-label="Bài xuống" title="Bài xuống">
                                <Icon name="down" size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                    <button className="crb-add" onClick={() => addLesson(mo)}>
                      <Icon name="plus" size={14} /> Bài học
                    </button>
                  </section>
                ))}
                <button className="btn secondary crb-addmod" onClick={addModule}>
                  <Icon name="plus" size={15} /> Chương
                </button>
              </div>
            </aside>

            {view === 'preview' ? (
              <main className="se3-canvas crb-preview">
                <button className="btn ghost crb-back" onClick={() => setPhone('tree')}>
                  <Icon name="back" size={15} /> Mục lục
                </button>
                <div className="se3-strip">
                  <span className="crb-cap">{l ? `Xem như học viên: ${l.title}` : 'Chọn một bài để xem trước'}</span>
                  <span className="grow" />
                  <a className="btn ghost crb-open" href={c.url} target="_blank" rel="noreferrer">
                    Khu học viên <Icon name="external" size={13} />
                  </a>
                  <div className="se3-seg" role="group" aria-label="Xem trên">
                    {(
                      [
                        ['desktop', 'Máy tính', 'monitor'],
                        ['phone', 'Điện thoại', 'mobile'],
                      ] as const
                    ).map(([k, lb, ic]) => (
                      <button key={k} aria-pressed={device === k} onClick={() => setDevice(k)} aria-label={lb} title={lb}>
                        <Icon name={ic} />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="se3-stage">{html ? <iframe className={`preview-frame se3-frame crb-frame ${device}`} srcDoc={html} title="Xem trước" sandbox="allow-scripts" /> : l ? <Spinner /> : null}</div>
              </main>
            ) : (
              <>
                <main className="se3-panel crb-editor">
                  <button className="btn ghost crb-back" onClick={() => setPhone('tree')}>
                    <Icon name="back" size={15} /> Mục lục
                  </button>
                  {l && sel?.kind === 'lesson' ? (
                    <LessonMain
                      key={l.id}
                      l={l}
                      set={setLesson}
                      chapters={chapters}
                      setChapters={setChapters}
                      kind={kindPick ?? lessonKind(l, quizSet)}
                      setKind={(k) => {
                        const q = quizOf(l.id);
                        if (q && k !== 'quiz') return toast('Bài này là quiz – xóa quiz trước để đổi loại bài.');
                        if (k === 'text' && (l.video_url || l.video_id)) {
                          if (!confirmAsk('Gỡ video khỏi bài này?')) return;
                          setLesson({ video_url: '', video_id: null });
                        }
                        setKindPick(k);
                      }}
                      quiz={quizOf(l.id)}
                      course={c}
                      reloadQuizzes={() => void quizzes.reload()}
                    />
                  ) : m && sel?.kind === 'module' ? (
                    <div className="crb-main">
                      <span className="crb-kicker">Chương</span>
                      <input className="crb-title" value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} aria-label="Tên chương" />
                      <ol className="crb-modlist">
                        {mod?.lessons.map((x) => (
                          <li key={x.id}>
                            <button className="crb-link" onClick={() => setSel({ kind: 'lesson', id: x.id })}>
                              {x.title}
                            </button>
                          </li>
                        ))}
                      </ol>
                      {mod && (
                        <button className="btn secondary crb-addin" onClick={() => addLesson(mod)}>
                          <Icon name="plus" size={15} /> Bài học
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="se3-none">
                      <Icon name="lesson" size={28} />
                      <p>Chọn một bài hoặc chương bên trái.</p>
                    </div>
                  )}
                </main>
                <aside className="se3-panel se3-right crb-side" aria-label="Cài đặt bài">
                  {l && sel?.kind === 'lesson' ? (
                    <div className="crb-side-in">
                      <b className="crb-side-h">Cài đặt bài</b>
                      <Check checked={!!l.published} onChange={(v) => setLesson({ published: v ? 1 : 0 })} label="Học viên thấy bài này" />
                      {daily ? (
                        <p className="crt-hint">Khóa này mở mỗi ngày một bài. {dayOf ? `Bài này là ngày ${dayOf}.` : 'Bài nháp chưa được xếp ngày.'}</p>
                      ) : (
                        <Field label="Mở sau … ngày" hint="Tính từ ngày học viên bắt đầu">
                          <Input type="number" min={0} value={l.drip_days || ''} onChange={(v) => setLesson({ drip_days: Number(v) || 0 })} placeholder="Mở ngay" />
                        </Field>
                      )}
                      <Field label="Thời lượng (phút)">
                        <Input type="number" min={0} value={l.duration_min || ''} onChange={(v) => setLesson({ duration_min: Number(v) || 0 })} />
                      </Field>
                      <Field label="Thuộc chương">
                        <Select value={l.module_id} onChange={(v) => setLesson({ module_id: v })} options={mods.map((x) => [x.id, x.title])} />
                      </Field>
                      <Field label="Tệp đính kèm">
                        <DownloadsField value={l.downloads ?? []} onChange={(v) => setLesson({ downloads: v })} />
                      </Field>
                      <div className="crb-side-acts">
                        <button className="btn secondary" onClick={() => goView('preview')}>
                          <Icon name="eye" size={15} /> Xem trước
                        </button>
                        <button className="btn ghost danger-text" onClick={delLesson}>
                          <Icon name="trash" size={15} /> Xóa bài
                        </button>
                      </div>
                    </div>
                  ) : m && sel?.kind === 'module' ? (
                    <div className="crb-side-in">
                      <b className="crb-side-h">Cài đặt chương</b>
                      <Check checked={!!m.published} onChange={(v) => setM({ ...m, published: v ? 1 : 0 })} label="Học viên thấy chương này" />
                      {!daily && (
                        <Field label="Mở sau … ngày" hint="Áp cho cả chương; từng bài có thể mở muộn hơn">
                          <Input type="number" min={0} value={m.drip_days || ''} onChange={(v) => setM({ ...m, drip_days: Number(v) || 0 })} placeholder="Mở ngay" />
                        </Field>
                      )}
                      <div className="crb-side-acts">
                        <button className="btn ghost danger-text" onClick={delModule}>
                          <Icon name="trash" size={15} /> Xóa chương
                        </button>
                      </div>
                    </div>
                  ) : null}
                </aside>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The middle column for a lesson: title, kind (video / bài viết / quiz) and its content. */
function LessonMain({ l, set, chapters, setChapters, kind, setKind, quiz, course, reloadQuizzes }: { l: Lesson; set: (p: Partial<Lesson>) => void; chapters: string; setChapters: (v: string) => void; kind: LessonKind; setKind: (k: LessonKind) => void; quiz: any; course: any; reloadQuizzes: () => void }) {
  const [editing, setEditing] = useState<any>(null);
  const [attempts, setAttempts] = useState(false);
  const vk = videoKind(l.video_url);
  const openQuiz = async () => {
    const full = await act(() => api.get(`/api/quizzes/${quiz.id}`));
    if (full) setEditing(full);
  };
  const delQuiz = async () => {
    if (confirmAsk(`Xóa quiz “${quiz.title}” cùng mọi lượt làm?`) && (await act(() => api.del(`/api/quizzes/${quiz.id}`), 'Đã xóa quiz'))) reloadQuizzes();
  };
  return (
    <div className="crb-main">
      <input className="crb-title" value={l.title} onChange={(e) => set({ title: e.target.value })} aria-label="Tên bài" placeholder="Tên bài" />
      <div className="se3-seg crb-kind" role="group" aria-label="Loại bài">
        {(
          [
            ['video', 'Video', 'play'],
            ['text', 'Bài viết', 'text'],
            ['quiz', 'Quiz', 'award'],
          ] as const
        ).map(([k, lb, ic]) => (
          <button key={k} aria-pressed={kind === k} data-tour-holds={k === 'video' && kind !== 'video' && !quiz ? 'lesson-video' : undefined} onClick={() => setKind(k)}>
            <Icon name={ic} size={14} /> {lb}
          </button>
        ))}
      </div>

      {kind === 'video' && (
        <div className="crb-block" data-tour="lesson-video">
          <Field label="Link video" hint={vk ? `✓ ${vk} sẽ được nhúng trong khu học viên` : l.video_url ? 'Định dạng lạ – học viên nhận một liên kết tới video.' : 'Dán link Bunny, Vimeo, YouTube hoặc Loom. Khóa học bán tiền nên dùng Bunny hoặc Vimeo: khóa được video chỉ phát trên tên miền của bạn.'}>
            <Input value={l.video_url} onChange={(v) => set({ video_url: v })} placeholder="https://youtu.be/…" />
          </Field>
          <PageSuspense>
            <LessonVideoFields
              lesson={l}
              chaptersText={chapters}
              onChange={(p) => {
                if (p.chapters !== undefined) setChapters(p.chapters);
                const { chapters: _c, ...rest } = p;
                if (Object.keys(rest).length) set(rest as Partial<Lesson>);
              }}
            />
          </PageSuspense>
        </div>
      )}

      {kind === 'quiz' && (
        <div className="crb-block crb-quiz">
          {quiz ? (
            <>
              <div className="crb-quiz-head">
                <Icon name="award" size={18} />
                <div className="grow">
                  <b>{quiz.title}</b>
                  <span>
                    {quiz.question_count} câu · đạt từ {quiz.pass_percent}% · {quiz.stats?.attempts ?? 0} lượt làm{quiz.gate ? ' · khóa bài sau đến khi đạt' : ''}
                  </span>
                </div>
              </div>
              <div className="crb-row-acts">
                <button className="btn secondary" onClick={openQuiz}>
                  Sửa câu hỏi
                </button>
                <button className="btn ghost" onClick={() => setAttempts(true)}>
                  Lượt làm
                </button>
                <button className="btn ghost danger-text" onClick={delQuiz}>
                  Xóa quiz
                </button>
              </div>
            </>
          ) : (
            <div className="crb-quiz-empty">
              <p>Bài này chưa có câu hỏi. Quiz tự chấm và có thể khóa bài sau cho đến khi đạt.</p>
              <button className="btn" onClick={() => setEditing({})}>
                + Tạo quiz
              </button>
            </div>
          )}
        </div>
      )}

      <div className="crb-block">
        <MarkdownEditor value={l.body} onChange={(v) => set({ body: v })} rows={kind === 'text' ? 16 : 8} label={kind === 'text' ? 'Nội dung bài' : kind === 'quiz' ? 'Lời dẫn' : 'Ghi chú dưới video'} placeholder="Bài này nói về điều gì?" />
      </div>

      {kind !== 'quiz' && <TasksField value={l.tasks ?? []} onChange={(v) => set({ tasks: v })} />}

      {editing && (
        <PageSuspense>
          <QuizDialog quiz={editing.id ? editing : undefined} preset={editing.id ? undefined : { course_id: course.id, lesson_id: l.id, title: l.title }} onClose={() => setEditing(null)} onSaved={reloadQuizzes} />
        </PageSuspense>
      )}
      {attempts && quiz && (
        <PageSuspense>
          <AttemptsDialog quiz={quiz} onClose={() => setAttempts(false)} />
        </PageSuspense>
      )}
    </div>
  );
}

/** Giá & ưu đãi: the products whose purchase opens the course (with their price), then access by tag and the welcome e-mail. */
function Pricing({ course, reload }: { course: any; reload: () => Promise<void> }) {
  const products = useLoad(() => api.get<any[]>('/api/products').catch(() => []), []);
  const linked = (products.data ?? []).filter((p) => (course.access?.product_ids ?? []).includes(p.id));
  return (
    <div className="crb-stack">
      <div className="crb-prices">
        {linked.length ? (
          linked.map((p) => (
            <div key={p.id} className="crb-price">
              <span>{p.name}</span>
              <b>{p.currency === 'VND' || !p.currency ? vnd(p.price_cents) : `${(p.price_cents / 100).toLocaleString('vi-VN')} ${p.currency}`}</b>
            </div>
          ))
        ) : (
          <p className="muted">Chưa gắn sản phẩm nào – khóa học chỉ mở qua thẻ, workflow hoặc thêm tay.</p>
        )}
        <Link to="products" className="btn ghost">
          Quản lý sản phẩm và giá <Icon name="external" size={13} />
        </Link>
      </div>
      <CourseSettings course={course} onSaved={() => void reload()} part="access" />
    </div>
  );
}
