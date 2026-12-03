---
title: Group feedback, member activity, and Telegram invitations
type: feat
date: 2026-12-03
topic: admin-feedback-invitations
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Group feedback, member activity, and Telegram invitations

## Goal Capsule

Bring the approved Feedback and Members demo into the back office. Give organizers one way to read anonymous feedback and one explicit action to invite the training group or a single linked member to answer in private.

## Product Contract

### Requirements

- **R1.** Add Feedback under Antrenamente. Show submission count, positive share, optional-comment count, feeling distribution, requested training topics, and recent anonymous suggestions for the selected 30 or 90 days.
- **R2.** In Feedback, let the organizer choose the whole training group or one individually selected member. Show the recipient before confirmation. Display whether the invitation is queued, delivered, refused, or unconfirmed. Sending privately requires an eligible linked Telegram account that has enabled direct messages.
- **R3.** Deliver a Telegram invitation with a button that opens the existing private feedback flow. Keep the command discoverable in the member and organizer bot menus. Preserve the survey's membership check and its anonymous storage.
- **R4.** From Membri, show a member's preferred name and goal where available, plus recent eligible training responses and the last response. Label these as poll responses and keep unnamed surveys out of profiles.
- **R5.** Keep organizer data behind existing authentication. Provide an intelligible state when the database migration is unavailable. A repeated confirmation or uncertain send must never cause an automatic duplicate invitation.

### Acceptance examples

- An organizer switches between 30 and 90 days and sees the matching totals and recent comments. A new member without a saved goal can still show training responses.
- Group and individual confirmations name the destination. A private message goes only to the chosen member, and Telegram can refuse if the member cannot receive it.
- Retrying the same confirmation returns the original invitation. A bot interruption after claiming an invitation leaves it unconfirmed for review.

## Planning Contract

- Keep group survey responses and named training profiles separate. Extend the existing migration, authentication and Telegram deep-link conventions through a new forward migration.
- Use a dedicated invitation queue. An organizer request carries an idempotency ID. A worker claims each invitation atomically before any send and revalidates the configured group or selected member. Surface uncertain results without retrying delivery.
- Keep layout and controls consistent with the current admin. Use the accepted demo as visual direction and add the real access, absence, and delivery states.
- Verify locally against the repository's database harness, Telegram doubles, and production-build browser fixtures.

### Shared interfaces

- Admin RPCs: `admin_sala_feedback_dashboard(p_token, p_days)` returns `total, feelings, topics, comment_count, comments, invites, from_date, through_date`. Feelings and topics follow bot survey order. Comments contain only `comment, submitted_on`. Invitations contain `id, member_id, recipient, status, result, created_at`. The reporting period is 30 or 90 days inclusive in Chișinău.
- `admin_sala_feedback_profile(p_token, p_member_id)` resolves the existing profile's preferred name and goal by the roster member's linked account, or returns null.
- `admin_sala_feedback_invite(p_token, p_request, p_member_id)` returns the invitation UUID. A null member selects the group. A repeat with the same request and target returns the original row. A reused request with another target is rejected.
- Service-role RPCs: `claim_telegram_feedback_invite()` returns the next atomically claimed `id, member_id, telegram_user_id`, or null. It rejects stale requests and ineligible linked recipients before delivery. `finish_telegram_feedback_invite(p_id, p_status, p_result)` settles a claimed row. States are pending, sending, sent, failed, and unconfirmed. An interrupted send is shown as unconfirmed and never returned to the queue.

## Implementation Units

### U1. Organizer database boundary

**Files** — New feedback dashboard migration and its SQL fixture/tests, plus the migration register.

**Approach** — Date-bounded report, member-profile goal read, invitation idempotency and claim/finalization functions in the database. Verify role boundaries, repeat requests, Chișinău date windows, and private recipient eligibility.

### U2. Telegram invitation delivery

**Files** — Bot worker and entrypoint, existing invitation helper, and focused bot tests.

**Approach** — Work from the database contract with Telegram doubles. Recheck the destination, preserve the current group invitation command, and resolve delivery or uncertainty without automatically retrying.

### U3. Feedback and member activity in admin

**Files** — Training screen registry, Feedback view and client contract, member profile view, and browser fixtures/tests.

**Approach** — Show the approved reports and profile. Ask for explicit confirmation, retain the request ID on a recoverable failure, and poll for delivery. Reuse existing roster eligibility for poll activity.

## Verification Contract

- Run SQL and bot tests, static checks, typechecks and the production build.
- Exercise group versus individual confirmation, report periods, queue status, and profile rendering with fictional fixture data. Verify production prerequisites separately during a later release.

## Definition of Done

Organizers can read feedback, inspect a member's activity, and explicitly submit invitations to the right Telegram destination. Members can open the existing private survey from the command or the invitation. Verification uses fixtures.
