# Vapi voice options: research report

Date checked: 2026-12-19 (read-only review of the Vapi docs; nothing was created, changed or called).

Three findings change the plan:

- **Free Vapi numbers are inbound-only per the docs.** The "few US outbound calls a day" assumption only holds for "some accounts", and no cap is published.
- **Voice Simulations suppress the end-of-call-report.** They are still the right fit for persona calls, but results arrive by a different webhook or by polling.
- **`assistantOverrides` from the browser is limited to `variableValues` if the public key is restricted**, so `firstMessage`/`firstMessageMode` should live on the saved assistant.

## 1. Two AI voices with no phone network

**a. Voice Simulations (`vapi.websocket`): fits, with one catch.**
- **Start via API:** `POST https://api.vapi.ai/eval/simulation/run` with `simulations[]`, `target`, `transport.provider` (`vapi.websocket` for voice, `vapi.webchat` for chat) and `iterations` (1–10). Send an `Idempotency-Key` header so a retry cannot start and bill a second run. https://docs.vapi.ai/observability/simulations-quickstart , https://docs.vapi.ai/observability/simulations-manage
- **Per-run persona and variables:** yes. A `simulations[]` entry of `type: "simulation"` accepts an inline `scenario` and inline `personality` instead of ids (schema `SimulationRunSimulationEntry`).
  - `scenario` needs `name`, `instructions` (max 10,000 chars) and at least one `evaluations` item. It also takes `targetOverrides` (a full `AssistantOverrides`, including `variableValues`), `toolMocks` and `hooks`.
  - `personality` is `{name, assistant}` where `assistant` is a full transient assistant (model, voice, transcriber, `firstMessage`, `firstMessageMode`, `maxDurationSeconds`).
  - `target` can be `assistantId` or an inline `assistant`.
  - The docs confirm a transient scenario's `targetOverrides` on the inline scenario. https://docs.vapi.ai/observability/simulations-advanced
- **Who speaks first:** in the personality, `assistant-speaks-first` means the tester (persona) starts; `assistant-waits-for-user` means the target starts. For "receptionist answers the phone", the persona speaks first and our agent waits (set on the saved assistant or through `targetOverrides`). https://docs.vapi.ai/observability/simulations-configure-ai-tester
- **Normal call object:** partly. A voice simulation places two real calls, tester and target. Both appear in call logs with their own cost, and the run item's `callId` is the target call. https://docs.vapi.ai/observability/simulations-pricing
- **The catch:** "Simulation lifecycle server messages, including the end-of-call report, are suppressed." Unmocked tools still call the server for real. https://docs.vapi.ai/observability/simulations-advanced
- **Getting results, option 1 (webhook):** add scenario `hooks` such as `{"on":"simulation.run.ended","do":[{"type":"webhook","server":{"url":...},"include":{"transcript":true,"messages":true,"recordingUrl":true}}]}`.
  - Payload fields are top-level, not wrapped in `message`: `type`, `simulationId`, `runId`, `simulationRunItemId`, `iterationNumber`, `isSimulation`, `calls.testerCallId`, `calls.targetCallId`, `calls.listenUrl`, `endedReason`, `canceled`, `failureReason`, `startedAt`, `endedAt`, `transcript`, `messages`, `recordingUrl`.
  - `simulation.run.started` also carries `calls.listenUrl`, a WebSocket for live monitoring.
