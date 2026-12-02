/* ============================================================
 * 落殇云 · 交互与水墨粒子引擎
 * 模块划分：
 *   1. 站点保护（防 iframe、防快捷键、防复制拖拽）
 *   2. 画布与公共工具（尺寸、渐变缓存、扰动函数）
 *   3. 粒子实体：墨点 / 轨迹墨线 / 涟漪 / 文字粒子 / 墨渍 / 远山 / 雾气
 *   4. 场景集合与指针交互
 *   5. 邮箱弹窗与剪贴板复制
 *   6. 渲染循环、页面生命周期、访问计数
 * ============================================================ */
(function () {
  "use strict";

  /* ==================== 1. 站点保护 ==================== */

  // 禁止 iframe 嵌入
  (function guardFrame() {
    if (top !== self) {
      try { top.location = self.location; } catch (e) { /* 跨域时忽略 */ }
      document.body.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:center;height:100vh;' +
        'font-family:serif;color:#333;text-align:center;padding:20px;background:#f8f9fa">' +
        '<div><h2 style="margin-bottom:12px">落殇云 · 版权保护</h2>' +
        '<p>本页面禁止在 iframe 中嵌入。<br>请直接在新标签页打开原页面。</p></div></div>';
      throw new Error("Protected");
    }
  })();

  // 屏蔽右键、选中、拖拽、复制
  ["contextmenu", "selectstart", "dragstart", "copy"].forEach(function (eventName) {
    document.addEventListener(eventName, function (e) { e.preventDefault(); });
  });

  // 屏蔽常见调试快捷键
  document.addEventListener("keydown", function (e) {
    const key = e.key.toUpperCase();
    const blocked =
      key === "F12" ||
      (e.ctrlKey && key === "U") ||
      (e.ctrlKey && e.shiftKey && ["I", "J", "C"].includes(key)) ||
      (e.ctrlKey && ["S", "P", "A"].includes(key)) ||
      (e.ctrlKey && e.shiftKey && key === "S");
    if (blocked) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // 检测开发者工具抽屉（窗口内外尺寸差）
  (function detectDevTools() {
    let detected = false;
    const threshold = 180;
    const check = function () {
      if (detected) return;
      if (Math.abs(window.outerWidth - window.innerWidth) > threshold ||
          Math.abs(window.outerHeight - window.innerHeight) > threshold) {
        detected = true;
      }
    };
    setTimeout(check, 2500);
    setInterval(check, 4500);
  })();

  /* ==================== 2. 画布与公共工具 ==================== */

  const CONFIG = {
    textParticleText: "落殇",
    maxSplashes: 5
  };

  // 设备分级：小屏 / 低端设备降低粒子密度与墨渍规模
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const smallScreen = window.innerWidth < 768;
  const lowPower = (navigator.hardwareConcurrency || 4) <= 4 ||
    (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4);
  const tierScale = (smallScreen || lowPower || coarsePointer) ? 0.6 : 1;

  const inkCanvas = document.getElementById("ink-canvas");
  const bgCanvas = document.getElementById("bg-canvas");
  const inkCtx = inkCanvas.getContext("2d", { alpha: true });
  const bgCtx = bgCanvas.getContext("2d", { alpha: true });

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let resizeTimer = null;
  const gradientCache = new Map();

  /* ---------- 主题墨色：读取 CSS 变量，供画布粒子着色；跟随系统明暗 ---------- */
  let inkRgb = { r: 0, g: 0, b: 0 };
  let mistRgb = { r: 255, g: 255, b: 255 };
  let tintColor = "rgba(248,249,250,0.032)";

  function readThemeColors() {
    const styles = getComputedStyle(document.documentElement);
    const raw = styles.getPropertyValue("--ink").trim();
    const match = /^#?([0-9a-fA-F]{6})$/.exec(raw);
    if (match) {
      const hex = match[1];
      inkRgb = {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16)
      };
    }
    const mistMatch = /^(\d+),\s*(\d+),\s*(\d+)$/.exec(
      styles.getPropertyValue("--mist-rgb").trim()
    );
    if (mistMatch) {
      mistRgb = { r: +mistMatch[1], g: +mistMatch[2], b: +mistMatch[3] };
    }
    const tint = styles.getPropertyValue("--canvas-tint").trim();
    if (tint) tintColor = tint;
    // 颜色随明暗切换，清掉渐变缓存以重建
    gradientCache.clear();
  }

  function inkColor(alpha) {
    return "rgba(" + inkRgb.r + "," + inkRgb.g + "," + inkRgb.b + "," + alpha + ")";
  }

  function mistColor(alpha) {
    return "rgba(" + mistRgb.r + "," + mistRgb.g + "," + mistRgb.b + "," + alpha + ")";
  }

  readThemeColors();

  // 系统明暗变化时刷新粒子着色与 theme-color
  const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");
  function onSchemeChange() {
    readThemeColors();
    textGradientCache.clear();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", darkScheme.matches ? "#16181d" : "#f8f9fa");
  }
  darkScheme.addEventListener("change", onSchemeChange);

  function resizeCanvases() {
    const vv = window.visualViewport;
    const width = vv ? Math.max(1, Math.round(vv.width)) : window.innerWidth;
    const height = vv ? Math.max(1, Math.round(vv.height)) : window.innerHeight;
    inkCanvas.width = width;
    inkCanvas.height = height;
    bgCanvas.width = width;
    bgCanvas.height = height;
  }

  function scheduleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeCanvases, 80);
  }

  window.addEventListener("resize", scheduleResize);
  window.addEventListener("orientationchange", scheduleResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleResize);
  }
  resizeCanvases();

  // 双正弦扰动：用于墨点漂移方向
  function wobbleField(x, y, seed) {
    return Math.sin(x * 0.01 + seed) * Math.cos(y * 0.01 + seed) * 2;
  }

  // 径向渐变缓存：按透明度 + 尺寸做键，避免每帧重复创建
  function getRadialGradient(ctx, opacity, size) {
    const key = Math.round(opacity * 100) + "_" + Math.round(size);
    if (!gradientCache.has(key)) {
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2);
      gradient.addColorStop(0, inkColor(opacity));
      gradient.addColorStop(1, inkColor(0));
      gradientCache.set(key, gradient);
    }
    return gradientCache.get(key);
  }

  /* ==================== 3. 粒子实体 ==================== */

  /* ---------- 3.1 基础漂浮墨点 ---------- */
  function InkDot() { this.reset(); }

  InkDot.prototype.reset = function () {
    this.x = Math.random() * inkCanvas.width;
    this.y = Math.random() * inkCanvas.height;
    this.size = Math.random() * 2 + 1;
    this.originalSize = this.size;
    this.opacity = Math.random() * 0.3 + 0.1;
    this.originalOpacity = this.opacity;
    this.speed = Math.random() * 0.5 + 0.2;
    this.angle = Math.random() * Math.PI * 2;
    this.wobble = Math.random() * 2 * Math.PI;
    this.wobbleSpeed = (Math.random() * 2 - 1) * 0.02;
    this.life = 0;
    this.maxLife = Math.random() * 200 + 100;
    this.wind = Math.random() * 0.3 - 0.15;
    return this;
  };

  InkDot.prototype.update = function (timestamp) {
    this.angle += wobbleField(this.x, this.y, timestamp * 0.001) * 0.05;
    this.wobble += this.wobbleSpeed;
    const driftX = Math.sin(this.wobble) * 2;
    const driftY = Math.cos(this.wobble) * 2;

    this.x += Math.cos(this.angle) * this.speed + driftX + this.wind;
    this.y += Math.sin(this.angle) * this.speed + driftY;

    // 边缘环绕
    if (this.x < -50) this.x = inkCanvas.width + 50;
    if (this.x > inkCanvas.width + 50) this.x = -50;
    if (this.y < -50) this.y = inkCanvas.height + 50;
    if (this.y > inkCanvas.height + 50) this.y = -50;

    const pulse = Math.sin(timestamp * 0.003 + this.wobble) * 0.5 + 0.5;
    this.size = this.originalSize * (1 + pulse * 0.5);
    this.opacity = this.originalOpacity * (0.8 + pulse * 0.2);

    this.life++;
    if (this.life >= this.maxLife) this.reset();
  };

  InkDot.prototype.draw = function (ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = getRadialGradient(ctx, this.opacity, this.size);
    ctx.beginPath();
    ctx.arc(0, 0, this.size * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  /* ---------- 3.2 指针轨迹墨线 ---------- */
  function TrailStroke(x, y, angle, intensity) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.size = Math.min(intensity * 11, 22) * tierScale;
    this.opacity = Math.min(intensity * 0.85, 0.45);
    this.trail = [{ x: x, y: y }];
    this.maxTrailLength = 12;
    this.life = 0;
    this.maxLife = 45;
    this.speedX = Math.cos(angle) * intensity * 3.2;
    this.speedY = Math.sin(angle) * intensity * 3.2;
  }

  TrailStroke.prototype.update = function () {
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
  };

  TrailStroke.prototype.draw = function (ctx) {
    if (this.trail.length < 2) return;

    ctx.beginPath();
    ctx.moveTo(this.trail[0].x, this.trail[0].y);
    for (let i = 1; i < this.trail.length - 1; i++) {
      const midX = (this.trail[i].x + this.trail[i + 1].x) / 2;
      const midY = (this.trail[i].y + this.trail[i + 1].y) / 2;
      ctx.quadraticCurveTo(this.trail[i].x, this.trail[i].y, midX, midY);
    }
    const tail = this.trail[this.trail.length - 1];
    ctx.lineTo(tail.x, tail.y);

    const gradient = ctx.createLinearGradient(
      this.trail[0].x, this.trail[0].y, tail.x, tail.y
    );
    gradient.addColorStop(0, inkColor(this.opacity));
    gradient.addColorStop(1, inkColor(0));
    ctx.strokeStyle = gradient;
    ctx.lineWidth = this.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    // 沿线补点墨珠
    ctx.shadowBlur = 3;
    this.trail.forEach(function (point, index) {
      const ratio = 1 - index / this.trail.length;
      const dotSize = this.size * 0.55 * ratio;
      const dotOpacity = this.opacity * ratio * 0.55;
      ctx.fillStyle = inkColor(dotOpacity);
      ctx.beginPath();
      ctx.arc(point.x, point.y, dotSize, 0, Math.PI * 2);
      ctx.fill();
    }, this);
    ctx.shadowBlur = 0;
  };

  /* ---------- 3.3 点击涟漪 ---------- */
  function Ripple(x, y, strength, delay) {
    this.x = x;
    this.y = y;
    this.radius = 1;
    this.maxRadius = (320 + strength * 110) * tierScale;
    this.opacity = 0.85;
    this.speed = 8.5 + strength * 3.2;
    this.delay = delay || 0;
    this.started = false;
  }

  Ripple.prototype.update = function () {
    if (this.delay > 0) { this.delay--; return true; }
    if (!this.started) this.started = true;
    this.radius += this.speed;
    this.opacity *= 0.965;
    return this.opacity > 0.01 && this.radius < this.maxRadius;
  };

  Ripple.prototype.draw = function (ctx) {
    if (!this.started) return;
    ctx.beginPath();
    ctx.strokeStyle = inkColor(this.opacity);
    ctx.lineWidth = 3.2;
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.stroke();
  };

  /* ---------- 3.4 “落殇”文字粒子采样（离屏缓存） ---------- */
  const textParticleSampler = {
    cache: null,
    fontSize: 100,
    getParticles: function () {
      if (this.cache) return this.cache;
      const sampleCanvas = document.createElement("canvas");
      const sampleCtx = sampleCanvas.getContext("2d");
      sampleCanvas.width = this.fontSize * 2;
      sampleCanvas.height = this.fontSize * 1.5;
      sampleCtx.font = 'bold ' + this.fontSize + 'px "楷体","KaiTi",serif';
      sampleCtx.fillStyle = "black";
      sampleCtx.textBaseline = "middle";
      sampleCtx.textAlign = "center";
      sampleCtx.fillText(CONFIG.textParticleText, sampleCanvas.width / 2, sampleCanvas.height / 2);

      const imageData = sampleCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
      const pixels = imageData.data;
      this.cache = [];
      for (let row = 0; row < sampleCanvas.height; row += 4) {
        for (let col = 0; col < sampleCanvas.width; col += 4) {
          const alphaIndex = (row * sampleCanvas.width + col) * 4;
          if (pixels[alphaIndex + 3] > 128) {
            this.cache.push({
              relativeX: col - sampleCanvas.width / 2,
              relativeY: row - sampleCanvas.height / 2
            });
          }
        }
      }
      return this.cache;
    }
  };

  const textGradientCache = new Map();

  /* ---------- 3.5 文字粒子实体 ---------- */
  function TextParticles(x, y) {
    this.x = x;
    this.y = y;
    this.particles = [];
    this.age = 0;
    this.maxAge = 85;
    this.createParticles();
  }

  TextParticles.prototype.createParticles = function () {
    const samples = textParticleSampler.getParticles();
    const pickedCount = Math.floor(samples.length * 0.65);
    const picked = new Set();
    while (picked.size < pickedCount) {
      picked.add(Math.floor(Math.random() * samples.length));
    }
    this.particles = Array.from(picked, function (index) {
      const sample = samples[index];
      return {
        x: this.x + sample.relativeX + (Math.random() - 0.5) * 22,
        y: this.y + sample.relativeY + (Math.random() - 0.5) * 22,
        originX: this.x + sample.relativeX,
        originY: this.y + sample.relativeY,
        size: Math.random() * 3.2 + 2.1,
        opacity: Math.random() * 0.22 + 0.82,
        speedX: (Math.random() - 0.5) * 16,
        speedY: (Math.random() - 0.5) * 16,
        rotation: Math.random() * Math.PI * 2,
        scale: 1
      };
    }, this);
  };

  TextParticles.prototype.update = function () {
    this.age++;
    const progress = this.age / this.maxAge;
    const gather = Math.min(1, (progress - 0.28) * 2.1);

    this.particles.forEach(function (particle) {
      if (progress < 0.28) {
        particle.x += particle.speedX * (1 - progress * 2.1);
        particle.y += particle.speedY * (1 - progress * 2.1);
      } else {
        particle.x += (particle.originX - particle.x) * 0.19 * gather;
        particle.y += (particle.originY - particle.y) * 0.19 * gather;
      }
      particle.rotation += 0.048;
      particle.scale = 1 + Math.sin(this.age * 0.12 + particle.rotation) * 0.08;
    }, this);
  };

  TextParticles.prototype.draw = function (ctx) {
    const progress = this.age / this.maxAge;
    const fadeOut = progress > 0.72 ? 1 - (progress - 0.72) / 0.28 : 1;

    ctx.save();
    this.particles.forEach(function (particle) {
      const alpha = particle.opacity * fadeOut;
      if (alpha < 0.01) return;
      const sizeKey = Math.round(particle.size * particle.scale);
      if (!textGradientCache.has(sizeKey)) {
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, sizeKey * 2.1);
        gradient.addColorStop(0, inkColor(1));
        gradient.addColorStop(0.5, inkColor(0.5));
        gradient.addColorStop(1, inkColor(0));
        textGradientCache.set(sizeKey, gradient);
      }
      ctx.setTransform(1, 0, 0, 1, particle.x, particle.y);
      ctx.rotate(particle.rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = textGradientCache.get(sizeKey);
      ctx.fillRect(-particle.size * 2.1, -particle.size * 2.1, particle.size * 4.2, particle.size * 4.2);
    }, this);
    ctx.restore();
  };

  TextParticles.prototype.isDone = function () {
    return this.age >= this.maxAge;
  };

  /* ---------- 3.6 点击墨渍（涟漪 + 飞溅墨点 + 文字粒子） ---------- */
  function InkSplash(x, y) {
    this.x = x;
    this.y = y;
    this.ripples = [];
    this.particles = [];
    this.inkText = new TextParticles(x, y);
    this.createSplash();
  }

  InkSplash.prototype.createSplash = function () {
    const rippleCount = Math.round(9 * tierScale);
    const sprayCount = Math.round(38 * tierScale);
    const upCount = Math.round(6 * tierScale);
    // 涟漪层
    for (let i = 0; i < rippleCount; i++) {
      this.ripples.push(new Ripple(
        this.x + (Math.random() - 0.5) * 12,
        this.y + (Math.random() - 0.5) * 12,
        0.85 + Math.random() * 0.45,
        i * 2.8
      ));
    }
    // 放射飞溅墨点
    for (let i = 0; i < sprayCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3.2 + Math.random() * 5.2;
      const dot = new InkDot();
      dot.reset();
      dot.x = this.x;
      dot.y = this.y;
      dot.speedX = Math.cos(angle) * speed;
      dot.speedY = Math.sin(angle) * speed;
      dot.opacity = Math.random() * 0.75 + 0.32;
      dot.size = (Math.random() * 4.2 + 2.1) * tierScale;
      this.particles.push(dot);
    }
    // 上抛墨点
    for (let i = 0; i < upCount; i++) {
      const dot = new InkDot();
      dot.reset();
      dot.x = this.x + (Math.random() - 0.5) * 30;
      dot.y = this.y + (Math.random() - 0.5) * 20;
      dot.speedX = (Math.random() - 0.5) * 1.5;
      dot.speedY = -(1.8 + Math.random() * 2.2);
      dot.opacity = 0.6 + Math.random() * 0.35;
      dot.size = 1.8 + Math.random() * 1.6;
      this.particles.push(dot);
    }
  };

  InkSplash.prototype.update = function () {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      if (!this.ripples[i].update()) this.ripples.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const dot = this.particles[i];
      dot.x += (dot.speedX || 0) * 0.98;
      dot.y += (dot.speedY || 0) * 0.98;
      if (dot.speedY) dot.speedY *= 0.985;
      dot.opacity *= 0.975;
      if (dot.opacity < 0.04) this.particles.splice(i, 1);
    }
    if (this.inkText) this.inkText.update();
    return this.ripples.length > 0 || this.particles.length > 0 ||
      (this.inkText && !this.inkText.isDone());
  };

  InkSplash.prototype.draw = function (ctx) {
    this.ripples.forEach(function (ripple) { ripple.draw(ctx); });
    this.particles.forEach(function (dot) {
      ctx.save();
      ctx.translate(dot.x, dot.y);
      ctx.fillStyle = getRadialGradient(ctx, dot.opacity, dot.size);
      ctx.beginPath();
      ctx.arc(0, 0, dot.size * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    if (this.inkText) this.inkText.draw(ctx);
  };

  /* ---------- 3.7 远景山峦 ---------- */
  function Mountain() { this.reset(); }

  Mountain.prototype.reset = function () {
    this.x = Math.random() * inkCanvas.width;
    this.y = inkCanvas.height + 220;
    this.width = Math.random() * 420 + 310;
    this.height = Math.random() * 310 + 210;
    this.opacity = Math.random() * 0.32 + 0.14;
    this.speed = Math.random() * 0.28 + 0.09;
    this.points = this.generatePoints();
    return this;
  };

  Mountain.prototype.generatePoints = function () {
    const points = [];
    const segments = 11;
    for (let i = 0; i <= segments; i++) {
      const x = (i / segments) * this.width - this.width / 2;
      const peak = Math.sin(i / segments * Math.PI) * this.height;
      points.push({ x: x, y: -peak * (0.78 + Math.random() * 0.42) });
    }
    return points;
  };

  Mountain.prototype.update = function () {
    this.y -= this.speed;
    if (this.y + this.height < 0) this.reset();
  };

  Mountain.prototype.draw = function (ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.beginPath();
    ctx.moveTo(this.points[0].x, this.points[0].y);
    for (let i = 1; i < this.points.length; i++) {
      const prev = this.points[i - 1];
      const curr = this.points[i];
      ctx.quadraticCurveTo((prev.x + curr.x) / 2, prev.y, curr.x, curr.y);
    }
    ctx.lineTo(this.width / 2, 0);
    ctx.lineTo(-this.width / 2, 0);
    ctx.closePath();

    const gradient = ctx.createLinearGradient(0, -this.height, 0, 0);
    gradient.addColorStop(0, inkColor(this.opacity));
    gradient.addColorStop(1, inkColor(0));
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();
  };

  /* ---------- 3.8 浮动雾气 ---------- */
  function Mist() { this.reset(); }

  Mist.prototype.reset = function () {
    this.x = Math.random() * inkCanvas.width;
    this.y = Math.random() * inkCanvas.height;
    this.size = Math.random() * 420 + 310;
    this.opacity = Math.random() * 0.16 + 0.09;
    this.angle = Math.random() * Math.PI * 2;
    this.speed = Math.random() * 0.18 + 0.08;
    this.pulsePhase = Math.random() * Math.PI * 2;
    return this;
  };

  Mist.prototype.update = function () {
    this.x += Math.cos(this.angle) * this.speed;
    this.y += Math.sin(this.angle) * this.speed;
    const radius = this.size;
    if (this.x < -radius) this.x = inkCanvas.width + radius;
    if (this.x > inkCanvas.width + radius) this.x = -radius;
    if (this.y < -radius) this.y = inkCanvas.height + radius;
    if (this.y > inkCanvas.height + radius) this.y = -radius;
    this.pulsePhase += 0.008;
  };

  Mist.prototype.draw = function (ctx) {
    const pulse = Math.sin(this.pulsePhase) * 0.25 + 0.75;
    const gradient = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size);
    gradient.addColorStop(0, mistColor(this.opacity * pulse));
    gradient.addColorStop(0.5, mistColor(this.opacity * pulse * 0.5));
    gradient.addColorStop(1, mistColor(0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
  };

  /* ==================== 4. 场景集合与指针交互 ==================== */

  // 根据屏幕面积确定漂浮墨点数量
  function dotCount() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const area = width * height;
    if (width < 480 || area < 400000) return 20;
    if (width < 768 || area < 700000) return 32;
    if (width < 1200) return 48;
    return 65;
  }

  const dots = Array.from({ length: dotCount() }, function () { return new InkDot(); });
  const mountains = Array.from({ length: smallScreen ? 3 : 5 }, function () { return new Mountain(); });
  const mists = Array.from({ length: (smallScreen || lowPower) ? 5 : 7 }, function () { return new Mist(); });

  const trails = [];
  const splashes = [];

  let pointerX = 0, pointerY = 0;
  let lastTrailX = 0, lastTrailY = 0;
  let trailIntensity = 0;
  let lastTrailTime = 0;

  function handlePointer(clientX, clientY) {
    startRender();
    const deltaX = clientX - lastTrailX;
    const deltaY = clientY - lastTrailY;
    trailIntensity = Math.min(Math.sqrt(deltaX * deltaX + deltaY * deltaY) * 0.1, 1.1);
    const angle = Math.atan2(deltaY, deltaX);
    pointerX = clientX;
    pointerY = clientY;

    const now = Date.now();
    if (now - lastTrailTime > 26 && trailIntensity > 0.08) {
      trails.push(new TrailStroke(clientX, clientY, angle, trailIntensity));
      lastTrailTime = now;
    }
    lastTrailX = clientX;
    lastTrailY = clientY;
  }

  inkCanvas.addEventListener("mousemove", function (e) {
    const rect = inkCanvas.getBoundingClientRect();
    handlePointer(e.clientX - rect.left, e.clientY - rect.top);
  });

  inkCanvas.addEventListener("touchmove", function (e) {
    e.preventDefault();
    const rect = inkCanvas.getBoundingClientRect();
    const touch = e.touches[0];
    handlePointer(touch.clientX - rect.left, touch.clientY - rect.top);
  }, { passive: false });

  function addSplash(clientX, clientY) {
    startRender();
    while (splashes.length >= CONFIG.maxSplashes) splashes.shift();
    splashes.push(new InkSplash(clientX, clientY));
  }

  inkCanvas.addEventListener("mousedown", function (e) {
    const rect = inkCanvas.getBoundingClientRect();
    addSplash(e.clientX - rect.left, e.clientY - rect.top);
  });

  inkCanvas.addEventListener("touchstart", function (e) {
    e.preventDefault();
    const rect = inkCanvas.getBoundingClientRect();
    const touch = e.touches[0];
    addSplash(touch.clientX - rect.left, touch.clientY - rect.top);
  }, { passive: false });

  /* ==================== 5. 邮箱弹窗与剪贴板 ==================== */

  const contactLink = document.getElementById("contactLink");
  const emailModal = document.getElementById("emailModal");
  let previouslyFocused = null;

  function openModal() {
    previouslyFocused = document.activeElement;
    emailModal.setAttribute("aria-hidden", "false");
    emailModal.classList.add("show");
    const copyButton = document.getElementById("copyBtn");
    if (copyButton) copyButton.focus();
  }

  function openModalFromLink(e) {
    if (e) e.preventDefault();
    // 按钮点击墨点动画
    if (e && e.clientX !== undefined) {
      const splash = document.createElement("div");
      splash.className = "ink-splash";
      const rect = e.target.getBoundingClientRect();
      splash.style.left = (e.clientX - rect.left) + "px";
      splash.style.top = (e.clientY - rect.top) + "px";
      e.target.appendChild(splash);
      splash.addEventListener("animationend", function () { splash.remove(); });
    }
    setTimeout(openModal, 280);
  }

  contactLink.addEventListener("click", openModalFromLink);
  contactLink.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openModalFromLink(e);
    }
  });

  const EMAIL = "yizhiluoshang@gmail.com";

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(function () { toast.classList.remove("show"); }, 2200);
  }

  function closeModal() {
    emailModal.classList.remove("show");
    emailModal.setAttribute("aria-hidden", "true");
    if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
  }

  function copyEmail() {
    const copyButton = document.getElementById("copyBtn");
    const emailText = document.getElementById("emailText");
    const originalButtonHtml = copyButton ? copyButton.innerHTML : "";

    if (!isValidEmail(EMAIL)) { showToast("邮箱格式不正确"); return; }

    function onSuccess() {
      if (navigator.vibrate) navigator.vibrate(45);

      if (emailText) {
        emailText.style.transition = "all 0.2s ease";
        emailText.style.background = inkColor(0.1);
        emailText.style.transform = "scale(1.015)";
        setTimeout(function () {
          emailText.style.background = "";
          emailText.style.transform = "";
        }, 900);
      }

      if (copyButton) {
        copyButton.style.transition = "all 0.25s cubic-bezier(0.4,0,0.2,1)";
        copyButton.classList.add("copied");
        copyButton.style.transform = "scale(0.985)";
        copyButton.innerHTML =
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
          'stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" style="margin-right:8px;vertical-align:middle" aria-hidden="true">' +
          '<polyline points="20 6 9 17 4 12"></polyline></svg><span>已复制到剪贴板</span>';
        copyButton.disabled = true;
        setTimeout(function () { if (copyButton) copyButton.style.opacity = "0.88"; }, 650);
      }

      setTimeout(function () {
        closeModal();
        if (copyButton) {
          copyButton.innerHTML = originalButtonHtml;
          copyButton.classList.remove("copied");
          copyButton.style.transform = copyButton.style.opacity = "";
          copyButton.disabled = false;
        }
      }, 1400);
    }

    // 降级方案：隐藏 input + execCommand
    function legacyCopy() {
      const input = document.createElement("input");
      input.value = EMAIL;
      input.style.position = "fixed";
      input.style.left = "-9999px";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const succeeded = document.execCommand("copy");
      document.body.removeChild(input);
      if (succeeded) onSuccess();
      else showToast("自动复制失败，请长按邮箱地址手动复制");
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(EMAIL).then(onSuccess).catch(legacyCopy);
    } else {
      legacyCopy();
    }
  }

  const emailText = document.getElementById("emailText");
  const copyButton = document.getElementById("copyBtn");
  emailText.addEventListener("click", copyEmail);
  emailText.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); copyEmail(); }
  });
  copyButton.addEventListener("click", copyEmail);

  emailModal.addEventListener("click", function (e) {
    if (e.target.id === "emailModal") closeModal();
  });

  document.addEventListener("keydown", function (e) {
    if (!emailModal.classList.contains("show")) return;
    if (e.key === "Escape") { e.preventDefault(); closeModal(); return; }
    // 弹窗内焦点循环：邮箱文本 ↔ 复制按钮
    if (e.key === "Tab") {
      const focusables = [emailText, copyButton].filter(Boolean);
      if (focusables.length < 2) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
    if (e.key === "Enter") { e.preventDefault(); copyEmail(); }
  });

  /* ==================== 6. 渲染循环与生命周期 ==================== */

  let rafId = null;

  function render(timestamp) {
    try {
      // 背景层：雾气 + 远山
      bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
      if (!reduceMotion) mists.forEach(function (mist) { mist.update(); });
      mists.forEach(function (mist) { mist.draw(bgCtx); });
      if (!reduceMotion) mountains.forEach(function (mountain) { mountain.update(); });
      mountains.forEach(function (mountain) { mountain.draw(bgCtx); });

      // 墨色层：薄雾拖底 + 墨点 + 轨迹 + 墨渍
      inkCtx.fillStyle = tintColor;
      inkCtx.fillRect(0, 0, inkCanvas.width, inkCanvas.height);
      if (!reduceMotion) dots.forEach(function (dot) { dot.update(timestamp); });
      dots.forEach(function (dot) { dot.draw(inkCtx); });

      for (let i = trails.length - 1; i >= 0; i--) {
        if (!trails[i].update()) trails.splice(i, 1);
        else trails[i].draw(inkCtx);
      }
      for (let i = splashes.length - 1; i >= 0; i--) {
        if (!splashes[i].update()) splashes.splice(i, 1);
        else splashes[i].draw(inkCtx);
      }
    } catch (err) { /* 单帧异常不中断循环 */ }

    // 降级动效：无交互粒子时暂停 rAF，避免空转耗电；指针活动时由 startRender 恢复
    const interactive = trails.length > 0 || splashes.length > 0;
    if (reduceMotion && !interactive) { rafId = null; return; }
    rafId = requestAnimationFrame(render);
  }

  function startRender() {
    if (!rafId) rafId = requestAnimationFrame(render);
  }

  function stopRender() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopRender(); else startRender();
  });

  /* ---------- 访问计数文字同步 ---------- */

  function syncCounterText() {
    const counter = document.getElementById("vercount_value_site_pv");
    if (!counter) return;
    const raw = counter.textContent.trim();
    const value = /^\d+$/.test(raw) ? raw : "0";
    counter.setAttribute("data-text", value);
    counter.style.animation = "none";
    void counter.offsetWidth; // 触发重排以重置动画
    counter.style.animation = "";
  }

  function observeCounter() {
    const counter = document.getElementById("vercount_value_site_pv");
    if (!counter) return;
    new MutationObserver(syncCounterText).observe(counter, {
      characterData: true, childList: true, subtree: true
    });
    // 外部计数脚本加载较晚或被拦截时，轮询兜底同步，超时后停止
    let polls = 0;
    const pollTimer = setInterval(function () {
      syncCounterText();
      if (++polls >= 8) clearInterval(pollTimer);
    }, 1000);
    setTimeout(syncCounterText, 800);
    setTimeout(syncCounterText, 2000);
  }

  window.addEventListener("load", function () {
    document.querySelectorAll(".ink-text").forEach(function (el) {
      el.style.animationDelay = Math.random() * 0.5 + "s";
    });
    observeCounter();
  }, { once: true });

  startRender();
})();
