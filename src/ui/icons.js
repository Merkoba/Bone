// Inline SVG icons, drawn with the current text colour
const Icons = {}

Icons.paths = {
  menu: `<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>`,
  back: `<path d="M19 12H5M11 18l-6-6 6-6"/>`,
  forward: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
  reload: `<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  minus: `<path d="M5 12h14"/>`,
  close: `<path d="M6 6l12 12M18 6L6 18"/>`,
  caret: `<path d="M6 9l6 6 6-6"/>`,
  up: `<path d="M6 15l6-6 6 6"/>`,
  down: `<path d="M6 9l6 6 6-6"/>`,
  star: `<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>`,
  download: `<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>`,
  sliders: `<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>`,
  volume: `<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>`,
  volume_off: `<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>`,
  columns: `<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M12 5v14"/>`,
  rows: `<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 12h17"/>`,
}

// SVG markup for an icon
Icons.svg = (name) => {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${Icons.paths[name] || ``}</svg>`
}

// Fill every element that has a data-icon attribute
Icons.fill = (root = document) => {
  for (let el of DOM.els(`[data-icon]`, root)) {
    el.innerHTML = Icons.svg(el.dataset.icon)
  }
}
