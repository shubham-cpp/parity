import type { ThemeConfig } from 'antd';

/**
 * The palette. Ant Design and our own CSS both read it, so a colour is defined once. Teal acts,
 * yellow is what the policy says, and the rest are states. `docs/design.md` says when to use each
 * one.
 */
export const colors = {
  ink: '#161c1d',
  body: '#4c5658',
  soft: '#667072',
  ground: '#ffffff',
  /** Behind a document or a quiet note. */
  tray: '#f7f9f9',
  fill: '#f0f3f2',
  'fill-hover': '#e7ebea',
  'fill-press': '#dce2e1',
  line: '#e4e8e7',
  /** The edge of a control, which needs 3:1 against what is around it. */
  control: '#7f8a8a',
  teal: '#0a5a60',
  'teal-hover': '#0d6f76',
  'teal-press': '#084a4f',
  'teal-tint': '#e9f3f3',
  /** Only behind the policy's own words. */
  mark: '#fdebac',
  good: '#1b6a43',
  'good-tint': '#eaf5ef',
  bad: '#a23717',
  'bad-tint': '#fcefea',
  unsure: '#775200',
  'unsure-tint': '#fcf4df',
} as const;

/** The bars on the start page, from their pale end to their foot. Nothing else uses these. */
const light = ['#eef6f5', '#d9eae8', '#cfe4e2', '#b4d4d2', '#9cc6c5', '#7fb3b3'];

const radius = { control: 8, card: 14, tray: 20 };
/** In milliseconds: a change of colour, and something that opens or moves. */
export const motion = { fast: 140, move: 300, ease: 'cubic-bezier(0.16, 1, 0.3, 1)' } as const;
/** Titles and values. Nothing but the wordmark is heavier. */
const medium = 560;

const font = "'Instrument Sans Variable', system-ui, sans-serif";
const float =
  '0 0 0 1px rgb(22 28 29 / 0.07), 0 2px 6px rgb(22 28 29 / 0.05), 0 18px 40px -12px rgb(22 28 29 / 0.2)';
const pressable = 'inset 0 1px 0 rgb(255 255 255 / 0.14), 0 1px 2px rgb(8 74 79 / 0.3)';
const focused = `0 0 0 4px ${colors['teal-tint']}`;

export const antTheme: ThemeConfig = {
  token: {
    colorPrimary: colors.teal,
    colorPrimaryHover: colors['teal-hover'],
    colorPrimaryActive: colors['teal-press'],
    colorPrimaryBg: colors['teal-tint'],
    colorLink: colors.teal,
    colorLinkHover: colors['teal-hover'],
    colorLinkActive: colors['teal-press'],
    colorSuccess: colors.good,
    colorError: colors.bad,
    colorErrorBg: colors['bad-tint'],
    colorErrorBorder: 'transparent',
    colorErrorHover: colors.bad,
    colorText: colors.ink,
    colorTextSecondary: colors.body,
    colorTextTertiary: colors.soft,
    colorTextPlaceholder: colors.soft,
    colorBgLayout: colors.ground,
    colorBgContainer: colors.ground,
    colorBgContainerDisabled: colors.fill,
    colorBorder: colors.control,
    colorBorderSecondary: colors.line,
    colorBgSpotlight: colors.ink, // the notes that appear over a page
    fontFamily: font,
    fontSize: 15,
    lineHeight: 1.6,
    fontWeightStrong: medium,
    borderRadius: radius.control,
    borderRadiusLG: radius.card,
    controlHeight: 44,
    boxShadowSecondary: float,
    motionDurationFast: `${motion.fast}ms`,
    motionDurationMid: `${motion.fast}ms`,
    motionDurationSlow: `${motion.move}ms`,
    motionEaseOut: motion.ease,
    motionEaseOutCirc: motion.ease,
  },
  components: {
    Alert: { withDescriptionIconSize: 20, withDescriptionPadding: '16px 20px' },
    Button: {
      fontWeight: medium,
      paddingInline: 17,
      defaultShadow: 'none',
      primaryShadow: pressable,
      defaultHoverBg: colors.fill,
      defaultHoverColor: colors.ink,
      defaultHoverBorderColor: colors.control,
      defaultActiveBg: colors['fill-press'],
      defaultActiveColor: colors.ink,
      defaultActiveBorderColor: colors.control,
      linkHoverBg: colors['teal-tint'],
    },
    Input: {
      paddingInline: 13,
      hoverBorderColor: colors.ink,
      activeBorderColor: colors.teal,
      activeShadow: focused,
      errorActiveShadow: focused,
    },
  },
};

const pixels = (values: Record<string, number>, name: string) =>
  Object.entries(values).map(([key, value]) => [`${name}-${key}`, `${value / 16}rem`]);

const variables = [
  ...Object.entries({ ...colors, font, medium, float, pressable, focused, ease: motion.ease }),
  ['small', `400 0.8125rem/1.125rem ${font}`],
  ['text', `400 0.875rem/1.25rem ${font}`],
  ...light.map((color, index) => [`light-${index + 1}`, color]),
  ...pixels(radius, 'r'),
  ['fast', `${motion.fast}ms`],
  ['move', `${motion.move}ms`],
];

/** The same values as CSS variables, e.g. `var(--teal)`. */
export const rootCss = `:root{${variables.map(([name, value]) => `--${name}:${String(value)}`).join(';')}}`;
