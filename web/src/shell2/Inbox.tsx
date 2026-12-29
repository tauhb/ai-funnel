import { ArrowLeft, ChevronRight, Lock, PanelRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { amount, api, dt, msgStatus, name as rawName } from '../api';
import { channelIcon, Icon } from '../icons';
import { useT } from '../i18n';
import { act, ActionMenu, confirmAsk, navigate, pressable, Select, Spinner, toast, useLoad } from '../ui';
import { can, useSession } from '../session';
import { useTags } from '../tags';
import { lazyPages } from '../lazy';
import { Composer } from '../pages/Contacts';
import { AiComposerAddon, AiPanel, isBotMessage } from '../pages/AiAssistant';
import { ChannelIcon, MessageMedia, useMetaComposer } from '../pages/MetaInbox';
import { CallButton, CallInfo } from '../pages/Calls';
import { messageText } from '../pages/EmailBuilder';
import { MailEngagement } from '../pages/MailEngagement';
import { TicketFromConversation } from '../pages/Tickets';
import { SpamButton } from '../pages/InboxSpam';
import { inboxFilterQs } from '../pages/InboxFilters';
import { MailBadges, MailMessageExtras, MailThreadPanel, MailboxBar } from '../pages/Mailboxes';
import { publishSelection } from '../xr/selection';
import { DRAFT_CHANNELS, DraftBubbleActions, pendingDraft } from '../pages/MsgDrafts';
import { Slot } from '../slots';
import { BulkBar, CollisionBanner, type FeedItem, NoteComposer, ShortcutHelp, slaChip, ThreadBar, TimelineEntry, initialView, mergeFeed, rememberView, useInboxShortcuts, useTeamInbox, when } from '../pages/TeamInboxKit';
import { assigneeMark, CHANNEL_WORD, filterCount, listTime, nextAppointment, openDeal, QUICK, sourceText, VIEWS, type InboxFilterState } from './inbox-model';
import { A } from './parts';
import { initials } from './profile-model';
import './inbox.css';

const { TeamInboxModal } = lazyPages(() => import('../pages/TeamInboxSettings'), 'TeamInboxModal');

/** The name of a contact row: the server's `name` (contactName, family name first), else the raw fields. */
const nameOf = (c: any) => (c?.name as string) || rawName(c);

const EMPTY_FILTERS = (view: string): InboxFilterState => ({ view, filter: 'all', channel: '', mailbox: '', tag: '', pipeline_id: '', stage_id: '', owner: '' });

/**
 * Tin nhắn of shell v2: one airy inbox in three columns – the list (search and one "Lọc"), the thread with the reply box,
 * and a narrow customer panel. On a phone the three are stacked views: list → thread → panel. Every tool of the classic
 * page (pages/Conversations.tsx, still under ?view=full) is here; the rare ones sit in "⋯" menus.
 */
export function Inbox({ initial }: { initial?: string }) {
  const t = useT('inbox');
  const session = useSession();
  const [sel, setSel] = useState(initial ?? '');
  const [pane, setPane] = useState<'list' | 'thread' | 'panel'>(initial ? 'thread' : 'list');
  const [side, setSide] = useState(true);
  const [q, setQ] = useState('');
  const [f, setF] = useState<InboxFilterState>(() => EMPTY_FILTERS(initialView('open')));
  const [folder, setFolder] = useState('');
  const [lookOpen, setLookOpen] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [help, setHelp] = useState(false);
  const [team, setTeam] = useState<'' | 'rules' | 'me'>('');
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [noteKey, setNoteKey] = useState(0);
  const [snoozeKey, setSnoozeKey] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const xf = { tag: f.tag, pipeline_id: f.pipeline_id, stage_id: f.stage_id, owner: f.owner };
  const qs = `filter=${f.filter}&channel=${f.channel}&q=${encodeURIComponent(q)}${f.view !== 'all' ? `&view=${f.view}` : ''}${f.mailbox ? `&mailbox=${encodeURIComponent(f.mailbox)}&folder=${folder}` : ''}${inboxFilterQs(xf)}`;
  const list = useLoad(() => api.get<any[]>(`/api/conversations?${qs}`), [qs]);
  const thread = useLoad(() => (sel ? api.get(`/api/conversations/${sel}/messages`) : Promise.resolve(null)), [sel]);
  const contact = thread.data?.contact;
  const meta = useMetaComposer(contact, thread.data?.messages);
  const draft = pendingDraft(thread.data?.messages);
  const templates = useLoad(() => api.get<any[]>('/api/templates'), []);
  const inbox = useTeamInbox(sel, list.reload, thread.reload);
  const tx = inbox.enabled && inbox.meta ? inbox.meta : null;
  const rows = list.data ?? [];
  const defaultView = tx ? 'open' : 'all';
  const view = tx ? f.view : 'all';
  const narrowed = filterCount({ ...f, view }, defaultView);
  // The workspace's contact panel follows the open conversation (no-op elsewhere).
  useEffect(() => void (contact?.id && publishSelection({ contactId: contact.id })), [contact?.id]);
  useEffect(() => setMode('reply'), [sel]);
  // Opening marks it read on the server: show that in the list too.
  const openedUnread = rows.some((c) => c.id === sel && c.unread > 0);
  useEffect(() => {
    if (thread.data && openedUnread) void list.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread.data]);

  const open = (id: string) => (setSel(id), setPane('thread'));
  const setView = (v: string) => (setF({ ...f, view: v }), rememberView(v), setChecked(new Set()));
  const toggle = (id: string) => setChecked((c) => (c.has(id) ? new Set([...c].filter((x) => x !== id)) : new Set([...c, id])));
  const quick = async (fn: () => Promise<unknown>) => {
    if (await act(fn)) inbox.refresh();
  };
  const changed = () => (thread.reload(), list.reload());
  useInboxShortcuts(!!tx, {
    move: (d) => {
      const i = rows.findIndex((c) => c.id === sel);
      const next = rows[Math.min(rows.length - 1, Math.max(0, i < 0 ? (d > 0 ? 0 : rows.length - 1) : i + d))];
      if (next) open(next.id);
    },
    close: () => sel && inbox.state && quick(() => api.post(`/api/inbox/conversations/${sel}/status`, { status: inbox.state!.status === 'closed' ? 'open' : 'closed' })),
    mine: () => sel && quick(() => api.post(`/api/inbox/conversations/${sel}/assign`, { user_id: 'me' })),
    snooze: () => sel && setSnoozeKey((k) => k + 1),
    note: () => sel && (setMode('note'), setNoteKey((k) => k + 1)),
    reply: () => (setMode('reply'), setTimeout(() => document.querySelector<HTMLTextAreaElement>('.ib3-reply .composer textarea')?.focus(), 0)),
    toggle: () => sel && toggle(sel),
    search: () => searchRef.current?.focus(),
    help: () => setHelp(true),
  });

  // Only the message pane scrolls, and it starts at the newest message.
  const box = useRef<HTMLDivElement>(null);
  const feedLen = (thread.data?.messages.length ?? 0) + (inbox.state?.timeline.length ?? 0);
  const stick = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    stick.current = true;
    const down = () => stick.current && (el.scrollTop = el.scrollHeight);
    down();
    // The reply box, the note editor and the mail panel change the pane's height: stay at the newest message unless the
    // reader scrolled up.
    const onScroll = () => (stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80);
    const ro = new ResizeObserver(down);
    ro.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => (ro.disconnect(), el.removeEventListener('scroll', onScroll));
  }, [sel, feedLen, !!thread.data]);
  // New inbound messages without the live stream.
  useEffect(() => {
    const timer = setInterval(() => {
      void list.reload();
      if (sel) void thread.reload();
    }, 20000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  const feed: FeedItem[] = thread.data ? (tx && inbox.state ? mergeFeed(thread.data.messages, inbox.state.timeline) : thread.data.messages.map((m: any) => ({ kind: 'message' as const, at: m.created_at as string, m }))) : [];
  const viewWord = VIEWS.find(([k]) => k === view)?.[1] ?? '';

  return (
    <>
      <div className={`ib3 pane-${pane}${sel ? ' has-sel' : ''}${side ? '' : ' no-side'}`} data-tour="inbox">
        {/* ---------- list ---------- */}
        <section className="ib3-list" data-tour="inbox-list" aria-label={t('Konversationen')}>
          <header className="ib3-head">
            <h1>Tin nhắn</h1>
            <ActionMenu label="Thêm" holds="inbox-availability inbox-settings">
              <A to="calls" className="btn secondary">
                <Icon name="phone" size={16} /> Cuộc gọi
              </A>
              {tx && (
                <button type="button" className="btn secondary" data-tour="inbox-availability" onClick={() => setTeam('me')}>
                  <Icon name="vacation" size={16} /> Lịch làm việc của tôi
                </button>
              )}
              {tx && can(session, 'settings') && (
                <button type="button" className="btn secondary" data-tour="inbox-settings" onClick={() => setTeam('rules')}>
                  <Icon name="settings" size={16} /> Nhóm &amp; quy tắc
                </button>
              )}
              {tx && (
                <button type="button" className="btn secondary" onClick={() => setHelp(true)}>
                  <Icon name="keypad" size={16} /> Phím tắt
                </button>
              )}
              <A to="conversations?view=full" className="btn secondary">
                <Icon name="columns3" size={16} /> Bản đầy đủ
              </A>
            </ActionMenu>
          </header>
          <div className="ib3-find" data-tour="inbox-filters">
            <label className="ib3-search">
              <Search size={16} aria-hidden />
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm kiếm…" aria-label={t('Konversationen durchsuchen')} />
              {q && (
                <button type="button" className="ib3-x" aria-label="Xóa tìm kiếm" onClick={() => setQ('')}>
                  <X size={14} />
                </button>
              )}
            </label>
            <button type="button" className={`btn secondary ib3-filter${narrowed ? ' on' : ''}`} aria-expanded={lookOpen} data-tour-holds={lookOpen ? undefined : 'inbox-views tab-unread inbox-mailbox'} onClick={() => setLookOpen(!lookOpen)}>
              <SlidersHorizontal size={16} aria-hidden /> Lọc
              {narrowed > 0 && <span className="ib3-count">{narrowed}</span>}
            </button>
            {lookOpen && (
              <FilterPanel
                tx={!!tx}
                f={{ ...f, view }}
                counts={inbox.counts}
                folder={folder}
                q={q}
                onChange={(next) => {
                  if (next.view !== f.view) rememberView(next.view);
                  setF(next);
                  setChecked(new Set());
                }}
                onFolder={setFolder}
                onReset={() => (setF(EMPTY_FILTERS(defaultView)), setFolder(''), rememberView(defaultView))}
                onOpen={open}
                onClose={() => setLookOpen(false)}
              />
            )}
          </div>
          {!lookOpen && tx && view !== defaultView && (
            <div className="ib3-active">
              <span>{viewWord}</span>
              <button type="button" aria-label="Về Đang mở" onClick={() => setView(defaultView)}>
                <X size={13} />
              </button>
            </div>
          )}
          <div className="ib3-rows">
            {list.loading && !list.data ? (
              <Spinner />
            ) : rows.length ? (
              rows.map((c) => <Row key={c.id} c={c} on={c.id === sel} tx={!!tx} checked={checked.has(c.id)} onToggle={() => toggle(c.id)} onOpen={() => open(c.id)} />)
            ) : (
              <p className="ib3-empty">{q || narrowed ? 'Không có hội thoại khớp bộ lọc.' : 'Chưa có hội thoại nào.'}</p>
            )}
          </div>
          {tx && checked.size > 0 && <BulkBar ids={[...checked]} meta={tx} onClear={() => setChecked(new Set())} onDone={() => (setChecked(new Set()), inbox.refresh())} />}
        </section>

        {/* ---------- thread ---------- */}
        <section className="ib3-thread" data-tour="inbox-thread" aria-label={t('Nachrichtenverlauf')}>
          {!sel || !thread.data ? (
            <div className="ib3-none">{sel ? <Spinner /> : <p>Chọn một hội thoại để đọc và trả lời.</p>}</div>
          ) : (
            <>
              <header className="ib3-thead">
                <button type="button" className="ib3-icon ib3-back" onClick={() => setPane('list')} aria-label={t('Zurück zur Liste')}>
                  <ArrowLeft size={18} />
                </button>
                <button type="button" className="ib3-who" onClick={() => (setPane('panel'), setSide(true))} title="Thông tin khách">
                  <span className="ib3-avatar" aria-hidden>
                    {initials(nameOf(contact))}
                  </span>
                  <span className="ib3-who-text">
                    <strong>{nameOf(contact)}</strong>
                    <small>{[contact.phone, contact.email].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
                <div className="ib3-tacts">
                  <CallButton contactId={contact.id} phone={contact.phone} label="Gọi" onStarted={thread.reload} />
                  <ActionMenu label="Thêm thao tác">
                    <button type="button" className="btn secondary" onClick={async () => (await api.patch(`/api/conversations/${sel}`, { starred: !thread.data.conversation.starred }), changed())}>
                      {thread.data.conversation.starred ? '★ Bỏ đánh dấu' : '☆ Đánh dấu'}
                    </button>
                    <button type="button" className="btn secondary" onClick={async () => (await api.patch(`/api/conversations/${sel}`, { unread: true }), setSel(''), setPane('list'), list.reload())}>
                      <Icon name="email" size={16} /> Đánh dấu chưa đọc
                    </button>
                    <TicketFromConversation key={sel} conversationId={sel} contact={contact} />
                    <SpamButton key={`spam-${contact.id}`} contactId={contact.id} onChanged={changed} />
                    {tx && inbox.state && (
                      <label className="ib3-menu-field">
                        Ưu tiên
                        <select value={inbox.state.priority} onChange={(e) => quick(() => api.post(`/api/inbox/conversations/${sel}/priority`, { priority: e.target.value }))}>
                          {tx.priorities.map(([k, l]) => (
                            <option key={k} value={k}>
                              {t(l)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </ActionMenu>
                  <button type="button" className="ib3-icon ib3-side-btn" aria-pressed={side} aria-label="Thông tin khách" title="Thông tin khách" onClick={() => setSide(!side)}>
                    <PanelRight size={18} />
                  </button>
                </div>
              </header>
              {tx && inbox.state && <ThreadBar convId={sel} st={inbox.state} meta={tx} onChanged={inbox.refresh} snoozeKey={snoozeKey} />}
              <div className="ib3-msgs" ref={box} tabIndex={0} role="log" aria-label={t('Nachrichtenverlauf')}>
                {feed.map((item, i) => {
                  const day = new Date(item.at).toDateString();
                  const sep = i === 0 || new Date(feed[i - 1].at).toDateString() !== day;
                  return (
                    <Fragment key={item.kind === 'team' ? item.t.id : item.m.id}>
                      {sep && <div className="ib3-day">{dayWord(item.at)}</div>}
                      {item.kind === 'team' ? <TimelineEntry t={item.t} me={tx?.me ?? null} admin={can(session, 'settings')} convId={sel} onChanged={inbox.refresh} /> : <Bubble m={item.m} contact={contact} onChanged={changed} />}
                    </Fragment>
                  );
                })}
              </div>
              <MailThreadPanel conversationId={sel} contact={contact} messages={thread.data.messages} onChanged={changed} />
              {tx && <CollisionBanner viewers={inbox.viewers} />}
              <div className={`ib3-reply mode-${mode}`}>
                {mode === 'note' && tx && inbox.state ? (
                  <>
                    <div className="ib3-note-head">
                      <span>
                        <Lock size={14} aria-hidden /> Ghi chú nội bộ – khách không thấy
                      </span>
                      <button type="button" className="btn secondary small" onClick={() => setMode('reply')}>
                        Trả lời khách
                      </button>
                    </div>
                    <NoteComposer convId={sel} people={tx.people} me={tx.me} focusKey={noteKey || 1} onSaved={() => (inbox.refresh(), setMode('reply'))} />
                  </>
                ) : (
                  meta.ready && (
                    <div onInput={tx ? inbox.typing : undefined}>
                      <Composer
                        key={contact.id}
                        contact={contact}
                        chat={thread.data.messages.some((m: any) => m.channel === 'chat')}
                        templates={templates.data}
                        extra={meta.extra}
                        initial={meta.initial ?? replyChannel(thread.data.messages)}
                        draft={draft}
                        onSent={changed}
                        addon={(a) => <AiComposerAddon contactId={contact.id} conversationId={sel} {...a} />}
                        lead={
                          tx && inbox.state ? (
                            <button type="button" className="ib3-note-btn" data-tour="inbox-add-note" title="Ghi chú nội bộ (phím N)" onClick={() => (setMode('note'), setNoteKey((k) => k + 1))}>
                              <Lock size={14} aria-hidden /> Ghi chú
                            </button>
                          ) : undefined
                        }
                      />
                    </div>
                  )
                )}
              </div>
            </>
          )}
        </section>

        {/* ---------- customer ---------- */}
        {sel && contact && (
          <aside className="ib3-side" aria-label="Thông tin khách">
            <CustomerPanel contact={contact} conversationId={sel} refreshKey={thread.data.messages.length} onBack={() => setPane('thread')} onClose={() => setSide(false)} />
          </aside>
        )}
      </div>
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      {team && <TeamInboxModal tab={team === 'me' ? 'people' : 'assign'} onClose={() => (setTeam(''), inbox.refresh())} />}
    </>
  );
}

/** Answer where the customer last wrote: SMS, email or the web chat (the other channels come from useMetaComposer). */
function replyChannel(messages: any[]): string | undefined {
  const ch = messages.filter((m) => m.direction === 'in').at(-1)?.channel;
  return ch === 'sms' || ch === 'email' || ch === 'chat' ? ch : undefined;
}

function dayWord(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Hôm nay';
  if (d.toDateString() === y.toDateString()) return 'Hôm qua';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// --- one row of the list ----------------------------------------------------------------------------------------

function Row({ c, on, tx, checked, onToggle, onOpen }: { c: any; on: boolean; tx: boolean; checked: boolean; onToggle: () => void; onOpen: () => void }) {
  const sla = slaChip(c.sla);
  const late = sla && sla.tone === 'late' && c.inbox_status !== 'closed' && !c.snoozed;
  const who = c.assignee_id ? c.assignee_name : '';
  const n = nameOf(c);
  return (
    <div className={`ib3-row${on ? ' on' : ''}${c.unread > 0 ? ' unread' : ''}`} aria-current={on || undefined} {...pressable(onOpen)}>
      <span className="ib3-avatar" aria-hidden>
        {initials(n)}
        {c.last_channel && (
          <span className="ib3-chan">
            <ChannelIcon channel={c.last_channel} size={11} />
          </span>
        )}
      </span>
      <span className="ib3-row-main">
        <span className="ib3-row-top">
          <strong>
            {c.starred ? <span className="ib3-star">★ </span> : null}
            {n}
          </strong>
          <time dateTime={c.last_message_at}>{listTime(c.last_message_at)}</time>
        </span>
        <span className="ib3-row-bottom">
          <span className="ib3-prev">{String(c.last_message ?? '').replace(/\s+/g, ' ')}</span>
          {(c.priority === 'urgent' || c.priority === 'high') && <span className={`ib3-flag prio-${c.priority}`} title={c.priority === 'urgent' ? 'Gấp' : 'Ưu tiên cao'} aria-label={c.priority === 'urgent' ? 'Gấp' : 'Ưu tiên cao'} />}
          {c.snoozed && c.snoozed_until && (
            <span className="ib3-mark" title={`Hoãn đến ${when(c.snoozed_until)}`}>
              <Icon name="schedule" size={12} />
            </span>
          )}
          {late && <span className="ib3-late" title={sla!.text} aria-label={sla!.text} />}
          {c.inbox_status === 'closed' && (
            <span className="ib3-mark" title="Đã xong">
              <Icon name="ok" size={12} />
            </span>
          )}
          {who && (
            <span className="ib3-who-mark" title={`Phụ trách: ${who}`} aria-label={`Phụ trách: ${who}`}>
              {assigneeMark(who)}
            </span>
          )}
          {c.unread > 0 && (
            <span className="ib3-unread" aria-label={`${c.unread} chưa đọc`}>
              {c.unread}
            </span>
          )}
        </span>
        <MailBadges row={c} />
      </span>
      {tx && (
        <label className="ib3-check" onClick={(e) => e.stopPropagation()} title="Chọn để thao tác hàng loạt (X)">
          <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Chọn ${n}`} />
        </label>
      )}
    </div>
  );
}

// --- the "Lọc" panel --------------------------------------------------------------------------------------------

function FilterPanel({ tx, f, counts, folder, q, onChange, onFolder, onReset, onOpen, onClose }: { tx: boolean; f: InboxFilterState; counts: Record<string, number>; folder: string; q: string; onChange: (f: InboxFilterState) => void; onFolder: (v: string) => void; onReset: () => void; onOpen: (id: string) => void; onClose: () => void }) {
  const tags = useTags();
  const pipelines = useLoad(() => api.get<{ id: string; name: string; stages: { id: string; name: string }[] }[]>('/api/pipelines').catch(() => []), []);
  const users = useLoad(() => api.get<{ id: string; name: string }[]>('/api/location-users').catch(() => []), []);
  const [more, setMore] = useState(!!(f.tag || f.pipeline_id || f.owner || f.mailbox));
  const set = (patch: Partial<InboxFilterState>) => onChange({ ...f, ...patch });
  const pipe = (pipelines.data ?? []).find((p) => p.id === f.pipeline_id);
  const term = q.trim();
  const [search, setSearch] = useState('');
  const hits = useLoad(() => (search.length >= 2 ? api.get<{ hits: any[] }>(`/api/conversations/search?q=${encodeURIComponent(search)}${inboxFilterQs(f)}`) : Promise.resolve({ hits: [] as any[] })), [search, f.tag, f.pipeline_id, f.stage_id, f.owner]);
  const channels = ['', 'email', 'sms', 'chat', 'call', 'whatsapp', 'messenger', 'instagram', 'zalo', 'zalo_oa', 'telegram', 'discord', 'comment'];
  return (
    <div className="ib3-look" data-tour="inbox-more-filters">
      {tx && (
        <div className="ib3-group" role="group" aria-label="Chế độ xem" data-tour="inbox-views">
          {VIEWS.map(([k, label]) => (
            <button key={k} type="button" className="ib3-pill" aria-pressed={f.view === k} onClick={() => set({ view: k })}>
              {label}
              {k !== 'all' && counts[k] > 0 && <span>{counts[k]}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="ib3-group" role="group" aria-label="Lọc nhanh">
        {QUICK.map(([k, label]) => (
          <button key={k} type="button" className="ib3-pill" data-tour={k === 'unread' ? 'tab-unread' : undefined} aria-pressed={f.filter === k} onClick={() => set({ filter: k })}>
            {label}
          </button>
        ))}
      </div>
      <div className="ib3-group ib3-chans" role="group" aria-label="Kênh">
        {channels.map((k) => (
          <button key={k || 'all'} type="button" className="ib3-pill" aria-pressed={f.channel === k} title={k ? CHANNEL_WORD[k] : 'Mọi kênh'} onClick={() => set({ channel: k })}>
            {k ? <ChannelIcon channel={k} size={14} /> : 'Mọi kênh'}
          </button>
        ))}
      </div>
      {term.length >= 2 && search !== term && (
        <button type="button" className="ib3-link" onClick={() => setSearch(term)}>
          <Search size={14} aria-hidden /> Tìm “{term.slice(0, 30)}” trong mọi tin nhắn
        </button>
      )}
      {search && (
        <div className="ib3-hits">
          <div className="ib3-hits-head">
            <strong>Tin nhắn có “{search}”</strong>
            <button type="button" className="ib3-x" aria-label="Đóng kết quả" onClick={() => setSearch('')}>
              <X size={14} />
            </button>
          </div>
          {hits.loading && !hits.data ? (
            <Spinner />
          ) : hits.data?.hits.length ? (
            <ul>
              {hits.data.hits.map((h) => (
                <li key={h.message_id} {...pressable(() => onOpen(h.conversation_id))}>
                  <span className="ib3-hit-top">
                    <Icon name={channelIcon(h.channel)} size={12} /> <strong>{nameOf(h)}</strong>
                    <time>{listTime(h.created_at)}</time>
                  </span>
                  <span className="ib3-hit-text">
                    {String(h.snippet)
                      .split(/\u0001|\u0002/)
                      .map((p: string, i: number) => (i % 2 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ib3-muted">Không tin nhắn nào có những từ này.</p>
          )}
        </div>
      )}
      <button type="button" className="ib3-link" aria-expanded={more} data-tour-holds={more ? undefined : 'inbox-mailbox'} onClick={() => setMore(!more)}>
        <ChevronRight size={14} className={more ? 'turn' : ''} aria-hidden /> Thẻ, cơ hội, người phụ trách, hộp thư
      </button>
      {more && (
        <div className="ib3-more">
          <Select value={f.tag} onChange={(v) => set({ tag: v })} placeholder="Mọi thẻ" aria="Lọc theo thẻ" options={tags.map((x) => [x, x] as [string, string])} />
          <Select value={f.pipeline_id} onChange={(v) => set({ pipeline_id: v, stage_id: '' })} placeholder="Mọi pipeline" aria="Lọc theo pipeline (cơ hội đang mở)" options={(pipelines.data ?? []).map((p) => [p.id, p.name] as [string, string])} />
          {pipe && <Select value={f.stage_id} onChange={(v) => set({ stage_id: v })} placeholder="Mọi giai đoạn" aria="Lọc theo giai đoạn" options={pipe.stages.map((s) => [s.id, s.name] as [string, string])} />}
          <Select value={f.owner} onChange={(v) => set({ owner: v })} placeholder="Mọi người phụ trách" aria="Lọc theo người phụ trách khách" options={[['me', 'Khách của tôi'], ['none', 'Chưa có người phụ trách'], ...(users.data ?? []).map((u) => [u.id, u.name] as [string, string])]} />
          <MailboxBar mailbox={f.mailbox} folder={folder} onChange={(mailbox, fo) => (set({ mailbox }), onFolder(fo))} />
        </div>
      )}
      <div className="ib3-look-foot">
        <button type="button" className="btn secondary small" onClick={onReset}>
          Xóa lọc
        </button>
        <button type="button" className="btn small" onClick={onClose}>
          Xong
        </button>
      </div>
    </div>
  );
}

// --- one message --------------------------------------------------------------------------------------------------

function Bubble({ m, contact, onChanged }: { m: any; contact: any; onChanged: () => void }) {
  const t = useT('inbox');
  const src = sourceText(m.source);
  const bot = isBotMessage(m);
  return (
    <div className={`bubble ${m.direction}${m.status === 'draft' ? ' draft' : ''}${bot ? ' bot' : ''}${m.channel === 'call' ? ` call ${m.status}` : ''}`}>
      {bot && (
        <div className="bot-tag">
          <Icon name="bot" size={12} /> {m.status === 'draft' ? 'Nháp của AI' : 'Trợ lý AI'}
        </div>
      )}
      {m.subject && <strong className="ib3-subject">{m.subject}</strong>}
      {messageText(m.body)}
      <MessageMedia m={m} />
      {m.comment && <Slot name="inbox.message" message={m} onChanged={onChanged} />}
      <MailMessageExtras m={m} contact={contact} onChanged={onChanged} />
      {m.channel === 'call' && <CallInfo m={m} />}
      <div className="meta">
        <Icon name={channelIcon(m.channel)} size={12} /> {CHANNEL_WORD[m.channel] ?? m.channel} · {dt(m.created_at)}
        {m.direction === 'out' && <> · {msgStatus(m.status)}</>}
        <MailEngagement m={m} />
        {m.error ? ` – ${m.error}` : ''}
        {src && !bot ? ` · ${src}` : ''}
      </div>
      {m.status === 'draft' && !m.mail && DRAFT_CHANNELS.includes(m.channel) && <DraftBubbleActions m={m} onChanged={onChanged} />}
      {m.status === 'draft' && !m.mail && !DRAFT_CHANNELS.includes(m.channel) && (
        <div className="actions ib3-draft-acts">
          <button
            type="button"
            className="btn small"
            onClick={async () => {
              if (!confirmAsk(`Gửi bản nháp này tới ${contact.email || nameOf(contact)}?`)) return;
              const r = await act(() => api.post('/api/messages', { contact_id: contact.id, channel: 'email', subject: m.subject, body: m.body, ai_assisted: true }));
              if (r && r.status !== 'failed') {
                await api.del(`/api/messages/${m.id}`);
                toast(r.status === 'logged' ? t('Gespeichert (kein Versand-Anbieter eingerichtet)') : 'Đã gửi');
              } else if (r) toast(`Chưa gửi được: ${r.error}`);
              onChanged();
            }}
          >
            Gửi
          </button>
          <button type="button" className="btn small secondary" onClick={async () => confirmAsk('Bỏ bản nháp này?') && (await act(() => api.del(`/api/messages/${m.id}`))) && onChanged()}>
            Bỏ nháp
          </button>
        </div>
      )}
    </div>
  );
}

// --- the customer panel -------------------------------------------------------------------------------------------

function CustomerPanel({ contact, conversationId, refreshKey, onBack, onClose }: { contact: any; conversationId: string; refreshKey: number; onBack: () => void; onClose: () => void }) {
  const opps = useLoad(() => api.get<any[]>(`/api/opportunities?contact_id=${contact.id}&status=open`).catch(() => [] as any[]), [contact.id]);
  const pipelines = useLoad(() => api.get<any[]>('/api/pipelines').catch(() => [] as any[]), []);
  const appts = useLoad(() => api.get<any[]>(`/api/appointments?contact_id=${contact.id}&from=${new Date().toISOString()}&to=2100-01-01`).catch(() => [] as any[]), [contact.id]);
  const deal = openDeal(opps.data);
  const more = Math.max(0, (opps.data?.length ?? 0) - 1);
  const stage = deal ? (pipelines.data ?? []).find((p) => p.id === deal.pipeline_id)?.stages?.find((s: any) => s.id === deal.stage_id)?.name : '';
  const appt = nextAppointment(appts.data);
  const tags: string[] = Array.isArray(contact.tags) ? contact.tags : [];
  const n = nameOf(contact);
  return (
    <>
      <div className="ib3-side-top">
        <button type="button" className="ib3-icon ib3-side-back" onClick={onBack} aria-label="Về hội thoại">
          <ArrowLeft size={18} />
        </button>
        <button type="button" className="ib3-icon ib3-side-close" onClick={onClose} aria-label="Ẩn thông tin khách">
          <X size={16} />
        </button>
      </div>
      <div className="ib3-card">
        <span className="ib3-avatar big" aria-hidden>
          {initials(n)}
        </span>
        <h2>{n}</h2>
        {contact.phone && <a href={`tel:${contact.phone}`}>{contact.phone}</a>}
        {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
        {contact.dnd ? <span className="ib3-dnd">Không làm phiền</span> : null}
      </div>
      <dl className="ib3-facts">
        <div>
          <dt>Thẻ</dt>
          <dd>{tags.length ? <span className="ib3-tags">{tags.map((x) => <span key={x}>{x}</span>)}</span> : <span className="ib3-muted">—</span>}</dd>
        </div>
        <div>
          <dt>Cơ hội</dt>
          <dd>
            {deal ? (
              <A to="opportunities" className="ib3-fact-link">
                <strong>{deal.name}</strong>
                <span>{[stage, deal.value ? amount(deal.value, deal.currency) : ''].filter(Boolean).join(' · ')}</span>
                {more > 0 && <span className="ib3-muted">+{more} cơ hội khác</span>}
              </A>
            ) : (
              <span className="ib3-muted">Chưa có</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Lịch hẹn tới</dt>
          <dd>
            {appt ? (
              <A to="calendars" className="ib3-fact-link">
                <strong>{dayWordLong(appt.start_at)}</strong>
                <span>{appt.calendar_name || appt.title}</span>
              </A>
            ) : (
              <span className="ib3-muted">Chưa có</span>
            )}
          </dd>
        </div>
      </dl>
      <button type="button" className="btn secondary ib3-profile" onClick={() => navigate(`contacts/${contact.id}`)}>
        Mở hồ sơ
        <ChevronRight size={16} aria-hidden />
      </button>
      <AiPanel conversationId={conversationId} refreshKey={refreshKey} />
    </>
  );
}

function dayWordLong(iso: string) {
  const d = new Date(iso);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (d.toDateString() === now.toDateString()) return `Hôm nay, ${hm}`;
  if (d.toDateString() === tomorrow.toDateString()) return `Ngày mai, ${hm}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}, ${hm}`;
}
