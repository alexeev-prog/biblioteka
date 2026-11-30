export const ACCENT_KEYS = Object.freeze(['green', 'blue', 'violet', 'orange']);

export const ACCENTS = Object.freeze({
  green: { label: 'Зелёный', hex: '#55c41e' },
  blue: { label: 'Синий', hex: '#3b6ef0' },
  violet: { label: 'Фиолетовый', hex: '#7c4de2' },
  orange: { label: 'Янтарный', hex: '#d98916' }
});

export function normalizeAccent(value) {
  return ACCENT_KEYS.includes(value) ? value : 'green';
}
