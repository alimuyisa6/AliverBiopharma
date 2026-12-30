# AliverBiopharm Design System (ABDS)

## Purpose

ABDS is the product-specific design standard for AliverBiopharm. It adopts documented design and engineering practices from Apple Human Interface Guidelines, Google Material Design 3, Microsoft Fluent 2, and IBM Carbon without copying any company's visual identity or introducing a second component framework.

The existing AliverBiopharm brand and application architecture remain authoritative. This document guides the evolution of the current implementation; it does not authorize an unapproved palette, font, logo, or product-behaviour change.

## Research references

### Apple Human Interface Guidelines

- Design principles: https://developer.apple.com/design/human-interface-guidelines/design-principles/
- Layout: https://developer.apple.com/design/human-interface-guidelines/layout
- Typography: https://developer.apple.com/design/human-interface-guidelines/typography
- Color: https://developer.apple.com/design/human-interface-guidelines/color/

Adopt: purpose-led design, user agency, familiar and consistent interactions, clear feedback, progressive disclosure, readable typography, adaptable layouts, and accessibility from the beginning.

### Google Material Design 3

- Material Design 3: https://m3.material.io/
- Color roles: https://m3.material.io/styles/color/roles
- Typography: https://m3.material.io/styles/typography/overview
- Material 3 implementation and accessibility guidance: https://developer.android.com/develop/ui/compose/designsystems/material3
- Color pairing guidance: use the intended foreground/background role pairs such as `on-primary` on `primary`.

Adopt: semantic color roles, paired foreground/background tokens, reusable design tokens, coherent type scales, adaptive layouts, and consistent component states. Do not import Material's default palette or replace Aliver's brand styling.

### Microsoft Fluent 2

- Fluent 2: https://fluent2.microsoft.design/
- Design tokens: https://fluent2.microsoft.design/design-tokens/
- Accessibility: https://fluent2.microsoft.design/accessibility
- Layout: https://fluent2.microsoft.design/layout

Adopt: global and semantic token layers, consistent component APIs, predictable interaction states, theme-aware tokens, accessible structure and navigation, and platform-appropriate responsive behaviour.

### IBM Carbon

- Carbon Design System: https://carbondesignsystem.com/
- Foundations and spacing: https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview
- Component catalogue: https://www.carbondesignsystem.com/building-blocks/core/components/overview/components
- Accessibility and color contrast: https://www.carbondesignsystem.com/building-blocks/foundations/accessibility/color
- Typography: https://www.carbondesignsystem.com/building-blocks/foundations/typography/overview
- Color roles and themes: https://www.carbondesignsystem.com/building-blocks/foundations/color/overview
- Component definition of done: https://www.carbondesignsystem.com/getting-started/contributing/component-checklist

Adopt: modular components, disciplined spacing, data-dense interface patterns, documented component behaviour, and a definition of done covering design, code, accessibility, tests, and documentation.

## Repository baseline inspected

Repository: `alimuyisa6/AliverBiopharma`  
Baseline branch: `main`  
Application: React 18, React Router 6, Vite 5, Tailwind CSS 4  
Primary stylesheet: `src/styles.css`  
Shared component and utility contracts: `src/design-system.jsx`  
Stylesheet entry point: imported once by `src/main.jsx`

### Existing architecture to preserve

- Keep `src/styles.css` as the only global stylesheet and Tailwind entry point.
- Keep reusable icon mappings and shared UI class contracts in `src/design-system.jsx`.
- Prefer existing Tailwind utilities and existing shared contracts over new CSS selectors.
- Do not add another stylesheet, CSS module, styling framework, component library, or dependency for this design-system work.
- Do not move business rules, authorization, data visibility, or security decisions into the frontend.
- Keep runtime-derived inline styles only where values genuinely depend on runtime data or measurements.

### Current theme values observed in `src/styles.css`

The current repository theme is the source of truth for implementation until the brand owner explicitly approves a change:

| Token | Current value |
|---|---|
| Background | `#FCF5F5` |
| Surface | `#FFFFFF` |
| Border | `#E3D1D2` |
| Text | `#2E2020` |
| Muted | `#715E5F` |
| Primary | `#2457A6` |
| Accent | `#C4666F` |
| Success | `#477A45` |
| Warning | `#F37F29` |
| Danger | `#C62828` |
| Heading font token | `DM Serif Display` |
| Body font token | `DM Sans` |

These are observations, not a proposal to rebrand. They must not be silently replaced during component or layout work.

