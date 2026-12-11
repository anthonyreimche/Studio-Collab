// A plain stand-in for Safelight's UI kit (api.ui): real elements, no styling,
// so a test can find controls by role and label and drive them.

import * as React from "react";
import type { Host, Kit } from "../../src/rt";
import type { CanvasTool } from "../../src/safelight";

export const confirmed: { titles: string[]; answer: boolean } = { titles: [], answer: true };

export const fakeUi: Kit = {
  Button: ({ variant: _v, size: _s, active: _a, full: _f, children, ...rest }) => <button {...rest}>{children}</button>,
  Select: ({ value, onChange, options, ariaLabel }) => (
    <select value={value} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value)}>
      {(options ?? []).map((o) => (
        <option key={o.value} value={o.value}>
          {String(o.label)}
        </option>
      ))}
    </select>
  ),
  TextInput: ({ value, onChange, ...rest }) => <input value={value} onChange={(e) => onChange(e.target.value)} {...rest} />,
  Toggle: ({ checked, onChange, label, ariaLabel }) => (
    <label>
      <input type="checkbox" checked={checked} aria-label={ariaLabel} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  ),
  SegmentedControl: ({ value, onChange, options }) => (
    <div role="group">
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  ),
  Field: ({ label, hint, children }) => (
    <div>
      {label != null && <span>{label}</span>}
      {children}
      {hint != null && <p>{hint}</p>}
    </div>
  ),
  Section: ({ title, right, children }) => (
    <section>
      <h3>{title}</h3>
      {right}
      {children}
    </section>
  ),
  Card: ({ children }) => <div>{children}</div>,
  ColourMark: ({ colour, filled }) => <span data-mark={colour} data-filled={filled ? "true" : "false"} />,
  Badge: ({ children }) => <span>{children}</span>,
  Text: ({ tone = "primary", size = "sm", mono, truncate, selectable, role, title, children }) => (
    <span
      role={role}
      title={title}
      data-tone={tone}
      data-size={size}
      data-mono={mono ? "" : undefined}
      data-truncate={truncate ? "" : undefined}
      data-selectable={selectable ? "" : undefined}
    >
      {children}
    </span>
  ),
  List: ({ children, ariaLabel }) => <ol aria-label={ariaLabel}>{children}</ol>,
  ListRow: ({ label, detail, selected, dimmed, actions, onRemove, removeLabel, onMouseEnter: _e, onMouseLeave: _l, leading: _d, ...rest }) => (
    <li data-selected={selected ? "" : undefined} data-dimmed={dimmed ? "" : undefined}>
      <button {...rest}>{label}</button>
      {detail != null && <span>{detail}</span>}
      {(actions ?? []).map((a) => (
        <button key={a.label} aria-label={a.label} title={a.title} disabled={a.disabled} aria-pressed={a.pressed} onClick={() => a.onClick()}>
          {a.icon ?? a.label}
        </button>
      ))}
      {onRemove && (
        <button aria-label={removeLabel ?? "Remove"} onClick={() => onRemove()}>
          ✕
        </button>
      )}
    </li>
  ),
  Stack: ({ children }) => <div>{children}</div>,
  Row: ({ children }) => <div>{children}</div>,
  tokens: {
    surface0: "var(--color-surface-0)",
    surface1: "var(--color-surface-1)",
    surface2: "var(--color-surface-2)",
    surface3: "var(--color-surface-3)",
    surface4: "var(--color-surface-4)",
    border: "var(--color-border)",
    borderSubtle: "var(--color-border-subtle)",
    textPrimary: "var(--color-text-primary)",
    textSecondary: "var(--color-text-secondary)",
    textMuted: "var(--color-text-muted)",
    accent: "var(--color-accent)",
    accentHover: "var(--color-accent-hover)",
    sliderFill: "var(--color-slider-fill)",
    rating: "var(--color-rating)",
    labelRed: "var(--color-label-red)",
    labelYellow: "var(--color-label-yellow)",
    labelGreen: "var(--color-label-green)",
    labelBlue: "var(--color-label-blue)",
    labelPurple: "var(--color-label-purple)",
    white: "var(--color-white)",
    fontMono: "var(--font-mono)",
    fontCode: "var(--font-code)",
    text2xs: "var(--sl-text-2xs)",
    textXs: "var(--sl-text-xs)",
    textSm: "var(--sl-text-sm)",
    headingCase: "var(--sl-heading-case)",
    headingTracking: "var(--sl-heading-tracking)",
    shadowMenu: "var(--shadow-menu)",
    shadowOverlay: "var(--shadow-overlay)",
    scrim: "var(--color-scrim)",
    warning: "var(--color-warning)",
    danger: "var(--color-danger)",
    rowSelected: "var(--sl-row-selected)",
  },
  confirmDialog: async ({ title }) => {
    confirmed.titles.push(title);
    return confirmed.answer;
  },
};

/** The canvas tool held through fakeHost, as core's canvas would hold it. */
export const canvas: { tool: CanvasTool | null; listeners: Set<() => void> } = { tool: null, listeners: new Set() };

/** Develop's canvas mapped 1:1 onto a 100 px square, and plain badges. */
export const fakeHost: Host = {
  develop: {
    useDevelopOverlay: () => ({
      rect: { x: 0, y: 0, w: 100, h: 100 },
      imageRect: { x: 0, y: 0, w: 100, h: 100 },
      nonce: 0,
      toScreen: (u, v) => ({ x: u * 100, y: v * 100 }),
      toImage: (x, y) => ({ x: x / 100, y: y / 100 }),
      radiusToScreen: null,
      radiusToImage: null,
      region: null,
      imageAspect: 1,
      zoomScale: 1,
    }),
    framePoint: (_el, x, y) => ({ x, y }),
    HandleDot: ({ at, selected, hot }) => (
      <circle data-dot="" cx={at.x} cy={at.y} data-selected={selected ? "" : undefined} data-hot={hot ? "" : undefined} />
    ),
    setCanvasTool: (tool) => {
      canvas.tool = tool;
      for (const l of canvas.listeners) l();
    },
    useCanvasToolHeld: () =>
      React.useSyncExternalStore(
        (l) => (canvas.listeners.add(l), () => canvas.listeners.delete(l)),
        () => canvas.tool !== null,
      ),
  },
  components: {
    ThumbnailBadge: ({ children, title, short }) => (
      <span data-badge="" data-short={short} title={title}>
        {children}
      </span>
    ),
  },
  cursors: { resolve: (token) => token },
};
