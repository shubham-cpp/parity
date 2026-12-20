import type { ThemeConfig } from 'antd';

/** The palette. Ant Design and our own CSS both read it, so a colour is defined once. */
export const colors = {
  ink: '#15292c',
  muted: '#4b5f61',
  paper: '#f3f7f6',
  surface: '#ffffff',
  line: '#c5d2d0',
  /** The edge of a control, which needs 3:1 against the paper and the surface. */
  control: '#728583',
  accent: '#0a5a60',
  good: '#1b6a43',
  bad: '#9e3a1a',
  /** Behind the words a value came from. */
  source: '#fbe7a1',
} as const;

const fontFamily = "'Public Sans Variable', system-ui, sans-serif";

export const antTheme: ThemeConfig = {
  token: {
    colorPrimary: colors.accent,
    colorLink: colors.accent,
    colorSuccess: colors.good,
    colorError: colors.bad,
    colorErrorBg: colors.surface, // worked out from the dark red, it would be a muddy grey
    colorText: colors.ink,
    colorTextSecondary: colors.muted,
    colorBgLayout: colors.paper,
    colorBgContainer: colors.surface,
    colorBorder: colors.control,
    colorBgSpotlight: colors.ink, // the notes that appear over a page
    fontFamily,
    fontSize: 16,
    borderRadius: 3,
    controlHeight: 44,
  },
  components: {
    Button: { fontWeight: 600, defaultShadow: 'none', primaryShadow: 'none' },
  },
};

const variables = Object.entries({ ...colors, font: fontFamily });

/** The same values as CSS variables, e.g. `var(--accent)`. */
export const rootCss = `:root{${variables.map(([name, value]) => `--${name}:${value}`).join(';')}}`;
