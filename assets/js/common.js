/**
 * 共通のホバークリック（ドウェルクリック）制御
 * ボタン・リンク・カード等に一定時間カーソルを乗せると click イベントを発火する。
 */
(function () {
  const DWELL_CLICK_MS = 800;
  const DEFAULT_SELECTOR = 'button, a[href], .unit-card, [data-dwell-click]';

  let activeTarget = null;
  let hoverStartTime = 0;
  let completedTarget = null;
  let lastClientX = 0;
  let lastClientY = 0;
  let rafId = null;
  let gaugeEl = null;
  let progressCircle = null;

  const RADIUS = 20;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  function ensureGaugeElement() {
    if (gaugeEl) return;

    const wrapper = document.createElement('div');
    wrapper.id = 'dwell-click-gauge';
    wrapper.style.position = 'fixed';
    wrapper.style.left = '0';
    wrapper.style.top = '0';
    wrapper.style.width = '52px';
    wrapper.style.height = '52px';
    wrapper.style.marginLeft = '-26px';
    wrapper.style.marginTop = '-26px';
    wrapper.style.pointerEvents = 'none';
    wrapper.style.zIndex = '99999';
    wrapper.style.display = 'none';

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '52');
    svg.setAttribute('height', '52');
    svg.setAttribute('viewBox', '0 0 52 52');
    svg.style.display = 'block';
    svg.style.width = '52px';
    svg.style.height = '52px';

    const bg = document.createElementNS(ns, 'circle');
    bg.setAttribute('cx', '26');
    bg.setAttribute('cy', '26');
    bg.setAttribute('r', String(RADIUS));
    bg.setAttribute('fill', 'rgba(255, 255, 255, 0.85)');
    bg.setAttribute('stroke', 'rgba(0, 0, 0, 0.2)');
    bg.setAttribute('stroke-width', '4');

    const fg = document.createElementNS(ns, 'circle');
    fg.setAttribute('cx', '26');
    fg.setAttribute('cy', '26');
    fg.setAttribute('r', String(RADIUS));
    fg.setAttribute('fill', 'none');
    fg.setAttribute('stroke', '#2196F3');
    fg.setAttribute('stroke-width', '5');
    fg.setAttribute('stroke-linecap', 'round');
    fg.setAttribute('stroke-dasharray', String(CIRCUMFERENCE));
    fg.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE));
    fg.setAttribute('transform', 'rotate(-90 26 26)');

    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', '26');
    label.setAttribute('y', '26');
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('dominant-baseline', 'central');
    label.setAttribute('fill', '#1E3A6B');
    label.setAttribute('font-size', '9');
    label.setAttribute('font-weight', '700');
    label.setAttribute('font-family', 'sans-serif');
    label.textContent = '決定';

    svg.appendChild(bg);
    svg.appendChild(fg);
    svg.appendChild(label);
    wrapper.appendChild(svg);
    document.body.appendChild(wrapper);

    gaugeEl = wrapper;
    progressCircle = fg;
  }

  function updateGaugePosition(x, y) {
    if (!gaugeEl) return;
    gaugeEl.style.transform = `translate(${x}px, ${y}px)`;
  }

  function setGaugeProgress(progress) {
    if (!gaugeEl || !progressCircle) return;
    const clamped = Math.max(0, Math.min(1, progress));
    progressCircle.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE * (1 - clamped)));
  }

  function hideGauge() {
    if (gaugeEl) {
      gaugeEl.style.display = 'none';
    }
  }

  function cancelDwell() {
    activeTarget = null;
    hoverStartTime = 0;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    hideGauge();
  }

  function triggerElementClick(target) {
    if (typeof target.click === 'function') {
      target.click();
    } else {
      target.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window
      }));
    }
  }

  function findDwellTarget(node) {
    if (!node || typeof node.closest !== 'function') return null;
    const el = node.closest(DEFAULT_SELECTOR);
    if (!el) return null;
    if (el.hasAttribute('data-no-dwell') || el.disabled) return null;
    return el;
  }

  function tick(now) {
    rafId = null;
    if (!activeTarget || !document.contains(activeTarget)) {
      cancelDwell();
      return;
    }

    const elapsed = now - hoverStartTime;
    const progress = elapsed / DWELL_CLICK_MS;
    setGaugeProgress(progress);

    if (progress >= 1) {
      const target = activeTarget;
      completedTarget = target;
      cancelDwell();
      triggerElementClick(target);
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener('mousemove', (e) => {
    lastClientX = e.clientX;
    lastClientY = e.clientY;

    const target = findDwellTarget(e.target);

    if (!target) {
      completedTarget = null;
      cancelDwell();
      return;
    }

    // 同じ要素上でクリック発火した直後は、一度カーソルを外すまで再発火しない
    if (target === completedTarget) {
      cancelDwell();
      return;
    }

    completedTarget = null;

    if (target !== activeTarget) {
      activeTarget = target;
      hoverStartTime = performance.now();
      ensureGaugeElement();
      gaugeEl.style.display = 'block';
      setGaugeProgress(0);
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    }

    updateGaugePosition(lastClientX, lastClientY);
  });

  document.addEventListener('mouseleave', () => {
    completedTarget = null;
    cancelDwell();
  });

  // 手動クリック時にも進行中ゲージをリセット
  document.addEventListener('click', () => {
    cancelDwell();
  }, true);
})();
