// Shows the visitor count. Stays hidden if the counter is not set up, so no made-up number appears.
export async function showVisits(el) {
  try {
    const res = await fetch('api/visits', { method: 'POST' });
    if (!res.ok) return;
    const { count } = await res.json();
    if (!Number.isInteger(count)) return;
    el.textContent = `👥 ${count.toLocaleString('en-US')}`;
    el.title = 'Unique visitors';
    el.setAttribute('aria-label', `${count} unique visitors`);
    el.hidden = false;
  } catch { /* offline or not deployed with the function */ }
}
