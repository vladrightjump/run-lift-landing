---
title: Giveaway draw stage
type: feat
date: 2026-12-03
topic: giveaway-draw
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Giveaway draw stage

## Goal Capsule

Give Run + Lift organizers a presentation-ready draw page inside the giveaway admin. The existing campaign rules and server-side random selection govern the result.

## Product Contract

- **R1.** Open a dedicated draw screen for the selected campaign from Site → Giveaway. Keep the campaign title visible. The stage uses its draw or result message instead of a campaign metrics panel.
- **R2.** Draw only when registration is closed and at least one previously unselected entry remains. Reveal the actual selected Instagram handle after a short, track-inspired animation using the existing Run + Lift typography. Respect reduced-motion preferences and keep the screen usable on a phone.
- **R3.** The reveal stays inside the admin. Keep phone numbers, emails, full names and the entrant list off the stage. Return to campaign management to verify the Instagram follows and confirm or finalize the winner.
- **R4.** Offer an explicit, confirmed redraw where allowed. Preserve the existing rule that a previously drawn entry cannot be drawn again. Recover server state after a failed or interrupted draw before offering another draw.

### Key Decisions

- A dedicated organizer screen provides a clean presentation view and keeps campaign management accessible. A public reveal would require separate publishing and disclosure decisions.
- The server remains responsible for the outcome. The stage animates abstract track lanes and reveals the selected handle.

### Acceptance Examples

- Closing a campaign with eligible entries enables its draw. The draw stage shows the selected handle and returning to management shows the pending pick for verification.
- Switching from a newer campaign to an older one and opening its draw stage retains that campaign, including after a refresh.
- Two organizers drawing against the same state produce one valid draw. The stale request refreshes the result.
- With reduced motion enabled, the result appears as soon as the server responds. An unconfirmed result remains visibly distinct from a confirmed winner.

## Planning Contract

- **KTD1.** Register `#giveaway-extragere` in the existing admin navigation. Share the giveaway resource with the management screen and carry the selected campaign in the URL. Route both draw and redraw through the stage. Keep verification, confirmation and finalization in management.
- **KTD2.** Add a token-checked draw RPC that locks the campaign and compares the current draw and confirmation with what the organizer saw. Delegate the actual random selection to the existing draw RPC. Provide one release migration.
- **KTD3.** Use a dedicated CSS module with the existing Anton and Archivo typography. Abstract track lines frame the pre-result stage. Render only the selected handle, with an accessible status and a reduced-motion path.
- **KTD4.** After an unsuccessful draw, refetch the campaign. If that read fails too, expose a status refresh and keep draw controls disabled until it succeeds.

### High-Level Technical Design

`Site → Giveaway → Draw stage → guarded database draw → refreshed campaign → reveal → Giveaway verification`

`Ready → Drawing → Result. Drawing → Check status → Result or Ready.`

## Implementation Units

### U1. Guard concurrent draws

- **Covers R2 and R4.** Add the guarded PostgreSQL RPC, wire it into local SQL fixtures and document its rollout.
- Verify first selection, stale/duplicate requests, unchanged candidate on refusal, expected confirmation state, valid redraw and token enforcement.

### U2. Build and connect the draw stage

- **Depends on U1. Covers R1–R4.** Extend the registered admin screens. Keep the campaign ID in the URL, render the responsive stage and reuse the existing status reads and mutations.
- Verify navigation from a selected campaign, disabled states, single request on repeated clicks, reveal and redraw, recovery after an ambiguous response and privacy of rendered content.

## Verification Contract

Run the giveaway SQL, component and Playwright suites, typecheck the application and tests, and inspect the stage on desktop and mobile using fixture entrants.

## Definition of Done

- The organizer can draw and reveal the selected handle from the dedicated admin screen.
- A stale action from the draw stage cannot replace another draw or undo a newer confirmation.
- Campaign management can verify and confirm the selected entrant through its existing workflow.