- **Getting results, option 2 (poll):**
  - `GET /eval/simulation/run/{runId}` gives `status` (`queued|running|ended`) and `itemCounts`.
  - `GET /eval/simulation/run/{runId}/item` lists items; a single-item GET also exists (https://docs.vapi.ai/api-reference/simulation-runs/simulation-run-controller-find-item).
  - Item fields: `status` (`queued|running|evaluating|passed|failed|canceled`), `callId`, `failureReason`, `metadata.call.transcript`, `metadata.call.messages` (OpenAI format), `metadata.call.recordingUrl`, `metadata.call.monitor`, `results.evaluations`, `results.passed`.
  - List endpoints return a plain array with no query params, and `{metadata, results}` with any query param.
- **Structured outputs:** set `includeTargetStructuredOutputs: true` on the run to generate the target assistant's own attached outputs. They land in `item.results.structuredOutputs[<id>] = {name, result}`. Scenario evaluations are themselves structured outputs with a comparator.
- **Limits and parallelism:**
  - `iterations` max 10; duration is bounded by the personality's `maxDurationSeconds`.
  - Each voice simulation uses 2 call slots. `GET` simulation concurrency returns `concurrencyLimit`, `activeSimulations`, `availableToStart`, `chatConcurrencyLimit` (https://docs.vapi.ai/api-reference/simulations/simulation-controller-get-concurrency).
  - Usage-only subscriptions include 4 concurrent call lines (https://docs.vapi.ai/billing/pricing-and-success-packages). Whether simulations share that pool is not documented.
  - No hard latency limit is documented.
  - `402` responses carry a reason (`payment_method_missing`, `insufficient_credits`, `billing_limit`). Simulation charges do not trigger auto-reload.
- **Cost:** tester call plus target call at normal call rates, plus evaluation tokens. The docs' worked example is $0.0565 for one short voice simulation.
- **Differences from a real call:** external `transferCall` ends the simulation without dialling, and `customer.speech.timeout` hooks are removed from the target.

**b. Chat simulations and the Chat API: works as a text fallback.**
- **Chat simulation:** same run endpoint with `vapi.webchat`. Billed $0.005 per turn plus model. The webhook payload omits `calls`, `endedReason` and `recordingUrl`; the item has `sessionId` instead.
- **Chat API:** `POST https://api.vapi.ai/chat` with `assistantId` (or an inline `assistant`), `input` (string or message array), and `previousChatId` or `sessionId` for multi-turn. The server can drive every turn. https://docs.vapi.ai/chat/quickstart
- **Overrides:** chats accept only `assistantOverrides.variableValues`. With sessions, variables are fixed at session creation. https://docs.vapi.ai/assistants/assistant-overrides , https://docs.vapi.ai/chat/variable-substitution
- **Response shape:** `{id, assistantId, messages:[...input], output:[{role:"assistant", content}], createdAt, updatedAt, sessionId?}`.
- **Limitations:** no status-update or end-of-call-report for chats, only `chat.created` and `chat.deleted`. Chat needs a saved payment method, and a completed payment in the first 30 days.

**c. Vapi number calling Vapi number: not viable per the docs.**
- "Free Vapi numbers are inbound only"; "You cannot make outbound or international calls with a free Vapi number." https://docs.vapi.ai/free-telephony , https://docs.vapi.ai/calls/outbound-calling
- Usage-only includes one free number.
- A Vapi SIP number (`sip:name@sip.vapi.ai`) is also inbound-only. Outbound fails with `call.start.error-get-transport` and "Vapi Numbers Can't Dial Outbound Yet." https://docs.vapi.ai/advanced/sip
- The troubleshooting page adds: "Some accounts can place a limited number of outbound calls from free Vapi numbers", with ended reasons `call.start.error-vapi-number-outbound-daily-limit` and `call.start.error-vapi-number-international` (US only). https://docs.vapi.ai/calls/troubleshoot-call-connection-errors#free-vapi-number-limits
- The cap value is not documented, and neither is whether Vapi-to-Vapi calls count against it.

**d. WebSocket transport bridged by our server: possible but not worth building.**
- `POST /call` with `{"assistantId", "transport":{"provider":"vapi.websocket","audioFormat":{"format":"pcm_s16le"|"mulaw","container":"raw","sampleRate":16000|8000}}}` returns `transport.websocketCallUrl` (wss).
- Binary frames are raw audio both ways; JSON text frames are control messages (`{"type":"hangup"}`, `{"type":"end-call"}`). `phoneNumberId` is not allowed. https://docs.vapi.ai/calls/websocket-transport
- Bridging two such calls is not documented; it is my inference from the format. It needs a long-lived socket process, which Vercel serverless does not suit, and Voice Simulations already do the same thing as a managed feature.

**e. Other options.**
- Squads are handoffs inside one call, not two parties.
- Evals are scripted mock conversations over chat.
- Importing a Twilio or Telnyx number is the documented route to outbound PSTN.
- Call Listen: `call.monitor.listenUrl` streams live stereo 16 kHz linear16 audio plus transcript events, unauthenticated by default. It could drive a "listen live" UI for simulation calls. https://docs.vapi.ai/calls/call-listen

**Recommendation:** use Voice Simulations with an inline scenario and personality per call for "AI persona answers with real audio". Fall back to chat mode (`vapi.webchat`) with the same scenario; it is cheaper and faster but has no audio.

## 2. Human answers in a browser (`@vapi-ai/web`)

- **Auth:** `new Vapi(publicKeyOrPublicJWT)`, then `vapi.start(assistantId)`.
  - A public key is enough.
  - A JWT is optional: HS256 signed with the private key, with `orgId`, `exp` of at most 1 hour, and `token.tag: "public"`. It can carry `allowedOrigins` and `allowedAssistantIds`. https://docs.vapi.ai/customization/jwt-authentication , https://docs.vapi.ai/security-and-privacy/api-keys
- **Overrides:** the SDK sends `POST /call/web`, whose body (`CreateWebCallDTO`) accepts `assistantId`, `assistant` and `assistantOverrides`.
  - With an unrestricted public key, any override field is accepted.
  - With a restricted key or JWT (`allowedAssistantIds` set, or `allowTransientAssistant: false`), only `variableValues` is allowed; anything else returns 403. This is rolling out in phases. https://docs.vapi.ai/assistants/assistant-overrides#overrides-on-restricted-public-keys
  - Safest design: one saved "outbound caller" assistant with `firstMessageMode: "assistant-speaks-first"` and a templated `firstMessage` such as "Hi, this is … calling for {{contactName}}", passing only `variableValues` from the browser.
- **Assistant speaks first:** `firstMessageMode` defaults to `assistant-speaks-first`. https://docs.vapi.ai/api-reference/assistants/create#request.body.firstMessageMode
- **JS signature:** the pages I read only show `vapi.start(id)` and `vapi.start({...inline assistant})`. The second-argument form `vapi.start(assistantId, assistantOverrides)` and its return value are not shown there.
- **Call id client-side:** not documented in the pages read. Three documented alternatives:
  - Put `{{call.id}}` in prompts (a default variable).
  - Create the web call server-side with `vapi.calls.create({assistantId, type:"webCall"})`, which returns `call.id` and `call.webCallUrl`. https://docs.vapi.ai/assistants/structured-outputs-quickstart
  - Use the proxy pattern `new Vapi(token, 'https://your-proxy')`, where our backend builds the real request. https://docs.vapi.ai/security-and-privacy/proxy-server
- **Webhook:** the end-of-call-report is sent "when a call ends and a server URL is configured", with no web-call exclusion. Phone-number and customer fields appear only on phone calls. `{{call.type}}` can be `webCall`, and there is a web-specific ended reason, `customer-did-not-give-microphone-permission`.
- **Metadata:** `CreateCallDTO` and `CreateWebCallDTO` have no top-level `metadata` field. `assistant.metadata` and `assistantOverrides.metadata` exist. The report includes `artifact.variableValues`, so a `caseId` passed as a variable is the documented way to correlate. Whether `assistantOverrides.metadata` is echoed in `message.assistant` is not documented.

## 3. Structured outputs

- **Current way:** a reusable Structured Output resource attached through `artifactPlan.structuredOutputIds` (or inline `artifactPlan.structuredOutputs`). The docs call `analysisPlan` legacy: "Use `artifact.structuredOutputs` instead."
- **Define:** `POST https://api.vapi.ai/structured-output` with `{name, type:"ai", description, schema:{JSON Schema}}`. Optional `conditions` include `minMessages`, `minCallDuration` and `endedReason`. https://docs.vapi.ai/assistants/structured-outputs
- **Attach:** `PATCH /assistant/{id}` with `{"artifactPlan":{"structuredOutputIds":["<id>"]}}`.
- **Result path:** `message.artifact.structuredOutputs["<structuredOutputId>"] = { name, result }`, and the same at `call.artifact.structuredOutputs` from `GET /call/{id}`. If extraction fails, the report is still sent without that result.
- **Skipping it:** fine. Take `message.artifact.transcript` (plain text with "AI:" / "User:" lines), `message.artifact.messages` (`{role:"bot"|"user", message, time, secondsFromStart}` plus tool calls and results) or `message.artifact.messagesOpenAIFormatted`.
  - Recordings: `message.artifact.recordingUrl` and `stereoRecordingUrl` need the private key through the artifact endpoints (for example `GET /call/{id}/mono-recording`).
  - `presignedMonoUrl` is temporary, until `presignedUrlsExpiresAt`.
  - Source: https://docs.vapi.ai/server-url/end-of-call-report

## 4. Webhook basics

- **Server URL:** set `assistant.server = {url, timeoutSeconds, credentialId, headers, backoffPlan}` with `PATCH /assistant/{id}`. Priority is tool > assistant > phone number > org, and one URL gets the report. https://docs.vapi.ai/server-url/setting-server-urls
- **Per call:** `assistantOverrides.server` works, but for orgs created on or after 2026-09-23 Vapi does not attach the org credential to a server URL supplied in the request. Put the secret in `server.headers`, or keep the URL on the saved assistant. https://docs.vapi.ai/server-url/server-authentication
- **`serverMessages`:** setting it replaces the default list, so include everything needed, e.g. `["end-of-call-report","status-update"]` plus `"hang"` and `"tool-calls"` if used. The defaults already include `end-of-call-report`, `status-update` and `hang`.
- **Body shape:** always `{ "message": { "type", "call": {...}, ... } }`.
- **status-update:** `message.status` is one of `scheduled | queued | ringing | in-progress | forwarding | ended`. The listen URL is at `message.call.monitor.listenUrl`. https://docs.vapi.ai/server-url/events
- **end-of-call-report:** `message.endedReason`, `startedAt`, `endedAt`, `cost`, `costs[]`, `artifact.*`, `analysis` (legacy), `call` (may be incomplete), `assistant`, `customer`, `phoneNumber`.
- **Relevant `endedReason` values:**
  - No answer or busy: `customer-did-not-answer`, `customer-busy`.
  - Voicemail: `voicemail`.
  - Normal endings: `customer-ended-call`, `assistant-ended-call`, `assistant-ended-call-after-message-spoken`, `assistant-said-end-call-phrase`.
  - Timeouts: `silence-timed-out`, `exceeded-max-duration`.
  - Start errors: `call.start.error-get-transport`, `call.start.error-vapi-number-outbound-daily-limit`, `call.start.error-subscription-concurrency-limit-reached`.
  - Web: `customer-did-not-give-microphone-permission`.
  - Full list: https://docs.vapi.ai/calls/call-ended-reason
- **Delivery:** 20 s default timeout, no retries by default. Enable with `server.backoffPlan {type, maxRetries, baseDelaySeconds}`. Duplicates are possible, so dedupe on `call.id`.
- **Calls that fail before starting may send no report.** Reconcile with `GET /call/{id}` or list calls.
- **Authenticity:** create a custom credential and set `server.credentialId` ("Always set `server.credentialId`").
  - HMAC defaults: headers `x-timestamp` (ms) and `x-signature`, which is the hex HMAC (sha256 or sha512) of `{timestamp}.{raw body}`.
  - Alternatives: a bearer-token credential, including the legacy `X-Vapi-Secret` header, or OAuth2 client credentials.
- **Local dev:** `vapi listen --forward-to localhost:3000/webhook`. https://docs.vapi.ai/quickstart/web

## 5. Models billed from Vapi credits

- The OpenAI and Google provider pages each say they work "through Vapi's default integration, or connect your own account". Voicemail and simulation examples use `openai` models, `vapi` voices and `deepgram`/`soniox` transcribers with no key. https://docs.vapi.ai/providers/model/openai , https://docs.vapi.ai/providers/model/gemini
- There is no single documented list of which of the ~20 providers work keyless. The dashboard model picker is described as the authoritative list. https://docs.vapi.ai/providers/model/overview
- **Model ids listed:**
  - OpenAI: `gpt-4.1`, `gpt-4.1-mini`, `gpt-4o`, `gpt-4o-mini`, `gpt-5`, `gpt-5-mini`, `gpt-5-nano`, `gpt-5.2`, `gpt-5.4`, `gpt-5.4-mini`, `gpt-5.5`, `gpt-5.6-*`, `gpt-6-luna`, `gpt-6.1-terra`, the realtime models and `o3`.
  - Google: `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`, `gemini-3-flash-preview`, `gemini-3.1-flash-lite`, `gemini-3.5-flash`, `gemini-3.8-flash`.
- **Low-latency default:** the docs name no model. They describe dashboard presets (Balanced as default, Ultra Fast, High Intelligence, Cost Saver) without listing their components. https://docs.vapi.ai/assistants/model-intelligence/presets
  - My suggestion, not from the docs: start with the Balanced preset, or `openai` `gpt-4.1` (used throughout the docs' examples) with a `vapi` voice, and read the actual components from the dashboard.
- **Cost structure:** a per-minute Vapi hosting fee plus transcriber (per audio minute, two channels), model (tokens) and voice (characters) at provider list price with no markup. Chat is $0.005 per turn plus model. The hosting rate itself is not in the docs; they point to https://vapi.ai/pricing . https://docs.vapi.ai/assistants/model-intelligence/understanding-cost
- Per-call actuals arrive in `message.cost` and `message.costs[]`.

## 6. Voicemail (outbound phone only)

- **Fields on the assistant:**
  - `voicemailDetection: { provider: "vapi"|"google"|"openai"|"twilio", type: "audio"|"transcript", backoffPlan: { startAtSeconds, frequencySeconds (min 2.5), maxRetries }, beepMaxAwaitSeconds (0–60, default 30) }`, or `voicemailDetection: "off"`.
  - `voicemailMessage: "..."` is the message left; it supports `{{variables}}`.
  - `provider: "vapi"` is the recommended option. Keep `beepMaxAwaitSeconds` at 15–20 or more, or the message can be cut off.
  - Source: https://docs.vapi.ai/calls/voicemail-detection
- **Alternative:** the assistant-controlled Voicemail tool. https://docs.vapi.ai/tools/voicemail-tool
- **How it shows:** `endedReason: "voicemail"` ("diverted to or detected as voicemail").
- This only matters with an imported outbound number. In simulations and web calls there is no voicemail, so that failure mode would have to be played by a persona or injected in our own code.

## Recommended spike plan

1. **Baseline assistant and webhook:** `POST /assistant` for the agent with `server.url`, `serverMessages: ["end-of-call-report","status-update"]`, a `{{caseId}}`/`{{contactName}}` prompt and a templated `firstMessage`. Then `POST /structured-output` and attach it through `artifactPlan.structuredOutputIds`.
2. **Browser call:** `vapi.start(assistantId, { variableValues: { caseId, ... } })` with the public key. Confirm the end-of-call-report arrives with `artifact.transcript`, `artifact.structuredOutputs`, `artifact.variableValues.caseId` and `recordingUrl`, and check what `start()` returns.
3. **Chat-mode simulation (cheap):** `POST /eval/simulation/run` with an inline `scenario` (`instructions`, one boolean evaluation, `targetOverrides.variableValues`, a `simulation.run.ended` hook to our URL with `include`), an inline `personality`, `transport.provider: "vapi.webchat"` and an `Idempotency-Key`.
4. **Voice simulation:** the same body with `vapi.websocket` and `includeTargetStructuredOutputs: true`. Then `GET /eval/simulation/run/{id}/item` and `GET /call/{item.callId}` to confirm transcript, recording URL and structured outputs, and that the hook payload reaches the server. Try `calls.listenUrl` for live audio.
5. **Optional:** `GET` simulation concurrency to see how many persona calls can run in parallel, and one `POST /chat` with `previousChatId` as a last-resort text path.

## Not documented / uncertain

- The daily outbound cap for free Vapi numbers, which accounts get it, and whether Vapi-to-Vapi calls count.
- The Web SDK's `start(assistantId, assistantOverrides)` signature and return value, and how to read the call id client-side.
- Whether `GET /call/{targetCallId}` for a simulation target returns a full `artifact` including `structuredOutputs`. The docs say only that both calls appear in call logs.
- Whether the simulation hook webhook is signed with an org credential. The hook's `server` is "optional… runtime defaults may apply (e.g. org server)".
- Whether simulation concurrency shares the subscription's 4 call lines; the default simulation limit is only visible through the concurrency endpoint.
- Maximum duration and latency ceilings for simulation runs beyond `maxDurationSeconds`.
- Which model providers work without our own key, beyond OpenAI and Google; the components of each preset; the hosting fee per minute.
- Whether `assistantOverrides.metadata` is echoed in the webhook.
- Whether two `vapi.websocket` calls can be bridged; this is an inference, not a documented pattern.
- Whether the "restricted public key allows only `variableValues`" rule is already enforced on this org; it is described as a phased rollout.
- The docs disagree on server-side web-call creation: the assistant-overrides page says `POST /call` "starts a phone or WebSocket call, not a Web SDK call", while the structured-outputs quickstart shows `calls.create({type:"webCall"})` returning `webCallUrl`. This needs a spike.
