(() => {
  'use strict';

  /* ============================================================
   * 零、访问量兜底：统计脚本被拦截或加载失败时显示占位符
   * ============================================================ */
  const counterValue = document.getElementById('vercount_value_site_pv');
  let counterAvailable = false;
  let vercountScriptLoaded = false;
  let vercountScriptFailed = false;

  function markCounterUnavailable() {
    if (counterAvailable || !counterValue) return;
    counterValue.textContent = '—';
  }

  if (counterValue) {
    const watchCounter = () => {
      const value = counterValue.textContent.trim();
      if (value && value !== '0') counterAvailable = true;
    };

    new MutationObserver(watchCounter).observe(counterValue, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    watchCounter();

    const statsScript = document.querySelector('script[data-vercount]');
    if (statsScript) {
      const resourceLoaded = performance
        .getEntriesByType('resource')
        .some((entry) => entry.name.includes('events.vercount.one/js'));

      if (resourceLoaded) vercountScriptLoaded = true;

      statsScript.addEventListener('load', () => {
        vercountScriptLoaded = true;
      });
      statsScript.addEventListener('error', () => {
        vercountScriptFailed = true;
        markCounterUnavailable();
      });
    }

    window.setTimeout(() => {
      if (!counterAvailable) markCounterUnavailable();
    }, 6000);
  }

  /* ============================================================
   * 一、页面防御：iframe 拦截、手势/快捷键屏蔽、调试工具探测
   * ============================================================ */
  const Defense = (() => {
    const overlay = document.getElementById('defenseOverlay');
    let triggered = false;

    function activate() {
      if (triggered) return;
      triggered = true;
      overlay.classList.add('show');
      document.body.style.overflow = 'hidden';
      stopLoop();
    }

    const SIZE_THRESHOLD = 160;
    function probeBySize() {
      const widthDiff = Math.abs(window.outerWidth - window.innerWidth);
      const heightDiff = Math.abs(window.outerHeight - window.innerHeight);
      if (widthDiff > SIZE_THRESHOLD || heightDiff > SIZE_THRESHOLD) activate();
    }

    function probeByTiming() {
      const start = performance.now();
      debugger;
      if (performance.now() - start > 100) activate();
    }

    setInterval(probeBySize, 1000);
    setInterval(probeByTiming, 1500);
    probeBySize();

    return { activate };
  })();

  (function protectPage() {
    if (top !== self) {
      try { top.location = self.location; } catch (e) { /* 跨域时忽略 */ }
      document.body.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:center;height:100vh;font-family:serif;color:#333;text-align:center;padding:20px;background:#f8f9fa">' +
          '<div><h2 style="margin-bottom:12px">落殇云 · 版权保护</h2>' +
          '<p>本页面禁止在 iframe 中嵌入。<br>请直接在新标签页打开原页面。</p></div>' +
        '</div>';
      throw new Error('Protected');
    }

    ['contextmenu', 'selectstart', 'dragstart', 'copy', 'cut', 'beforecopy', 'beforecut', 'drop']
      .forEach((eventName) => {
        document.addEventListener(eventName, (event) => event.preventDefault());
      });

    document.addEventListener('keydown', (event) => {
      const key = event.key.toUpperCase();
      const ctrlShiftDevtools = event.ctrlKey && event.shiftKey && ['I', 'J', 'C', 'K'].includes(key);
      const macDevtools = event.metaKey && event.altKey && ['I', 'J', 'C', 'K'].includes(key);
      const modifier = event.ctrlKey || event.metaKey;
      const blocked =
        key === 'F12' ||
        (modifier && key === 'U') ||
        (modifier && ['S', 'P', 'A'].includes(key)) ||
        ctrlShiftDevtools ||
        macDevtools ||
        (event.ctrlKey && event.shiftKey && key === 'S');
      if (blocked) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  })();

  const CONFIG = {
    textParticleText: '落殇',
    maxSplashes: 5,
  };

  const inkCanvas  = document.getElementById('ink-canvas');
  const bgCanvas   = document.getElementById('bg-canvas');
  const inkCtx = inkCanvas.getContext('2d', { alpha: true });
  const bgCtx  = bgCanvas.getContext('2d', { alpha: true });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let canvasRect = inkCanvas.getBoundingClientRect();
  let resizeTimer = null;
  let viewWidth = window.innerWidth;
  let viewHeight = window.innerHeight;

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;

    [inkCanvas, bgCanvas].forEach((canvas) => {
      canvas.width = Math.round(viewWidth * dpr);
      canvas.height = Math.round(viewHeight * dpr);
    });

    inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvasRect = inkCanvas.getBoundingClientRect();
  }

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeCanvases, 80);
  });
  resizeCanvases();

  function wave(x, y, time) {
    return Math.sin(x * 0.01 + time) * Math.cos(y * 0.01 + time) * 2;
  }

  const inkGradientCache = new Map();
  function getInkGradient(ctx, opacity, size) {
    const key = `${Math.round(opacity * 100)}_${Math.round(size)}`;
    if (!inkGradientCache.has(key)) {
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2);
      gradient.addColorStop(0, `rgba(0,0,0,${opacity})`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      inkGradientCache.set(key, gradient);
    }
    return inkGradientCache.get(key);
  }

  class FloatingInk {
    constructor() { this.reset(); }

    reset() {
      this.x = Math.random() * viewWidth;
      this.y = Math.random() * viewHeight;
      this.size = Math.random() * 2 + 1;
      this.originalSize = this.size;
      this.opacity = Math.random() * 0.3 + 0.1;
      this.originalOpacity = this.opacity;
      this.speed = Math.random() * 0.5 + 0.2;
      this.angle = Math.random() * Math.PI * 2;
      this.wobble = Math.random() * Math.PI * 2;
      this.wobbleSpeed = (Math.random() * 2 - 1) * 0.02;
      this.life = 0;
      this.maxLife = Math.random() * 200 + 100;
      this.wind = Math.random() * 0.3 - 0.15;
      return this;
    }

    update(time) {
      this.angle += wave(this.x, this.y, time * 0.001) * 0.05;
      this.wobble += this.wobbleSpeed;

      const wobbleX = Math.sin(this.wobble) * 2;
      const wobbleY = Math.cos(this.wobble) * 2;
      this.x += Math.cos(this.angle) * this.speed + wobbleX + this.wind;
      this.y += Math.sin(this.angle) * this.speed + wobbleY;

      if (this.x < -50) this.x = viewWidth + 50;
      if (this.x > viewWidth + 50) this.x = -50;
      if (this.y < -50) this.y = viewHeight + 50;
      if (this.y > viewHeight + 50) this.y = -50;

      const pulse = Math.sin(time * 0.003 + this.wobble) * 0.5 + 0.5;
      this.size = this.originalSize * (1 + pulse * 0.5);
      this.opacity = this.originalOpacity * (0.8 + pulse * 0.2);

      this.life++;
      if (this.life >= this.maxLife) this.reset();
    }

    draw(ctx) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.fillStyle = getInkGradient(ctx, this.opacity, this.size);
      ctx.beginPath();
      ctx.arc(0, 0, this.size * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  class Trail {
    constructor(x, y, angle, power) {
      this.x = x;
      this.y = y;
      this.angle = angle;
      this.size = Math.min(power * 11, 22);
      this.opacity = Math.min(power * 0.85, 0.45);
      this.trail = [{ x, y }];
      this.maxTrailLength = 12;
      this.life = 0;
      this.maxLife = 45;
      this.speedX = Math.cos(angle) * power * 3.2;
      this.speedY = Math.sin(angle) * power * 3.2;
    }

    update() {
      this.life++;
      this.x -= this.speedX;
      this.y -= this.speedY;
      this.trail.unshift({ x: this.x, y: this.y });
      if (this.trail.length > this.maxTrailLength) this.trail.pop();

      this.speedX *= 0.94;
      this.speedY *= 0.94;
      this.opacity *= 0.94;
      this.size *= 0.97;

      return this.life < this.maxLife && this.opacity > 0.01;
    }

    draw(ctx) {
      if (this.trail.length < 2) return;

      ctx.beginPath();
      ctx.moveTo(this.trail[0].x, this.trail[0].y);
      for (let i = 1; i < this.trail.length - 1; i++) {
        const midX = (this.trail[i].x + this.trail[i + 1].x) / 2;
        const midY = (this.trail[i].y + this.trail[i + 1].y) / 2;
        ctx.quadraticCurveTo(this.trail[i].x, this.trail[i].y, midX, midY);
      }
      const last = this.trail[this.trail.length - 1];
      ctx.lineTo(last.x, last.y);

      const gradient = ctx.createLinearGradient(this.trail[0].x, this.trail[0].y, last.x, last.y);
      gradient.addColorStop(0, `rgba(0,0,0,${this.opacity})`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = this.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      this.trail.forEach((point, index) => {
        const ratio = 1 - index / this.trail.length;
        const dotSize = this.size * 0.55 * ratio;
        const dotOpacity = this.opacity * ratio * 0.55;
        ctx.fillStyle = `rgba(0,0,0,${dotOpacity})`;
        ctx.beginPath();
        ctx.arc(point.x, point.y, dotSize, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  class Ripple {
    constructor(x, y, strength, delay = 0) {
      this.x = x;
      this.y = y;
      this.radius = 1;
      this.maxRadius = 320 + strength * 110;
      this.opacity = 0.85;
      this.speed = 8.5 + strength * 3.2;
      this.delay = delay;
      this.started = false;
    }

    update() {
      if (this.delay > 0) { this.delay--; return true; }
      this.started = true;
      this.radius += this.speed;
      this.opacity *= 0.965;
      return this.opacity > 0.01 && this.radius < this.maxRadius;
    }

    draw(ctx) {
      if (!this.started) return;
      ctx.beginPath();
      ctx.strokeStyle = `rgba(0,0,0,${this.opacity})`;
      ctx.lineWidth = 3.2;
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const textParticleCache = {
    cache: null,
    fontSize: 100,
    getParticles() {
      if (this.cache) return this.cache;
      const offscreen = document.createElement('canvas');
      const offCtx = offscreen.getContext('2d');
      offscreen.width = this.fontSize * 2;
      offscreen.height = this.fontSize * 1.5;
      offCtx.font = `bold ${this.fontSize}px "楷体","KaiTi",serif`;
      offCtx.fillStyle = 'black';
      offCtx.textBaseline = 'middle';
      offCtx.textAlign = 'center';
      offCtx.fillText(CONFIG.textParticleText, offscreen.width / 2, offscreen.height / 2);

      const imageData = offCtx.getImageData(0, 0, offscreen.width, offscreen.height);
      const pixels = imageData.data;
      this.cache = [];
      for (let row = 0; row < offscreen.height; row += 4) {
        for (let col = 0; col < offscreen.width; col += 4) {
          const alphaIndex = (row * offscreen.width + col) * 4;
          if (pixels[alphaIndex + 3] > 128) {
            this.cache.push({
              relativeX: col - offscreen.width / 2,
              relativeY: row - offscreen.height / 2,
            });
          }
        }
      }
      return this.cache;
    },
  };

  const dotGradientCache = new Map();

  class TextParticleField {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.particles = [];
      this.age = 0;
      this.maxAge = 85;
      this.createParticles();
    }

    createParticles() {
      const source = textParticleCache.getParticles();
      const sampleCount = Math.min(source.length, Math.floor(source.length * 0.65));
      const picked = new Set();
      while (picked.size < sampleCount) {
        picked.add(Math.floor(Math.random() * source.length));
      }
      this.particles = Array.from(picked).map((index) => {
        const base = source[index];
        return {
          x: this.x + base.relativeX + (Math.random() - 0.5) * 22,
          y: this.y + base.relativeY + (Math.random() - 0.5) * 22,
          originX: this.x + base.relativeX,
          originY: this.y + base.relativeY,
          size: Math.random() * 3.2 + 2.1,
          opacity: Math.random() * 0.22 + 0.82,
          speedX: (Math.random() - 0.5) * 16,
          speedY: (Math.random() - 0.5) * 16,
          rotation: Math.random() * Math.PI * 2,
          scale: 1,
        };
      });
    }

    update() {
      this.age++;
      const progress = this.age / this.maxAge;
      const pullBack = Math.min(1, (progress - 0.28) * 2.1);

      this.particles.forEach((particle) => {
        if (progress < 0.28) {
          particle.x += particle.speedX * (1 - progress * 2.1);
          particle.y += particle.speedY * (1 - progress * 2.1);
        } else {
          particle.x += (particle.originX - particle.x) * 0.19 * pullBack;
          particle.y += (particle.originY - particle.y) * 0.19 * pullBack;
        }
        particle.rotation += 0.048;
        particle.scale = 1 + Math.sin(this.age * 0.12 + particle.rotation) * 0.08;
      });
    }

    draw(ctx) {
      const progress = this.age / this.maxAge;
      const fade = progress > 0.72 ? 1 - (progress - 0.72) / 0.28 : 1;

      ctx.save();
      this.particles.forEach((particle) => {
        const alpha = particle.opacity * fade;
        if (alpha < 0.01) return;

        const gradientKey = Math.round(particle.size * particle.scale);
        if (!dotGradientCache.has(gradientKey)) {
          const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, gradientKey * 2.1);
          gradient.addColorStop(0, 'rgba(0,0,0,1)');
          gradient.addColorStop(0.5, 'rgba(0,0,0,0.5)');
          gradient.addColorStop(1, 'rgba(0,0,0,0)');
          dotGradientCache.set(gradientKey, gradient);
        }

        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = dotGradientCache.get(gradientKey);
        ctx.fillRect(-particle.size * 2.1, -particle.size * 2.1, particle.size * 4.2, particle.size * 4.2);
      });
      ctx.restore();
    }

    isDone() {
      return this.age >= this.maxAge;
    }
  }

  class SplashParticle {
    constructor(x, y, speedX, speedY, opacity, size) {
      this.x = x;
      this.y = y;
      this.speedX = speedX;
      this.speedY = speedY;
      this.opacity = opacity;
      this.size = size;
    }
  }

  class Splash {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.ripples = [];
      this.particles = [];
      this.textField = new TextParticleField(x, y);
      this.createSplash();
    }

    createSplash() {
      const density = window.innerWidth < 768 ? 0.65 : 1;

      const rippleCount = Math.max(5, Math.round(9 * density));
      for (let i = 0; i < rippleCount; i++) {
        this.ripples.push(new Ripple(
          this.x + (Math.random() - 0.5) * 12,
          this.y + (Math.random() - 0.5) * 12,
          0.85 + Math.random() * 0.45,
          i * 2.8,
        ));
      }

      const splashCount = Math.round(38 * density);
      for (let i = 0; i < splashCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3.2 + Math.random() * 5.2;
        this.particles.push(new SplashParticle(
          this.x, this.y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          Math.random() * 0.75 + 0.32,
          Math.random() * 4.2 + 2.1,
        ));
      }

      const liftCount = Math.max(3, Math.round(6 * density));
      for (let i = 0; i < liftCount; i++) {
        this.particles.push(new SplashParticle(
          this.x + (Math.random() - 0.5) * 30,
          this.y + (Math.random() - 0.5) * 20,
          (Math.random() - 0.5) * 1.5,
          -(1.8 + Math.random() * 2.2),
          0.6 + Math.random() * 0.35,
          1.8 + Math.random() * 1.6,
        ));
      }
    }

    update() {
      this.ripples = this.ripples.filter((ripple) => ripple.update());

      this.particles.forEach((particle) => {
        particle.x += (particle.speedX || 0) * 0.98;
        particle.y += (particle.speedY || 0) * 0.98;
        if (particle.speedY) particle.speedY *= 0.985;
        particle.opacity *= 0.975;
      });
      this.particles = this.particles.filter((particle) => particle.opacity >= 0.04);

      if (this.textField) this.textField.update();

      return this.ripples.length > 0 || this.particles.length > 0 || (this.textField && !this.textField.isDone());
    }

    draw(ctx) {
      this.ripples.forEach((ripple) => ripple.draw(ctx));
      this.particles.forEach((particle) => {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.fillStyle = getInkGradient(ctx, particle.opacity, particle.size);
        ctx.beginPath();
        ctx.arc(0, 0, particle.size * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      if (this.textField) this.textField.draw(ctx);
    }
  }

  class Mountain {
    constructor() { this.reset(); }

    reset() {
      this.x = Math.random() * viewWidth;
      this.y = viewHeight + 220;
      this.width = Math.random() * 420 + 310;
      this.height = Math.random() * 310 + 210;
      this.opacity = Math.random() * 0.32 + 0.14;
      this.speed = Math.random() * 0.28 + 0.09;
      this.points = this.generatePoints();
      return this;
    }

    generatePoints() {
      const points = [];
      const segments = 11;
      for (let i = 0; i <= segments; i++) {
        const x = (i / segments) * this.width - this.width / 2;
        const y = -Math.sin(i / segments * Math.PI) * this.height * (0.78 + Math.random() * 0.42);
        points.push({ x, y });
      }
      return points;
    }

    update() {
      this.y -= this.speed;
      if (this.y + this.height < 0) this.reset();
    }

    draw(ctx) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.beginPath();
      ctx.moveTo(this.points[0].x, this.points[0].y);
      for (let i = 1; i < this.points.length; i++) {
        const prev = this.points[i - 1];
        const current = this.points[i];
        ctx.quadraticCurveTo((prev.x + current.x) / 2, prev.y, current.x, current.y);
      }
      ctx.lineTo(this.width / 2, 0);
      ctx.lineTo(-this.width / 2, 0);
      ctx.closePath();

      const gradient = ctx.createLinearGradient(0, -this.height, 0, 0);
      gradient.addColorStop(0, `rgba(0,0,0,${this.opacity})`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.restore();
    }
  }

  class Glow {
    constructor() { this.reset(); }

    reset() {
      this.x = Math.random() * viewWidth;
      this.y = Math.random() * viewHeight;
      this.size = Math.random() * 420 + 310;
      this.opacity = Math.random() * 0.16 + 0.09;
      this.angle = Math.random() * Math.PI * 2;
      this.speed = Math.random() * 0.18 + 0.08;
      this.pulsePhase = Math.random() * Math.PI * 2;
      return this;
    }

    update() {
      this.x += Math.cos(this.angle) * this.speed;
      this.y += Math.sin(this.angle) * this.speed;
      const size = this.size;
      if (this.x < -size) this.x = viewWidth + size;
      if (this.x > viewWidth + size) this.x = -size;
      if (this.y < -size) this.y = viewHeight + size;
      if (this.y > viewHeight + size) this.y = -size;
      this.pulsePhase += 0.008;
    }

    draw(ctx) {
      const pulse = Math.sin(this.pulsePhase) * 0.25 + 0.75;
      const gradient = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size);
      gradient.addColorStop(0, `rgba(255,255,255,${this.opacity * pulse})`);
      gradient.addColorStop(0.5, `rgba(255,255,255,${this.opacity * pulse * 0.5})`);
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function getScreenPlan() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const area = width * height;
    const smallScreen = width < 768 || area < 700000;

    return {
      inks: smallScreen
        ? (width < 480 || area < 400000 ? 16 : 24)
        : width < 1200 ? 48 : 65,
      mountains: smallScreen ? 3 : 5,
      glows: smallScreen ? 4 : 7,
    };
  }

  const screenPlan = getScreenPlan();
  const floatingInks = Array.from({ length: screenPlan.inks }, () => new FloatingInk());
  const mountains    = Array.from({ length: screenPlan.mountains }, () => new Mountain());
  const glows        = Array.from({ length: screenPlan.glows }, () => new Glow());
  let trails      = [];
  let splashes     = [];

  let lastX = 0, lastY = 0;
  let trailPower = 0;
  let lastTrailTime = 0;
  let lastPointerTime = Date.now();
  const IDLE_DELAY = 1500;

  function handlePointerMove(event) {
    const x = event.clientX - canvasRect.left;
    const y = event.clientY - canvasRect.top;
    const deltaX = x - lastX;
    const deltaY = y - lastY;
    trailPower = Math.min(Math.sqrt(deltaX * deltaX + deltaY * deltaY) * 0.1, 1.1);
    const angle = Math.atan2(deltaY, deltaX);

    const now = Date.now();
    if (now - lastTrailTime > 26 && trailPower > 0.08) {
      trails.push(new Trail(x, y, angle, trailPower));
      lastTrailTime = now;
    }
    lastX = x;
    lastY = y;
    lastPointerTime = now;
    wakeLoop();
  }

  function addSplash(x, y) {
    while (splashes.length >= CONFIG.maxSplashes) splashes.shift();
    splashes.push(new Splash(x, y));
  }

  inkCanvas.addEventListener('pointermove', handlePointerMove);
  inkCanvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    addSplash(event.clientX - canvasRect.left, event.clientY - canvasRect.top);
    lastPointerTime = Date.now();
    wakeLoop();
  }, { passive: false });

  const contactLink = document.getElementById('contactLink');
  const toast       = document.getElementById('toast');

  const EMAIL = 'yizhiluoshang@gmail.com';

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2200);
  }

  function copyEmail() {
    if (!isValidEmail(EMAIL)) {
      showToast('邮箱格式不正确');
      return;
    }

    const legacyCopy = () => {
      const input = document.createElement('input');
      input.value = EMAIL;
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(input);
      if (copied) showToast('邮箱已复制到剪贴板');
      else showToast('复制失败，请手动复制邮箱地址');
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(EMAIL)
        .then(() => showToast('邮箱已复制到剪贴板'))
        .catch(legacyCopy);
    } else {
      legacyCopy();
    }
  }

  contactLink?.addEventListener('click', (event) => {
    event.preventDefault();
    copyEmail();
    contactLink.blur();
  });

  contactLink?.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      copyEmail();
      contactLink.blur();
    }
  });

  contactLink?.addEventListener('pointerleave', () => {
    contactLink.blur();
  });

  let rafId = null;

  function drawStaticFrame() {
    bgCtx.clearRect(0, 0, viewWidth, viewHeight);
    glows.forEach((glow) => glow.draw(bgCtx));
    mountains.forEach((mountain) => mountain.draw(bgCtx));

    inkCtx.fillStyle = 'rgba(248,249,250,0.032)';
    inkCtx.fillRect(0, 0, viewWidth, viewHeight);
    floatingInks.forEach((ink) => ink.draw(inkCtx));
  }

  function render(time) {
    rafId = null;

    if (reducedMotion) {
      drawStaticFrame();
      return;
    }

    try {
      bgCtx.clearRect(0, 0, viewWidth, viewHeight);
      glows.forEach((glow) => glow.update());
      glows.forEach((glow) => glow.draw(bgCtx));
      mountains.forEach((mountain) => mountain.update());
      mountains.forEach((mountain) => mountain.draw(bgCtx));

      inkCtx.fillStyle = 'rgba(248,249,250,0.032)';
      inkCtx.fillRect(0, 0, viewWidth, viewHeight);

      floatingInks.forEach((ink) => ink.update(time));
      floatingInks.forEach((ink) => ink.draw(inkCtx));

      trails = trails.filter((trail) => {
        const alive = trail.update();
        if (alive) trail.draw(inkCtx);
        return alive;
      });

      splashes = splashes.filter((splash) => {
        const alive = splash.update();
        if (alive) splash.draw(inkCtx);
        return alive;
      });

      const idle = Date.now() - lastPointerTime > IDLE_DELAY
        && trails.length === 0
        && splashes.length === 0;
      if (!idle) rafId = requestAnimationFrame(render);
    } catch (error) {
      rafId = requestAnimationFrame(render);
    }
  }

  function wakeLoop() {
    lastPointerTime = Date.now();
    if (!rafId) rafId = requestAnimationFrame(render);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (!reducedMotion) wakeLoop();
  });

  if (reducedMotion) {
    drawStaticFrame();
  } else {
    wakeLoop();
  }
})();
