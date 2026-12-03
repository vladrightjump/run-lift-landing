---
title: Admin control design system
type: feat
date: 2026-12-03
topic: admin-control-design-system
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Admin control design system

## Goal Capsule

Make controls easy to recognize and operate across the Run + Lift admin, including sign-in, settings, dense tables, mobile navigation, overlays, and the giveaway draw stage.

## Product Contract

- **R1.** Give each control a consistent typeface, spacing, shape and visual state. Use charcoal for primary actions, quiet borders for secondary actions, lime for selections, and red for destructive actions. Keep dark draw controls readable in their presentation context.
- **R2.** Line up buttons, inputs, selects, textareas, checkboxes, radios, and toggles. Use 44 px standard controls, 36 px dense actions, a common native choice size and at least 16 px mobile field text. Keep table, chart, and navigation geometry usable at narrow widths.
- **R3.** Show focus, selection, invalid, read-only, and disabled states where applicable. Keep labels clickable, native keyboard interactions, and layout-stable hover and press transitions that respect reduced motion.
- **R4.** Apply the system to every registered screen, sign-in, and shared overlays, including the existing member birthday editor. Preserve form values, actions, route transitions, and public page controls.

### Key Decisions

- Extend the current admin tokens and control families. Replacing native widgets would add interaction and compatibility work and duplicate much of the existing field foundation.
- Use shared states and dimensions while letting control layouts express their roles. Dense table actions, chart bars, navigation and the dark draw stage have distinct layout needs.

### Acceptance Examples

- A member editor and Bot settings use the same field and native choice styling. On mobile, time and text inputs remain at least 16 px.
- Pressing a compact filter changes its selected state without moving its hit target. Keyboard focus stays visible while a checkbox is toggled or a radio option changes.
- The password reveal is clickable on the first press. Menu close, cancel and confirmation actions remain legible and correctly styled when enabled or disabled.
- The giveaway draw keeps its dark surface with high-contrast controls and the shared control geometry.

## Planning Contract

- Extend the admin root theme in `RadacinaAdmin.module.css`. Keep the public styles and native input semantics intact.
- Reuse established CSS module roles for primary, outlined, quiet, destructive and compact actions. Centralize focus, motion, disabled and native choice defaults. Keep local styles for sizing exceptions and layout.
- Audit `TOATE_ECRANELE`, the sign-in entry, and conditionally shown control types. Exercise representative state changes with fixture data.

## Implementation Units

### U1. Shared control foundation

Covers R1–R3. Align the action hierarchy, compact controls, labels, native choices, and state transitions. Verify token contrast, reduced motion, and compatibility with the existing field contract.

### U2. Screen and overlay integration

Covers R1–R4 and depends on U1. Align login, email actions, event editing, training and member settings, navigation, menus, confirmations and the dark stage. Mount overlays using the admin root's stable marker so the bundled CSS module names do not break theme inheritance. Preserve chart and table behavior. Verify representative dialogs, including member birthdays.

### U3. Browser and regression verification

Covers R2–R4 and depends on U2. Use the production screen registry to check rendered content on desktop and mobile. Measure visible buttons, fields and choices while accounting for screens without particular control types. Seed the birthday editor, a closed giveaway campaign, and trial settings to exercise those controls and the read-only link. Run the public style guard.

## Verification Contract

- Run the production build and the coverage suite.
- Check all registered screens at desktop and mobile widths with fixtures. Exercise password reveal, selected and disabled states, checkbox and radio keyboard behavior, native dropdowns, member birthday dialog, and controls on the dark stage.
- Check shared controls in the login and overlay flows, including error styling and keyboard focus. Verify that presses preserve geometry, that reduced motion suppresses transitions, and that the read-only link remains focusable and selectable. Run the public style guard.

## Definition of Done

All registered admin screens and sign-in render the shared control styling where applicable. Verified controls are usable with a pointer and keyboard, at desktop and mobile sizes, with the existing operational flows intact.
