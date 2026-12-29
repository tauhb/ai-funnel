import { dayMonth } from "../shell2/parts";
import { W2 } from "../shell2/words";
import { useV2 } from "../shell2/useV2";
import { Fragment, Suspense, useState, type ReactNode } from "react";
import { Icon } from "../icons";
import { BuilderTop } from "./BuilderTop";
import { lazyPages } from "../lazy";
import { api, dt } from "../api";
import { useSession } from "../session";
import { DomainBadge } from "./Agency";
import { BlogTab } from "./Blog";
import { AbTestTab, useRunningTests } from "./AbTests";
import {
  act,
  Check,
  confirmAsk,
  Empty,
  Field,
  Input,
  Link,
  Modal,
  navigate,
  PageHead,
  pressable,
  Select,
  Spinner,
  Tabs,
  Textarea,
  toast,
  useLoad,
} from "../ui";
import { QrButton } from "../QrCode";
import { useT } from "../i18n";
import { MoreFields, useSimple } from "../areas/fields";
import { SortableGrid } from "../sortable/Sortable";

// The page editor, the design, collections, redirects, statistics, accessibility check and the template gallery load as their own chunks
// (web/src/pages/site): none of it is part of the first download.
const { SiteEditor } = lazyPages(() => import("./site/Editor"), "SiteEditor");
const { DesignTab } = lazyPages(() => import("./site/Design"), "DesignTab");
const { CmsTab } = lazyPages(() => import("./site/Cms"), "CmsTab");
const { RedirectsTab } = lazyPages(
  () => import("./site/Redirects"),
  "RedirectsTab",
);
const { A11yTab } = lazyPages(() => import("./site/A11y"), "A11yTab");
const { AnalyticsTab } = lazyPages(
  () => import("./site/Analytics"),
  "AnalyticsTab",
);
const { TemplateGallery } = lazyPages(
  () => import("./site/Templates"),
  "TemplateGallery",
);
// Funnel & Website AI: "Mit KI erstellen" and the banner of an unpublished AI draft (docs/site-ai.md).
const { SiteAiCreate } = lazyPages(
  () => import("./site/AiCreate"),
  "SiteAiCreate",
);
const { SiteAiDraftBanner } = lazyPages(
  () => import("./site/AiPanel"),
  "SiteAiDraftBanner",
);
// SEO-Check, structured data, password protection, URL text and own fonts (docs/sites.md#seo-check).
const { SiteSeoTab, SiteFonts } = lazyPages(
  () => import("./SiteSeo"),
  "SiteSeoTab",
  "SiteFonts",
);

/** Legal pages (made by the legal-text generator or a template) sit in their own menu, not in the funnel's steps. */
const LEGAL_SLUGS = new Set([
  "impressum",
  "datenschutz",
  "widerruf",
  "agb",
  "thong-tin-phap-ly",
  "bao-mat",
  "doi-tra",
  "dieu-khoan",
]);

const Later = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<Spinner />}>{children}</Suspense>
);

/** `endpoints` lets other editors reuse the builder (A/B variants); `extra` replaces the live link. */
function PageBuilder(props: {
  page: any;
  funnel: any;
  onSaved: () => void;
  endpoints?: { save: string; preview: string };
  extra?: ReactNode;
  focusBlock?: string;
  toolbar?: HTMLElement | null;
  strip?: (open: () => void) => ReactNode;
  pageExtra?: ReactNode;
}) {
  return (
    <Later>
      <SiteEditor {...props} />
    </Later>
  );
}