### Initial token contrast screening

Ratios below were calculated from the current CSS token values using WCAG relative luminance. This is a token-level screening, not a substitute for testing actual text over every component surface.

| Light-theme foreground | On background `#FCF5F5` | On surface `#FFFFFF` | Initial use |
|---|---:|---:|---|
| Text `#2E2020` | 14.53:1 | 15.63:1 | Passes normal text |
| Muted `#715E5F` | 5.63:1 | 6.05:1 | Passes normal text |
| Primary `#2457A6` | 6.53:1 | 7.03:1 | Passes normal text |
| Accent `#C4666F` | 3.56:1 | 3.83:1 | Not for normal-sized text |
| Success `#477A45` | 4.72:1 | 5.08:1 | Passes normal text |
| Warning `#F37F29` | 2.48:1 | 2.67:1 | Do not use raw token for text |
| Danger `#C62828` | 5.23:1 | 5.62:1 | Passes normal text |

The derived warning text color `#9A5425` has 5.32:1 contrast on the page background and 5.72:1 on white. Use the semantic warning text token rather than raw warning orange for text.

The explicit dark theme also needs role-aware use. The raw primary, success, and danger hues have insufficient contrast for normal-sized text on the dark background/surface. Use the theme's semantic ink/text tokens for text and retain raw hues for appropriate fills, indicators, or large text only. A component-level scan is still required to identify direct utility uses such as `text-primary`, `text-success`, and `text-danger` that may bypass the semantic text tokens.


## ABDS design principles

1. User task first: each page should make its primary purpose and next action immediately understandable.
2. Clear hierarchy: use semantic headings, alignment, grouping, and spacing rather than decorative containers.
3. Consistency: a component should have the same meaning, visual treatment, and behaviour wherever reused.
4. Progressive disclosure: reveal advanced options when they become relevant; avoid overwhelming first-time users.
5. Responsive by available space: content must reflow without clipping, horizontal page overflow, or loss of functionality down to 320 CSS pixels.
6. Accessible by default: support keyboard use, visible focus, semantic HTML, screen readers, reduced motion, and sufficient contrast.
7. Feedback and recovery: provide clear loading, success, warning, empty, validation, and error states; preserve user input where safe.
8. Content integrity: scientific content, diagrams, tables, and learning controls must remain readable and must not be simplified in ways that change their meaning.
9. Performance: avoid unnecessary animation, oversized assets, repeated rendering, and new runtime dependencies.
10. Maintainability: solve shared problems in existing shared components or contracts, not through page-specific patches.

## Implementation standards

### Foundations

- Use existing semantic theme tokens for foreground, surface, border, primary, accent, and status roles.
- Never use a colour alone to communicate status; pair it with text, iconography, or another non-colour cue.
- Use the existing font tokens; do not introduce a new typeface as part of a component migration.
- Use a consistent spacing scale through existing Tailwind spacing utilities.
- Use existing radius and surface conventions; do not add decorative shadows or cards to every content group.
- Keep headings, body copy, labels, helper text, and metadata visually distinct and readable.

### Components

Before creating a component, search the existing shared component tree and `src/design-system.jsx` for an equivalent. Extend or repair the existing implementation where appropriate.

Every interactive component must define and support:
- Default
- Hover, where the input method supports it
- Focus-visible
- Active or selected
- Disabled
- Loading, where applicable
- Error or validation, where applicable

Use native semantic elements when they provide the required behaviour. Buttons perform actions; links navigate. Form controls require programmatic labels and associated error/help text.

### Layout and responsive behaviour

- Design mobile-first and verify narrow screens, tablet widths, and desktop layouts.
- Prevent accidental horizontal overflow at 320 CSS pixels.
- Allow text and controls to wrap; do not truncate essential scientific or instructional content.
- Tables may use a labelled, contained horizontal scroll region when a true tabular layout cannot reflow.
- Keep navigation predictable and preserve access to essential actions at every breakpoint.
- Respect reduced-motion preferences.

### Accessibility acceptance criteria

Target WCAG 2.2 AA for new and materially changed interfaces.

- Normal text contrast: at least 4.5:1.
- Large text contrast: at least 3:1.
- Essential non-text controls and visual boundaries: at least 3:1 where WCAG requires it.
- All functions usable by keyboard with a logical focus order and visible focus.
- Correct landmarks, heading order, labels, accessible names, and status announcements.
- Errors are identified in text and associated with their controls.
- Motion is non-essential and respects `prefers-reduced-motion`.

