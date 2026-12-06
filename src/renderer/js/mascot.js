export function mascot(options = {}) {
  const size = Number(options.size) || 180;
  const mood = ['calm', 'happy', 'focus', 'sleepy'].includes(options.mood) ? options.mood : 'calm';
  const variant = options.variant === 'glasses' ? 'mascot--glasses' : '';
  const className = `mascot mascot--${mood}${variant ? ` ${variant}` : ''}${options.className ? ` ${options.className}` : ''}`;
  return `<svg class="${className}" width="${size}" height="${Math.round(size * 0.95)}" viewBox="0 0 220 210" fill="none" role="img" aria-label="Архивариус — облачко с листиком, хранитель вашего дня">
  <ellipse class="mascot__shadow" cx="112" cy="194" rx="56" ry="9" fill="currentColor" opacity=".08"/>
  <g class="mascot__float">
    <g class="mascot__cloud">
      <path d="M58 140c-16-10-18-32-2-41-4-16 10-30 26-26 6-17 30-21 42-7 16-12 36-2 38 16 18 2 28 20 18 36 14 12 8 32-8 36-2 16-22 24-36 14-10 14-32 16-42 3-16 9-33-1-32-17-3-4-5-9-4-14Z" fill="#fff" stroke="#14171a" stroke-width="5" stroke-linejoin="round"/>
      <g class="mascot__eyes">
        <ellipse cx="87" cy="111" rx="15" ry="16" fill="#fff" stroke="#14171a" stroke-width="4.5"/>
        <ellipse cx="123" cy="109" rx="14" ry="15" fill="#fff" stroke="#14171a" stroke-width="4.5"/>
        <circle cx="90" cy="114" r="5.8" fill="#14171a"/>
        <circle cx="120" cy="112" r="5.4" fill="#14171a"/>
        <circle cx="92" cy="112" r="1.6" fill="#fff"/>
        <circle cx="122" cy="110" r="1.4" fill="#fff"/>
      </g>
      <g class="mascot__glasses" opacity="0">
        <path d="M72 108h12M130 106h12" stroke="#14171a" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M84 108v-4M136 106v-4" stroke="#14171a" stroke-width="3" stroke-linecap="round"/>
      </g>
      <path class="mascot__mouth" d="M96 141c5 5 13 6 19 3" stroke="#14171a" stroke-width="4" stroke-linecap="round"/>
      <circle class="mascot__blush" cx="68" cy="132" r="6" fill="#f2b2bd" opacity=".55"/>
      <circle class="mascot__blush" cx="144" cy="130" r="5.5" fill="#f2b2bd" opacity=".55"/>
    </g>
    <g class="mascot__hand mascot__hand--left">
      <path d="M62 148c-9 6-17 10-25 12" stroke="#14171a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="35" cy="162" r="8" fill="#fff" stroke="#14171a" stroke-width="4"/>
    </g>
    <g class="mascot__hand mascot__hand--right">
      <path d="M163 143c9 5 15 11 17 18" stroke="#14171a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="182" cy="164" r="8" fill="#fff" stroke="#14171a" stroke-width="4"/>
    </g>
    <g class="mascot__leaf">
      <path d="M43 101c-7-23 5-48 28-58 24-11 52-3 64 16 7-10 22-12 31-4 10 8 8 19-3 24-13 6-28 7-40 4-1-13-11-23-25-23-18 0-31 13-33 31-1 7-2 12-4 16Z" fill="#7be03f" stroke="#14171a" stroke-width="5" stroke-linejoin="round"/>
      <path d="M70 94c3 5 7 8 12 10" stroke="#5dc22b" stroke-width="5" stroke-linecap="round" opacity=".7"/>
      <path d="M65 84c2-12 9-22 19-27" stroke="#a4f274" stroke-width="5" stroke-linecap="round" opacity=".8"/>
      <path d="M146 75c4 0 8-2 12-5" stroke="#5dc22b" stroke-width="4" stroke-linecap="round" opacity=".65"/>
    </g>
    <g class="mascot__spark">
      <path d="M176 54v7M172.5 57.5h7" stroke="#8de24d" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="188" cy="48" r="2.2" fill="#8de24d" opacity=".7"/>
      <circle cx="42" cy="78" r="1.8" fill="#8de24d" opacity=".55"/>
    </g>
  </g>
</svg>`;
}
