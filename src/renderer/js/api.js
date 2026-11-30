const bridge = window.biblioteka;

if (!bridge) {
  throw new Error('Мост приложения недоступен. Запустите Biblioteka через Electron.');
}

export const api = bridge;
export default bridge;
