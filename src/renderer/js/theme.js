export function applyTheme(theme) {
  const value = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = value;
  document.documentElement.style.colorScheme = value;
}

export function themeIcon(source) {
  if (source === 'light') return 'sun';
  if (source === 'dark') return 'moon';
  return 'monitor';
}

export function themeLabel(source) {
  if (source === 'light') return 'Светлая тема';
  if (source === 'dark') return 'Тёмная тема';
  return 'Как в системе';
}
