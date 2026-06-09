import { useState, useRef, useCallback, useEffect } from "react";
import { Renderer, Camera, Transform, Program, Mesh, Geometry } from "ogl";

// ─── PlasmaWave (inlined from ReactBits) ───────────────────────────────────

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}

const PLASMA_VERT = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const PLASMA_FRAG = `
precision mediump float;
uniform float iTime;
uniform vec2  iResolution;
uniform vec2  uOffset;
uniform float uRotation;
uniform float uFocalLength;
uniform float uSpeed1;
uniform float uSpeed2;
uniform float uDir2;
uniform float uBend1;
uniform float uBend2;
uniform vec3  uColor1;
uniform vec3  uColor2;

const float lt   = 0.3;
const float pi   = 3.14159;
const float pi2  = 6.28318;
const float pi_2 = 1.5708;
#define MAX_STEPS 14

void mainImage(out vec4 C, in vec2 U) {
  float t = iTime * pi;
  float s = 1.0;
  float d = 0.0;
  vec2  R = iResolution;
  vec3 o = vec3(0.0, 0.0, -7.0);
  vec3 u = normalize(vec3((U - 0.5 * R) / R.y, uFocalLength));
  vec2 k = vec2(0.0);
  vec3 p;
  float t1 = t * 0.7;
  float t2 = t * 0.9;
  float tSpeed1 = t * uSpeed1;
  float tSpeed2 = t * uSpeed2 * uDir2;
  for (int i = 0; i < MAX_STEPS; ++i) {
    p = o + u * d;
    p.x -= 15.0;
    float px = p.x;
    float wob1 = uBend1 + sin(t1 + px * 0.8) * 0.1;
    float wob2 = uBend2 + cos(t2 + px * 1.1) * 0.1;
    float px2 = px + pi_2;
    vec2 sinOffset = sin(vec2(px, px2) + tSpeed1) * wob1;
    vec2 cosOffset = cos(vec2(px, px2) + tSpeed2) * wob2;
    vec2 yz = p.yz;
    float pxLt = px + lt;
    k.x = max(pxLt, length(yz - sinOffset) - lt);
    k.y = max(pxLt, length(yz - cosOffset) - lt);
    float current = min(k.x, k.y);
    s = min(s, current);
    if (s < 0.001 || d > 300.0) break;
    d += s * 0.7;
  }
  float sqrtD = sqrt(d);
  vec3 raw = max(cos(d * pi2) - s * sqrtD - vec3(k, 0.0), 0.0);
  raw.gb += 0.1;
  float maxC = max(raw.r, max(raw.g, raw.b));
  if (maxC < 0.15) discard;
  raw = raw * 0.4 + raw.brg * 0.6 + raw * raw;
  float lum = dot(raw, vec3(0.299, 0.587, 0.114));
  float w1 = max(0.0, 1.0 - k.x * 2.0);
  float w2 = max(0.0, 1.0 - k.y * 2.0);
  float wt = w1 + w2 + 0.001;
  vec3 c = (uColor1 * w1 + uColor2 * w2) / wt * lum * 3.5;
  C = vec4(c, 1.0);
}

void main() {
  vec2 coord = gl_FragCoord.xy + uOffset;
  coord -= 0.5 * iResolution;
  float c = cos(uRotation), s = sin(uRotation);
  coord = mat2(c, -s, s, c) * coord;
  coord += 0.5 * iResolution;
  vec4 color;
  mainImage(color, coord);
  gl_FragColor = color;
}
`;

