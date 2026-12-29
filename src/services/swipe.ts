export interface Point {
  x: number;
  y: number;
}

/** Arrasto para o lado: longo e bem mais horizontal que vertical, para não confundir com rolagem. */
export function swipeDirection(start: Point, end: Point): 'left' | 'right' | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return null;
  return dx > 0 ? 'right' : 'left';
}

/** O gesto não vale em campos nem em faixas que rolam para o lado. */
export function ownsSwipe(target: Element, root: Element): boolean {
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable="true"]')) return true;
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}