export function FunnelEditor({ id }: { id: string }) {
  const t = useT("sites");
  const session = useSession();
  const funnel = useLoad(() => api.get(`/api/funnels/${id}`), [id]);
  const domainInfo = useLoad(() => api.get("/api/domain-info"), []);
  const [pageId, setPageId] = useState("");
  const [tab, setTab] = useState(() => {
    const q = new URLSearchParams(location.search).get("tab") ?? "";
    return [
      "blog",
      "design",
      "cms",
      "redirects",
      "stats",
      "a11y",
      "seo",
      "settings",
    ].includes(q)
      ? q
      : "pages";
  });
  const [focusBlock, setFocusBlock] = useState("");
  const [newPage, setNewPage] = useState("");
  const [pageTab, setPageTab] = useState("content");
  const [adding, setAdding] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const testing = useRunningTests(id);
  const simple = useSimple();
  if (!funnel.data) return <Spinner />;
  const f = funnel.data;
  const page = f.pages.find((p: any) => p.id === pageId) ?? f.pages[0];
  const s = f.settings ?? {};
  const saveSettings = (patch: any) =>
    act(() => api.patch(`/api/funnels/${id}`, patch), t("Gespeichert")).then(
      () => funnel.reload(),
    );

  const legal = (p: any) => LEGAL_SLUGS.has(p.slug);
  const steps = f.pages.filter((p: any) => !legal(p));
  const legalPages = f.pages.filter(legal);
  const rate = (a: number, b: number) =>
    a > 0 ? `${Math.round((b / a) * 100)}%` : "–";
  const settingsSub = ["seo", "a11y"].includes(tab) ? tab : "general";
  const topTabs: [string, string][] = [
    ["pages", t("Seiten")],
    ["design", t("Design")],
    ...(f.kind === "website"
      ? ([
          ["blog", t("Blog")],
          ["cms", t("Inhalte (CMS)")],
          ["redirects", t("Weiterleitungen")],
        ] as [string, string][])
      : []),
    ["stats", t("Statistik")],
    ["settings", t("Einstellungen")],
  ];
  const topTab = ["seo", "a11y"].includes(tab) ? "settings" : tab;

  const strip = (openSettings: () => void) => (
    <nav
      className="bld-steps"
      aria-label={t("Seiten des Funnels")}
      data-tour="funnel-pages"
    >
      <div className="bld-steps-list">
        {steps.map((p: any, i: number) => (
          <Fragment key={p.id}>
            {i > 0 && (
              <span
                className="bld-rate"
                title={t("{b} von {a} Besuchern kamen weiter", {
                  a: steps[i - 1].views ?? 0,
                  b: p.views ?? 0,
                })}
              >
                {rate(steps[i - 1].views ?? 0, p.views ?? 0)}
              </span>
            )}
            <button
              className={`bld-step${p.id === page?.id ? " on" : ""}`}
              aria-current={p.id === page?.id ? "page" : undefined}
              onClick={() => (setPageId(p.id), setPageTab("content"))}
            >
              {p.name}{" "}
              <small>
                {i === 0
                  ? t.plural(p.views ?? 0, { other: "{n} Aufrufe" })
                  : (p.views ?? 0).toLocaleString("vi-VN")}
              </small>
              {testing.has(p.id) && (
                <span className="ab-dot" title={t("A/B-Test läuft")}>
                  {t("A/B")}
                </span>
              )}
            </button>
          </Fragment>
        ))}
        <button
          className="icon-btn"
          onClick={() => setAdding(true)}
          aria-label={t("Neue Seite")}
          title={t("Neue Seite")}
        >
          <Icon name="plus" />
        </button>
      </div>
      {legalPages.length > 0 && (
        <select
          className={`bld-legal${legal(page ?? {}) ? " on" : ""}`}
          aria-label={t("Rechtliche Seiten")}
          value={legal(page ?? {}) ? page.id : ""}
          onChange={(e) =>
            e.target.value && (setPageId(e.target.value), setPageTab("content"))
          }
        >
          <option value="">
            {t("Rechtliches ({n})", { n: legalPages.length })}
          </option>
          {legalPages.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <button
        className="btn small secondary"
        onClick={openSettings}
        data-tour="page-settings page-seo"
      >
        {t("Seiteneinstellungen")}
      </button>
    </nav>
  );

  const pageExtra = page && (
    <div className="bld-pageinfo">
      <Field label={t("Pfad der Seite")}>
        <Input
          value={page.slug}
          onChange={(v) =>
            funnel.setData({
              ...f,
              pages: f.pages.map((p: any) =>
                p.id === page.id ? { ...p, slug: v } : p,
              ),
            })
          }
          onBlur={() =>
            act(() =>
              api.patch(`/api/funnel-pages/${page.id}`, { slug: page.slug }),
            ).then(() => funnel.reload())
          }
        />
      </Field>
      <div className="row" style={{ alignItems: "center", marginBottom: 12 }}>
        <a className="small" href={page.url} target="_blank" rel="noreferrer">
          {page.url}
        </a>
        <QrButton
          url={page.url}
          title={t("Seite {name}", {
            name: page.name ?? page.title ?? "",
          }).trim()}
        />
        <span className="grow" />
        <button
          className="btn small secondary"
          onClick={() => setPageTab("ab")}
          data-tour="page-ab"
        >
          {testing.has(page.id) ? `${t("A/B-Test")} ●` : t("A/B-Test")}
        </button>
        {f.pages.length > 1 && (
          <button
            className="btn small ghost"
            onClick={async () =>
              confirmAsk(t("Seite „{name}“ löschen?", { name: page.name })) &&
              (await act(() => api.del(`/api/funnel-pages/${page.id}`))) &&
              (setPageId(""), funnel.reload())
            }
          >
            {t("Seite löschen")}
          </button>
        )}
      </div>
    </div>
  );

  const builder = page && pageTab !== "ab";
  return (
    <div className="bld">
      <BuilderTop
        back={
          <Link
            to="funnels"
            className="icon-btn"
            label={t("Zurück zur Übersicht")}
          >
            <Icon name="back" />
          </Link>
        }
        title={f.name}
        sub={
          <a className="small" href={f.url} target="_blank" rel="noreferrer">
            {f.url.replace(/^https?:\/\//, "")}
          </a>
        }
        tabs={topTabs}
        tab={topTab}
        onTab={setTab}
        tabsLabel={t("Bereiche")}
        toolsRef={setSlot}
      />
      <Later>
        <SiteAiDraftBanner funnelId={id} />
      </Later>
      {tab === "pages" && builder ? (
        <div className="bld-work">
          <PageBuilder
            page={page}
            funnel={f}
            onSaved={funnel.reload}
            focusBlock={focusBlock}
            toolbar={slot}
            strip={strip}
            pageExtra={pageExtra}
          />
        </div>
      ) : (
        <div className="bld-sheet">
          <div className="bld-sheet-in">
            {tab === "pages" && !page && <Empty>{t("Keine Seiten.")}</Empty>}
            {tab === "pages" && page && pageTab === "ab" && (
              <>
                <button
                  className="btn secondary"
                  style={{ marginBottom: 12 }}
                  onClick={() => setPageTab("content")}
                >
                  {t("← Zurück zur Seite {name}", { name: page.name })}
                </button>
                <AbTestTab
                  page={page}
                  funnel={f}
                  onPageChanged={funnel.reload}
                  renderEditor={(variant, back) => (
                    <div className="bld-variant">
                      <PageBuilder
                        page={variant}
                        funnel={f}
                        onSaved={() => {}}
                        endpoints={{
                          save: `/api/ab-variants/${variant.id}`,
                          preview: `/api/ab-variants/${variant.id}/preview`,
                        }}
                        extra={
                          <button className="btn secondary" onClick={back}>
                            {t("← Zurück zum Test")}
                          </button>
                        }
                      />
                    </div>
                  )}
                />
              </>
            )}
            {tab === "blog" && <BlogTab funnel={f} />}
            {tab === "design" && (
              <Later>
                <DesignTab funnel={f} onSaved={funnel.reload} />
                <SiteFonts funnelId={f.id} />
              </Later>
            )}
            {tab === "cms" && (
              <Later>
                <CmsTab funnel={f} onChanged={funnel.reload} />
              </Later>
            )}
            {tab === "redirects" && (
              <Later>
                <RedirectsTab funnel={f} />
              </Later>
            )}
            {tab === "stats" && (
              <Later>
                <AnalyticsTab funnel={f} />
              </Later>
            )}
            {topTab === "settings" && (
              <Tabs
                tabs={[
                  ["settings", t("Allgemein & Domain")],
                  ["seo", t("SEO & Zugang")],
                  ["a11y", t("Barrierefreiheit")],
                ]}
                value={settingsSub === "general" ? "settings" : settingsSub}
                onChange={setTab}
              />
            )}
            {tab === "seo" && (
              <Later>
                <SiteSeoTab funnel={f} />
              </Later>
            )}
            {tab === "a11y" && (
              <Later>
                <A11yTab
                  funnel={f}
                  onChanged={funnel.reload}
                  onOpenPage={(pid, blockId) => {
                    setPageId(pid);
                    setFocusBlock(blockId ?? "");
                    setPageTab("content");
                    setTab("pages");
                  }}
                />
              </Later>
            )}
            {tab === "settings" && (
              <div className="card" style={{ maxWidth: 760 }}>
                <Field label="Name">
                  <Input
                    value={f.name}
                    onChange={(v) => funnel.setData({ ...f, name: v })}
                    onBlur={() => saveSettings({ name: f.name })}
                  />
                </Field>
                <Field
                  label={t("Pfad")}
                  hint={`${location.origin}/p/${f.slug}`}
                >
                  <Input
                    value={f.slug}
                    onChange={(v) => funnel.setData({ ...f, slug: v })}
                    onBlur={() => saveSettings({ slug: f.slug })}
                  />
                </Field>
                <Field
                  tour="funnel-domain"
                  label={t("Eigene Domain")}
                  hint={
                    <>
                      {t("Beim Domain-Anbieter einen A-Record für")}{" "}
                      <code>@</code> {t("und")} <code>www</code> {t("auf")}{" "}
                      <code>
                        {domainInfo.data?.server_ip || t("die Server-IP")}
                      </code>
                      {/* the English catalog has the verb before the address */}
                      {t(" setzen.")}{" "}
                      {domainInfo.data?.agent
                        ? t(
                            "HTTPS richtet sich danach in wenigen Minuten von selbst ein.",
                          )
                        : t(
                            "Danach die Domain im Proxy eintragen (README „Eigene Domains“).",
                          )}
                    </>
                  }
                >
                  <Input
                    value={f.domain}
                    onChange={(v) => funnel.setData({ ...f, domain: v })}
                    onBlur={() => saveSettings({ domain: f.domain ?? "" })}
                    placeholder={t("meine-seite.de")}
                  />
                </Field>
                {f.domain && (
                  <p style={{ marginTop: -6 }}>
                    <DomainBadge status={f.domain_status} />{" "}
                    <span className="muted small">
                      {f.domain_status?.message}
                    </span>{" "}
                    <a
                      href="#"
                      onClick={(e) => (e.preventDefault(), funnel.reload())}
                    >
                      {t("aktualisieren")}
                    </a>
                  </p>
                )}
                <Field label={t("Markenfarbe")}>
                  <input
                    type="color"
                    value={s.color || "#2563eb"}
                    onChange={(e) =>
                      funnel.setData({
                        ...f,
                        settings: { ...s, color: e.target.value },
                      })
                    }
                    onBlur={() =>
                      saveSettings({ settings: { color: s.color } })
                    }
                  />
                </Field>
                <Field label={t("Beschreibung für Google & Social Media")}>
                  <Textarea
                    value={s.description}
                    onChange={(v) =>
                      funnel.setData({
                        ...f,
                        settings: { ...s, description: v },
                      })
                    }
                    rows={2}
                  />
                </Field>
                {/* Einfach-Modus: font, sharing details, favicon, footer, chat and tracking code behind one toggle */}
                <MoreFields
                  id="funnel-settings"
                  values={[
                    s.font,
                    s.site_name,
                    s.og_image,
                    s.noindex,
                    s.favicon,
                    s.head_code,
                    s.footer_text,
                    s.chat_widget,
                  ]}
                >
                  <div className="grid2">
                    <Field label={t("Schrift (CSS)")}>
                      <Input
                        value={s.font}
                        onChange={(v) =>
                          funnel.setData({ ...f, settings: { ...s, font: v } })
                        }
                        placeholder={t("Georgia")}
                      />
                    </Field>
                    <Field label={t("Favicon-URL")}>
                      <Input
                        value={s.favicon}
                        onChange={(v) =>
                          funnel.setData({
                            ...f,
                            settings: { ...s, favicon: v },
                          })
                        }
                      />
                    </Field>
                  </div>
                  <div className="grid2">
                    <Field label={t("Name der Seite (og:site_name)")}>
                      <Input
                        value={s.site_name}
                        onChange={(v) =>
                          funnel.setData({
                            ...f,
                            settings: { ...s, site_name: v },
                          })
                        }
                      />
                    </Field>
                    <Field label={t("Standard-Vorschaubild")}>
                      <Input
                        value={s.og_image}
                        onChange={(v) =>
                          funnel.setData({
                            ...f,
                            settings: { ...s, og_image: v },
                          })
                        }
                        placeholder="https://…"
                      />
                    </Field>
                  </div>
                  <Check
                    checked={!!s.noindex}
                    onChange={(v) =>
                      funnel.setData({ ...f, settings: { ...s, noindex: v } })
                    }
                    label={t(
                      "Ganze Website vor Google verbergen (z. B. während des Aufbaus)",
                    )}
                  />
                  <p className="muted small">
                    {t("Automatisch dabei:")}{" "}
                    <a
                      href={`${f.url}/sitemap.xml`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      sitemap.xml
                    </a>{" "}
                    {t("und")}{" "}
                    <a
                      href={`${f.url}/robots.txt`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      robots.txt
                    </a>{" "}
                    {t("– bei Google Search Console die Sitemap einreichen.")}
                  </p>
                  <Field
                    label={t(
                      "Fußzeile (z. B. [Impressum](/p/slug/impressum) · [Datenschutz](…))",
                    )}
                  >
                    <Input
                      value={s.footer_text}
                      onChange={(v) =>
                        funnel.setData({
                          ...f,
                          settings: { ...s, footer_text: v },
                        })
                      }
                    />
                  </Field>
                  <Check
                    checked={!!s.chat_widget}
                    onChange={(v) =>
                      funnel.setData({
                        ...f,
                        settings: { ...s, chat_widget: v },
                      })
                    }
                    label={t(
                      "Live-Chat anzeigen (einschalten unter Einstellungen → Live-Chat)",
                    )}
                  />
                  {/* raw code: Profi only – unless it already holds something */}
                  {(!simple || s.head_code) && (
                    <Field
                      label={t(
                        "Code im <head> (Tracking, Meta-Pixel, Plausible…)",
                      )}
                    >
                      <Textarea
                        className="mono"
                        value={s.head_code}
                        onChange={(v) =>
                          funnel.setData({
                            ...f,
                            settings: { ...s, head_code: v },
                          })
                        }
                        rows={5}
                      />
                    </Field>
                  )}
                </MoreFields>
                <div className="actions">
                  <button
                    className="btn"
                    onClick={() => saveSettings({ settings: f.settings })}
                  >
                    {t("Speichern")}
                  </button>
                  {session.locations.length > 1 && (
                    <div style={{ width: 220 }}>
                      <Select
                        value=""
                        placeholder={t("In anderen Kunden kopieren…")}
                        options={session.locations
                          .filter((l) => l.id !== session.locationId)
                          .map((l) => [l.id, l.name])}
                        onChange={async (target) => {
                          if (!target) return;
                          const r = await act(() =>
                            api.post(`/api/funnels/${id}/copy`, {
                              location_id: target,
                            }),
                          );
                          const to = String(
                            session.locations.find((l) => l.id === target)
                              ?.name,
                          );
                          if (r)
                            toast(
                              r.blog_posts
                                ? t(
                                    "Kopiert nach {name} (mit {forms} Formularen, {calendars} Kalendern, {posts} Blog-Beiträgen)",
                                    {
                                      name: to,
                                      forms: r.forms.length,
                                      calendars: r.calendars.length,
                                      posts: r.blog_posts,
                                    },
                                  )
                                : t(
                                    "Kopiert nach {name} (mit {forms} Formularen, {calendars} Kalendern)",
                                    {
                                      name: to,
                                      forms: r.forms.length,
                                      calendars: r.calendars.length,
                                    },
                                  ),
                            );
                        }}
                      />
                    </div>
                  )}
                  <button
                    className="btn danger"
                    onClick={async () =>
                      confirmAsk(t("Funnel mit allen Seiten löschen?")) &&
                      (await act(() => api.del(`/api/funnels/${id}`))) &&
                      navigate("funnels")
                    }
                  >
                    {t("Löschen")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {adding && (
        <Modal
          title={t("Neue Seite")}
          onClose={() => setAdding(false)}
          footer={
            <button
              className="btn"
              disabled={!newPage.trim()}
              onClick={async () => {
                const p = await act(() =>
                  api.post(`/api/funnels/${id}/pages`, {
                    name: newPage.trim(),
                  }),
                );
                if (p) {
                  setNewPage("");
                  setAdding(false);
                  await funnel.reload();
                  setPageId(p.id);
                  setPageTab("content");
                }
              }}
            >
              {t("+ Seite")}
            </button>
          }
        >
          <Field label="Name">
            <Input
              value={newPage}
              onChange={setNewPage}
              placeholder={t("Neue Seite…")}
              autoFocus
            />
          </Field>
        </Modal>
      )}
    </div>
  );
}

export function Funnels() {
  const t = useT("sites");
  const v2 = useV2();
  const list = useLoad(() => api.get<any[]>("/api/funnels"), []);
  const [modal, setModal] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [aiCreate, setAiCreate] = useState(false);
  const [f, setF] = useState({
    name: "",
    kind: "funnel",
    template: "leadmagnet",
  });
  return (
    <>
      <PageHead
        title={t("Funnels & Websites")}
        sub={t(
          "Landingpages, Funnels und ganze Webseiten mit Formularen und Kalendern",
        )}
      >
        <button
          className="btn secondary"
          data-tour="funnels-templates"
          onClick={() => setGallery(true)}
        >
          {t("Vorlagen ansehen")}
        </button>
        <button
          className="btn ai"
          data-tour="funnels-ai"
          onClick={() => setAiCreate(true)}
        >
          <Icon name="ai" size={15} /> {t("Mit KI erstellen")}
        </button>
        <button
          className="btn"
          data-tour="funnels-new"
          onClick={() => setModal(true)}
        >
          {t("+ Neu")}
        </button>
      </PageHead>
      {gallery && (
        <Later>
          <TemplateGallery
            onClose={() => setGallery(false)}
            onApplied={(r) => (setGallery(false), navigate(`funnels/${r.id}`))}
          />
        </Later>
      )}
      {aiCreate && (
        <Later>
          <SiteAiCreate
            onClose={() => setAiCreate(false)}
            onCreated={(r) => (
              setAiCreate(false),
              navigate(`funnels/${r.funnel_id}`)
            )}
          />
        </Later>
      )}
      {list.loading && !list.data ? (
        <Spinner />
      ) : list.data?.length && v2 ? (
        <table className="t2-table fn2" data-tour="funnels-list">
          <thead>
            <tr>
              <th>{W2.name}</th>
              <th className="t2-hm">{W2.kind}</th>
              <th className="t2-hm num">{W2.pages}</th>
              <th className="num">{W2.views}</th>
              <th className="t2-hm">{W2.changed}</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((x) => (
              <tr key={x.id}>
                <td>
                  <Link to={`funnels/${x.id}`}>{x.name}</Link>
                  {x.domain && (
                    <small className="fn2-dom">
                      {x.domain} <DomainBadge status={x.domain_status} />
                    </small>
                  )}
                </td>
                <td className="t2-hm">
                  {x.kind === "website" ? "Website" : W2.funnel}
                </td>
                <td className="t2-hm num">{x.pages}</td>
                <td className="num">
                  {Number(x.views).toLocaleString("vi-VN")}
                </td>
                <td className="t2-hm">{dayMonth(x.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : list.data?.length ? (
        <SortableGrid
          id="funnels-list"
          className="stats"
          data-tour="funnels-list"
        >
          {list.data.map((x) => (
            <div
              key={x.id}
              className="card"
              style={{ cursor: "pointer" }}
              {...pressable(() => navigate(`funnels/${x.id}`))}
            >
              <div className="muted small">
                {x.kind === "website" ? (
                  <>
                    <Icon name="website" /> {t("Website")}
                  </>
                ) : (
                  <>
                    <Icon name="funnels" /> {t("Funnel")}
                  </>
                )}
              </div>
              <h2 style={{ margin: "4px 0" }}>{x.name}</h2>
              <div className="muted small">
                {[
                  t.plural(x.pages, { other: "{n} Seiten" }),
                  t.plural(x.views, { other: "{n} Aufrufe" }),
                  dt(x.updated_at),
                ].join(" · ")}
              </div>
              {x.domain && (
                <div className="small">
                  <Icon name="link" /> {x.domain}{" "}
                  <DomainBadge status={x.domain_status} />
                </div>
              )}
            </div>
          ))}
        </SortableGrid>
      ) : (
        <Empty
          learn
          action={
            <>
              <button className="btn" onClick={() => setGallery(true)}>
                {t("Aus Vorlage starten")}
              </button>{" "}
              <button className="btn secondary" onClick={() => setModal(true)}>
                {t("Leer anfangen")}
              </button>
            </>
          }
        >
          {t("Noch keine Seiten.")}
        </Empty>
      )}
      {modal && (
        <Modal
          title={t("Neuer Funnel / Website")}
          onClose={() => setModal(false)}
          footer={
            <button
              className="btn"
              onClick={async () => {
                const r = await act(() =>
                  api.post("/api/funnels", {
                    ...f,
                    name: f.name || t("Neuer Funnel"),
                  }),
                );
                if (r) {
                  toast(t("Angelegt"));
                  navigate(`funnels/${r.id}`);
                }
              }}
            >
              {t("Anlegen")}
            </button>
          }
        >
          <Field label="Name" tour="funnel-name">
            <Input
              value={f.name}
              onChange={(v) => setF({ ...f, name: v })}
              autoFocus
            />
          </Field>
          <Field label={t("Art")} tour="funnel-kind">
            <Select
              value={f.kind}
              onChange={(v) =>
                setF({
                  ...f,
                  kind: v,
                  template: v === "website" ? "website" : "leadmagnet",
                })
              }
              options={[
                ["funnel", t("Funnel")],
                ["website", t("Website")],
              ]}
            />
          </Field>
          <Field label={t("Vorlage")} tour="funnel-template">
            <Select
              value={f.template}
              onChange={(v) => setF({ ...f, template: v })}
              options={[
                ["leadmagnet", t("Lead-Magnet (Opt-in + Danke)")],
                ["booking", t("Terminbuchung")],
                ["website", t("Website (Start, Impressum, Datenschutz)")],
                ["blank", t("Leer")],
              ]}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}