function PlasmaWave(props) {
  const {
    xOffset = 0,
    yOffset = 0,
    rotationDeg = 0,
    focalLength = 0.8,
    speed1 = 0.05,
    speed2 = 0.05,
    dir2 = 1.0,
    bend1 = 1,
    bend2 = 0.5,
    colors = ["#A855F7", "#06B6D4"],
  } = props;

  const propsRef = useRef(props);
  propsRef.current = props;
  const containerRef = useRef(null);

  useEffect(() => {
    const ctn = containerRef.current;
    if (!ctn) return;
    const renderer = new Renderer({
      alpha: true,
      dpr: Math.min(window.devicePixelRatio, 1.5),
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    const gl = renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    ctn.appendChild(gl.canvas);
    const camera = new Camera(gl);
    const scene = new Transform();
    const geometry = new Geometry(gl, {
      position: { size: 2, data: new Float32Array([-1, -1, 3, -1, -1, 3]) },
    });
    const uniformOffset = new Float32Array([xOffset, yOffset]);
    const uniformResolution = new Float32Array([1, 1]);
    const c1 = hexToRgb(colors[0]);
    const c2 = hexToRgb(colors[1]);
    const program = new Program(gl, {
      vertex: PLASMA_VERT,
      fragment: PLASMA_FRAG,
      uniforms: {
        iTime: { value: 0 },
        iResolution: { value: uniformResolution },
        uOffset: { value: uniformOffset },
        uRotation: { value: (rotationDeg * Math.PI) / 180 },
        uFocalLength: { value: focalLength },
        uSpeed1: { value: speed1 },
        uSpeed2: { value: speed2 },
        uDir2: { value: dir2 },
        uBend1: { value: bend1 },
        uBend2: { value: bend2 },
        uColor1: { value: c1 },
        uColor2: { value: c2 },
      },
    });
    new Mesh(gl, { geometry, program }).setParent(scene);

    function resize() {
      if (!ctn) return;
      const { width, height } = ctn.getBoundingClientRect();
      renderer.setSize(width, height);
      uniformResolution[0] = width * renderer.dpr;
      uniformResolution[1] = height * renderer.dpr;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(ctn);
    resize();

    const startTime = performance.now();
    let animateId;
    const update = (now) => {
      const {
        xOffset: xOff = 0,
        yOffset: yOff = 0,
        rotationDeg: rot = 0,
        focalLength: fLen = 0.8,
        speed1: s1 = 0.05,
        speed2: s2 = 0.05,
        dir2: d2 = 1.0,
        bend1: b1 = 1,
        bend2: b2 = 0.5,
        colors: cols = ["#A855F7", "#06B6D4"],
      } = propsRef.current;
      uniformOffset[0] = xOff;
      uniformOffset[1] = yOff;
      program.uniforms.iTime.value = (now - startTime) * 0.001;
      program.uniforms.uRotation.value = (rot * Math.PI) / 180;
      program.uniforms.uFocalLength.value = fLen;
      program.uniforms.uSpeed1.value = s1;
      program.uniforms.uSpeed2.value = s2;
      program.uniforms.uDir2.value = d2;
      program.uniforms.uBend1.value = b1;
      program.uniforms.uBend2.value = b2;
      program.uniforms.uColor1.value = hexToRgb(cols[0]);
      program.uniforms.uColor2.value = hexToRgb(cols[1]);
      renderer.render({ scene, camera });
      animateId = requestAnimationFrame(update);
    };
    animateId = requestAnimationFrame(update);

    return () => {
      cancelAnimationFrame(animateId);
      ro.disconnect();
      if (ctn && gl.canvas.parentNode === ctn) ctn.removeChild(gl.canvas);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%" }}
    />
  );
}

// ─── BorderGlow (inlined from ReactBits) ──────────────────────────────────

function parseHSL(hslStr) {
  const match = hslStr.match(/([\d.]+)\s*([\d.]+)%?\s*([\d.]+)%?/);
  if (!match) return { h: 40, s: 80, l: 80 };
  return { h: parseFloat(match[1]), s: parseFloat(match[2]), l: parseFloat(match[3]) };
}

function buildGlowVars(glowColor, intensity) {
  const { h, s, l } = parseHSL(glowColor);
  const base = `${h}deg ${s}% ${l}%`;
  const opacities = [100, 60, 50, 40, 30, 20, 10];
  const keys = ["", "-60", "-50", "-40", "-30", "-20", "-10"];
  const vars = {};
  for (let i = 0; i < opacities.length; i++) {
    vars[`--glow-color${keys[i]}`] = `hsl(${base} / ${Math.min(opacities[i] * intensity, 100)}%)`;
  }
  return vars;
}

const GRADIENT_POSITIONS = ["80% 55%","69% 34%","8% 6%","41% 38%","86% 85%","82% 18%","51% 4%"];
const GRADIENT_KEYS = ["--gradient-one","--gradient-two","--gradient-three","--gradient-four","--gradient-five","--gradient-six","--gradient-seven"];
const COLOR_MAP = [0, 1, 2, 0, 1, 2, 1];

function buildGradientVars(colors) {
  const vars = {};
  for (let i = 0; i < 7; i++) {
    const c = colors[Math.min(COLOR_MAP[i], colors.length - 1)];
    vars[GRADIENT_KEYS[i]] = `radial-gradient(at ${GRADIENT_POSITIONS[i]}, ${c} 0px, transparent 50%)`;
  }
  vars["--gradient-base"] = `linear-gradient(${colors[0]} 0 100%)`;
  return vars;
}

function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
function easeInCubic(x) { return x * x * x; }

function animateValue({ start = 0, end = 100, duration = 1000, delay = 0, ease = easeOutCubic, onUpdate, onEnd }) {
  const t0 = performance.now() + delay;
  function tick() {
    const elapsed = performance.now() - t0;
    const t = Math.min(elapsed / duration, 1);
    onUpdate(start + (end - start) * ease(t));
    if (t < 1) requestAnimationFrame(tick);
    else if (onEnd) onEnd();
  }
  setTimeout(() => requestAnimationFrame(tick), delay);
}

const borderGlowStyles = `
.border-glow-card {
  --edge-proximity: 0;
  --cursor-angle: 45deg;
  --edge-sensitivity: 30;
  --color-sensitivity: calc(var(--edge-sensitivity) + 20);
  --border-radius: 28px;
  --glow-padding: 40px;
  --cone-spread: 25;
  position: relative;
  border-radius: var(--border-radius);
  isolation: isolate;
  transform: translate3d(0, 0, 0.01px);
  display: grid;
  border: 1px solid rgb(255 255 255 / 15%);
  background: var(--card-bg, #120F17);
  overflow: visible;
  box-shadow: rgba(0,0,0,.1) 0 1px 2px,rgba(0,0,0,.1) 0 2px 4px,rgba(0,0,0,.1) 0 4px 8px,rgba(0,0,0,.1) 0 8px 16px,rgba(0,0,0,.1) 0 16px 32px,rgba(0,0,0,.1) 0 32px 64px;
}
.border-glow-card::before,.border-glow-card::after,.border-glow-card > .edge-light {
  content:"";position:absolute;inset:0;border-radius:inherit;transition:opacity .25s ease-out;z-index:-1;
}
.border-glow-card:not(:hover):not(.sweep-active)::before,
.border-glow-card:not(:hover):not(.sweep-active)::after,
.border-glow-card:not(:hover):not(.sweep-active) > .edge-light {
  opacity:0;transition:opacity .75s ease-in-out;
}
.border-glow-card::before {
  border:1px solid transparent;
  background:
    linear-gradient(var(--card-bg,#120F17) 0 100%) padding-box,
    linear-gradient(rgb(255 255 255/0%) 0% 100%) border-box,
    var(--gradient-one) border-box,var(--gradient-two) border-box,var(--gradient-three) border-box,
    var(--gradient-four) border-box,var(--gradient-five) border-box,var(--gradient-six) border-box,
    var(--gradient-seven) border-box,var(--gradient-base) border-box;
  opacity:calc((var(--edge-proximity) - var(--color-sensitivity)) / (100 - var(--color-sensitivity)));
  mask-image:conic-gradient(from var(--cursor-angle) at center,
    black calc(var(--cone-spread)*1%),
    transparent calc((var(--cone-spread)+15)*1%),
    transparent calc((100 - var(--cone-spread) - 15)*1%),
    black calc((100 - var(--cone-spread))*1%));
}
.border-glow-card::after {
  border:1px solid transparent;
  background:
    var(--gradient-one) padding-box,var(--gradient-two) padding-box,var(--gradient-three) padding-box,
    var(--gradient-four) padding-box,var(--gradient-five) padding-box,var(--gradient-six) padding-box,
    var(--gradient-seven) padding-box,var(--gradient-base) padding-box;
  mask-image:
    linear-gradient(to bottom,black,black),
    radial-gradient(ellipse at 50% 50%,black 40%,transparent 65%),
    radial-gradient(ellipse at 66% 66%,black 5%,transparent 40%),
    radial-gradient(ellipse at 33% 33%,black 5%,transparent 40%),
    radial-gradient(ellipse at 66% 33%,black 5%,transparent 40%),
    radial-gradient(ellipse at 33% 66%,black 5%,transparent 40%),
    conic-gradient(from var(--cursor-angle) at center,transparent 5%,black 15%,black 85%,transparent 95%);
  mask-composite:subtract,add,add,add,add,add;
  opacity:calc(var(--fill-opacity,.5) * (var(--edge-proximity) - var(--color-sensitivity)) / (100 - var(--color-sensitivity)));
  mix-blend-mode:soft-light;
}
.border-glow-card > .edge-light {
  inset:calc(var(--glow-padding)*-1);pointer-events:none;z-index:1;
  mask-image:conic-gradient(from var(--cursor-angle) at center,black 2.5%,transparent 10%,transparent 90%,black 97.5%);
  opacity:calc((var(--edge-proximity) - var(--edge-sensitivity)) / (100 - var(--edge-sensitivity)));
  mix-blend-mode:plus-lighter;
}
.border-glow-card > .edge-light::before {
  content:"";position:absolute;inset:var(--glow-padding);border-radius:inherit;
  box-shadow:
    inset 0 0 0 1px var(--glow-color),inset 0 0 1px 0 var(--glow-color-60),
    inset 0 0 3px 0 var(--glow-color-50),inset 0 0 6px 0 var(--glow-color-40),
    inset 0 0 15px 0 var(--glow-color-30),inset 0 0 25px 2px var(--glow-color-20),
    inset 0 0 50px 2px var(--glow-color-10),
    0 0 1px 0 var(--glow-color-60),0 0 3px 0 var(--glow-color-50),
    0 0 6px 0 var(--glow-color-40),0 0 15px 0 var(--glow-color-30),
    0 0 25px 2px var(--glow-color-20),0 0 50px 2px var(--glow-color-10);
}
.border-glow-inner {
  display:flex;flex-direction:column;position:relative;overflow:auto;z-index:1;
}
`;

function BorderGlow({
  children,
  className = "",
  edgeSensitivity = 30,
  glowColor = "40 80 80",
  backgroundColor = "#120F17",
  borderRadius = 28,
  glowRadius = 40,
  glowIntensity = 1.0,
  coneSpread = 25,
  animated = false,
  colors = ["#c084fc", "#f472b6", "#38bdf8"],
  fillOpacity = 0.5,
}) {
  const cardRef = useRef(null);

  const getCenterOfElement = useCallback((el) => {
    const { width, height } = el.getBoundingClientRect();
    return [width / 2, height / 2];
  }, []);

  const getEdgeProximity = useCallback((el, x, y) => {
    const [cx, cy] = getCenterOfElement(el);
    const dx = x - cx; const dy = y - cy;
    let kx = Infinity; let ky = Infinity;
    if (dx !== 0) kx = cx / Math.abs(dx);
    if (dy !== 0) ky = cy / Math.abs(dy);
    return Math.min(Math.max(1 / Math.min(kx, ky), 0), 1);
  }, [getCenterOfElement]);

  const getCursorAngle = useCallback((el, x, y) => {
    const [cx, cy] = getCenterOfElement(el);
    const dx = x - cx; const dy = y - cy;
    if (dx === 0 && dy === 0) return 0;
    let degrees = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
    if (degrees < 0) degrees += 360;
    return degrees;
  }, [getCenterOfElement]);

  const handlePointerMove = useCallback((e) => {
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    card.style.setProperty("--edge-proximity", `${(getEdgeProximity(card, x, y) * 100).toFixed(3)}`);
    card.style.setProperty("--cursor-angle", `${getCursorAngle(card, x, y).toFixed(3)}deg`);
  }, [getEdgeProximity, getCursorAngle]);

  useEffect(() => {
    if (!animated || !cardRef.current) return;
    const card = cardRef.current;
    card.classList.add("sweep-active");
    card.style.setProperty("--cursor-angle", "110deg");
    animateValue({ duration: 500, onUpdate: v => card.style.setProperty("--edge-proximity", v) });
    animateValue({ ease: easeInCubic, duration: 1500, end: 50, onUpdate: v => card.style.setProperty("--cursor-angle", `${355 * (v / 100) + 110}deg`) });
    animateValue({ ease: easeOutCubic, delay: 1500, duration: 2250, start: 50, end: 100, onUpdate: v => card.style.setProperty("--cursor-angle", `${355 * (v / 100) + 110}deg`) });
    animateValue({ ease: easeInCubic, delay: 2500, duration: 1500, start: 100, end: 0,
      onUpdate: v => card.style.setProperty("--edge-proximity", v),
      onEnd: () => card.classList.remove("sweep-active"),
    });
  }, [animated]);

  const glowVars = buildGlowVars(glowColor, glowIntensity);

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      className={`border-glow-card ${className}`}
      style={{
        "--card-bg": backgroundColor,
        "--edge-sensitivity": edgeSensitivity,
        "--border-radius": `${borderRadius}px`,
        "--glow-padding": `${glowRadius}px`,
        "--cone-spread": coneSpread,
        "--fill-opacity": fillOpacity,
        ...glowVars,
        ...buildGradientVars(colors),
      }}
    >
      <span className="edge-light" />
      <div className="border-glow-inner">{children}</div>
    </div>
  );
}

// ─── BrowserFrame ──────────────────────────────────────────────────────────

function BrowserFrame({ src, status, onInput }) {
  const imgRef = useRef(null);
  const touchStartRef = useRef(null);

  const toRelativeCoords = (e) => {
    const rect = imgRef.current.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * 1280),
      y: Math.round(((e.clientY - rect.top) / rect.height) * 800),
    };
  };

  const handleClick = (e) => {
    if (status !== "live") return;
    onInput("click", toRelativeCoords(e));
  };

  const handleWheel = (e) => {
    if (status !== "live") return;
    onInput("scroll", { deltaX: e.deltaX, deltaY: e.deltaY });
  };

  // Touch swipe for back/forward
  const handleTouchStart = (e) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || status !== "live") return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) {
      if (dx > 0) {
        onInput("back", {});
      } else {
        onInput("forward", {});
      }
    }
    touchStartRef.current = null;
  };

  if (!src) {
    return (
      <div style={{
        width: "100%",
        aspectRatio: "16/10",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        color: "rgba(255,255,255,0.25)",
        fontSize: 15,
        fontFamily: "'Space Mono', monospace",
        letterSpacing: "0.04em",
      }}>
        {(status === "connecting" || status === "live") && (
          <>
            <div style={{
              width: 32, height: 32, border: "2px solid rgba(139,92,246,0.4)",
              borderTopColor: "#8b5cf6", borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
            }} />
            <span style={{ color: "rgba(139,92,246,0.7)" }}>
              {status === "connecting" ? "Launching Chromium…" : "Starting stream…"}
            </span>
          </>
        )}
        {status === "idle" && (
          <>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>
              <line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>
              <line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>
            </svg>
            <span>Press <strong style={{ color: "rgba(255,255,255,0.4)", fontWeight: 600 }}>Start</strong> to launch browser</span>
          </>
        )}
        {status === "stopping" && <span style={{ color: "rgba(239,68,68,0.6)" }}>Shutting down…</span>}
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      src={src}
      alt="Browser stream"
      onClick={handleClick}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{
        width: "100%",
        display: "block",
        cursor: "crosshair",
        userSelect: "none",
        WebkitUserSelect: "none",
        imageRendering: "auto",
        willChange: "contents",
      }}
    />
  );
}

