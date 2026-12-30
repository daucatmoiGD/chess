// Presentation only: line icons for navigation and page headers.
const PATHS = {
  analysis: '<path d="M4 20V4M4 20h16"/><path d="m7 15 4-5 3 3 5-7"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="4"/><path d="M12 8V4M9 4h6M2.5 13v2M21.5 13v2"/><path d="M9.5 13h.01M14.5 13h.01"/>',
  coach: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  openings: '<path d="M12 6c-2-1.6-5-2-8-1v14c3-1 6-.6 8 1 2-1.6 5-2 8-1V5c-3-1-6-.6-8 1zM12 6v14"/>',
  puzzles: '<path d="M9 4h5v3a2 2 0 1 0 4 0h2v6h-2a2.5 2.5 0 1 0 0 5h2v2h-6v-2a2 2 0 1 0-4 0v2H4v-6h2a2.5 2.5 0 1 0 0-5H4V7h5z"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
};
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
  return t.content.firstChild;
}