### Data-heavy and scientific interfaces

Use Carbon's data-presentation discipline without importing its package:
- Clear table headers and row/column relationships.
- Units, scales, legends, and labels for charts.
- Status indicators that do not rely on colour alone.
- Responsive containers for wide data.
- Preserve precision, significant figures, and scientific notation.
- Do not replace scientific diagrams with decorative illustrations.

## Repository audit findings and constraints

The existing codebase already has a centralized stylesheet and a substantial shared UI contract object. This is a useful base and must not be duplicated.

The shared contract object contains overlapping candidates that need consumer-level usage analysis before any consolidation (for example page/container shells, button aliases, and input/card variants). Do not delete or rename a contract based only on its definition; first identify every consumer and verify the replacement is behaviourally and visually equivalent.

The component inventory confirms that the shared Button, Card, Input, Select, Textarea, Badge, PageHeader, EmptyState, and icon adapter components are already present. These are the preferred extension points; do not create parallel versions. Input, Select, and Textarea previously generated IDs from labels alone, which could collide when repeated fields share a label. They now use React's stable `useId` value when an explicit `id` is not supplied. The password visibility control now uses the existing central `eyeOff` icon key rather than an unregistered icon alias.

The global stylesheet currently contains 3,034 lines, including the theme, Tailwind v4 setup, base rules, reduced-motion handling, shared component contracts, and feature-specific styles. The repository imports this stylesheet once from `src/main.jsx`; no second global stylesheet was introduced. A selector inventory found 77 class/pseudo selectors defined in multiple blocks. Many are responsive or feature-specific refinements, so they must not be mechanically merged. The highest-priority groups for cascade-aware review are authentication/onboarding, cookie consent, illustrated cards, learning-stage cards, referral sections, Career Hub, platform onboarding, and shape components. Compare declaration differences, media conditions, source order, and consumers before consolidation. All future styling changes must be made in this file only when a non-utility rule is genuinely necessary. Modify the authoritative existing rule or consolidate its responsive variants in place rather than appending a competing override.

The shared Button component was found to append a forced `!w-auto` utility to every button. That prevented consumers from reliably controlling full-width buttons at narrow breakpoints. This forced width has been removed so each caller's explicit width utility can work. The global `ab-home-action` rule that forced `width: auto !important` has also been removed. The separate, page-scoped `.ab-home-page .ab-home-action` rule is retained because it provides the homepage's shared fixed-width action treatment. No brand tokens, font tokens, routes, data flow, or business logic were changed.

The repository also has an existing Tailwind migration audit at `docs/TailwindMigrationAudit.md`. Treat it as historical implementation context and verify its claims against the current branch before relying on them.

### Initial implementation completed on the design branch

- Removed the shared Button component's forced `!w-auto` class so caller-supplied width utilities can control responsive width.
- Removed the generic `.ab-home-action` width override containing `!important`, while preserving the page-scoped homepage action treatment.
- Updated Input, Select, and Textarea to use React `useId` when callers do not supply an explicit ID, preventing duplicate label/help/error associations when repeated field labels occur.
- Corrected the password visibility control to use the registered central `eyeOff` icon key.
- No stylesheet was added, no dependency was added, and no brand token, font, route, or business rule was changed.

The branch has not yet passed a local production build or browser-based visual/accessibility review. Those checks remain required before the pull request can be considered complete.

## Definition of done for each migrated area

- Existing page and component source inspected before edits.
- Existing shared components and class contracts searched before adding anything.
- No duplicate stylesheet or competing global selector.
- No unnecessary dependencies or duplicated component implementations.
- Existing routes, data flow, authentication, authorization, and business logic preserved.
- Responsive checks include 320px, mobile, tablet, and desktop.
- Keyboard and focus behaviour checked.
- Text and non-text contrast checked against WCAG 2.2 AA.
- Loading, empty, success, error, disabled, and selected states checked where applicable.
- Build and relevant tests pass.
- Diff reviewed for unrelated changes and accidental regressions.

## Rollout sequence

1. Complete the inventory of global styles, shared contracts, and component consumers.
2. Remove verified one-off style overrides and consolidate repeated rules only after checking cascade order and consumers.
3. Resolve the current design-token and component-contract inconsistencies without changing the approved brand.
4. Audit shared shell and navigation components.
5. Audit and improve the most widely reused controls: buttons, links, fields, status feedback, cards, dialogs, and tables.
6. Apply the verified shared components to page families in controlled batches.
7. Run responsive, accessibility, build, and regression checks after each batch.
8. Review the final diff before merge or deployment.