// ─── Windows-style Title Bar ───────────────────────────────────────────────

function WindowsTitleBar({ title, fps, onStop, isLive, onBack, onForward, onNavigate, url, setUrl }) {
  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      height: 38,
      background: "rgba(20,20,32,0.98)",
      borderBottom: "1px solid rgba(255,255,255,0.07)",
      userSelect: "none",
      flexShrink: 0,
    }}>
      {/* Left: nav controls */}
      <div style={{ display: "flex", alignItems: "center", gap: 2, padding: "0 8px" }}>
        {/* Back */}
        <button
          onClick={onBack}
          disabled={!isLive}
          title="Back"
          style={{
            width: 28, height: 28, borderRadius: 4,
            background: "transparent",
            border: "none",
            color: isLive ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.2)",
            cursor: isLive ? "pointer" : "default",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 15,
            transition: "background 0.15s",
          }}
          onMouseEnter={e => isLive && (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
          onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
        >
          ‹
        </button>
        {/* Forward */}
        <button
          onClick={onForward}
          disabled={!isLive}
          title="Forward"
          style={{
            width: 28, height: 28, borderRadius: 4,
            background: "transparent",
            border: "none",
            color: isLive ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.2)",
            cursor: isLive ? "pointer" : "default",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 15,
            transition: "background 0.15s",
          }}
          onMouseEnter={e => isLive && (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
          onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
        >
          ›
        </button>
      </div>

      {/* Center: URL bar */}
      <div style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        background: "rgba(255,255,255,0.05)",
        border: "1px solid rgba(255,255,255,0.09)",
        borderRadius: 6,
        height: 26,
        margin: "0 4px",
        overflow: "hidden",
        opacity: isLive ? 1 : 0.35,
        transition: "opacity 0.2s, border-color 0.2s",
      }}
      onFocus={() => {}}
      >
        <span style={{
          padding: "0 8px",
          color: "rgba(255,255,255,0.2)",
          fontSize: 12,
          userSelect: "none",
        }}>⌕</span>
        <input
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => {
            e.stopPropagation(); // don't forward URL-bar keys to browser
            if (e.key === "Enter" && isLive) {
              onNavigate(url);
            }
          }}
          placeholder={isLive ? "Enter URL…" : "Start browser first"}
          disabled={!isLive}
          style={{
            flex: 1,
            background: "transparent",
            border: "none",
            outline: "none",
            color: "rgba(255,255,255,0.8)",
            fontSize: 12,
            fontFamily: "'Space Mono', monospace",
            padding: "0 4px 0 0",
            caretColor: "#8b5cf6",
          }}
        />
      </div>

      {/* FPS badge */}
      {fps > 0 && (
        <div style={{
          border: "1px solid rgba(34,197,94,0.2)",
          borderRadius: 10,
          padding: "2px 8px",
          fontSize: 10,
          color: "rgba(34,197,94,0.8)",
          fontFamily: "'Space Mono', monospace",
          background: "rgba(34,197,94,0.05)",
          marginRight: 4,
          whiteSpace: "nowrap",
        }}>
          {fps} fps
        </div>
      )}

      {/* Right: Windows-style window controls */}
      <div style={{ display: "flex", alignItems: "stretch", height: "100%" }}>
        {/* Minimize (decorative) */}
        <button
          style={{
            width: 46, height: "100%",
            background: "transparent", border: "none",
            color: "rgba(255,255,255,0.55)",
            cursor: "default",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 13,
            transition: "background 0.15s",
          }}
          onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.07)"}
          onMouseLeave={e => e.currentTarget.style.background = "transparent"}
        >
          ─
        </button>
        {/* Maximize (decorative) */}
        <button
          style={{
            width: 46, height: "100%",
            background: "transparent", border: "none",
            color: "rgba(255,255,255,0.55)",
            cursor: "default",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 16,
            transition: "background 0.15s",
          }}
          onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.07)"}
          onMouseLeave={e => e.currentTarget.style.background = "transparent"}
        >
          □
        </button>
        {/* Stop Browser button — clear text */}
        <button
          onClick={onStop}
          title="Stop browser and return to home"
          style={{
            padding: "0 14px", height: "100%",
            background: "transparent", border: "none",
            color: "rgba(239,68,68,0.8)",
            cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            fontSize: 11,
            fontFamily: "'Space Mono', monospace",
            letterSpacing: "0.04em",
            transition: "background 0.15s, color 0.15s",
            borderRadius: "0 12px 0 0",
            whiteSpace: "nowrap",
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = "rgba(239,68,68,0.15)";
            e.currentTarget.style.color = "#ef4444";
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = "transparent";
            e.currentTarget.style.color = "rgba(239,68,68,0.8)";
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
          </svg>
          Stop Browser
        </button>
      </div>
    </div>
  );
}

