// Fixed camera. Each row traces the wave surface at a distinct depth.
export function initWave() {
  const splash = document.querySelector('#splash');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const periodSeconds = 120;

  function surface(canvas) {
    const header = canvas.id === 'wave';
    const ctx = canvas.getContext('2d');
    const rows = header ? 36 : 44;
    let width, height, columns;
    let visible = false, frame = 0, last = 0, time = 0;

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return update();
      const dpr = Math.min(1.5, devicePixelRatio);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      columns = Math.ceil(width / (header ? 5 : 7));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = .65;
      update();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      const dark = document.documentElement.dataset.theme === 'dark';
      ctx.strokeStyle = dark ? '#4a7cff' : '#2856f4';
      ctx.fillStyle = dark ? '#538eff' : '#2357eb';
      const phase = 2 * Math.PI * time / periodSeconds;

      for (let row = 0; row < rows; row++) {
        const z = row / (rows - 1);
        const r = .73 + .26 * z;
        ctx.globalAlpha = .89 - .32 * z;
        ctx.beginPath();
        for (let col = 0; col <= columns; col++) {
          const u = col / columns;
          const a = 12 * u + 4.1 * z - 2 * phase - .3;
          const b = 17 * u - 2.9 * z + 3 * phase + .7;
          const c = 6.4 * u + 1.8 * z - phase;
          const x = u * width + 2.4 * (z - .5) + .65 * Math.cos(a);
          const y = height * (.35 + .48 * z - .145 * Math.sin(a) - .065 * Math.sin(b) - .06 * Math.cos(c));
          ctx.lineTo(x, y);
          ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
        ctx.globalAlpha = .16;
        ctx.stroke();
      }
    }

    function tick(now) {
      frame = requestAnimationFrame(tick);
      if (last && now - last < 31) return;
      if (last) time += Math.min(64, now - last) / 1000;
      last = now;
      draw();
    }

    function update() {
      cancelAnimationFrame(frame);
      last = 0;
      if (!visible || document.hidden || !width || !height) return;
      if (header ? splash.open : !splash.open) return;
      if (reduced.matches) draw();
      else frame = requestAnimationFrame(tick);
    }

    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }).observe(canvas);
    new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    new MutationObserver(update).observe(splash, { attributes: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', update);
    reduced.addEventListener('change', update);
  }

  document.querySelectorAll('#wave, #splash canvas').forEach(surface);
}
