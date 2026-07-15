import { Platform } from 'react-native';

export const Colors = {
  background: '#f7f5f1',
  surface: '#ffffff',
  surfaceMuted: '#efede8',
  text: '#202321',
  textMuted: '#6b706c',
  primary: '#8e1730',
  primaryDark: '#681024',
  success: '#168b5a',
  warning: '#b66a00',
  danger: '#b3263d',
  border: '#dedbd4',
  shadow: '#251b1e',
};

export const Fonts = Platform.select({
  ios: { sans: 'System', serif: 'Georgia', rounded: 'System', mono: 'Menlo' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: { sans: 'system-ui, sans-serif', serif: 'Georgia, serif', rounded: 'system-ui, sans-serif', mono: 'monospace' },
});

export const Spacing = { xs: 6, sm: 10, md: 16, lg: 22, xl: 30 };
