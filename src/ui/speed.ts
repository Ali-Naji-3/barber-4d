/**
 * Open the site with ?speed at the end of its address to see how long each step of the start took on this device.
 * Marks come from src/main.ts.
 */
export function showSpeed(): void {
  const box = document.createElement('pre'), lines: string[] = [];
  box.id = 'speed'; box.dir = 'ltr';
  document.body.append(box);
  const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;
  let held = 0;
  const watcher = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.entryType === 'longtask') held = Math.max(held, entry.duration);
      else lines.push(`${entry.name.padEnd(24)}${seconds(entry.startTime)}`);
    }
    box.textContent = [...lines, `${'longest hold-up'.padEnd(24)}${held ? seconds(held) : '-'}`, `${innerWidth} x ${innerHeight} @ ${devicePixelRatio}, ${navigator.hardwareConcurrency} cores`].join('\n');
  });
  // One type at a time, because only then does the browser hand over what happened before now.
  for (const type of ['paint', 'mark', 'longtask']) if (PerformanceObserver.supportedEntryTypes.includes(type)) watcher.observe({ type, buffered: true });
}