// ─── Tab Bar ──────────────────────────────────────────────────────────────

function TabBar({ tabs, activeTab, onSwitchTab, onAddTab, onCloseTab }) {
  return (
    <div style={{
      display: "flex",
      alignItems: "flex-end",
      background: "rgba(15,15,25,0.98)",
      borderBottom: "1px solid rgba(255,255,255,0.06)",
      padding: "6px 8px 0 8px",
      gap: 3,
      overflowX: "auto",
      flexShrink: 0,
    }}>
      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          onClick={() => onSwitchTab(tab.id)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "5px 12px 5px 14px",
            borderRadius: "6px 6px 0 0",
            background: activeTab === tab.id
              ? "rgba(139,92,246,0.15)"
              : "rgba(255,255,255,0.03)",
            border: activeTab === tab.id
              ? "1px solid rgba(139,92,246,0.3)"
              : "1px solid transparent",
            borderBottom: activeTab === tab.id ? "1px solid rgba(20,14,32,0.98)" : "1px solid transparent",
            color: activeTab === tab.id ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.4)",
            fontSize: 11,
            fontFamily: "'Space Mono', monospace",
            cursor: "pointer",
            minWidth: 120,
            maxWidth: 200,
            position: "relative",
            bottom: -1,
            transition: "background 0.15s, color 0.15s",
            whiteSpace: "nowrap",
            overflow: "hidden",
          }}
        >
          {/* favicon placeholder */}
          <div style={{
            width: 12, height: 12, borderRadius: 2,
            background: activeTab === tab.id ? "#8b5cf6" : "rgba(255,255,255,0.2)",
            flexShrink: 0,
          }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", flex: 1 }}>
            {tab.title || `Tab ${i + 1}`}
          </span>
          {/* Close tab button */}
          <button
            onClick={e => { e.stopPropagation(); onCloseTab(tab.id); }}
            style={{
              width: 16, height: 16,
              borderRadius: 3,
              background: "transparent",
              border: "none",
              color: "rgba(255,255,255,0.4)",
              cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 11,
              flexShrink: 0,
              lineHeight: 1,
              padding: 0,
              transition: "background 0.1s, color 0.1s",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = "rgba(239,68,68,0.3)";
              e.currentTarget.style.color = "#ef4444";
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "rgba(255,255,255,0.4)";
            }}
          >
            ×
          </button>
        </div>
      ))}
      {/* New tab button */}
      <button
        onClick={onAddTab}
        title="New tab"
        style={{
          width: 28, height: 28,
          marginBottom: 1,
          borderRadius: "5px 5px 0 0",
          background: "transparent",
          border: "1px solid transparent",
          color: "rgba(255,255,255,0.35)",
          cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 18,
          transition: "background 0.15s, color 0.15s",
        }}
        onMouseEnter={e => {
          e.currentTarget.style.background = "rgba(255,255,255,0.07)";
          e.currentTarget.style.color = "rgba(255,255,255,0.7)";
        }}
        onMouseLeave={e => {
          e.currentTarget.style.background = "transparent";
          e.currentTarget.style.color = "rgba(255,255,255,0.35)";
        }}
      >
        +
      </button>
    </div>
  );
}

