import type { RenderPreferences } from '../core/bridge';
type Palette = [
  background: string,
  foreground: string,
  heading: string,
  accent: string,
  panel: string,
  border: string,
  font?: string,
];
const light: Record<string, Palette> = {
  'github-light': ['#ffffff', '#24292f', '#1f2328', '#0969da', '#f6f8fa', '#d0d7de'],
  'classic-serif': ['#fffdf8', '#302c28', '#291e14', '#824821', '#f4eee3', '#d6c9b9', 'Georgia'],
  'academic-paper': [
    '#fffffc',
    '#202423',
    '#122d39',
    '#285879',
    '#f1f4f3',
    '#c4ced0',
    'Times New Roman',
  ],
  'tech-spec': ['#fbfcff', '#202a39', '#121f34', '#274bb2', '#edf2f9', '#bfccdf'],
  'apple-hig-light': ['#fff', '#252528', '#17171a', '#0064c9', '#f5f5f7', '#d5d5da'],
  'editorial-magazine': ['#fffcf6', '#302924', '#30151b', '#982941', '#f4eadf', '#ddc9bd', 'Georgia'],
  'minimal-zen': ['#f8fbf6', '#303c32', '#203625', '#406b42', '#ecf2e8', '#c9d3c4'],
  'nord-light': ['#eceff4', '#2e3440', '#313a4a', '#355c7a', '#e5e9f0', '#b9c2cf'],
  'solarized-light': ['#fdf6e3', '#475b60', '#3b5157', '#11657e', '#eee8d5', '#cbbfa6'],
  'catppuccin-latte': ['#eff1f5', '#4c4f69', '#333750', '#5e37a7', '#e6e9ef', '#bcc0cc'],
  'gruvbox-light': ['#fbf1c7', '#3c3836', '#342c26', '#8f361f', '#ebdbb2', '#cbbb99'],
  'sepia-reading': ['#f6ecd8', '#453a2c', '#34271c', '#7a4826', '#ebe0c9', '#cbbd9f', 'Palatino'],
};
const dark: Record<string, Palette> = {
  'github-dark': ['#0d1117', '#e6edf3', '#f0f6fc', '#79b8ff', '#161b22', '#38404a'],
  'apple-hig-dark': ['#1c1c1e', '#f5f5f7', '#fff', '#76baff', '#29292c', '#48484a'],
  'nord-dark': ['#2e3440', '#e5e9f0', '#eceff4', '#88c0d0', '#3b4252', '#596576'],
  'solarized-dark': ['#002b36', '#b7c8c9', '#dae5df', '#6bc3dc', '#073642', '#45636a'],
  'catppuccin-mocha': ['#1e1e2e', '#cdd6f4', '#e2e7fd', '#cba6f7', '#313244', '#515269'],
  dracula: ['#282a36', '#f8f8f2', '#fff', '#bd93f9', '#343746', '#606477'],
  'tokyo-night': ['#1a1b26', '#c0caf5', '#dae2ff', '#7aa2f7', '#24283b', '#494e69'],
  'one-dark': ['#282c34', '#d6dbe5', '#f0f1f4', '#75bbec', '#21252b', '#515866'],
  'gruvbox-dark': ['#282828', '#ebdbb2', '#fbf1c7', '#fabd2f', '#363330', '#62594e'],
  'rose-pine': ['#191724', '#e0def4', '#f3ecff', '#ebbcba', '#26233a', '#524f67'],
};
export const themes = { ...light, ...dark };
export function applyTheme(prefs: RenderPreferences, systemDark: boolean) {
  const key = prefs.theme === 'system' ? (systemDark ? 'github-dark' : 'github-light') : prefs.theme;
  const [bg, fg, heading, accent, panel, border, font] = themes[key] ?? light['github-light'];
  const root = document.documentElement;
  root.dataset.theme = key;
  root.style.colorScheme = Object.hasOwn(dark, key) ? 'dark' : 'light';
  const vars = {
    bg,
    fg,
    heading,
    accent,
    border,
    'code-bg': panel,
    'table-header': panel,
    'font-sans': prefs.bodyFont === 'system-ui' && font ? font : prefs.bodyFont,
    'font-cjk': prefs.chineseFont,
    'font-mono': prefs.codeFont,
    'content-max-width': prefs.contentWidth ? `${prefs.contentWidth}px` : '100%',
    zoom: String(Math.max(0.5, Math.min(2, prefs.zoom))),
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--iv-${name}`, value);
  root.classList.toggle('line-numbers', prefs.lineNumbers);
  root.classList.toggle('wrap-code', prefs.wrapCode);
  return Object.hasOwn(dark, key);
}
