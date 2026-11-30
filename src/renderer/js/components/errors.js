export function errorMessage(error, fallback = 'Не удалось выполнить действие') {
  let message = error?.message || (typeof error === 'string' ? error : '');
  if (!message) return fallback;
  message = message
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();
  return message || fallback;
}
