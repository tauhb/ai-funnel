import { routeHidden, setGermanLaw } from './german-law';
import { setSingleBusiness, singleBusiness, systemEntry } from './single-business';
import { Suspense, use, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './theme/theme.css';
import { installIntlShim } from './i18n/regional';
import { api, currentLocation, name, setLocation } from './api';
import { BASE, ConfirmHost, Toasts, navigate, routePath, useFocusLayer, useRoute } from './ui';
// UI language (docs/translating.md): German texts are the message ids; the English catalogs are chunks of their own.
import { useLocale, useT, type TFn } from './i18n';
import { startSignedIn, startSignedOut } from './i18n/session';
// Shell and login are in the first download; every other page is its own chunk (lazy.tsx). The classic dashboard is
// lazy too: shell v2 (the default) opens "Hôm nay" instead, so most people never need it.
import { Deferred, Later, PageSuspense, lazyPages, preload, whenIdle } from './lazy';
import { appAllows } from '../../server/services/apps-model';
const { Dashboard } = lazyPages(() => import('./pages/Dashboard'), 'Dashboard');
const { Contacts, ContactDetail } = lazyPages(() => import('./pages/Contacts'), 'Contacts', 'ContactDetail');
const { Opportunities } = lazyPages(() => import('./pages/Opportunities'), 'Opportunities');
const { Sales } = lazyPages(() => import('./shell2/SalesRoute'), 'Sales');
const { Calendars } = lazyPages(() => import('./pages/Calendars'), 'Calendars');
const { Conversations } = lazyPages(() => import('./pages/Conversations'), 'Conversations');
const { Calls } = lazyPages(() => import('./pages/Calls'), 'Calls');
const { Forms } = lazyPages(() => import('./pages/Forms'), 'Forms');
const { FormEditor } = lazyPages(() => import('./pages/FormBuilder'), 'FormEditor');
const { Funnels, FunnelEditor } = lazyPages(() => import('./pages/Funnels'), 'Funnels', 'FunnelEditor');
const { Courses, CourseEditor } = lazyPages(() => import('./pages/Courses'), 'Courses', 'CourseEditor');
const { Community, CommunityGroup } = lazyPages(() => import('./pages/Community'), 'Community', 'CommunityGroup');
const { Workflows, WorkflowEditor } = lazyPages(() => import('./pages/Workflows'), 'Workflows', 'WorkflowEditor');
const { Campaigns, CampaignEditor } = lazyPages(() => import('./pages/Campaigns'), 'Campaigns', 'CampaignEditor');
const { Invoices, InvoiceEditor, Products } = lazyPages(() => import('./pages/Payments'), 'Invoices', 'InvoiceEditor', 'Products');
const { ContractEditor, Contracts } = lazyPages(() => import('./pages/Contracts'), 'ContractEditor', 'Contracts');
const { Social } = lazyPages(() => import('./pages/Social'), 'Social');
const { VideoStudio } = lazyPages(() => import('./shell2/VideoRoute'), 'VideoStudio');
const { KiStudio } = lazyPages(() => import('./pages/KiStudio'), 'KiStudio');
// AI Studio (docs/ai-studio.md): menu entry "AI Studio" (Beta) under Seiten.
const { AiStudio } = lazyPages(() => import('./pages/AiStudio'), 'AiStudio');
const { AiStudioHome } = lazyPages(() => import('./shell2/AiStudioHome'), 'AiStudioHome');
const { Project } = lazyPages(() => import('./shell2/ProjectRoute'), 'Project');
const { Reviews } = lazyPages(() => import('./pages/Reviews'), 'Reviews');
const { Tasks } = lazyPages(() => import('./pages/Tasks'), 'Tasks');
const { Pm } = lazyPages(() => import('./pages/Pm'), 'Pm');
const { PmTime } = lazyPages(() => import('./pages/PmTime'), 'PmTime');
const { PmProfit } = lazyPages(() => import('./pages/PmProfit'), 'PmProfit');
const { PmTopbar } = lazyPages(() => import('./pages/PmGlobal'), 'PmTopbar');
const { Settings } = lazyPages(() => import('./pages/Settings'), 'Settings');
const { Agency } = lazyPages(() => import('./pages/Agency'), 'Agency');
import { PlanLocked, SaasBanner, loadSaasAccount } from './pages/SaasBilling';
const { Attribution } = lazyPages(() => import('./pages/Attribution'), 'Attribution');
const { AdsManager } = lazyPages(() => import('./pages/AdsManager'), 'AdsManager');
const { Affiliates } = lazyPages(() => import('./pages/Affiliates'), 'Affiliates');
const { TicketDetail, Tickets } = lazyPages(() => import('./pages/Tickets'), 'TicketDetail', 'Tickets');
const { KnowledgeBase } = lazyPages(() => import('./pages/KnowledgeBase'), 'KnowledgeBase');
const { Surveys } = lazyPages(() => import('./pages/Surveys'), 'Surveys');
const { AppsHub } = lazyPages(() => import('./shell2/AppsRoute'), 'AppsHub');
const { Reports } = lazyPages(() => import('./pages/Reports'), 'Reports');
const { Accounting } = lazyPages(() => import('./shell2/AccountingRoute'), 'Accounting');
const { Inventory } = lazyPages(() => import('./shell2/InventoryRoute'), 'Inventory');
const { Hr } = lazyPages(() => import('./shell2/HrRoute'), 'Hr');
const { Calc } = lazyPages(() => import('./shell2/CalcRoute'), 'Calc');
const { Boards } = lazyPages(() => import('./pages/Boards'), 'Boards');
// The Arbeitsfläche (pages side by side for ultrawide screens and headsets) – its own chunk, docs/xr.md.
const { Workspace } = lazyPages(() => import('./xr/Workspace'), 'Workspace');
const { SpatialSuggest } = lazyPages(() => import('./xr/SpatialSuggest'), 'SpatialSuggest');
// Fokus-Modus (route `focus`): ask instead of navigating – the page is its own chunk, the entry and the shell switch are tiny (docs/living-boards.md#fokus-modus).
const { FocusPage, FocusFab } = lazyPages(() => import('./focus/FocusPage'), 'FocusPage', 'FocusFab');
import { FocusEnter } from './focus/FocusEnter';
// …mit Companion: edge button, Alt+J, wake word and check-ins on every page – a chunk of its own, mounted a moment after the page.
const { CompanionLayer } = lazyPages(() => import('./companion/CompanionLayer'), 'CompanionLayer');
import { resumeFocus, useFocusMode } from './focus/store';
const { Webinars } = lazyPages(() => import('./pages/Webinars'), 'Webinars');
const { PaymentPlans } = lazyPages(() => import('./pages/PaymentPlans'), 'PaymentPlans');
const { Dunning } = lazyPages(() => import('./pages/Dunning'), 'Dunning');
const { Sepa } = lazyPages(() => import('./pages/Sepa'), 'Sepa');
// Online-Shop and Gutscheine (docs/store.md) – chunks of their own.
const { Shop } = lazyPages(() => import('./shell2/ShopRoute'), 'Shop');
const { GiftCards } = lazyPages(() => import('./pages/GiftCards'), 'GiftCards');
const { Quizzes } = lazyPages(() => import('./pages/Quizzes'), 'Quizzes');
const { CommentDm } = lazyPages(() => import('./shell2/CommentDmRoute'), 'CommentDm');
// Rückgängig: toast, Strg+Z, Verlauf (UndoLayer, HistoryButton) and the Papierkorb page – one small chunk each.
const { UndoLayer, HistoryButton } = lazyPages(() => import('./undo/Undo'), 'UndoLayer', 'HistoryButton');
const { Trash } = lazyPages(() => import('./shell2/TrashRoute'), 'Trash');
const { UmzugAssistent } = lazyPages(() => import('./shell2/UmzugRoute'), 'UmzugAssistent');
import { DEFAULT_BRANDING, SessionCtx, applyBranding, can, takeLocParam, type Branding, type Session } from './session';
import { Menu, Search as SearchIcon } from 'lucide-react';
import { Icon, type IconName } from './icons';
import { CommandPalette } from './nav';
import { InstallHint, registerPwa } from './pwa';
// iPhone, iPad and foldables (docs/ios-web-app.md): bottom bar, number on the app icon, viewport/keyboard handling; the rest is a lazy chunk.
import './ios/ios.css';
import { useAppBadge } from './ios/badge';
import { MasterDetail } from './ios/MasterDetail';
import { modKey } from './ios/shortcuts';
import { TabBar } from './ios/TabBar';
import { initViewport } from './ios/viewport';
const { IosLayer } = lazyPages(() => import('./ios/IosLayer'), 'IosLayer');
import { MountFlag, RootBoundary, StartSpinner } from './boot';
import { adminHome } from './onboarding/home';
import { Sidebar } from './theme/Sidebar';
// AI Funnel shell v2 (the default; PGHL_SHELL=v1 brings the classic frame back): a chunk of its own.
import { shellVersion } from './shell2/flag';
const { Shell2 } = lazyPages(() => import('./shell2/Shell2'), 'Shell2');
const { Today } = lazyPages(() => import('./shell2/Today'), 'Today');
const { Apps: Apps2 } = lazyPages(() => import('./shell2/Apps'), 'Apps');
const { Customers } = lazyPages(() => import('./shell2/Customers'), 'Customers');
const { Deals } = lazyPages(() => import('./shell2/Deals'), 'Deals');
const { ProjectsBoard } = lazyPages(() => import('./shell2/ProjectsBoard'), 'ProjectsBoard');
const { MyTasks } = lazyPages(() => import('./shell2/MyTasks'), 'MyTasks');
const { ContactProfile } = lazyPages(() => import('./shell2/Profile'), 'ContactProfile');
const { Inbox } = lazyPages(() => import('./shell2/Inbox'), 'Inbox');
const { TicketsDesk } = lazyPages(() => import('./shell2/TicketsDesk'), 'TicketsDesk');
const { CallsHome } = lazyPages(() => import('./shell2/CallsHome'), 'CallsHome');
const { PaymentsPage } = lazyPages(() => import('./shell2/Selling'), 'PaymentsPage');
const { ProductsPage } = lazyPages(() => import('./shell2/ProductsBoard'), 'ProductsPage');
const { OrdersPage } = lazyPages(() => import('./shell2/OrdersBoard'), 'OrdersPage');
const { AgencyPlans, AgencyTemplates } = lazyPages(() => import('./shell2/AgencyMoney'), 'AgencyPlans', 'AgencyTemplates');
const { AgencyBusinesses, AgencyMore, AgencyTeam } = lazyPages(() => import('./shell2/AgencyPages'), 'AgencyBusinesses', 'AgencyMore', 'AgencyTeam');
const { Marketing } = lazyPages(() => import('./shell2/Marketing'), 'Marketing');
const { SystemSettings, GoToday } = lazyPages(() => import('./shell2/SystemSettings'), 'SystemSettings', 'GoToday');
const { AgencyHome } = lazyPages(() => import('./shell2/AgencyHome'), 'AgencyHome');
const { ReportsHome } = lazyPages(() => import('./shell2/ReportsHome'), 'ReportsHome');
const { AdsHome } = lazyPages(() => import('./shell2/AdsHome'), 'AdsHome');
const { ReportDetail } = lazyPages(() => import('./shell2/ReportDetail'), 'ReportDetail');
const { ReportsBuilder } = lazyPages(() => import('./shell2/ReportsBuilder'), 'ReportsBuilder');
const { DashboardBoard } = lazyPages(() => import('./shell2/DashboardBoard'), 'DashboardBoard');
const { Automation } = lazyPages(() => import('./shell2/Automation'), 'Automation');
const { CampaignComposer } = lazyPages(() => import('./shell2/CampaignComposer'), 'CampaignComposer');
const { SocialPlanner } = lazyPages(() => import('./shell2/SocialPlanner'), 'SocialPlanner');
const { QuoteList, InvoiceList } = lazyPages(() => import('./shell2/DocLists'), 'QuoteList', 'InvoiceList');
const { QuoteComposer } = lazyPages(() => import('./shell2/QuoteComposer'), 'QuoteComposer');
const { InvoiceComposer } = lazyPages(() => import('./shell2/InvoiceComposer'), 'InvoiceComposer');
const { ReviewsFeed } = lazyPages(() => import('./shell2/ReviewsFeed'), 'ReviewsFeed');
const { ContentStudio } = lazyPages(() => import('./shell2/ContentStudio'), 'ContentStudio');
const { CommunityHome } = lazyPages(() => import('./shell2/CommunityHome'), 'CommunityHome');
const { CommunityGroup2 } = lazyPages(() => import('./shell2/CommunityGroup2'), 'CommunityGroup2');
const { QuizzesHome } = lazyPages(() => import('./shell2/QuizzesHome'), 'QuizzesHome');
const { ContractList } = lazyPages(() => import('./shell2/ContractList'), 'ContractList');
const { HelpCenter } = lazyPages(() => import('./shell2/HelpCenter'), 'HelpCenter');
const { HelpArticle } = lazyPages(() => import('./shell2/HelpArticle'), 'HelpArticle');
const { SurveysHome } = lazyPages(() => import('./shell2/SurveysHome'), 'SurveysHome');
const { AffiliatesHome } = lazyPages(() => import('./shell2/AffiliatesHome'), 'AffiliatesHome');
const { AffiliatePayout } = lazyPages(() => import('./shell2/AffiliatePayout'), 'AffiliatePayout');
const { GiftCardsHome } = lazyPages(() => import('./shell2/GiftCardsHome'), 'GiftCardsHome');
const { ContractComposer } = lazyPages(() => import('./shell2/ContractComposer'), 'ContractComposer');
const { FunnelsHome } = lazyPages(() => import('./shell2/FunnelsHome'), 'FunnelsHome');
const { PayHome } = lazyPages(() => import('./shell2/PayHome'), 'PayHome');
import { DEPT_OF_ROUTE } from './theme/depts';
import { loadAppearance, loadPublicAppearance, useLook, useModules } from './theme/store';
// Einfach-Modus: the welcome wizard for new logins (goals → data → first success, web/src/onboarding), a banner once for
// existing ones; the area registry and menu use (web/src/areas).
const { GoalBanner } = lazyPages(() => import('./areas/GoalSetup'), 'GoalBanner');
const { FirstRun } = lazyPages(() => import('./onboarding/FirstRun'), 'FirstRun');
import { registerNav } from './areas/registry';
import { startNavSession, trackVisit } from './areas/adaptive';
const { BrowserPhone } = lazyPages(() => import('./pages/Phone'), 'BrowserPhone');
const { Academy } = lazyPages(() => import('./shell2/AcademyRoute'), 'Academy');
const { TourLayer } = lazyPages(() => import('./tour/engine'), 'TourLayer');
const { HelpButton, SandboxBanner } = lazyPages(() => import('./tour/help'), 'HelpButton', 'SandboxBanner');
const { Companies, CompanyDetail } = lazyPages(() => import('./shell2/CompaniesRoute'), 'Companies', 'CompanyDetail');
const { ObjectNav } = lazyPages(() => import('./pages/Objects'), 'ObjectNav');
const { ObjectsPage, Properties } = lazyPages(() => import('./shell2/ObjectsRoute'), 'ObjectsPage', 'Properties');
const { LeadScoring } = lazyPages(() => import('./shell2/ScoringRoute'), 'LeadScoring');
import { LoginPage, SecurityGate } from './pages/Login';
const { OAuthConsent } = lazyPages(() => import('./pages/OAuthConsent'), 'OAuthConsent');
const { AgentButton, AgentPanel } = lazyPages(() => import('./agent/Panel'), 'AgentButton', 'AgentPanel');
const { AgencyFrame } = lazyPages(() => import('./ngoc/AgencyFrame'), 'AgencyFrame');
const { NgocWelcome } = lazyPages(() => import('./ngoc/NgocWelcome'), 'NgocWelcome');
const { TopMore } = lazyPages(() => import('./ngoc/TopMore'), 'TopMore');
import { rename } from './ngoc/nav';
// Shell v3 only: its styles are not part of the first download (Shell waits for them, so nothing flashes unstyled).
let ngocCss: Promise<unknown> | undefined;
const NO_CSS = Object.assign(Promise.resolve(), { status: 'fulfilled', value: undefined });
import { enterFocus } from './focus/store';
const { AgentsPage } = lazyPages(() => import('./agent/AgentsPage'), 'AgentsPage');
const { AgentsHome } = lazyPages(() => import('./shell2/AgentsHome'), 'AgentsHome');
const { AgentNew, AgentEdit } = lazyPages(() => import('./shell2/AgentSetup'), 'AgentNew', 'AgentEdit');
const { TimeHome } = lazyPages(() => import('./shell2/TimeHome'), 'TimeHome');
const { ProfitHome } = lazyPages(() => import('./shell2/ProfitHome'), 'ProfitHome');
const { FeedbackButton, FeedbackPage } = lazyPages(() => import('./shell2/FeedbackRoute'), 'FeedbackButton', 'FeedbackPage');
const { WishesPage } = lazyPages(() => import('./shell2/FeedbackRoute'), 'WishesPage');
const { Wiki } = lazyPages(() => import('./pages/Wiki'), 'Wiki');
// Office (documents, spreadsheets, presentations, PDF): list, file view and the editor bridge – a chunk of its own (docs/office.md).
const { Office } = lazyPages(() => import('./shell2/OfficeRoute'), 'Office');
const { TeamChat } = lazyPages(() => import('./shell2/TeamChatRoute'), 'TeamChat');
// Live-Zusammenarbeit überall: who is on which page, "saved here", cursors – a chunk of its own (docs/collaboration.md).
const { PresenceBar, PresenceLayer } = lazyPages(() => import('./presence/Presence'), 'PresenceBar', 'PresenceLayer');
import { DemoBanner } from './demo';
import { Slot } from './slots';
// Werkstatt and Marktplatz: the pages and the build dialog are chunks of their own; the menu parts are small.
import { WerkstattNav } from './werkstatt/Nav';
import { BoardsNav } from './boards/Nav';
import { goHome } from './boards/home';
import { PluginNav } from './werkstatt/shared';

// AI Funnel (V4): dates and numbers in vi-VN while the app is Vietnamese
installIntlShim();
const { PluginPage } = lazyPages(() => import('./shell2/WorkshopRoute'), 'PluginPage');
const { BuildLayer } = lazyPages(() => import('./werkstatt/Build'), 'BuildLayer');
const { MarktplatzPage } = lazyPages(() => import('./shell2/MarketRoute'), 'MarktplatzPage');
const { WerkstattPage } = lazyPages(() => import('./shell2/WorkshopRoute'), 'WerkstattPage');

// The Canvas (editor + renderer, its own CSS) is a chunk of its own, loaded only when someone opens it.
const { CanvasPage } = lazyPages(() => import('./shell2/CanvasRoute'), 'CanvasPage');

/** [route, icon, label, permission] or a group heading. The German labels are the message ids of the menu (shell catalog). */
type NavItem = [string, IconName, string, string];
const NAV: (['group', string] | NavItem)[] = [
  ['dashboard', 'dashboard', 'Dashboard', 'dashboard'],
  ['boards', 'boards', 'Boards', 'dashboard'],
  ['workspace', 'workspace', 'Arbeitsfläche', 'dashboard'],
  ['reports', 'reports', 'Berichte', 'dashboard'],
  ['project', 'project', 'Projekt', 'dashboard'],
  ['conversations', 'conversations', 'Konversationen', 'conversations'],
  ['calls', 'phone', 'Anrufe', 'conversations'],
  ['calendars', 'calendars', 'Kalender', 'calendars'],
  ['contacts', 'contacts', 'Kontakte', 'contacts'],
  ['companies', 'company', 'Firmen', 'contacts'],
  ['objects', 'objects', 'Objekte', 'contacts'],
  ['opportunities', 'opportunities', 'Opportunities', 'opportunities'],
  ['sales', 'trophy', 'Vertrieb', 'opportunities'],
  ['tasks', 'tasks', 'Aufgaben', 'tasks'],
  ['pm', 'gantt', 'Projektplanung', 'tasks'],
  ['time', 'schedule', 'Zeiterfassung', 'tasks'],
  ['canvas', 'canvas', 'Canvas', 'canvas'],
  ['wiki', 'wiki', 'Wiki', 'wiki'],
  ['office', 'office', 'Office', 'office'],
  ['team-chat', 'teamchat', 'Team-Chat', 'teamchat'],
  ['group', 'Service'],
  ['tickets', 'ticket', 'Tickets', 'helpdesk'],
  ['help-center', 'kb', 'Wissensdatenbank', 'helpdesk'],
  ['surveys', 'survey', 'Umfragen', 'helpdesk'],
  ['group', 'Marketing'],
  ['campaigns', 'campaigns', 'Kampagnen', 'campaigns'],
  ['workflows', 'workflows', 'Automationen', 'workflows'],
  ['social', 'social', 'Social Planner', 'social'],
  ['video-studio', 'studio', 'Video-Studio', 'social'],
  ['ki-studio', 'sparkles', 'KI-Studio', 'social'],
  ['attribution', 'attribution', 'Attribution', 'dashboard'],
  ['ads', 'ads', 'Anzeigen', 'campaigns'],
  ['lead-scoring', 'gauge', 'Lead-Scoring', 'contacts'],
  ['webinars', 'webinar', 'Webinare', 'funnels'],
  ['comment-dm', 'instagram', 'Kommentar-zu-DM', 'social'],
  ['group', 'Seiten'],
  ['funnels', 'funnels', 'Funnels & Websites', 'funnels'],
  // Beta pill: areas/info.ts AREA_BADGE. Einfach-Modus: under "Mehr" until used (areas-model.ts promotes it).
  ['ai-studio', 'sparkles', 'AI Studio', 'funnels'],
  ['forms', 'forms', 'Formulare & Umfragen', 'forms'],
  ['courses', 'courses', 'Kurse', 'courses'],
  ['quizzes', 'award', 'Quiz & Zertifikate', 'courses'],
  ['community', 'community', 'Community', 'courses'],
  ['group', 'Umsatz'],
  ['invoices', 'invoices', 'Rechnungen & Angebote', 'payments'],
  ['contracts', 'contracts', 'Verträge', 'payments'],
  ['products', 'products', 'Produkte', 'payments'],
  ['shop', 'cart', 'Online-Shop', 'payments'],
  ['gift-cards', 'gift', 'Gutscheine', 'payments'],
  ['payment-plans', 'repeat', 'Ratenzahlung', 'payments'],
  ['dunning', 'push', 'Mahnwesen', 'payments'],
  ['sepa', 'bank', 'SEPA', 'payments'],
  ['affiliates', 'affiliates', 'Affiliates', 'payments'],
  ['calc', 'calculator', 'Gewinnrechner', 'payments'],
  ['profit', 'trendUp', 'Rentabilität', 'payments'],
  ['reviews', 'reviews', 'Bewertungen', 'reviews'],
  ['group', 'Back-Office'],
  ['accounting', 'ledger', 'Buchhaltung', 'accounting'],
  ['inventory', 'warehouse', 'Lager & Einkauf', 'inventory'],
  // 'hr' = Personal for HR staff (area granted explicitly) and "Mein Bereich" for every employee/manager (see can()).
  ['personal', 'hr', 'Personal', 'hr'],
  ['group', ''],
  ['agents', 'bot', 'KI-Agenten', '*'],
  // The labels are literals (the menu tests parse this list); tests/werkstatt.test.ts keeps them equal to NAMES.
  ['werkstatt', 'hammer', 'Werkstatt', '*'],
  ['marktplatz', 'store', 'Marktplatz', '*'],
  ['apps', 'apps', 'Apps', 'settings'],
  ['umzug', 'umzug', 'Umzug', 'settings'],
  ['academy', 'academy', 'Akademie', '*'],
  ['trash', 'trash', 'Papierkorb', '*'],
  ['settings', 'settings', 'Einstellungen', 'settings'],
];
const NAV_ITEMS = NAV.filter((n): n is NavItem => n[0] !== 'group');
registerNav(NAV);
/** Entries shown below a menu item (e.g. the custom objects under "Objekte"). */
const NAV_CHILDREN: Record<string, ComponentType<{ cur: string[] }>> = { objects: ObjectNav, marktplatz: PluginNav, werkstatt: WerkstattNav, boards: BoardsNav };

/** Route → its page, to load the chunk ahead of the click (hover, idle). Page() below renders them. */
const ROUTE_PAGES: Record<string, unknown[]> = {
  agency: [Agency], dashboard: [Dashboard], boards: [Boards], workspace: [Workspace], reports: [Reports], project: [Project], conversations: [Conversations], calls: [Calls], calendars: [Calendars],
  contacts: [Contacts, ContactDetail], companies: [Companies], objects: [ObjectsPage], opportunities: [Opportunities], sales: [Sales], tasks: [Tasks], pm: [Pm], time: [PmTime], profit: [PmProfit], tickets: [Tickets],
  'help-center': [KnowledgeBase], surveys: [Surveys], campaigns: [Campaigns], workflows: [Workflows], social: [Social], 'video-studio': [VideoStudio],
  'ki-studio': [KiStudio], 'ai-studio': [AiStudio], attribution: [Attribution], ads: [AdsManager], 'lead-scoring': [LeadScoring], funnels: [Funnels], forms: [Forms], courses: [Courses],
  community: [Community], invoices: [Invoices], contracts: [Contracts], products: [Products], affiliates: [Affiliates], calc: [Calc], webinars: [Webinars], reviews: [Reviews], 'payment-plans': [PaymentPlans], dunning: [Dunning], sepa: [Sepa], shop: [Shop], 'gift-cards': [GiftCards], quizzes: [Quizzes], 'comment-dm': [CommentDm],
  accounting: [Accounting], inventory: [Inventory], personal: [Hr], focus: [FocusPage],
  agents: [AgentsPage], trash: [Trash], canvas: [CanvasPage], werkstatt: [WerkstattPage], marktplatz: [MarktplatzPage], wiki: [Wiki], office: [Office], 'team-chat': [TeamChat], apps: [AppsHub], umzug: [UmzugAssistent], academy: [Academy], settings: [Settings], feedback: [FeedbackPage], wishes: [WishesPage], properties: [Properties],
};
const preloadRoute = (route: string) => preload(...(ROUTE_PAGES[route] ?? []));

/** The visible menu for this user: entries they may use, headings only above a visible entry. */
function navFor(session: Pick<Session, 'user' | 'saas' | 'hr'>) {
  const items = NAV.filter((n) => n[0] === 'group' || (can(session, n[3]!) && !routeHidden(n[0])));
  return items.filter((n, i) => n[0] !== 'group' || (items[i + 1] && items[i + 1][0] !== 'group'));
}

/** The menu in the UI language: labels and headings through the shell catalog. */
function translateNav<T extends (['group', string] | NavItem)[]>(t: TFn, entries: T): T {
  return entries.map((n) => (n[0] === 'group' ? ['group', n[1] ? t(n[1]) : ''] : [n[0], n[1], t(n[2] as string), n[3]])) as T;
}

/** Whether the login is HR staff, an employee or a manager in this sub-account – decides if "Personal" shows in the menu. */
const loadHrAccess = () => api.get('/api/me/hr').then((m) => ({ is_hr: !!m.is_hr, employee: !!m.employee, is_manager: !!m.is_manager })).catch(() => null);

function Search() {
  const t = useT('shell');
  const [q, setQ] = useState('');
  const [res, setRes] = useState<any>();
  // Hidden areas (Darstellung → Sichtbare Bereiche) do not show up in the search either.
  const { visible } = useModules();
  const contactsOn = visible('contacts');
  const dealsOn = visible('opportunities');
  useEffect(() => {
    if (q.length < 2) return setRes(undefined);
    const timer = setTimeout(() => api.get(`/api/search?q=${encodeURIComponent(q)}`).then(setRes).catch(() => {}), 200);
    return () => clearTimeout(timer);
  }, [q]);
  if (!contactsOn && !dealsOn) return <div className="search" />;
  const contacts: any[] = contactsOn ? (res?.contacts ?? []) : [];
  const deals: any[] = dealsOn ? (res?.opportunities ?? []) : [];
  return (
    <div className="search" data-tour="search">
      <input placeholder={contactsOn && dealsOn ? t('Suchen: Kontakte, Deals…') : contactsOn ? t('Suchen: Kontakte…') : t('Suchen: Deals…')} aria-label={t('Suchen')} value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setTimeout(() => setRes(undefined), 200)} />
      {res && contacts.length + deals.length > 0 && (
        <div className="results">
          {contacts.map((c: any) => (
            <a key={c.id} href={`${BASE}/contacts/${c.id}`} onClick={(e) => (e.preventDefault(), setQ(''), navigate(`contacts/${c.id}`))}>
              <Icon name="contact" /> {name(c)} <span className="muted small">{c.email}</span>
            </a>
          ))}
          {deals.map((o: any) => (
            <a key={o.id} href={`${BASE}/opportunities`} onClick={(e) => (e.preventDefault(), setQ(''), navigate(`opportunities?pipeline=${o.pipeline_id}`))}>
              <Icon name="deal" /> {o.name}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function Page({ route, session }: { route: string[]; session: Session }) {
  const t = useT('shell');
  const [p, id] = route;
  // The frame and ?view=full, read once: `own2` = the shell v2 screen (classic page under ?view=full).
  const shell = shellVersion(session.user as { ui_shell?: unknown });
  const view = new URLSearchParams(location.search).get('view');
  const own2 = shell === 'v2' && view !== 'full';
  const visible = navFor(session).filter((n) => n[0] !== 'group');
  // The agency lands on the overview of all projects (an admin with one company of their own on its dashboard); everyone else in their project.
  const page = p ?? (session.user.role === 'admin' ? adminHome(session.locations) : can(session, 'dashboard') ? 'dashboard' : visible[0]?.[0] ?? 'settings');
  const entry = NAV.find((n) => n[0] === page && n[0] !== 'group');
  if (routeHidden(page)) return <p>{t('Kein Zugriff auf diesen Bereich.')}</p>;
  if (entry && !can(session, entry[3]!)) return session.saas?.blocked?.includes(entry[3]!) ? <PlanLocked /> : <p>{t('Kein Zugriff auf diesen Bereich.')}</p>;
  switch (page) {
    case 'agency':
      // AI Funnel: not for members – they land where the app opens for them.
      if (session.user.role !== 'admin') return <GoToday to="" />;
      // AI Funnel: one business – what is left of the agency is Cài đặt → Hệ thống, everything else opens Hôm nay.
      if (singleBusiness()) return systemEntry(id) ? <SystemSettings tab={id} /> : <GoToday />;
      // Shell v2: the overview is its own page and the tabs are the left menu; the project cards under ?view=full.
      if (session.user.role === 'admin' && shell === 'v2') {
        const full = view === 'full';
        if (!full && (id ?? 'projects') === 'projects') return <AgencyHome />;
        if (!full && id === 'clients') return <AgencyBusinesses />;
        if (!full && id === 'saas') return <AgencyPlans />;
        if (!full && id === 'snapshots') return <AgencyTemplates />;
        if (id === 'team') return <AgencyTeam />;
        return full ? <Agency tab={id} v2 /> : <AgencyMore tab={id} />;
      }
      // Shell v3: the same pages inside the classic frame, with the groups as a menu of their own.
      if (session.user.role === 'admin' && shell === 'v3') {
        const full = view === 'full';
        const tab = id ?? 'projects';
        const own = full ? undefined : tab === 'projects' ? <AgencyHome /> : tab === 'clients' ? <AgencyBusinesses /> : tab === 'saas' ? <AgencyPlans /> : tab === 'snapshots' ? <AgencyTemplates /> : undefined;
        return (
          <AgencyFrame tab={tab} home={!id}>
            <PageSuspense key={tab}>{tab === 'team' ? <AgencyTeam /> : own ?? <Agency tab={tab} v2 />}</PageSuspense>
          </AgencyFrame>
        );
      }
      return <Agency tab={id} />;
    case 'dashboard':
      // Shell v2: "Hôm nay" instead of the classic dashboard (the full figures stay under Báo cáo).
      return shell === 'v2' ? <Today permitted={(r) => navFor(session).some((n) => n[0] === r)} /> : <Dashboard />;
    case 'reports':
      // Shell v2: the four standing reports; own dashboards and reports under reports/d, reports/library …
      if (shell !== 'v1' && view !== 'full') {
        // Báo cáo v2: home, a report (ready-made `s/<key>` or saved `r/<id>`) and the builder (`new`, `new/<id>`).
        if (!id) return <ReportsHome />;
        if ((id === 's' || id === 'r') && route[2]) return <ReportDetail key={route.join('/')} kind={id} id={route[2]} />;
        if (id === 'new') return <ReportsBuilder key={route.join('/')} reportId={route[2]} />;
        // Bảng tổng hợp v2: the list (`d`) and one dashboard (`d/<id>`).
        if (id === 'd') return <DashboardBoard key={route[2] ?? ''} id={route[2]} />;
      }
      return <Reports path={route.slice(1)} />;
    case 'project':
      return <Project />;
    case 'contacts':
      // Shell v2: the list by stage with the 360° panel; the full list (smart lists, columns, import) under ?view=full.
      if (!id && own2) return <Customers />;
      // Shell v2: the profile with the folding list beside it (shell2/Profile.tsx).
      if (id && shell === 'v2') return <ContactProfile id={id} />;
      // iPad / unfolded foldable: list and contact side by side (web/src/ios/MasterDetail.tsx).
      // Nothing open: the full table with every chosen column; side by side only while a contact is open (pages/smart-lists.css).
      return <MasterDetail open={!!id} className={id ? undefined : 'md-full-list'} list={<Contacts />} detail={id ? <ContactDetail id={id} /> : null} empty={t('Wähle links einen Kontakt.')} />;
    case 'companies':
      return id ? <CompanyDetail id={id} /> : <Companies />;
    case 'objects':
      return <ObjectsPage route={route.slice(1)} v2={own2} />;
    case 'properties':
      return <Properties object={id} v2={own2} />;
    case 'lead-scoring':
      return <LeadScoring user={session.user} />;
    case 'opportunities':
      // Shell v2: the board of open deals; the classic page (list, filters, won/lost) under ?view=full.
      if (own2) return <Deals />;
      return <Opportunities />;
    case 'sales':
      // Shell v2: the quotes of the sales menu; the classic page under sales/angebote.
      // Báo giá of shell v2: the list and the composer in three steps with a live document (sales/quotes/<id>).
      if (id === 'quotes' && shell === 'v2') return route[2] ? <QuoteComposer key={route[2]} id={route[2]} /> : <QuoteList />;
      return <Sales tab={id} />;
    case 'calls':
      // Shell v2: the call log in two columns with Thống kê and Tổng đài beside it (shell2/CallsHome.tsx); the classic page under ?view=full.
      if (own2) return <CallsHome tab={id} item={route[2]} />;
      return <Calls tab={id} item={route[2]} />;
    case 'calendars':
      return <Calendars />;
    case 'conversations':
      // Shell v2: the airy inbox in three columns (shell2/Inbox.tsx); the classic page under ?view=full.
      if (own2) return <Inbox key={id ?? ''} initial={id ?? new URLSearchParams(location.search).get('c') ?? undefined} />;
      return <Conversations initial={id ?? new URLSearchParams(location.search).get('c') ?? undefined} />;
    case 'forms':
      return id ? <FormEditor id={id} /> : <Forms />;
    case 'funnels':
      if (id) return <FunnelEditor id={id} />;
      // Shell v2: cards with a preview of the start page, visitors and conversion (shell2/FunnelsHome.tsx); classic under ?view=full.
      if (own2) return <FunnelsHome />;
      return <Funnels />;
    case 'workflows':
      if (id) return <WorkflowEditor id={id} />;
      // Shell v2: the workflows in plain words with a switch each; the classic page (recipes, folders, logs) under ?view=full.
      if (own2) return <Automation />;
      return <Workflows />;
    case 'courses':
      return id ? <CourseEditor id={id} /> : <Courses />;
    case 'community':
      // Shell v2: the groups as cards, and a group as channels + feed with the members behind a tab; classic under ?view=full.
      if (own2) return id && id !== 'reports' && id !== 'settings' ? <CommunityGroup2 key={id} id={id} /> : <CommunityHome tab={id} />;
      return id && id !== 'reports' && id !== 'settings' ? <CommunityGroup id={id} /> : <Community tab={id} />;
    case 'campaigns':
      if (id && !['segments', 'gallery', 'templates', 'deliverability', 'links'].includes(id)) {
        // Shell v2: the composer in three steps with a preview; the classic editor under ?view=full.
        if (own2) return <CampaignComposer key={id} id={id} />;
        return <CampaignEditor id={id} />;
      }
      return <Campaigns tab={id} />;
    case 'invoices':
      if (id === 'payments' && shell === 'v2') return <PaymentsPage />;
      // Shell v2: the list (status tabs, five columns) and the composer in three steps with a live document; classic under ?view=full.
      if (own2) return id ? <InvoiceComposer id={id} /> : <InvoiceList />;
      if (id) return <InvoiceEditor id={id} />;
      return <Invoices />;
    case 'social':
      // Shell v2: the content calendar with the composer and a live preview per channel; classic planner under ?view=full.
      if (own2) return <SocialPlanner tab={id} />;
      return <Social tab={id} />;
    case 'video-studio':
      return <VideoStudio path={route.slice(1)} user={session.user} />;
    case 'ki-studio':
      // Shell v2: "Tạo mới", the library of what was made and the item's side panel (shell2/ContentStudio.tsx); classic under ?view=full.
      if (own2) return <ContentStudio tab={id} />;
      return <KiStudio tab={id} />;
    case 'ai-studio':
      // Shell v2: the prompt box, project cards and the chat + preview builder (shell2/AiStudioHome.tsx); classic under ?view=full.
      if (own2) return <AiStudioHome id={id} />;
      return <AiStudio id={id} />;
    case 'contracts':
      // Shell v2: the list (status tabs, five columns) and the composer in three steps with the signing timeline; classic under ?view=full.
      if (own2) return id ? <ContractComposer key={id} id={id} /> : <ContractList />;
      return id ? <ContractEditor id={id} /> : <Contracts />;
    case 'products':
      if (own2) return <ProductsPage />;
      return <Products />;
    case 'reviews':
      // Shell v2: one review feed with replies in place (shell2/ReviewsFeed.tsx); the classic page under ?view=full.
      if (own2) return <ReviewsFeed />;
      return <Reviews />;
    case 'accounting':
      return <Accounting tab={id} />;
    case 'inventory':
      return <Inventory tab={id} />;
    case 'personal':
      return <Hr tab={id} />;
    case 'attribution':
      // Shell v2: "Marketing · Tổng quan" is the hub; the source analysis under ?view=full (and its own tabs).
      if (!id && own2) return <Marketing />;
      return <Attribution tab={id} />;
    case 'ads':
      // Shell v2: key numbers, spend per day and the campaigns with a side panel; audiences, rules, connections and the wizard stay classic.
      if (own2 && (!id || id === 'campaigns')) return <AdsHome />;
      return <AdsManager path={route.slice(1)} />;
    case 'affiliates':
      // Shell v2: numbers, the affiliates in five columns with a side panel, small tabs; paying out in three steps (affiliates/payout); classic under ?view=full.
      if (own2) return id === 'payout' ? <AffiliatePayout /> : <AffiliatesHome tab={id} />;
      return <Affiliates tab={id} />;
    case 'calc':
      return <Calc id={id} user={session.user} />;
    case 'boards':
      // Shell v2: Living Boards in the look of Bảng tổng hợp (head with name + ⋯, "Sửa bảng", calm prompt bar); classic under ?view=full.
      return <Boards id={id} v2={own2} />;
    case 'workspace':
      return <Workspace renderPage={(r) => <Page route={r} session={session} />} />;
    case 'focus':
      return <FocusPage />;
    case 'webinars':
      return <Webinars id={id} tab={route[2]} />;
    case 'payment-plans':
    case 'dunning':
      // Shell v2: Trả góp (purchases with the schedule as a timeline, "+ Gói trả góp" in steps) and Nhắc nợ (what is overdue, the reminder steps with switches); classic under ?view=full.
      if (own2) return <PayHome path={route} />;
      return page === 'dunning' ? <Dunning tab={id} /> : <PaymentPlans tab={id} />;
    case 'sepa':
      return <Sepa tab={id} />;
    case 'shop':
      // Shell v2: the orders; products, collections and settings of the store under shop/<tab> and ?view=full.
      if (!id && own2) return <OrdersPage />;
      return <Shop tab={id} />;
    case 'gift-cards':
      // Shell v2: figures, cards and a side panel (shell2/GiftCardsHome.tsx), gift-cards/new issues in three steps; classic page under ?view=full.
      if (own2) return <GiftCardsHome key={id ?? ''} id={id} />;
      return <GiftCards />;
    case 'quizzes':
      // Shell v2: list, builder, "Chờ chấm" one at a time and results (shell2/QuizzesHome.tsx); the classic page under ?view=full.
      if (own2) return <QuizzesHome path={route.slice(1)} />;
      return <Quizzes tab={id} />;
    case 'comment-dm':
      // Shell v2 picks its own screen (shell2/CommentDmRoute.tsx); the classic page under ?view=full.
      return <CommentDm id={id} user={session.user} />;
    case 'tickets':
      // Shell v2: Hỗ trợ khách in three columns (shell2/TicketsDesk.tsx) with Tổng quan and Khối lượng; the classic page under ?view=full.
      if (own2) return <TicketsDesk key="tickets" id={id && id !== 'uebersicht' && id !== 'auslastung' ? id : undefined} tab={id === 'uebersicht' || id === 'auslastung' ? id : undefined} />;
      return id && id !== 'uebersicht' && id !== 'auslastung' ? <TicketDetail id={id} /> : <Tickets tab={id} />;
    case 'help-center':
      // Shell v2: categories + articles (shell2/HelpCenter.tsx), an article on the editors' frame (HelpArticle.tsx); classic page under ?view=full.
      if (own2) return id ? <HelpArticle key={id} id={id} /> : <HelpCenter />;
      return <KnowledgeBase />;
    case 'surveys':
      // Shell v2: every survey in one list (forms of kind survey, NPS campaigns, CSAT) with a results page each (shell2/SurveysHome.tsx); classic under ?view=full.
      if (own2) return <SurveysHome path={route.slice(1)} />;
      return <Surveys tab={id} />;
    case 'tasks':
      if (own2) return <MyTasks />;
      return <Tasks />;
    case 'pm': {
      // Shell v2: the board, the list and "Việc của tôi"; calendar, Gantt, workload, settings and ?view=full stay the former page.
      const pmView = view ?? '';
      if (shell === 'v2' && !['full', 'calendar', 'gantt', 'workload', 'settings'].includes(pmView) && route[1] !== 'task') return route[1] === 'my' ? <MyTasks /> : <ProjectsBoard key={route[1] ?? ''} id={route[1]} />;
      return <Pm path={route.slice(1)} />;
    }
    case 'time':
      // Shell v2: timer, week grid, log and approvals; reports, billing, settings and ?view=full stay the former page.
      if (own2 && ['', 'week', 'log', 'pending'].includes(id ?? '')) return <TimeHome tab={id} />;
      return <PmTime tab={id} />;
    case 'profit':
      // Shell v2: key numbers, the projects table and a side panel; budgets, retainers, costs and ?view=full stay the former page.
      if (own2 && !id) return <ProfitHome />;
      return <PmProfit tab={id} />;
    case 'canvas':
      return <CanvasPage id={id} />;
    case 'wiki':
      // Shell v2: the same wiki laid out like a notebook (slim tree, calm reading column, actions behind ⋯); classic under ?view=full.
      return <Wiki id={id} v2={own2} />;
    case 'office':
      return <Office id={id} />;
    case 'team-chat':
      return <TeamChat id={id} />;
    case 'apps':
      // Shell v2: "Ứng dụng" are the switches; the integrations hub stays under apps/<tab>.
      if (!id && shell === 'v2') return <Apps2 permitted={(r: string) => navFor(session).some((n) => n[0] === r)} />;
      return <AppsHub tab={id} />;
    case 'umzug':
      return <UmzugAssistent />;
    case 'agents':
      // Shell v2: the agents as rows with a switch each, creating and editing in four steps (agents/new, agents/setup/<id>);
      // templates, approvals, usage, ChatGPT & Claude, bridge, models and prompt tests stay the classic tabs, as does ?view=full.
      if (own2 && (!id || id === 'agents' || id === 'new' || id === 'setup'))
        return id === 'new' ? <AgentNew /> : id === 'setup' && route[2] ? <AgentEdit key={route[2]} id={route[2]} /> : <AgentsHome />;
      return <AgentsPage tab={id} />;
    case 'settings':
      return <Settings tab={id} v2={shell !== 'v1'} />;
    case 'academy':
      return <Academy path={route.slice(1)} />;
    case 'trash':
      return <Trash />;
    case 'feedback':
      return <FeedbackPage />;
    case 'wishes':
      return <WishesPage />;
    case 'werkstatt':
      return <WerkstattPage />;
    case 'marktplatz':
      return <MarktplatzPage user={session.user} />;
    case 'plugin':
      return <PluginPage />;
    default:
      return <p>{t('Seite nicht gefunden.')}</p>;
  }
}

function Shell({ session, children }: { session: Session; children: ReactNode }) {
  const t = useT('shell');
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const look = useLook();
  const modules = useModules();
  // After an undo the page loads what it shows again (everything it held may be out of date).
  const [undone, setUndone] = useState(0);
  // …and after a pull-to-refresh in the installed app (web/src/ios/IosLayer.tsx).
  useEffect(() => {
    const on = () => setUndone((n) => n + 1);
    window.addEventListener('pghl:undone', on);
    window.addEventListener('pghl:refresh', on);
    return () => {
      window.removeEventListener('pghl:undone', on);
      window.removeEventListener('pghl:refresh', on);
    };
  }, []);
  useEffect(() => setOpen(false), [route.join('/')]);
  // The phone drawer is a layer like every dialog: the focus moves into it, Tab stays inside, Esc (hardware keyboard)
  // closes it and the focus goes back to the menu button.
  const side = useMemo(() => ({ get current() { return document.querySelector<HTMLElement>('aside.side'); } }), []);
  useFocusLayer(side, () => setOpen(false), { active: open, first: true });
  useAppBadge();
  const focus = useFocusMode(route);
  // A board that was made the start page opens right after signing in (only on the bare landing page).
  useEffect(() => void goHome(session, route), []); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = route[0] ?? (session.user.role === 'admin' ? adminHome(session.locations) : navFor(session).find((n) => n[0] !== 'group')?.[0] ?? 'dashboard');
  // Once the page is up and the browser is idle: the most used pages, so the first click needs no download.
  useEffect(() => whenIdle(() => ['dashboard', 'contacts', 'conversations', 'opportunities', 'calendars', 'tasks'].filter((r) => r !== cur && navFor(session).some((n) => n[0] === r)).forEach(preloadRoute), { delay: 6000 }), []);
  const ngoc = shellVersion(session.user as { ui_shell?: unknown }) === 'v3';
  use(ngoc ? (ngocCss ??= import('./ngoc/style')) : NO_CSS);
  const nav = ngoc ? rename(translateNav(t, navFor(session))) : translateNav(t, navFor(session));
  useEffect(() => void startNavSession(), []);
  useEffect(() => trackVisit(cur), [cur]);
  return (
    <div className={`shell${ngoc ? ' ngoc' : ''}${focus ? ' focus-mode' : ''}`}>
      {open && <div className="side-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      {focus && (
        <Later>
          <FocusFab open={open} onMenu={() => setOpen(true)} />
        </Later>
      )}
      <Sidebar session={session} cur={cur} route={route} open={open} entries={nav} childrenOf={NAV_CHILDREN} preload={preloadRoute} />
      <div className="main" data-dept={DEPT_OF_ROUTE[cur]}>
        <div className="topbar">
          <button className="btn secondary small menu-btn" data-tour="menu" onClick={() => setOpen(!open)} aria-label={t('Menü')} aria-expanded={open} aria-controls="side-nav">
            <Menu size={18} />
          </button>
          {!ngoc && (
            <>
              <Later>
                <FocusEnter place="top" />
              </Later>
              <Search />
            </>
          )}
          <button className="btn secondary small jump-btn" data-tour="jump" onClick={() => window.dispatchEvent(new Event('pghl:palette'))} title={t('Projekt, Seite oder Claude-Sitzung (Strg+K)')}>
            <SearchIcon size={14} /> {ngoc ? <span>{t('Suchen…')}</span> : t('Springen')} <kbd>{t(modKey(navigator.platform ?? '', navigator.userAgent))} K</kbd>
          </button>
          <Deferred>
            <PresenceBar nav={nav} />
            {can(session, 'contacts') && <PmTopbar />}
            {!ngoc && <HistoryButton />}
            <AgentButton />
            {ngoc ? (
              <TopMore focus={enterFocus} />
            ) : (
              <>
                <FeedbackButton />
                <HelpButton />
              </>
            )}
          </Deferred>
        </div>
        <div className="content" key={session.locationId}>
          <SaasBanner account={session.saas as any} onChange={session.reload} />
          <Deferred>
            <SandboxBanner />
            <Slot name="shell.banner" />
          </Deferred>
          <DemoBanner />
          {look.offerGoals && !look.offerProfiles && <GoalBanner />}
          <Deferred>
            <PresenceLayer />
          </Deferred>
          <PageSuspense key={`${route[0] ?? ''}:${undone}`}>{children}</PageSuspense>
        </div>
        <TabBar entries={nav} visible={modules.visible} cur={cur} onMore={() => setOpen(true)} />
        <Later>
          <UndoLayer key={`undo-${session.locationId}`} />
        </Later>
        <CommandPalette nav={translateNav(t, NAV_ITEMS.filter((n) => !routeHidden(n[0]) && (modules.visible(n[0]) || n[0] === cur)))} />
        {ngoc && <Later><NgocWelcome permitted={(r) => navFor(session).some((n) => n[0] === r)} /></Later>}
        {look.offerProfiles && !(ngoc && can(session, 'settings')) && <FirstRun />}
        <Deferred>
          <TourLayer />
          <IosLayer userId={session.user.id} />
          <SpatialSuggest />
          <BuildLayer />
          <AgentPanel key={`agent-${session.locationId}`} />
          <CompanionLayer key={`companion-${session.locationId}`} />
          {can(session, 'conversations') && <BrowserPhone key={session.locationId} />}
        </Deferred>
      </div>
    </div>
  );
}

/** The v2 frame around the same pages, with the classic frame's banners and layers that still apply. */
function ShellV2({ session, children }: { session: Session; children: ReactNode }) {
  const t = useT('shell');
  const route = useRoute();
  const modules = useModules();
  const [undone, setUndone] = useState(0);
  useEffect(() => {
    const on = () => setUndone((n) => n + 1);
    window.addEventListener('pghl:undone', on);
    window.addEventListener('pghl:refresh', on);
    return () => {
      window.removeEventListener('pghl:undone', on);
      window.removeEventListener('pghl:refresh', on);
    };
  }, []);
  useEffect(() => void goHome(session, route), []); // eslint-disable-line react-hooks/exhaustive-deps
  // The landing page decides the frame: an admin without a page in the address lands on the agency overview (Page() does the same).
  const cur = route[0] ?? (session.user.role === 'admin' ? adminHome(session.locations) : can(session, 'dashboard') ? 'dashboard' : navFor(session).find((n) => n[0] !== 'group')?.[0] ?? 'settings');
  const allowed = new Set(navFor(session).filter((n) => n[0] !== 'group').map((n) => n[0]));
  const apps = useLook().prefs.apps;
  const may = (r: string) => allowed.has(r) && modules.visible(r) && appAllows(r, apps);
  useEffect(() => trackVisit(cur), [cur]);
  return (
    <Suspense fallback={<StartSpinner />}>
      <Shell2
        session={session}
        cur={cur}
        may={may}
        permitted={(r) => allowed.has(r)}
        apps={apps}
        preload={preloadRoute}
        banners={<SaasBanner account={session.saas as any} onChange={session.reload} />}
        layers={
          <>
            <Later>
              <UndoLayer key={`undo-${session.locationId}`} />
            </Later>
            <CommandPalette nav={translateNav(t, NAV_ITEMS.filter((n) => !routeHidden(n[0]) && (modules.visible(n[0]) || n[0] === cur)))} />
            <Deferred>
              <TourLayer />
              <AgentPanel key={`agent-${session.locationId}`} />
              {can(session, 'conversations') && <BrowserPhone key={session.locationId} />}
            </Deferred>
          </>
        }
      >
        <PageSuspense key={`${route[0] ?? ''}:${undone}`}>{children}</PageSuspense>
      </Shell2>
    </Suspense>
  );
}

function App() {
  // A language switch re-renders the whole app at once (i18n/index.ts loads the texts first).
  useLocale();
  const t = useT('shell');
  const [state, setState] = useState<{ loading: boolean; needsSetup?: boolean; gate?: boolean; session?: Omit<Session, 'reload' | 'switchLocation' | 'branding'> }>({ loading: true });
  const [branding, setBranding] = useState<Branding>(DEFAULT_BRANDING);
  const route = useRoute();

  const loadBranding = async (signedIn = false) => {
    const b = await api.get<Branding>(signedIn ? '/api/branding/me' : '/api/branding').catch(() => DEFAULT_BRANDING);
    setBranding(b);
    applyBranding(b);
  };
  const load = async () => {
    try {
      const me = await api.get('/api/me');
      setGermanLaw(!!me.user?.german_law);
      setSingleBusiness(!!me.user?.single_business);
      let loc = takeLocParam(me.locations) ?? currentLocation();
      if (!me.locations.some((l: any) => l.id === loc)) loc = me.locations[0]?.id ?? '';
      setLocation(loc);
      void loadBranding(true);
      void loadAppearance();
      // Signed in: fetch the landing page's chunk while the next requests run.
      preloadRoute(routePath().split('/')[0] || (me.user.role === 'admin' ? adminHome(me.locations) : 'dashboard'));
      // Login policy: admins must set up a second factor before anything else (login-policy module).
      // The person's language (user.lang, else the browser's) – its shell texts load alongside.
      const [gate, saas, hr] = await Promise.all([api.get('/api/auth/gate').catch(() => null), loc ? loadSaasAccount() : null, loc ? loadHrAccess() : null, startSignedIn(me.user, ['shell', 'dashboard'])]);
      if (gate?.require_2fa) return setState({ loading: false, gate: true, session: { user: me.user, locations: me.locations, locationId: loc, saas: null } });
      setState({ loading: false, session: { user: me.user, locations: me.locations, locationId: loc, saas, hr } });
    } catch {
      void loadBranding();
      void loadPublicAppearance();
      // Signed out: this device's choice or the browser's language (Accept-Language) for the login page.
      const [st] = await Promise.all([api.get('/api/auth/status').catch(() => ({ needsSetup: false })), startSignedOut(['login'])]);
      setState({ loading: false, needsSetup: st.needsSetup });
    }
  };
  useEffect(() => {
    if (!location.pathname.startsWith(BASE)) history.replaceState(null, '', BASE);
    void load();
    const out = () => setState({ loading: false, needsSetup: false });
    window.addEventListener('pghl:logout', out);
    return () => window.removeEventListener('pghl:logout', out);
  }, []);

  if (state.loading) return <StartSpinner />;
  // The MCP OAuth consent screen (ChatGPT, Claude.ai, Codex …) lives outside the app shell.
  const consent = route[0] === 'oauth-consent';
  if (!state.session) return <LoginPage needsSetup={!!state.needsSetup} onDone={load} branding={branding} hint={consent ? t('Melde dich an, um eine KI-App mit deinem Konto zu verbinden.') : undefined} />;
  if (state.gate) return <SecurityGate branding={branding} onDone={load} onLogout={async () => (await api.post('/api/auth/logout').catch(() => null), (location.href = BASE))} />;
  const session: Session = {
    ...state.session,
    branding,
    reload: load,
    switchLocation: (id, page) => {
      setLocation(id);
      if (state.session!.user.role !== 'admin') void loadBranding(true);
      setState((s) => ({ ...s, session: { ...s.session!, locationId: id, saas: null, hr: null } }));
      void loadSaasAccount().then((saas) => setState((s) => (s.session?.locationId === id ? { ...s, session: { ...s.session, saas } } : s)));
      void loadHrAccess().then((hr) => setState((s) => (s.session?.locationId === id ? { ...s, session: { ...s.session, hr } } : s)));
      navigate(page ?? (can({ user: state.session!.user }, 'dashboard') ? 'dashboard' : '/app'));
    },
  };
  if (consent)
    return (
      <SessionCtx.Provider value={session}>
        <PageSuspense>
          <OAuthConsent />
        </PageSuspense>
      </SessionCtx.Provider>
    );
  return (
    <SessionCtx.Provider value={session}>
      {shellVersion(state.session.user as { ui_shell?: unknown }) === 'v2' ? (
        <ShellV2 session={session}>
          <Page route={route} session={session} />
        </ShellV2>
      ) : (
        <Shell session={session}>
          <Page route={route} session={session} />
        </Shell>
      )}
    </SessionCtx.Provider>
  );
}

initViewport();
registerPwa();
resumeFocus();
createRoot(document.getElementById('root')!).render(
  <RootBoundary>
    {/* Texts of a language that are still loading (e.g. the login page after signing out in English): the start spinner. */}
    <Suspense fallback={<StartSpinner />}>
      <App />
    </Suspense>
    <Toasts />
    <ConfirmHost />
    <InstallHint />
    <MountFlag />
  </RootBoundary>,
);
