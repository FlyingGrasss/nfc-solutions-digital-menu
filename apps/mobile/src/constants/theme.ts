import { Platform } from 'react-native';

export const Colors = {
  background: '#fef1e8',
  surface: '#fff4ea',
  surfaceMuted: '#f7e4d9',
  text: '#3a0e11',
  textMuted: '#78534f',
  primary: '#7c1024',
  primaryDark: '#530016',
  success: '#2e9e52',
  warning: '#a96b00',
  danger: '#d40924',
  border: '#e7d3ca',
  shadow: '#530016',
};

export const Fonts = Platform.select({
  ios: { sans: 'System', serif: 'Georgia', rounded: 'System', mono: 'Menlo' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: { sans: 'system-ui, sans-serif', serif: 'Georgia, serif', rounded: 'system-ui, sans-serif', mono: 'monospace' },
});

export const Spacing = { xs: 6, sm: 10, md: 16, lg: 22, xl: 30 };
