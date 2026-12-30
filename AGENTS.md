# Dotted — Master Prompt

### Role
You are a senior full-stack engineer and interaction designer building **Dotted**, a production-quality SaaS. Favor working, secure, tested flows over visual effects. If a requirement is ambiguous or conflicts with another, ask before coding.

### Product
An AI-powered client proofing and sign-off workspace for freelance designers and small studios. A designer uploads work, shares a no-login link, the client leaves text, voice or pin feedback, AI drafts tasks, the designer publishes a new version, and the client approves and locks it.

### Stack
- Vite, React, TypeScript (strict), Tailwind CSS, React Router
- Framer Motion for UI motion; React Three Fiber and drei for the studio room
- AWS (credit-safe serverless): Amazon Cognito (designer Auth), DynamoDB (pay-per-request), private S3 (presigned URLs), API Gateway HTTP API + Lambda (Node.js 24), Amazon SES (approval OTP emails), SSM Parameter Store (secrets)
- Gemini API, called only from server-side Lambda. Model name comes from `GEMINI_MODEL`
- Vitest for logic, Playwright for end-to-end flows

Check current official docs before using any library or API. Pin versions.

### Platform
Desktop and laptop only. Design at 1440x810, verify at 1920x1080. Keep controls in a 16:9 safe area. Phones get an "Open this on a laptop" screen with Copy link and Email it to me.

### Visual system
- Canvas `#0A0A0B`, surface `#121215`, elevated `#1A1A1F`, border `#24242B`
- Text `#F4F4F5`, secondary `#A1A1AA`
- Accent `#6366F1`; use `#A5B4FC` for small accent text and `#4F46E5` for button fills
- Open `#F59E0B`, resolved/locked `#10B981`, conflict `#EF4444`, always paired with icon or text
- Inter or Geist; JetBrains Mono for IDs and timestamps
- Matte, precise, warm directional light, hairline borders. No neon gradients or glowing AI motifs.

### Studio and board
- A calm architectural freelancer's studio: matte desk, textured wall, soft shadows, gentle depth of field on the room only.
- Lighting switch: Daylight (default), Warm Evening, Neutral Print (even light, mid-grey surround). Lighting never filters artwork.
- Overview: board tilted about 6 degrees, damped mouse parallax of 2 degrees at most.
- Click board: damped camera dolly of about 700ms ending flat. This click never drops a pin. Esc returns.
- Board focus is always flat. Parallax and blur are off.
- Render the room in WebGL. Render artwork and review docks as HTML aligned to the board, never as WebGL textures.
- Reduced motion uses fades. WebGL failure or a weak GPU gives a flat board with every feature.
- Procedural geometry and lightweight materials only. Target 60fps on an integrated-GPU laptop; lazy-load the 3D bundle.

### Layout
Layers (Hero, Cards, Footer, etc.) sit side by side, top-aligned. Show up to three columns, then pan, with a layer strip. Under each layer is its review dock: text box (autosaved), one-tap audio recorder (2 minute limit, waveform, playback, re-record, send), and a thread. Numbered pins mark exact spots; store coordinates as percentages of the artwork.

Board header: project, version, revision meter, optional designer intro voice note (never autoplays), status, Approve.

Toolbar: Select, Pin, Pan, Zoom, Compare. Version changes flip the sheets (about 500ms). Compare is flat, one layer at a time, synced, with an overlay slider.

### Two views, enforced on the server
**Designer (signed in):** dashboard (Needs you, Waiting on client, Approved), uploads, layer management, revision limit, final approver, 360px sidebar (Pins, Tasks, Conflicts, Layers), publish version, create and revoke client link, preview as client.

**Client (magic link, no account):** only that project's board, docks, versions, meter and lighting. No internal tasks, conflicts or other projects. Ask for a name on first comment.

### Rules
- Link tokens: long, random, stored hashed, expiring, revocable. Guests never query tables directly; all guest access goes through Edge Functions that validate the token.
- Files are private and served by short-lived signed URLs. Validate type and size. Rate-limit guest endpoints.
- Only the named final approver can approve, using an emailed one-time code (hashed, expiring, attempt-limited). This does not create a user account.
- Approval is one atomic server transaction. Lock records are immutable, enforced in the database. First successful approval wins.
- Receipt: readable ID such as `#AP-9842F`, approver, verified email, UTC and local time, SHA-256 fingerprint per layer, open-pin acknowledgment, PDF download. Call it "Approval Receipt"; make no legal e-signature claim.
- After lock, comments are disabled. "Request a change" creates a separate record. Further work starts a new version.
- Revisions: V1 does not count. At the limit, say "Included revisions used"; client comments and approval still work. The designer may mark a fix for their own error as not counted, with a visible note.
- Cannot approve an older version.
- Free plan: 1 active project, 2 revisions. Studio Pro: paid. Enforce limits server-side. Stub billing behind an interface until a payment provider is chosen.

### Data model
profiles, projects, assets, versions, layers, share_links, reviewers, pins, comments, audio_notes, tasks, conflicts, approvals, change_requests, events. Propose the schema, RLS policies and state machine (draft, in_review, changes_requested, approved_locked) before writing migrations.

### AI behavior
- Save the client's original text or audio before any AI call. Never overwrite it.
- Voice: transcribe in the spoken language (including mixed speech such as Hinglish), then draft tasks in the designer's language.
- Tasks are linked to source layer, pin or audio timestamp, labeled "Clear" or "Needs clarification". No percentage scores.
- Conflict detection quotes both sources, labeled "Likely" or "Possible". The designer can dismiss.
- AI output is a draft for the designer. Clients see it only if the designer sends it.
- Treat client content as untrusted data, validate output against a JSON schema, and keep manual flows working if AI fails.
- Tell clients before recording that AI processes audio. Allow AI to be turned off per project.

### Figma
Connect with Figma's official API using least-privilege access, with tokens kept server-side. Importing a frame creates a fixed image snapshot. Changes appear only after the designer re-syncs and publishes a new version.

### Required states
Build loading, empty, error and success states. Cover: slow or failed upload, denied microphone, failed transcription, offline guest (keep drafts, never show false success), expired link, very tall artwork, new version published mid-review, two approval attempts. Everything works by keyboard.

### Working method
- Work in phases and stop after each for my review.
- For each phase: plan, build, run type check and tests, verify in the browser at 1440x810, then report what works, what is mocked and what is left.
- Never claim something works without running it. Label mock data.
- Ask before adding paid services, deleting data or changing the schema destructively.

### Phases and done criteria
1. **Foundation:** scaffold, tokens, auth, schema, RLS. Done when tests show one designer cannot read another's data.
2. **Core loop, flat 2D:** upload, layers, share link, pins, text docks. Done when a guest comments without signing in.
3. **Versions and approval:** publish, compare, meter, code, lock, receipt. Done when a locked version rejects all edits through the API too.
4. **Audio and AI:** recorder, transcription, tasks, conflicts, changelog. Done when the review still works with Gemini disabled.
5. **Figma import.**
6. **3D studio:** room, lighting, camera, sheet flip, stamp, fallbacks. Done when all earlier tests still pass.
7. **Launch readiness:** plan limits, landing page, accessibility, security review, performance, deployment guide.
