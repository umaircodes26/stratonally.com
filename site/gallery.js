/* ============================================================
   STRATON ALLY — gallery stage
   Volumetric particle terrain (raw WebGL) + chapter motion
   ============================================================ */
(() => {
  "use strict";

  const canvas = document.getElementById("galTerrain");
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const pointer = { x: -4, y: -4, tx: -4, ty: -4 };

  function createRenderer(gl) {
    const VERT = `
      precision highp float;

      attribute vec3 aPos;
      attribute float aRand;
      attribute float aKind;

      uniform mat4 uProj;
      uniform mat4 uView;
      uniform float uTime;
      uniform float uDpr;
      uniform vec2 uPointer;

      varying float vH;
      varying float vFog;
      varying float vContour;
      varying float vKind;
      varying float vPointerDist;
      varying float vTwinkle;

      float hills(vec2 p) {
        float h = 0.0;
        h += sin(p.x * 0.16 + 0.9) * cos(p.y * 0.12 - 0.5) * 3.4;
        h += sin(p.x * 0.37 + p.y * 0.19 + 1.7) * 1.45;
        h += sin(p.x * 0.95 - p.y * 0.61 + 0.6) * 0.46;
        h += sin(p.x * 2.1 + p.y * 1.7) * 0.13;
        h -= exp(-p.x * p.x * 0.0055) * 2.6;
        return h;
      }

      void main() {
        vec3 p = aPos;
        float drift = uTime * 0.55;
        p.z = mod(p.z + 72.0 + drift, 80.0) - 72.0;
        p.x += (fract(aRand * 13.17) - 0.5) * 0.36;
        p.z += (fract(aRand * 7.31) - 0.5) * 0.36;

        float h = hills(p.xz);
        h += sin(p.x * 0.045 + uTime * 0.19) * 0.7;
        h += sin(p.z * 0.055 - uTime * 0.14) * 0.55;

        float y = h;
        float size = 1.0;
        float twinkle = 1.0;

        if (aKind > 0.5) {
          y = h + 1.4 + fract(aRand * 5.7) * 7.5;
          y += sin(uTime * (0.35 + aRand * 0.5) + aRand * 41.0) * 0.55;
          size = 1.35;
          twinkle = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * (1.1 + aRand) + aRand * 17.0));
        }

        vec4 mv = uView * vec4(p.x, y, p.z, 1.0);
        vec4 clip = uProj * mv;
        gl_Position = clip;

        float dist = max(-mv.z, 0.6);
        gl_PointSize = clamp(uDpr * size * (1.15 + fract(aRand * 3.9) * 2.2) * (54.0 / dist), 1.5 * uDpr, 15.0 * uDpr);

        vH = h;
        vKind = aKind;
        vTwinkle = twinkle;
        float seam = smoothstep(-72.0, -67.0, p.z) * (1.0 - smoothstep(6.0, 8.0, p.z));
        vFog = seam * (1.0 - smoothstep(7.0, 92.0, dist)) * smoothstep(0.6, 3.4, dist);
        vContour = 1.0 - smoothstep(0.0, 0.17, abs(fract(h * 1.35) - 0.5));
        vPointerDist = length(clip.xy / clip.w - uPointer);
      }
    `;

    const FRAG = `
      precision mediump float;

      varying float vH;
      varying float vFog;
      varying float vContour;
      varying float vKind;
      varying float vPointerDist;
      varying float vTwinkle;

      vec3 hue(float t) {
        return clamp(0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))), 0.0, 1.0);
      }

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float r = length(uv);
        if (r > 0.5) discard;

        float soft = 1.0 - smoothstep(0.06, 0.5, r);
        float core = pow(soft, 1.9);

        vec3 deep = vec3(0.10, 0.17, 0.05);
        vec3 mid = vec3(0.50, 0.68, 0.18);
        vec3 hot = vec3(0.88, 1.0, 0.55);

        float t = clamp(vH * 0.16 + 0.48, 0.0, 1.0);
        vec3 col = mix(deep, mid, smoothstep(0.0, 0.7, t));
        col = mix(col, hot, smoothstep(0.6, 1.0, t) * 0.85);

        col += hot * vContour * 0.55;
        col = mix(col, vec3(0.95, 1.0, 0.72), vKind * 0.7);

        float p = 1.0 - smoothstep(0.0, 0.62, vPointerDist);
        vec3 iri = hue(vPointerDist * 1.6 + vH * 0.08);
        col = mix(col, col * 0.35 + iri * 0.9, p * 0.5);

        float alpha = core * vFog * (0.62 + vContour * 0.5);
        alpha *= mix(1.0, 0.55 + vTwinkle * 0.8, vKind);

        gl_FragColor = vec4(col, alpha);
      }
    `;

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const error = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw Error(error);
      }
      return shader;
    }

    const vertex = compile(gl.VERTEX_SHADER, VERT);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw Error(error);
    }
    gl.useProgram(program);

    const loc = {
      aPos: gl.getAttribLocation(program, "aPos"),
      aRand: gl.getAttribLocation(program, "aRand"),
      aKind: gl.getAttribLocation(program, "aKind"),
      uProj: gl.getUniformLocation(program, "uProj"),
      uView: gl.getUniformLocation(program, "uView"),
      uTime: gl.getUniformLocation(program, "uTime"),
      uDpr: gl.getUniformLocation(program, "uDpr"),
      uPointer: gl.getUniformLocation(program, "uPointer"),
    };

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let count = 0;
    let mobileDensity;

    function updateDensity(mobile) {
      if (mobileDensity === mobile) return;
      mobileDensity = mobile;
      const cols = mobile ? 156 : 252;
      const rows = mobile ? 106 : 172;
      const dust = mobile ? 760 : 1600;
      const spanX = 122;
      const spanZ = 80;
      const zStart = -72;
      count = cols * rows + dust;
      const data = new Float32Array(count * 5);
      let o = 0;
      for (let j = 0; j < rows; j += 1) {
        for (let i = 0; i < cols; i += 1) {
          data[o] = -spanX / 2 + (i / (cols - 1)) * spanX;
          data[o + 2] = zStart + (j / (rows - 1)) * spanZ;
          data[o + 3] = Math.random();
          o += 5;
        }
      }
      for (let n = 0; n < dust; n += 1) {
        data[o] = (Math.random() - 0.5) * spanX;
        data[o + 2] = zStart + Math.random() * spanZ;
        data[o + 3] = Math.random();
        data[o + 4] = 1;
        o += 5;
      }
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    }

    const stride = 5 * 4;
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(loc.aRand);
    gl.vertexAttribPointer(loc.aRand, 1, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(loc.aKind);
    gl.vertexAttribPointer(loc.aKind, 1, gl.FLOAT, false, stride, 16);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.clearColor(0.031, 0.035, 0.051, 1);

    /* ---- matrices ---- */
    const proj = new Float32Array(16);
    const view = new Float32Array(16);

    const perspective = (out, fovy, aspect, near, far) => {
      const f = 1 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      out.fill(0);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (far + near) * nf;
      out[11] = -1;
      out[14] = 2 * far * near * nf;
    };

    const lookAt = (out, eye, center, up) => {
      let z0 = eye[0] - center[0];
      let z1 = eye[1] - center[1];
      let z2 = eye[2] - center[2];
      let len = Math.hypot(z0, z1, z2) || 1;
      z0 /= len; z1 /= len; z2 /= len;

      let x0 = up[1] * z2 - up[2] * z1;
      let x1 = up[2] * z0 - up[0] * z2;
      let x2 = up[0] * z1 - up[1] * z0;
      len = Math.hypot(x0, x1, x2) || 1;
      x0 /= len; x1 /= len; x2 /= len;

      const y0 = z1 * x2 - z2 * x1;
      const y1 = z2 * x0 - z0 * x2;
      const y2 = z0 * x1 - z1 * x0;

      out[0] = x0; out[1] = y0; out[2] = z0; out[3] = 0;
      out[4] = x1; out[5] = y1; out[6] = z1; out[7] = 0;
      out[8] = x2; out[9] = y2; out[10] = z2; out[11] = 0;
      out[12] = -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]);
      out[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
      out[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
      out[15] = 1;
    };

    const pointerVec = new Float32Array(2);
    const eye = [0, 0, 12.5];
    const target = [0, 0, -22];
    const up = [0, 1, 0];
    let dpr = 1;

    function resize() {
      const width = Math.max(1, document.documentElement.clientWidth);
      const height = Math.max(1, innerHeight);
      updateDensity(innerWidth < 860);
      dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1600000 / (width * height)));
      const w = Math.max(1, Math.round(width * dpr));
      const h = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      perspective(proj, (55 * Math.PI) / 180, w / h, 0.1, 220);
      gl.uniformMatrix4fv(loc.uProj, false, proj);
    }

    function draw(time, elapsed) {
      const follow = 1 - Math.exp(-Math.min(elapsed, 40) / 270);
      pointer.x += (pointer.tx - pointer.x) * follow;
      pointer.y += (pointer.ty - pointer.y) * follow;

      eye[0] = pointer.x * 1.6;
      eye[1] = 4.4 + Math.sin(time * 0.21) * 0.35;
      target[0] = pointer.x * 0.8;
      target[1] = 1.8 + Math.sin(time * 0.17) * 0.22;
      lookAt(view, eye, target, up);

      gl.uniformMatrix4fv(loc.uView, false, view);
      gl.uniform1f(loc.uTime, time);
      gl.uniform1f(loc.uDpr, dpr);
      pointerVec[0] = pointer.x;
      pointerVec[1] = pointer.y;
      gl.uniform2fv(loc.uPointer, pointerVec);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, count);
    }

    return { resize, draw };
  }

  if (canvas) {
    let context;
    let renderer;
    let frame = 0;
    let lastFrame;
    let time = 0;
    let needsSize = true;
    let suspended = false;
    let ready = false;
    let fallback;

    function signalReady() {
      if (ready) return;
      ready = true;
      window.dispatchEvent(new Event("sa:terrain-ready"));
    }

    function loadFallback() {
      if (!fallback) {
        const still = new Image();
        still.src = "assets/terrain-fallback.webp";
        fallback = still.decode().catch(() => {});
      }
      return fallback;
    }

    function showFallback() {
      document.body.classList.add("no-gl");
      canvas.classList.remove("is-ready");
      loadFallback().then(signalReady);
    }

    function pause() {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = undefined;
    }

    function schedule() {
      if (!frame && renderer && !suspended && !document.hidden && !motionPreference.matches) {
        frame = requestAnimationFrame(paint);
      }
    }

    function paint(now) {
      frame = 0;
      if (!renderer || context.isContextLost()) return;
      const elapsed = lastFrame === undefined ? 0 : now - lastFrame;
      if (lastFrame !== undefined && elapsed < 12 && !needsSize) {
        schedule();
        return;
      }
      lastFrame = now;
      // Resize and draw together so a cleared WebGL buffer never spans a frame.
      if (needsSize) {
        renderer.resize();
        needsSize = false;
      }
      time += Math.min(elapsed, 50) / 1000;
      renderer.draw(time, elapsed);
      if (!canvas.classList.contains("is-ready")) {
        if (context.isContextLost()) return;
        document.body.classList.remove("no-gl");
        canvas.classList.add("is-ready");
        signalReady();
        loadFallback();
      }
      schedule();
    }

    function initialize() {
      if (motionPreference.matches) {
        pause();
        showFallback();
        return;
      }
      if (context?.isContextLost()) return;
      try {
        context ??= canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
        if (!context) {
          showFallback();
          return;
        }
        renderer ??= createRenderer(context);
        needsSize = true;
        schedule();
      } catch (error) {
        console.warn("Particle renderer initialization failed", error);
        showFallback();
      }
    }

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      pause();
      renderer = undefined;
      showFallback();
    });
    canvas.addEventListener("webglcontextrestored", initialize);
    window.addEventListener("resize", () => {
      needsSize = true;
      schedule();
    });
    window.addEventListener("pointermove", (event) => {
      pointer.tx = (event.clientX / innerWidth) * 2 - 1;
      pointer.ty = 1 - (event.clientY / innerHeight) * 2;
    }, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause();
      else schedule();
    });
    window.addEventListener("pagehide", () => {
      suspended = true;
      pause();
    });
    window.addEventListener("pageshow", (event) => {
      if (!event.persisted) return;
      suspended = false;
      initialize();
    });
    motionPreference.addEventListener("change", initialize);

    // Start as soon as the shared scripts load, including on a cold navigation.
    initialize();
  }

  /* ---------------------------------------------------------
     4. Share
     --------------------------------------------------------- */
  const share = document.getElementById("galShare");

  if (share) {
    const label = share.textContent;

    share.addEventListener("click", async () => {
      const url = window.location.href;

      try {
        if (navigator.share) {
          await navigator.share({ title: document.title, url });
          return;
        }
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(url);
          share.textContent = "Link copied";
          window.setTimeout(() => {
            share.textContent = label;
          }, 1800);
        }
      } catch (err) {
        /* dismissed or blocked — nothing to do */
      }
    });
  }

})();
