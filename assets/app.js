(() => {
  'use strict';

  /* ============================================================
   * 零、访问量兜底：统计脚本被拦截或加载失败时显示占位符
   * ============================================================ */
  const counterValue = document.getElementById('vercount_value_site_pv');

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

    // 浏览器工具栏、滚动条、地址栏等正常 UI 也会造成内外尺寸差；
    // 只在差值明显异常且持续存在时触发，避免误封普通窗口。
    const SIZE_THRESHOLD = 260;
    let sizeViolationCount = 0;

    function probeBySize() {
      const widthDiff = Math.abs(window.outerWidth - window.innerWidth);
      const heightDiff = Math.abs(window.outerHeight - window.innerHeight);
      const abnormal = widthDiff > SIZE_THRESHOLD || heightDiff > SIZE_THRESHOLD;
      sizeViolationCount = abnormal ? sizeViolationCount + 1 : 0;
      if (sizeViolationCount >= 3) activate();
    }

    setInterval(probeBySize, 1000);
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

  /* ============================================================
   * 二、全局配置与画布初始化
   * ============================================================ */
  const CONFIG = {
    textParticleText: '落殇',   // 点击时散成文字墨点的字样
    maxSplashes: 5,            // 同屏最多保留的点击墨渍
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
    // 原始文件直接使用 CSS 像素尺寸，不做 DPR 缩放；避免高分屏下粒子被放大或位置偏移。
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;

    [inkCanvas, bgCanvas].forEach((canvas) => {
      canvas.width = viewWidth;
      canvas.height = viewHeight;
    });

    canvasRect = inkCanvas.getBoundingClientRect();
  }

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeCanvases, 80);
  });
  resizeCanvases();

  // 双频正弦扰动，用于墨点漂移方向
  function wave(x, y, time) {
    return Math.sin(x * 0.01 + time) * Math.cos(y * 0.01 + time) * 2;
  }

  // 墨点径向渐变缓存（key：透明度_尺寸）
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

  /* ============================================================
   * 三、前景墨点：缓慢漂浮的背景墨粒
   * ============================================================ */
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

      // 边缘环绕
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

  /* ============================================================
   * 四、鼠标拖尾：带平滑折线与随行墨点的运动轨迹
   * ============================================================ */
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

      // 二次贝塞尔平滑轨迹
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

      // 轨迹沿途墨点；保留原始 shadowBlur，否则拖尾墨点边缘会偏硬、偏亮。
      ctx.shadowBlur = 3;
      this.trail.forEach((point, index) => {
        const ratio = 1 - index / this.trail.length;
        const dotSize = this.size * 0.55 * ratio;
        const dotOpacity = this.opacity * ratio * 0.55;
        ctx.fillStyle = `rgba(0,0,0,${dotOpacity})`;
        ctx.beginPath();
        ctx.arc(point.x, point.y, dotSize, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.shadowBlur = 0;
    }
  }

  /* ============================================================
   * 五、点击墨渍：扩散涟漪 + 飞溅墨粒 + 文字墨点
   * ============================================================ */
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

  // 文字墨点：离屏画布采样字样像素，再散开后回拢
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

        // 每次绘制先重置变换，避免上一个粒子的 translate 累积漂移；
        // 原始实现这里使用 setTransform，文字粒子才会准确回到字形位置。
        ctx.setTransform(1, 0, 0, 1, particle.x, particle.y);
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
      // 原始文件固定：9 个涟漪、38 个飞溅墨粒、6 个上飘墨粒，不按屏幕缩放。
      for (let i = 0; i < 9; i++) {
        this.ripples.push(new Ripple(
          this.x + (Math.random() - 0.5) * 12,
          this.y + (Math.random() - 0.5) * 12,
          0.85 + Math.random() * 0.45,
          i * 2.8,
        ));
      }

      for (let i = 0; i < 38; i++) {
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

      for (let i = 0; i < 6; i++) {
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

  /* ============================================================
   * 六、背景层：升起的墨色山峦与漂浮的柔光
   * ============================================================ */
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

  /* ============================================================
   * 七、场景实体与数量（按屏幕尺寸自适应墨粒数量）
   * ============================================================ */
  function getScreenPlan() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const area = width * height;

    // 与原始文件一致：小屏 20 / 32，中屏 48，大屏 65；山峦 5、柔光 7。
    let inks = 65;
    if (width < 480 || area < 400000) inks = 20;
    else if (width < 768 || area < 700000) inks = 32;
    else if (width < 1200) inks = 48;

    return { inks, mountains: 5, glows: 7 };
  }

  const screenPlan = getScreenPlan();
  const floatingInks = Array.from({ length: screenPlan.inks }, () => new FloatingInk());
  const mountains    = Array.from({ length: screenPlan.mountains }, () => new Mountain());
  const glows        = Array.from({ length: screenPlan.glows }, () => new Glow());
  let trails      = [];
  let splashes     = [];

  /* ============================================================
   * 八、鼠标 / 触摸交互：拖尾与点击墨渍
   * ============================================================ */
  let lastX = 0, lastY = 0;
  let trailPower = 0;
  let lastTrailTime = 0;

  function handlePointerMove(clientX, clientY) {
    const rect = inkCanvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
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
  }

  function addSplash(x, y) {
    while (splashes.length >= CONFIG.maxSplashes) splashes.shift();
    splashes.push(new Splash(x, y));
  }

  inkCanvas.addEventListener('mousemove', (event) => {
    handlePointerMove(event.clientX, event.clientY);
  });
  inkCanvas.addEventListener('touchmove', (event) => {
    event.preventDefault();
    const touch = event.touches[0];
    if (touch) handlePointerMove(touch.clientX, touch.clientY);
  }, { passive: false });

  inkCanvas.addEventListener('mousedown', (event) => {
    const rect = inkCanvas.getBoundingClientRect();
    addSplash(event.clientX - rect.left, event.clientY - rect.top);
  });
  inkCanvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    const touch = event.touches[0];
    if (!touch) return;
    const rect = inkCanvas.getBoundingClientRect();
    addSplash(touch.clientX - rect.left, touch.clientY - rect.top);
  }, { passive: false });

  /* ============================================================
   * 九、邮箱直复制（不显示成功提示）
   * ============================================================ */
  const contactLink = document.getElementById('contactLink');
  const EMAIL = 'yizhiluoshang@gmail.com';

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function copyEmail() {
    if (!isValidEmail(EMAIL)) return;

    // 旧浏览器降级方案
    const legacyCopy = () => {
      const input = document.createElement('input');
      input.value = EMAIL;
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(EMAIL).catch(legacyCopy);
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

  /* ============================================================
   * 十、动画主循环（页面隐藏或空闲时暂停，节省资源）
   * ============================================================ */
  let rafId = null;

  function render(time) {
    try {
      // 原始文件始终持续渲染；reduced-motion 下不更新粒子，只保留静态绘制。
      bgCtx.clearRect(0, 0, viewWidth, viewHeight);
      if (!reducedMotion) glows.forEach((glow) => glow.update(time));
      glows.forEach((glow) => glow.draw(bgCtx));
      if (!reducedMotion) mountains.forEach((mountain) => mountain.update());
      mountains.forEach((mountain) => mountain.draw(bgCtx));

      // 前景墨层：半透明底色拖尾渐隐
      inkCtx.fillStyle = 'rgba(248,249,250,0.032)';
      inkCtx.fillRect(0, 0, viewWidth, viewHeight);

      if (!reducedMotion) floatingInks.forEach((ink) => ink.update(time));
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
    } catch (error) {
      // 渲染异常不中断循环
    }
    rafId = requestAnimationFrame(render);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function refreshCounterText() {
    const valueElement = document.getElementById('vercount_value_site_pv');
    if (!valueElement) return;
    const text = valueElement.textContent.trim() || '0';
    valueElement.setAttribute('data-text', text);
    valueElement.style.animation = 'none';
    void valueElement.offsetWidth;
    valueElement.style.animation = '';
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else rafId = requestAnimationFrame(render);
  });

  window.addEventListener('load', () => {
    document.querySelectorAll('.ink-text').forEach((element) => {
      element.style.animationDelay = `${Math.random() * 0.5}s`;
    });

    if (counterValue) {
      new MutationObserver(refreshCounterText).observe(counterValue, {
        characterData: true,
        childList: true,
        subtree: true,
      });
      window.setTimeout(refreshCounterText, 800);
      window.setTimeout(refreshCounterText, 2000);
    }
  }, { once: true });

  rafId = requestAnimationFrame(render);
})();