No production deployment is part of this initial design-system foundation change.

### Shared navigation accessibility pass

- The existing mobile navigation is now exposed as a modal dialog while open, with an explicit accessible relationship to its trigger.
- Keyboard focus moves into the menu, remains contained while the dialog is open, and returns to the previously focused control when it closes.
- Escape closes the dialog, and background document scrolling is suspended while the menu is open and restored on close.
- Closed-menu content is removed from keyboard navigation using the native `inert` state; no additional component, stylesheet, or dependency was introduced.
- Browser and assistive-technology verification is still outstanding. Confirm `inert` behaviour and focus handling in the supported browser matrix before treating this area as complete.

### Shared page-header contract correction

- The existing `PageHeader` accepted a `label` prop at multiple call sites but did not render it. The shared component now displays that eyebrow label above the page title using a single semantic token in the existing `design-system.jsx` contract.
- This restores the intended page context on affected pages without changing their route, data, title, subtitle, or page-specific styling. No new stylesheet or dependency was added.


### Shared form validation token correction

- Input, Select, and Textarea now use the existing semantic danger colour roles for invalid borders, focus treatment, validation messages, and required-field indicators instead of hard-coded red utility shades.
- The form controls retain their existing labels, generated IDs, hint/error associations, native disabled behaviour, and component APIs. No palette value, stylesheet, dependency, route, or validation/business rule was changed.
- This is a token-consistency correction; rendered contrast and focus-ring behaviour still require browser verification against the full theme and supported browser matrix.


### Shared modal accessibility and lifecycle correction

- The shared Modal now exposes dialog semantics, a programmatic title association, and a stable accessible name when no title is supplied.
- Focus moves into the open dialog, remains within it during Tab navigation, and returns to the previously focused element after close.
- Escape closes the dialog, background scrolling is locked while open, and the exact prior inline overflow value is restored on cleanup.
- The close callback is kept current without restarting the focus lifecycle on every parent render.
- Existing modal consumers in Quiz and Recall retain their public props and content. Browser and assistive-technology verification remains outstanding.


### Search overlay reliability and accessibility correction

- Search requests now use a monotonically increasing request identifier so a slower earlier response cannot replace results for a newer query or a search panel that has been closed.
- Search controls expose a programmatic search name, and loading and empty-result feedback are announced as status content.
- Result buttons use stable data-derived keys where available, with a deterministic category/index fallback.
- Search entrance and exit motion now respect the operating system's reduced-motion preference.
- Search endpoints, query parameters, category destinations, and result content sanitization remain unchanged.


### Onboarding workflow deduplication

- The initial platform onboarding and service-selection screens now share one option-loading hook and one referral-preserving navigation helper.
- Each screen retains its own backend option source, copy, route behaviour, and layout. The shared hook preserves cancellation on unmount and the existing loading, empty, and error states.
- No second onboarding component, stylesheet, or dependency was introduced; the two screens no longer maintain separate copies of the same fetch and referral-navigation logic.

- The two onboarding screens also render their option cards through one shared `PlatformOptionGrid`, while retaining distinct headings, service-specific styling, endpoint sources, and footer copy.

### Homepage progress indicator semantics

- The Continue Learning rail and curriculum selection cards now expose their visual progress indicators as named progress bars with minimum, maximum, and clamped current values.
- The visual fill uses the same clamped percentage exposed to assistive technology, preventing out-of-range API values from producing inconsistent announcements and rendering.
- Existing progress data, navigation, layout, and styling remain unchanged. No new component, stylesheet, dependency, or business rule was introduced.

### Profile notification switch names

- Each notification preference switch now has a distinct accessible name that identifies its module and delivery channel (in-app, email, or push).
- The existing switch role, checked state, click handler, preference payload, and visual presentation are unchanged.
- This corrects unnamed controls without changing notification behaviour or introducing new UI infrastructure.

### Authentication form and feedback semantics

- Multi-factor authentication and device-approval inputs now have persistent visible labels rather than relying on placeholders alone.
- The security-verification mount points expose a named group, and authentication error messages use alert semantics for prompt announcement.
- The registration consent checkbox now uses the existing primary colour utility for its native accent and focus indicator rather than a hard-coded blue utility.
- Authentication handlers, validation rules, security verification, registration flow, and server interactions are unchanged.