// ─── Landing Screen ────────────────────────────────────────────────────────

function LandingScreen({ onOpen }) {
  return (
    <div style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "100vh",
      gap: 32,
      animation: "fadeIn 0.5s ease-out",
    }}>
      {/* Logo / Title */}
      <div style={{ textAlign: "center" }}>
        <div style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          marginBottom: 12,
        }}>
          <div style={{
            width: 10, height: 10, borderRadius: "50%",
            background: "#8b5cf6",
            boxShadow: "0 0 18px #8b5cf6, 0 0 36px rgba(139,92,246,0.4)",
          }} />
          <span style={{
            fontSize: 12, letterSpacing: "0.2em",
            color: "rgba(255,255,255,0.6)",
            textTransform: "uppercase",
            fontFamily: "'Space Mono', monospace",
          }}>
            Remote Browser Controller
          </span>
        </div>
        <h1 style={{
          fontSize: "clamp(2.2rem, 5vw, 3.8rem)",
          fontWeight: 700,
          color: "#fff",
          letterSpacing: "-0.02em",
          lineHeight: 1.1,
          fontFamily: "'Space Mono', monospace",
          textShadow: "0 0 60px rgba(139,92,246,0.5)",
        }}>
          Open a Remote<br />
          <span style={{
            background: "linear-gradient(135deg, #8b5cf6 0%, #06b6d4 60%, #f472b6 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}>Browser Session</span>
        </h1>
        <p style={{
          marginTop: 16,
          color: "rgba(255,255,255,0.7)",
          fontSize: 14,
          fontFamily: "'Space Mono', monospace",
          letterSpacing: "0.04em",
        }}>
          Stream and control a browser remotely, right from here
        </p>
      </div>

      {/* Open browser button */}
      <button
        id="open-browser-btn"
        onClick={onOpen}
        style={{
          position: "relative",
          padding: "16px 48px",
          fontSize: 15,
          fontFamily: "'Space Mono', monospace",
          letterSpacing: "0.06em",
          color: "#fff",
          background: "linear-gradient(135deg, rgba(139,92,246,0.9) 0%, rgba(6,182,212,0.9) 100%)",
          border: "1px solid rgba(139,92,246,0.5)",
          borderRadius: 12,
          cursor: "pointer",
          boxShadow: "0 0 24px rgba(139,92,246,0.35), 0 8px 32px rgba(0,0,0,0.4)",
          transition: "transform 0.2s, box-shadow 0.2s",
          overflow: "hidden",
        }}
        onMouseEnter={e => {
          e.currentTarget.style.transform = "scale(1.04)";
          e.currentTarget.style.boxShadow = "0 0 40px rgba(139,92,246,0.6), 0 12px 40px rgba(0,0,0,0.5)";
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = "scale(1)";
          e.currentTarget.style.boxShadow = "0 0 24px rgba(139,92,246,0.35), 0 8px 32px rgba(0,0,0,0.4)";
        }}
        onMouseDown={e => e.currentTarget.style.transform = "scale(0.98)"}
        onMouseUp={e => e.currentTarget.style.transform = "scale(1.04)"}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"/>
            <line x1="2" y1="12" x2="22" y2="12"/>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
          </svg>
          Open Browser
        </span>
      </button>

      {/* Feature tags removed as requested */}
    </div>
  );
}

