# AI data transfer consent, AI disclosure and the open-source licence

Compliance building blocks for selling AI Funnel in Vietnam. **Not legal advice:** every legal text lives in one
versioned constant (`server/services/ai-transfer.ts`) so a lawyer can replace it without touching code.

## Consent to send data to AI providers abroad

Each sub-account has one setting: *Cho phép gửi dữ liệu tới nhà cung cấp AI ở nước ngoài* (send data to AI providers abroad).

| Situation | Default |
| --- | --- |
| Cloud mode (`PGHL_CLOUD_MODE=1`) | off |
| Vietnamese instance (server language `vi`, or `PGHL_VN_COMPLIANCE=1`) | off |
| Self-hosted, German/upstream | on (unchanged behaviour) |
| `PGHL_AI_CONSENT_DEFAULT=on` / `off` | overrides the rules above |

**Who may grant or withdraw.** Only a person of that business: a signed-in member of the sub-account with the area *settings* (in
cloud mode also a member of the tenant that owns it; the owner always is). The operator's and agency admins' logins (role `admin`,
also during support access), API keys, the agent and MCP never can – the server answers 403 `ai_consent_not_allowed`.
`PGHL_AI_CONSENT_ADMIN_GRANT=1` lifts the admin rule for a self-hosted install (not cloud mode) whose admin is the business itself.

**Not at cloud signup.** The signup form has exactly one checkbox (see *Data-processing terms at cloud signup*); the AI consent is not
asked there, so it is never bundled with the terms and the form stays short. Every new account starts with foreign AI off.