### Dashboard data-group semantics

- Dashboard summaries and chart groupings that previously used an accessible name on a generic container now expose an explicit group role.
- The recent quiz score trend no longer uses image semantics that could hide its individual score and progress information from assistive technology.
- Data, chart components, calculations, layout, and dashboard interactions are unchanged.


### Flashcard keyboard interaction

- Keyboard shortcuts are scoped to the focusable flashcard study region; they do not listen globally or intercept typing, buttons, links, or controls elsewhere on the page.
- Arrow keys navigate and Space flips only when the study region itself has focus.
- Flip animation is disabled when the user requests reduced motion.

### True/false assessment controls

- True/false choices are exposed as a named group.
- Each choice exposes its selected state with `aria-pressed`, while the visible selected treatment remains in place.


### Recall progress indicators

- Shared progress bars expose an accessible name while retaining native `<progress>` semantics.
- Recall XP, accuracy, and topic mastery indicators provide context-specific labels.
- Progress values are normalized before rendering, including invalid numeric inputs.
- Achievement icons expose the achievement name to assistive technology.


### Career Hub FAQ structure and announcements

- The public FAQ region now has a programmatic name associated with its visible heading.
- FAQ loading feedback is exposed as a status announcement.
- The same information-fetch error is announced once in the hero rather than repeated as a second alert in the FAQ region.
- FAQ data, request handling, terms content, routes, and Career Hub workflows are unchanged.


### Tutor marketplace search and result feedback

- The tutor search input now has an accessible name that reflects the active curriculum context (subject or course unit) without changing its visible placeholder or layout.
- The matching tutor count is exposed as a status announcement so assistive-technology users receive feedback when filters change the result set.
- Search filtering, curriculum filters, tutor data, contact actions, and navigation are unchanged.


### Career Hub and tutor profile loading states

- Candidate match checks, opportunity searches, and tutor profile loading now expose their visible progress messages as status announcements.
- Career Hub match and opportunity result containers expose their busy state while data is loading.
- Candidate match scores are converted to finite numeric values before display and announcement, preventing invalid numeric payloads from rendering as `NaN`.
- API calls, matching rules, opportunity filters, profile data, and navigation are unchanged.

### Global typography foundation

- The global type system uses the existing DM Sans body font and DM Serif Display heading font. These approved font tokens remain unchanged.
- The base heading scale now explicitly covers all six semantic heading levels. H1–H3 retain their established responsive sizes; H4–H6 now have defined sizes and line heights instead of relying on browser defaults.
- Buttons and native form controls inherit the surrounding typography so browser-native controls do not silently fall back to a different typeface or size. Existing Tailwind font-size and weight utilities continue to take precedence where a component intentionally defines them.
- Root text scaling is explicitly protected with the standard 100% text-size adjustment setting.
- This is a foundation-level consistency pass, not evidence that every individual component has been visually reviewed. Page-specific typography utilities, rich-text content, data visualisations, editor surfaces, and third-party embeds still require consumer-level review.

### Career Hub employer forms

- Employer registration and vacancy editor loading messages now use status semantics.
- Employer registration fields and vacancy editor fields retain their existing wrapping-label associations. Standalone requirement selectors retain explicit accessible names, and remote-work country options remain grouped by a fieldset and legend.
- Existing required fields, conditional jurisdiction requirements, employer verification gates, compensation policy acknowledgement, terms acceptance, API payloads, and moderation workflow are unchanged.
- Existing error and success feedback remains exposed through alert and status semantics.

### Tutor application and classroom form feedback

- Tutor application initial-load failures now produce a visible alert with a refresh action instead of silently rendering an incomplete form.
- Topic loading is announced, and topic-fetch failures are distinguished from a genuinely empty topic list.
- The current application step is identified with `aria-current="step"`.
- Tutor Dashboard classroom-topic loading and fetch failures now have visible status/error feedback.
- Tutor eligibility, application submission payloads, classroom creation, and topic-selection rules are unchanged.

### Repository-wide coverage inventory

- The current design branch contains 200 JSX/TSX files across `src/pages`, `src/features`, and `src/components`. This is the scope inventory, not a claim that every file has already passed individual review.
- The repository still has one global stylesheet, `src/styles.css`, imported once by `src/main.jsx`. No additional stylesheet was introduced.
- Continue auditing every page family and shared component against the typography foundation, semantic HTML, accessible names, keyboard interaction, focus, responsive reflow, contrast, and loading/empty/error/success/disabled states.
- A page or component is only marked complete after its actual source and consumers have been inspected. Repository-wide completion still requires full coverage, production build and relevant test results, browser checks at narrow/mobile/tablet/desktop widths, keyboard and assistive-technology review, and a final diff/security review.