// ─── App Shell ────────────────────────────────────────────────────────────

const WS_URL = "ws://localhost:4000";
const API_URL = "http://localhost:4000/api";

let tabIdCounter = 1;

export default function App() {
  // screen: "landing" | "browser"
  const [screen, setScreen] = useState("landing");
  const [status, setStatus] = useState("idle");
  const [frameUrl, setFrameUrl] = useState(null);
  const [fps, setFps] = useState(0);
  const [urlBar, setUrlBar] = useState("");

  // Multi-tab state
  const [tabs, setTabs] = useState([{ id: 1, title: "New Tab" }]);
  const [activeTab, setActiveTab] = useState(1);

  const wsRef = useRef(null);
  const prevUrlRef = useRef(null);
  const fpsRef = useRef({ count: 0, last: Date.now() });

  const start = async () => {
    setStatus("connecting");
    await fetch(`${API_URL}/start`, { method: "POST" });

    const ws = new WebSocket(`${WS_URL}?pageId=1`);
    ws.binaryType = "arraybuffer";
    ws.onmessage = (e) => {
      const blob = new Blob([e.data], { type: "image/jpeg" });
      const url = URL.createObjectURL(blob);
      setFrameUrl(url);
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = url;

      // FPS tracking
      fpsRef.current.count++;
      const now = Date.now();
      if (now - fpsRef.current.last > 1000) {
        setFps(fpsRef.current.count);
        fpsRef.current = { count: 0, last: now };
      }
    };
    ws.onopen = () => setStatus("live");
    ws.onclose = () => { setStatus("idle"); setFps(0); };
    wsRef.current = ws;
  };

  const stop = async () => {
    setStatus("stopping");
    wsRef.current?.close();
    await fetch(`${API_URL}/stop`, { method: "POST" });
    setStatus("idle");
    setFrameUrl(null);
    setFps(0);
    // Return to landing screen
    setScreen("landing");
  };

  const sendInput = useCallback(async (type, payload) => {
    await fetch(`${API_URL}/input`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, pageId: String(activeTab), ...payload }),
    });
  }, [activeTab]);

  const handleNavigate = useCallback((url) => {
    sendInput("navigate", { url });
  }, [sendInput]);

  const handleBack = useCallback(() => {
    sendInput("back", {});
  }, [sendInput]);

  const handleForward = useCallback(() => {
    sendInput("forward", {});
  }, [sendInput]);

  // Open browser: go to browser screen and start
  const handleOpenBrowser = () => {
    setScreen("browser");
    start();
  };

  // Multi-tab handlers — fully independent tabs via server-side pages
  const handleAddTab = async () => {
    tabIdCounter++;
    const newId = tabIdCounter;
    const newTab = { id: newId, title: "New Tab" };
    setTabs(prev => [...prev, newTab]);
    setActiveTab(newId);
    // Create a new page in the container
    if (status === "live") {
      await fetch(`${API_URL}/page/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: String(newId) }),
      });
      // Tell WebSocket to stream this new tab
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: "switchTab", pageId: String(newId) }));
      }
    }
  };

  const handleCloseTab = async (id) => {
    // Close the server-side page
    if (status === "live") {
      await fetch(`${API_URL}/page/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: String(id) }),
      });
    }
    setTabs(prev => {
      const next = prev.filter(t => t.id !== id);
      if (next.length === 0) {
        stop();
        return [{ id: 1, title: "New Tab" }];
      }
      // If we're closing the active tab, switch to the last remaining one
      if (activeTab === id) {
        const switchTo = next[next.length - 1].id;
        setActiveTab(switchTo);
        if (wsRef.current && wsRef.current.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: "switchTab", pageId: String(switchTo) }));
        }
      }
      return next;
    });
  };

  const handleSwitchTab = (id) => {
    setActiveTab(id);
    // Tell WebSocket to stream this tab's screenshots
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: "switchTab", pageId: String(id) }));
    }
  };

  // Global key forwarding — full keyboard support (single event only, no double input)
  useEffect(() => {
    if (screen !== "browser") return;

    const handler = (e) => {
      if (status !== "live") return;

      // Don't intercept if focus is in URL input
      if (document.activeElement && document.activeElement.tagName === "INPUT") return;

      const specialKeys = {
        Backspace: "Backspace",
        Delete: "Delete",
        Enter: "Return",
        Tab: "Tab",
        Escape: "Escape",
        ArrowUp: "Up",
        ArrowDown: "Down",
        ArrowLeft: "Left",
        ArrowRight: "Right",
        Home: "Home",
        End: "End",
        PageUp: "Prior",
        PageDown: "Next",
        F1: "F1", F2: "F2", F3: "F3", F4: "F4",
        F5: "F5", F6: "F6", F7: "F7", F8: "F8",
        F9: "F9", F10: "F10", F11: "F11", F12: "F12",
        " ": "space",
        Control: null, Shift: null, Alt: null, Meta: null,
      };

      // Build modifier string
      const mods = [];
      if (e.ctrlKey) mods.push("ctrl");
      if (e.altKey) mods.push("alt");
      if (e.shiftKey) mods.push("shift");
      if (e.metaKey) mods.push("meta");

      let key = e.key;

      if (key in specialKeys) {
        if (specialKeys[key] === null) return; // pure modifier
        key = specialKeys[key];
        e.preventDefault();
      }

      // Build key string with modifiers
      const fullKey = [...mods, key].join("+");

      // Only send ONE event — key press handles everything
      // (the /key endpoint calls page.keyboard.press which types the character)
      sendInput("key", { key: fullKey, pageId: String(activeTab) });
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [status, sendInput, screen]);

  return (
    <>
      <style>{borderGlowStyles}</style>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #09090f; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(30px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
        .app-content { animation: fadeIn 0.4s ease-out; }
        .browser-screen { animation: slideUp 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(139,92,246,0.3); border-radius: 2px; }
      `}</style>

      {/* Full-bleed plasma background — always visible */}
      <div style={{
        position: "fixed", inset: 0,
        opacity: 0.32, pointerEvents: "none", zIndex: 0,
      }}>
        <PlasmaWave
          colors={["#7c3aed", "#0891b2"]}
          speed1={0.04}
          speed2={0.035}
          focalLength={0.8}
          bend1={1.2}
          bend2={0.6}
          dir2={-1}
          rotationDeg={15}
        />
      </div>

      {/* Screens */}
      <div style={{ position: "relative", zIndex: 1, minHeight: "100vh", fontFamily: "'Space Mono', monospace" }}>

        {/* ── Landing Screen ── */}
        {screen === "landing" && (
          <LandingScreen onOpen={handleOpenBrowser} />
        )}

        {/* ── Browser Screen ── */}
        {screen === "browser" && (
          <div className="browser-screen" style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px 16px",
          }}>
            {/* Header label */}
            <div style={{
              display: "flex", alignItems: "center", gap: 10,
              marginBottom: 12, alignSelf: "flex-start",
              marginLeft: "calc((100% - min(1160px, 95vw)) / 2)",
            }}>
              <div style={{
                width: 7, height: 7, borderRadius: "50%",
                background: status === "live" ? "#22c55e" : status === "connecting" ? "#f59e0b" : "#6b7280",
                boxShadow: status === "live" ? "0 0 10px #22c55e" : "none",
                transition: "background 0.3s",
              }} />
              <span style={{
                fontSize: 10, letterSpacing: "0.18em",
                color: "rgba(255,255,255,0.3)",
                textTransform: "uppercase",
              }}>
                Remote Browser · {status}
              </span>
            </div>

            <div style={{ width: "min(1160px, 95vw)" }}>
              <BorderGlow
                backgroundColor="#0a0a18"
                borderRadius={14}
                glowRadius={48}
                glowColor="270 70 65"
                glowIntensity={1.2}
                coneSpread={20}
                edgeSensitivity={20}
                fillOpacity={0.3}
                colors={["#8b5cf6", "#06b6d4", "#f472b6"]}
              >
                <div style={{
                  borderRadius: 14,
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                }}>
                  {/* Tab bar */}
                  <TabBar
                    tabs={tabs}
                    activeTab={activeTab}
                    onSwitchTab={handleSwitchTab}
                    onAddTab={handleAddTab}
                    onCloseTab={handleCloseTab}
                  />

                  {/* Windows-style title bar with controls */}
                  <WindowsTitleBar
                    title="Remote Browser"
                    fps={fps}
                    onStop={stop}
                    isLive={status === "live"}
                    onBack={handleBack}
                    onForward={handleForward}
                    onNavigate={handleNavigate}
                    url={urlBar}
                    setUrl={setUrlBar}
                  />

                  {/* Browser viewport */}
                  <div style={{
                    background: "#0a0a18",
                    position: "relative",
                  }}>
                    {/* Status overlay when not live */}
                    {status === "connecting" && (
                      <div style={{
                        position: "absolute", inset: 0, zIndex: 5,
                        display: "flex", flexDirection: "column",
                        alignItems: "center", justifyContent: "center",
                        gap: 12, background: "rgba(10,10,24,0.85)",
                        backdropFilter: "blur(4px)",
                      }}>
                        <div style={{
                          width: 36, height: 36,
                          border: "2px solid rgba(139,92,246,0.3)",
                          borderTopColor: "#8b5cf6",
                          borderRadius: "50%",
                          animation: "spin 0.8s linear infinite",
                        }} />
                        <span style={{
                          color: "rgba(139,92,246,0.8)",
                          fontSize: 13,
                          fontFamily: "'Space Mono', monospace",
                        }}>Launching Chromium…</span>
                      </div>
                    )}
                    <BrowserFrame src={frameUrl} status={status} onInput={sendInput} />
                  </div>
                </div>
              </BorderGlow>
            </div>
          </div>
        )}
      </div>
    </>
  );
}