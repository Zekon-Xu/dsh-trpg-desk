window.__ModuleLoader__.load({
  id: '@local/starfield-hud',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const THEME_SOURCE = '@local/starfield-hud';

    /**
     * Alias-token layer stacked over whichever built-in palette is active.
     * Surfaces stay matte and low-contrast; cool blue is reserved for borders,
     * focus, links, and other places the host already treats as accent.
     */
    const TOKENS = {
      // Surfaces
      '--dsw-alias-bg-base': { light: '#f1f6fa', dark: '#060d16' },
      '--dsw-alias-bg-layer-1': { light: '#fbfdff', dark: '#0a1522' },
      '--dsw-alias-bg-layer-2': { light: '#f5f9fc', dark: '#0e1d2c' },
      '--dsw-alias-bg-layer-3': { light: '#edf4f9', dark: '#122539' },
      '--dsw-alias-bg-overlay': { light: '#e3edf5', dark: '#102233' },
      '--dsw-alias-bg-module-platform': { light: '#e8f1f8', dark: '#0b1927' },
      '--dsw-alias-bg-multi-select': { light: '#eaf3fa', dark: '#0d1c2b' },
      '--dsw-alias-bg-document-preview': { light: '#edf4f9', dark: '#07111c' },
      '--dsw-alias-bg-skeleton': { light: 'rgba(9, 41, 60, 0.06)', dark: 'rgba(140, 200, 230, 0.08)' },
      '--dsw-alias-bg-document-selection': { light: 'rgba(49, 151, 194, 0.28)', dark: 'rgba(80, 166, 206, 0.34)' },
      '--dsw-alias-card-fill': { light: '#f6fafd', dark: '#0a1724' },
      '--dsw-alias-card-fill-hover': { light: '#edf5fb', dark: '#0f2132' },
      '--dsw-alias-card-tile-fill': { light: 'rgba(255, 255, 255, 0.55)', dark: 'rgba(125, 199, 232, 0.045)' },

      // Borders
      '--dsw-alias-border-l1': { light: 'rgba(14, 74, 105, 0.07)', dark: 'rgba(125, 199, 232, 0.08)' },
      '--dsw-alias-border-l2': { light: 'rgba(14, 74, 105, 0.12)', dark: 'rgba(125, 199, 232, 0.14)' },
      '--dsw-alias-border-l2-darkmode-thin': { light: 'rgba(14, 74, 105, 0.10)', dark: 'rgba(125, 199, 232, 0.10)' },
      '--dsw-alias-border-l3': { light: 'rgba(14, 74, 105, 0.18)', dark: 'rgba(125, 199, 232, 0.20)' },
      '--dsw-alias-border-l4': { light: 'rgba(14, 74, 105, 0.24)', dark: 'rgba(125, 199, 232, 0.28)' },
      '--dsw-alias-border-selected': { light: 'rgba(9, 109, 142, 0.72)', dark: 'rgba(98, 196, 234, 0.72)' },

      // Ink, focus, and button material
      '--dsw-alias-brand-primary': { light: '#0a1e2d', dark: '#e6f2fc' },
      '--dsw-alias-brand-text': { light: '#081b29', dark: '#e2eef9' },
      '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: '#0a7798', dark: '#58bde6' },
      '--dsw-alias-button-primary-hover': { light: '#17364b', dark: '#f4fbff' },
      '--dsw-alias-button-primary-dimmed': { light: '#cbdbe5', dark: '#2b4052' },
      '--dsw-alias-button-info-fill': { light: '#0b7799', dark: '#429dc5' },
      '--dsw-alias-button-info-hover': { light: '#0a86a8', dark: '#3593b8' },
      '--dsw-alias-button-ghost-active-fill': { light: '#e0eef6', dark: '#0e2234' },
      '--dsw-alias-button-ghost-active-hover': { light: '#d4e6f0', dark: '#122a3f' },
      '--dsw-alias-button-ghost-active-border': { light: '#9bb8c8', dark: '#3e6a82' },
      '--dsw-alias-button-floating-fill': { light: '#fbfdff', dark: '#0d1d2c' },
      '--dsw-alias-button-floating-hover': { light: '#eef5fa', dark: '#112536' },
      '--dsw-alias-button-elevated-fill': { light: '#fbfdff', dark: '#132b3d' },
      '--dsw-alias-appearance-selected-fill': { light: '#e2f0f8', dark: '#0d2234' },
      '--dsw-alias-appearance-selected-border': { light: '#146c8b', dark: '#5db9df' },
      '--dsw-alias-interactive-bg-hover': { light: 'rgba(11, 100, 134, 0.055)', dark: 'rgba(125, 199, 232, 0.065)' },
      '--dsw-alias-interactive-bg-active': { light: 'rgba(11, 100, 134, 0.10)', dark: 'rgba(125, 199, 232, 0.11)' },
      '--dsw-alias-interactive-bg-hover-solid': { light: '#eef6fb', dark: '#0f2132' },
      '--dsw-alias-interactive-bg-hover-accent': { light: 'rgba(11, 100, 134, 0.14)', dark: 'rgba(125, 199, 232, 0.16)' },

      // Text hierarchy
      '--dsw-alias-label-primary': { light: '#0c1e2c', dark: '#d7e5f1' },
      '--dsw-alias-label-primary-bluish': { light: '#0d3149', dark: '#deedfa' },
      '--dsw-alias-label-primary-dimmed': { light: '#142f40', dark: '#c2d4e4' },
      '--dsw-alias-label-primary-foreground': { light: '#f7fcff', dark: '#06131d' },
      '--dsw-alias-label-primary-inverted': { light: '#f7fcff', dark: '#0a1b29' },
      '--dsw-alias-label-secondary': { light: '#465e70', dark: '#94a9bc' },
      '--dsw-alias-label-tertiary': { light: '#4f6577', dark: '#8298ab' },
      '--dsw-alias-label-caption': { light: '#50677a', dark: '#7e93a6' },
      '--dsw-alias-label-dimmed': { light: '#c6d6e1', dark: '#263a4c' },
      '--dsw-alias-label-shimmer': { light: 'rgba(10, 30, 44, 0.28)', dark: 'rgba(230, 242, 252, 0.35)' },
      '--dsw-alias-menu-icon': { light: '#2a485b', dark: '#bed2e2' },
      '--dsw-alias-label-document-preview': { light: '#50697b', dark: '#93a9bc' },
      '--dsw-alias-label-deep-diving': { light: '#0c5d7e', dark: '#73b7d6' },
      '--dsw-alias-label-deep-diving-shimmer': { light: '#0a7ca3', dark: '#8bd3f2' },
      '--dsw-alias-link': { light: '#0a6587', dark: '#7ccdf0' },

      // Markdown and code wells
      '--dsw-alias-markdown-code-block': { light: '#edf5fb', dark: '#07111c' },
      '--dsw-alias-markdown-code-block-banner': { light: '#e6f1f8', dark: '#0a1826' },
      '--dsw-alias-markdown-code-segment-selected': { light: '#fbfdff', dark: '#102638' },
      '--dsw-alias-markdown-code-segment-unselected': { light: '#e9f2f8', dark: '#0b1a28' },
      '--dsw-alias-markdown-inline-code': { light: '#e9f2f8', dark: '#0e1f30' },
      '--dsw-alias-markdown-placeholder': { light: '#e5eff6', dark: '#0a1724' },
      '--dsw-alias-markdown-tag': { light: '#e7f1f8', dark: '#0b1b2a' },
      '--dsw-alias-markdown-citation': { light: '#e3eef7', dark: '#0f2132' },

      // Shell, sidebar, and named surfaces
      '--dsw-specific-sidebar-fill': { light: '#e7f0f7', dark: '#07121d' },
      '--dsw-specific-sidebar-nav-item-active': { light: '#dbeaf4', dark: '#0c2134' },
      '--dsw-specific-sidebar-nav-item-active-accent': { light: '#c9e3f1', dark: '#12344c' },
      '--dsw-specific-selector': { light: '#e8f2f9', dark: '#0d1d2d' },
      '--dsw-specific-tip': { light: '#e8f2f9', dark: '#0d1d2d' },
      '--dsw-specific-input-major': { light: '#fbfdff', dark: '#081522' },
      '--dsw-specific-login-input': { light: '#f5fafd', dark: '#0b1a28' },
      '--dsw-specific-guide-hero': { light: '#dce8f0', dark: '#334a5d' },
      '--dsw-specific-bubble': { light: '#e2f1fb', dark: '#0e2638' },
      '--dsw-specific-bubble-highlight': { light: '#c9e5f7', dark: '#15425d' },
      '--dsw-specific-menu': { light: 'rgba(244, 250, 254, 0.94)', dark: 'rgba(8, 20, 33, 0.94)' },
      '--dsw-menu-surface-fill': { light: 'rgba(248, 252, 255, 0.82)', dark: 'rgba(7, 16, 27, 0.78)' },
      '--dsw-alias-menu-group-header-fill': { light: 'rgba(238, 246, 251, 0.95)', dark: 'rgba(8, 20, 33, 0.95)' },

      // Scrollbars
      '--dsw-alias-scrollbar-bg-l1': { light: '#c9dae6', dark: '#1b3043' },
      '--dsw-alias-scrollbar-bg-l2': { light: '#c1d4e1', dark: '#20374b' },
      '--dsw-alias-scrollbar-hover-l1': { light: '#afc7d8', dark: '#28445b' },
      '--dsw-alias-scrollbar-hover-l2': { light: '#a3bdcf', dark: '#2f4e67' },

      // Accent states
      '--dsw-alias-state-business-primary': { light: '#096d8e', dark: '#62c4ea' },
      '--dsw-alias-state-business-tertiary': { light: '#d8eef8', dark: '#0f2d40' },
      '--dsw-alias-state-error-primary': { light: '#c21515', dark: '#f25a5a' },
      '--dsw-alias-state-idle-primary': { light: '#9bb4c6', dark: '#3a5569' },
      '--dsw-alias-trajectory-accent': { light: '#0a86ad', dark: '#4fb5dd' },
      '--dsw-alias-chart-messages': { light: '#0d85aa', dark: '#4aa6d1' },
      '--dsw-alias-chart-system': { light: '#6d8496', dark: '#6e8ea8' },

      // Dark floating material
      '--dsw-alias-toast-bg': { light: '#0c2234', dark: '#0c2234' },
      '--dsw-alias-toast-label': { light: '#f2f9ff', dark: '#f2f9ff' },
      '--dsw-alias-toast-action': { light: '#7cd0f0', dark: '#7cd0f0' },
      '--dsw-alias-tooltip-bg': { light: '#0f2435', dark: '#0f2435' },
      '--dsw-alias-hovercard-bg': { light: '#091a29', dark: '#091a29' },

      // Illustration layers
      '--dsw-alias-illustration-background': { light: '#e5eff7', dark: '#0a1826' },
      '--dsw-alias-illustration-backing': { light: '#bfd5e3', dark: '#183247' },
      '--dsw-alias-illustration-detail': { light: '#b0cbdb', dark: '#35566f' },
      '--dsw-alias-illustration-surface': { light: '#dfeaf2', dark: '#1a3448' },
      '--dsw-alias-illustration-inset': { light: '#dfeaf2', dark: '#183247' },
      '--dsw-alias-illustration-shadow': { light: '#dfeaf2', dark: '#183247' },
    };

    const CSS = String.raw`
.dsh-starfield-hud {
  position: absolute;
  /* The host reserves chrome for Windows caption controls and the macOS
     traffic-light strip. Start below it and fade the light in so no clipped
     seam appears; both variables resolve to 0px on the Web client. */
  inset: var(--dsh-frame-chrome-top, var(--dsh-frame-top-clearance, 0px)) 0 0 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  --dsh-starfield-cyan: var(--dsw-alias-state-business-primary);
  --dsh-starfield-blue: var(--dsw-alias-brand-primary-new-colorprimary-new-color);
  --dsh-starfield-violet: var(--dsw-alias-state-done-primary);
  --dsh-starfield-glow-one: color-mix(in srgb, var(--dsh-starfield-cyan) 32%, transparent);
  --dsh-starfield-glow-two: color-mix(in srgb, var(--dsh-starfield-violet) 22%, transparent);
  --dsh-starfield-glow-three: color-mix(in srgb, var(--dsh-starfield-blue) 22%, transparent);
  --dsh-starfield-beam: color-mix(in srgb, var(--dsh-starfield-cyan) 12%, transparent);
  --dsh-starfield-beam-core: color-mix(in srgb, var(--dsh-starfield-cyan) 26%, transparent);
  --dsh-starfield-rail-base: color-mix(in srgb, var(--dsh-starfield-cyan) 26%, transparent);
  --dsh-starfield-rail-bright: color-mix(in srgb, var(--dsh-starfield-cyan) 68%, transparent);
  --dsh-starfield-rail-violet: color-mix(in srgb, var(--dsh-starfield-violet) 52%, transparent);
}

.dsh-starfield-hud[data-scheme='light'] {
  --dsh-starfield-glow-one: color-mix(in srgb, var(--dsh-starfield-blue) 16%, transparent);
  --dsh-starfield-glow-two: color-mix(in srgb, var(--dsh-starfield-violet) 10%, transparent);
  --dsh-starfield-glow-three: color-mix(in srgb, var(--dsh-starfield-cyan) 11%, transparent);
  --dsh-starfield-beam: color-mix(in srgb, var(--dsh-starfield-cyan) 5%, transparent);
  --dsh-starfield-beam-core: color-mix(in srgb, var(--dsh-starfield-cyan) 11%, transparent);
  --dsh-starfield-rail-base: color-mix(in srgb, var(--dsh-starfield-cyan) 20%, transparent);
  --dsh-starfield-rail-bright: color-mix(in srgb, var(--dsh-starfield-cyan) 50%, transparent);
  --dsh-starfield-rail-violet: color-mix(in srgb, var(--dsh-starfield-violet) 38%, transparent);
}

/* Fade the top edge below window chrome, then keep the central reading area
   calmer while the light stays stronger at the frame edges. The alpha-only
   masks multiply together because the masked boxes are nested. */
.dsh-starfield-hud__ambient {
  position: absolute;
  inset: 0;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 72px);
  mask-image: linear-gradient(to bottom, transparent 0, #000 72px);
}

.dsh-starfield-hud__ambient-core {
  position: absolute;
  inset: 0;
  -webkit-mask-image: radial-gradient(
    ellipse 38% 32% at 50% 48%,
    rgba(0, 0, 0, 0.22) 0%,
    rgba(0, 0, 0, 0.36) 58%,
    #000 100%
  );
  mask-image: radial-gradient(
    ellipse 38% 32% at 50% 48%,
    rgba(0, 0, 0, 0.22) 0%,
    rgba(0, 0, 0, 0.36) 58%,
    #000 100%
  );
}

.dsh-starfield-hud__glow {
  position: absolute;
  border-radius: 50%;
}

.dsh-starfield-hud__glow--one {
  top: -30vmax;
  right: -18vmax;
  width: 58vmax;
  height: 58vmax;
  background: radial-gradient(circle at center, var(--dsh-starfield-glow-one) 0%, transparent 66%);
  animation: dsh-starfield-glow-one 28s ease-in-out infinite alternate;
}

.dsh-starfield-hud__glow--two {
  bottom: -28vmax;
  left: -22vmax;
  width: 54vmax;
  height: 54vmax;
  background: radial-gradient(circle at center, var(--dsh-starfield-glow-two) 0%, transparent 66%);
  animation: dsh-starfield-glow-two 36s ease-in-out infinite alternate;
}

.dsh-starfield-hud__glow--three {
  top: 28%;
  right: -20vmax;
  width: 46vmax;
  height: 46vmax;
  background: radial-gradient(circle at center, var(--dsh-starfield-glow-three) 0%, transparent 66%);
  animation: dsh-starfield-glow-three 46s ease-in-out infinite alternate;
}

@keyframes dsh-starfield-glow-one {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(-6vw, 5vh, 0) scale(1.07);
  }
}

@keyframes dsh-starfield-glow-two {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(6vw, -4vh, 0) scale(1.08);
  }
}

@keyframes dsh-starfield-glow-three {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(-5vw, -6vh, 0) scale(1.05);
  }
}

.dsh-starfield-hud__beam {
  position: absolute;
  top: -30vh;
  bottom: -30vh;
  left: 0;
  width: clamp(220px, 38vw, 720px);
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--dsh-starfield-beam) 30%,
    var(--dsh-starfield-beam-core) 50%,
    var(--dsh-starfield-beam) 70%,
    transparent 100%
  );
  opacity: 0;
  transform: translateX(-75vw) skewX(-14deg);
  animation: dsh-starfield-beam 34s linear infinite;
}

@keyframes dsh-starfield-beam {
  0%,
  6% {
    transform: translateX(-75vw) skewX(-14deg);
    opacity: 0;
  }
  10% {
    opacity: 0.82;
  }
  32% {
    transform: translateX(135vw) skewX(-14deg);
    opacity: 0.82;
  }
  36%,
  100% {
    transform: translateX(135vw) skewX(-14deg);
    opacity: 0;
  }
}

.dsh-starfield-hud__rail {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--dsh-starfield-rail-base) 12%,
    var(--dsh-starfield-rail-base) 88%,
    transparent 100%
  );
}

.dsh-starfield-hud__runner {
  position: absolute;
  top: 0;
  left: 0;
  height: 1px;
}

.dsh-starfield-hud__runner--one {
  width: clamp(120px, 20vw, 320px);
  background: linear-gradient(90deg, transparent, var(--dsh-starfield-rail-bright), transparent);
  box-shadow: 0 0 9px var(--dsh-starfield-rail-bright);
  animation: dsh-starfield-rail-right 17s linear infinite;
  animation-delay: -4s;
}

.dsh-starfield-hud__runner--two {
  width: clamp(70px, 11vw, 180px);
  background: linear-gradient(90deg, transparent, var(--dsh-starfield-rail-violet), transparent);
  box-shadow: 0 0 9px var(--dsh-starfield-rail-violet);
  animation: dsh-starfield-rail-left 26s linear infinite;
  animation-delay: -8s;
}

@keyframes dsh-starfield-rail-right {
  from {
    transform: translateX(-40vw);
  }
  to {
    transform: translateX(120vw);
  }
}

@keyframes dsh-starfield-rail-left {
  from {
    transform: translateX(120vw);
  }
  to {
    transform: translateX(-40vw);
  }
}

@media (max-width: 768px) {
  .dsh-starfield-hud__ambient-core {
    -webkit-mask-image: none;
    mask-image: none;
  }

  .dsh-starfield-hud__glow--one,
  .dsh-starfield-hud__glow--two {
    width: 42vmax;
    height: 42vmax;
    opacity: 0.72;
    animation-duration: 44s;
    will-change: auto;
  }

  .dsh-starfield-hud__glow--three,
  .dsh-starfield-hud__beam,
  .dsh-starfield-hud__runner--two {
    display: none;
  }

  .dsh-starfield-hud__runner--one {
    box-shadow: 0 0 4px var(--dsh-starfield-rail-bright);
    animation-duration: 24s;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dsh-starfield-hud__glow,
  .dsh-starfield-hud__beam,
  .dsh-starfield-hud__runner {
    animation: none;
  }

  .dsh-starfield-hud__beam,
  .dsh-starfield-hud__runner {
    display: none;
  }
}

@media (prefers-contrast: more) {
  .dsh-starfield-hud__glow,
  .dsh-starfield-hud__beam,
  .dsh-starfield-hud__rail {
    display: none;
  }
}

@media print {
  .dsh-starfield-hud {
    display: none;
  }
}
`;

    function HudFrame({ useTheme }) {
      const scheme = useTheme(snapshot => snapshot.active.colorScheme);
      return h(
        'div',
        {
          className: 'dsh-starfield-hud',
          'data-scheme': scheme,
          'aria-hidden': 'true',
          style: { pointerEvents: 'none' },
        },
        h('style', null, CSS),
        h(
          'div',
          { className: 'dsh-starfield-hud__ambient' },
          h(
            'div',
            { className: 'dsh-starfield-hud__ambient-core' },
            h('div', { className: 'dsh-starfield-hud__glow dsh-starfield-hud__glow--one' }),
            h('div', { className: 'dsh-starfield-hud__glow dsh-starfield-hud__glow--two' }),
            h('div', { className: 'dsh-starfield-hud__glow dsh-starfield-hud__glow--three' }),
            h('div', { className: 'dsh-starfield-hud__beam' }),
          ),
        ),
        h(
          'div',
          { className: 'dsh-starfield-hud__rail' },
          h('div', { className: 'dsh-starfield-hud__runner dsh-starfield-hud__runner--one' }),
          h('div', { className: 'dsh-starfield-hud__runner dsh-starfield-hud__runner--two' }),
        ),
      );
    }

    return {
      inject: ['slots', 'theme'],
      apply(ctx) {
        ctx.effect(
          () => ctx.theme.overrideTokens(THEME_SOURCE, TOKENS),
          'starfield-hud: theme token layer',
        );
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'starfield-hud',
          order: -100,
        }, HudFrame));
      },
    };
  },
});