### Shared file upload feedback

- File uploads now announce successful completion and distinguish an unsuccessful API response from a successful upload.
- File deletion exposes an in-progress state, prevents overlapping delete actions, and announces successful removal.
- The existing 10 MB client-side size check, accepted PDF/image types, upload endpoint, delete endpoint, and callback contract are unchanged.
- The icon-only delete action no longer passes an invalid boolean icon name to the shared Button component.

### Shared toast notification accessibility

- Toast messages now expose status semantics for informational, warning, and success feedback, and alert semantics for errors.
- Dismissal is a separately named native button, so notifications no longer depend on clicking a non-interactive container to close.
- Existing toast message text, type styling, automatic timeout, provider API, and removal behaviour are preserved.

### Shared component feedback and interaction pass

- Profile photo upload now has a visible programmatic label, explicit button types, accessible upload/removal feedback, and reset behaviour after invalid file selection. Existing 2 MB and image MIME restrictions remain unchanged.
- The shared ErrorState exposes its message through alert semantics.
- Accordion triggers now reference their corresponding panel IDs with `aria-controls`, complementing the existing native-button and expanded-state behaviour.
- The shared Card's interactive consumer was inspected: the current programme selector supplies button role, tab focus, pressed state, and Enter/Space handling at the call site. The generic Card API was not changed because most consumers use it as a non-interactive content container.

### Website-wide typography integration and extended coverage pass

- The global font stack now consumes the existing account-level reading-font preference through `--ui-font-family`. The same preference is exposed through Tailwind's global `font-sans` token, so pages and components using `font-sans` do not silently revert to DM Sans when a user selects System Sans, Serif, or Monospace.
- The existing account-level text-size preference now scales the root rem basis through `--ui-font-scale`. This makes the existing 90%, 100%, 110%, and 120% options effective across rem-based utility text and spacing. Fixed-pixel typography utilities are not scaled by this mechanism and remain part of the outstanding visual audit.
- Heading typography remains tied to the established DM Serif Display heading token. Body and control typography use the selected reading font. The default preference remains DM Sans.
- Removed the remaining one-off Open Sans and Outfit utility usage in Recall so that the page follows the same body-font preference as the rest of the platform.
- Audited the main page inventory across public pages, authentication, dashboard/profile, learning notes, quiz, flashcards, Recall, tutor marketplace, classroom, advertising, donations, community, content pages, and Career Hub. High-confidence missing button types were corrected in quiz navigation, past-paper controls, shared layout controls, and classroom onboarding.
- Classroom onboarding now announces level/topic loading, distinguishes topic-fetch errors from an empty topic list, exposes a visible initial-load error with a refresh action, and identifies the current step. The selected level/class/topic sequence and API contract are unchanged.
- Shared chart visuals now expose concise accessible text alternatives. Chart sections no longer point `aria-labelledby` at a missing title when a title is omitted; chart export actions use ordinary group semantics instead of claiming an incomplete ARIA menu interaction.
- Notification panel loading, empty and error states now have announcement semantics. Notification actions use native buttons instead of a clickable `div` with a nested dismiss button, and the trigger references its panel with `aria-controls`.
- The generic toggle's fallback accessible name is now neutral rather than incorrectly assuming every use controls the theme.

### Audit evidence and release boundary

- Source inventory at this branch: 44 page files, 50 feature files, and 106 component files (200 JSX/TSX files total).
- A targeted static source scan was applied to the page, feature, and component files inspected during this pass for missing button types, image alt attributes, one-off font-family utilities, form presence, and live-region semantics. High-confidence findings were followed up in affected files. The inventory count is complete, but this is not a claim that every one of the 200 files has passed a line-by-line or rendered-state review.
- The single global stylesheet remains `src/styles.css`, imported once from `src/main.jsx`. No duplicate stylesheet or framework was added.
- Global typography tokens and preferences have been connected, but the full visual audit is not yet certified. Remaining release checks include rendered typography at all breakpoints, dark/light theme contrast, text resizing at 90–120%, keyboard-only and screen-reader checks, full test suite, production build, and responsive browser review.
- The design branch is one commit behind `main` at the last comparison. Reconcile that change and repeat the diff review before merge.