**The one-time question (shell v2).** Every sub-account without consent – new cloud signups, accounts the operator or an agency
created, sub-accounts created later, tenants from before this change – asks at the first login of each person who may grant: a modal
with the same text (data, providers and countries, purpose, withdrawal, the business's confirmation that its customers consented),
the unticked box and *Đồng ý và bật AI* / *Để sau*.
- *Để sau* (or ✕ / Esc) records the answer per person (`ai_consent_prompts`). Foreign AI stays off and the modal does not come back at
  login. It comes back when that person uses an AI feature and the last answer is at least 7 days old; Cài đặt shows the form any time.
- People who cannot grant never get the modal. When they hit a blocked AI feature they read *Quản trị viên chưa bật AI cho doanh
  nghiệp – nhờ quản trị viên bật trong Cài đặt → AI*; the operator reads that only the business can decide.

**New text version.** Raising `AI_TRANSFER_TEXT.version` asks every person who may grant once more at login (*Văn bản đồng ý AI vừa
được cập nhật*). The earlier consent stays valid until someone confirms the new text or withdraws; *Để sau* keeps it. For a material
change (more data, a new purpose) add the old version to `AI_TRANSFER_TEXT.void_versions`: consents to it no longer count and foreign
AI is off until the new text is accepted.

**Cài đặt → AI → Gửi dữ liệu cho AI nước ngoài** (`/app/settings/ai-consent`) is a status page: *Đã đồng ý ngày dd/mm/yyyy bởi …
(khi đăng ký / trong ứng dụng)*, *Rút lại*, the form when there is no consent (or a newer text), the wording of the AI sentence and
the history.

API (always the signed-in sub-account): `GET /api/ai-consent` (everybody with access: state, `granted`, `can_grant`/`cannot`,
`prompt` = `first`|`version`|null, `reask_due`, text, providers, last log rows), `POST /api/ai-consent/grant`
`{confirm: true, text_version}` (409 when the text changed), `POST /api/ai-consent/later`, `POST /api/ai-consent/withdraw`,
`PUT /api/ai-consent/disclosure` `{variant}`. Public: `GET /legal/subprocessors` (page), `GET /api/public/subprocessors` (JSON).

**Withdrawing.** *Rút lại* on the same screen. It takes effect with the next AI call; nothing is cached.

**Log.** Every grant and withdrawal is written to `ai_consent_log` (sub-account, user, action, text version, providers, IP, time,
source `app`; `signup` for the data-processing terms); a refused AI call is recorded as `blocked` in the AI usage log (`ai_calls`). Rows cannot be changed (a
database trigger refuses updates). The last 20 rows are shown on the screen; grant and withdrawal also go to the audit log.

**Sub-processors.** `/legal/subprocessors` lists every provider abroad the code can call, one row per company, built from the
catalogue's processing location (`PROVIDER_PROCESSING` → `subprocessors()` in `server/services/ai-transfer.ts`): Anthropic, OpenAI,
Google and Composio (all Hoa Kỳ) first, the other selectable providers below. A new foreign preset appears there by itself (add its
company name to `VENDOR`). Linked from the consent form, the one-time question and the data-processing agreement.

**Processing location.** Every AI provider preset has a processing location (`foreign`, `domestic` or `self_hosted`).
Self-hosted engines (Ollama, LM Studio, LiteLLM, local speech) on a local or private address are always allowed. An admin may
mark a custom connection as *domestic* (`options.processing: "domestic"`); domestic and self-hosted targets need no consent.

### Where the gate sits

Without consent these paths refuse with HTTP 451 (`code: "ai_consent_required"`, a Vietnamese message and the link to the
consent screen); the web app opens a dialog that leads there.

- AI assistant and every caller of it (text generation, workflows' AI steps, content tools), including OpenAI, the ChatGPT
  plan and routed connections; model fallbacks skip foreign targets
- HyperLevel Agent (chat, auto-replies, workflow agent runs) and the ChatGPT subscription
- AI Studio, generated media (images, video, speech, music), receipt reading
- Voice: speech-to-text, text-to-speech, AI phone agent, call intelligence, Gemini Live
- Cognee memory store (sync and recall, per `PGHL_COGNEE_PROCESSING`)

Not covered: MCP servers, Composio tools, webhooks and custom integrations the business connects itself – under the processor clause
(`DP_TERMS_TEXT.integrations`, also in the data-processing agreement) they are the business's own choice and responsibility and AI
Funnel only transfers data there on its instruction, so there is no code gate. Composio as a built-in provider is on the
sub-processor list. Also not covered: model lists and connection tests (no personal data).

## Data-processing terms at cloud signup

The cloud signup (`/start`) has one required, unticked checkbox: *Tôi đồng ý với Điều khoản sử dụng, Thỏa thuận xử lý dữ liệu cá
nhân và Chính sách quyền riêng tư.*, followed – when only businesses may sign up – by the business confirmation and – on a Vietnamese
instance – by the data-processing confirmation (`DP_TERMS_TEXT.short`: the business is the controller and has its customers' consent,
AI Funnel processes on its behalf). The form field is `accept`; the server still accepts the separate fields (`agb`, `avv`,
`datenschutz`, `business`, `dp_terms`) from older clients. The acceptance is stored with the signup's legal versions and written to
`ai_consent_log` (action `dp_terms`, source `signup`) once the sub-account exists. The processor clause on integrations the business
connects itself is in the data-processing agreement (§5). No AI box: see *Not at cloud signup* above.

## AI disclosure

Owner's decision (12/2026): disclose only what an AI sends on its own, once per conversation, plus identity on the channel itself.

| What | Notice |
| --- | --- |
| Agent auto-replies, the website chat bot, AI workflow steps that send, agent tool calls nobody approved, API clients with `ai_generated: true` | yes – marked `messages.ai_generated = 1` |
| A message a person sends, an AI draft a person reviewed (inbox draft, agent confirmation or *Freigabe*, `ai_assisted: true`), a campaign a person scheduled | no – an approved AI draft is recorded as `ai_assisted = 1` |

**Once per conversation.** The first automatic AI message of a thread (conversation + channel) starts with one sentence from the
safe wordings, e.g. *Đây là trợ lý AI của {tên doanh nghiệp}.* The next automatic AI messages carry nothing. The sentence comes back
when (a) no AI message went out in the thread for more than 30 days, or (b) a person wrote in the thread after the last AI message
(hand-over; an approved AI draft counts as a person's message) and the AI takes over again. The state is kept per thread in
`ai_disclosure_threads` (`last_ai_at`, `disclosed_at`); a failed send does not move it. Public replies under social-media comments
always carry it (every comment is read by whoever passes).

**Identity on the channel.**
- Website chat: the widget header shows a *🤖 Trợ lý AI* badge whenever the AI answers that chat (bot on, chat not paused or handed
  over, nobody of the team wrote in the last two hours); AI bubbles keep their 🤖 marker.
- E-mail: automatic AI mails go out as *{Doanh nghiệp} (Trợ lý AI)* (the sender name of the e-mail settings, else the sub-account's name).
- Messenger, WhatsApp, Instagram, SMS: the once-per-conversation sentence. Where the channel has a greeting or profile of its own the
  business can add *Trợ lý AI* there too: the Messenger greeting / page *About* text (Meta Business Suite → Inbox → Automations →
  Greeting), the WhatsApp Business profile description (WhatsApp Manager → Phone numbers → Profile), the Instagram professional
  account bio; SMS has no profile – the sentence is all.

**Voice.** Every AI call starts with one sentence (*Đây là trợ lý AI của …*); a custom greeting that does not say so gets it in front.

**Cannot be switched off.** The business picks one of the safe wordings on the consent screen (`PUT /api/ai-consent/disclosure`);
there is no "none".

## Open-source licence (AGPL)

`/license` is a public Vietnamese page with the AGPL-3.0 licence, the NOTICE, the attribution to HyperLevel and the link to the
source of this version (`PGHL_SOURCE_URL`). `GET /api/license` returns the same facts as JSON (also inside `GET /api/version`). It is linked from the app menu, *Cài đặt*, the login page, the cloud pages' footer
and the Android settings. `PGHL_COMPANY_NAME` fills the modification notice (placeholder `[TÊN CÔNG TY]`). The original
LICENSE file is unchanged; NOTICE and README carry the modification notice.

## Start-up check

In cloud mode or with `PGHL_PRODUCTION=1` the server lists at start what is still missing for an instance that is sold:
source address, company name, a push relay of its own (there is no default relay any more), consent default on, Vietnamese
rules off.

## Legal templates already in the code

| File | What | Where it is shown |
| --- | --- | --- |
| `server/services/cloud-legal.ts`, `cloud-legal-vi.ts` | Cloud terms, data-processing agreement, privacy policy, legal notice (editable in the cloud console) | `/cloud/legal/:doc`, signup checkboxes |
| `server/services/legal-texts.ts`, `server/modules/legal-pages.ts` | Generators for a sub-account's legal notice, privacy policy, withdrawal notice, AVV/VVT drafts | `/legal/:loc/:kind`, website legal pages |
| `server/services/ai-transfer.ts` | AI transfer consent text, data-processing terms label and processor clause on integrations (versioned), sub-processor catalogue | consent screen, one-time question, cloud signup, `/legal/subprocessors` |
| `server/services/ai-disclosure.ts` | AI disclosure wordings, AI sender name, chat badge | first automatic AI message of a thread, AI e-mails, chat widget, voice greetings |

All of them are drafts that need a lawyer before a sale. See also [Consent & legal](consent.md).
