// WebGL2 renderer: flat-shaded neon meshes, additive glow points, procedural sky and a bloom pass.
import { PALETTE } from './palette.js';

const MESH_STRIDE = 16; // pos3 normal3 color4 edge3 bary3
const POINT_STRIDE = 8; // pos3 color4 size1

const SKY_GLSL = `
uniform vec3 uSunDir;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform float uStorm;
uniform float uFlash;
vec3 skyGradient(vec3 dir) {
  float e = clamp(dir.y, -0.2, 1.0);
  vec3 c = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.22, e));
  c = mix(c, uSkyTop, smoothstep(0.18, 0.75, e));
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  c += vec3(1.0, 0.45, 0.35) * pow(sunAmt, 6.0) * 0.55;
  c = mix(c, vec3(0.06, 0.05, 0.12) + c * 0.35, uStorm);
  c += vec3(0.55, 0.6, 1.0) * uFlash;
  return c;
}
`;

const MESH_VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec4 aCol; in vec3 aEdge; in vec3 aBary;
uniform mat4 uViewProj; uniform mat4 uModel;
out vec3 vWorld; out vec3 vNrm; out vec4 vCol; out vec3 vEdge; out vec3 vBary;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNrm = mat3(uModel) * aNrm;
  vCol = aCol; vEdge = aEdge; vBary = aBary;
  gl_Position = uViewProj * w;
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNrm; in vec4 vCol; in vec3 vEdge; in vec3 vBary;
uniform vec3 uCamPos;
uniform float uFogDensity;
uniform float uGlow;
uniform float uEdgeGlow;
uniform float uEdgeFade;
uniform vec4 uTint;
${SKY_GLSL}
out vec4 outColor;
void main() {
  vec3 n = normalize(vNrm);
  vec3 toCam = uCamPos - vWorld;
  float dist = length(toCam);
  float diff = max(dot(n, uSunDir), 0.0);
  float rim = pow(1.0 - max(dot(n, toCam / dist), 0.0), 3.0);
  vec3 lit = vCol.rgb * (0.38 + 0.9 * diff) + vCol.rgb * rim * 0.6;
  vec3 col = mix(lit, vCol.rgb * uGlow, vCol.a);
  float e = min(min(vBary.x, vBary.y), vBary.z);
  float w = fwidth(e);
  float line = 1.0 - smoothstep(0.0, w * 1.6, e);
  float edgeAmt = line * uEdgeGlow * exp(-dist / uEdgeFade);
  col += vEdge * edgeAmt;
  col = mix(col, uTint.rgb, uTint.a);
  float fog = 1.0 - exp(-dist * uFogDensity);
  fog *= fog;
  vec3 fogCol = skyGradient(normalize(-toCam));
  outColor = vec4(mix(col, fogCol, clamp(fog, 0.0, 1.0)), 1.0);
}`;

const SKY_VS = `#version 300 es
in vec2 aPos; out vec2 vNdc;
void main() { vNdc = aPos; gl_Position = vec4(aPos, 0.999, 1.0); }`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform vec3 uSunCore; uniform vec3 uSunEdge;
${SKY_GLSL}
out vec4 outColor;
void main() {
  vec4 a = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
  vec3 c = skyGradient(dir);
  // Low sun drawn as a disc wrapped in concentric glowing rings.
  float ang = acos(clamp(dot(dir, uSunDir), -1.0, 1.0));
  float R = 0.13;
  vec3 up = vec3(0.0, 1.0, 0.0);
  float vert = dot(dir - uSunDir * dot(dir, uSunDir), up) / R;
  if (ang < R) {
    vec3 sc = mix(uSunEdge, uSunCore, clamp(vert * 0.5 + 0.6, 0.0, 1.0));
    float band = step(0.5, fract(vert * 5.0 + 0.25));
    float cut = (vert < -0.05) ? band : 1.0;
    c = mix(c, sc * 1.25, cut * (1.0 - uStorm * 0.8));
  } else {
    float k = ang - R;
    float rings = pow(0.5 + 0.5 * cos(k * 140.0), 10.0) * exp(-k * 9.0);
    c += uSunEdge * rings * 0.75 * (1.0 - uStorm);
    c += uSunEdge * exp(-k * 14.0) * 0.4 * (1.0 - uStorm * 0.7);
  }
  // Faint stars high up.
  vec2 g = floor(dir.xz / max(dir.y, 0.05) * 90.0);
  float h = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
  c += vec3(0.8, 0.85, 1.0) * step(0.996, h) * smoothstep(0.25, 0.7, dir.y) * 0.8;
  outColor = vec4(c, 1.0);
}`;

const POINT_VS = `#version 300 es
in vec3 aPos; in vec4 aCol; in float aSize;
uniform mat4 uViewProj; uniform float uPixelScale; uniform vec3 uCamPos; uniform float uFogDensity;
out vec4 vCol;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  float d = length(aPos - uCamPos);
  gl_PointSize = clamp(aSize * uPixelScale / max(gl_Position.w, 1.0), 2.2, 96.0);
  float fog = 1.0 - exp(-d * uFogDensity * 0.6);
  vCol = vec4(aCol.rgb, aCol.a * (1.0 - fog * fog));
}`;

const POINT_FS = `#version 300 es
precision mediump float;
in vec4 vCol; out vec4 outColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(1.0, 0.0, d);
  float a = core * core * vCol.a;
  outColor = vec4(vCol.rgb * (1.0 + core * 1.5), a);
}`;

const POST_VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const BRIGHT_FS = `#version 300 es
precision mediump float;
in vec2 vUv; uniform sampler2D uTex; out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float l = max(max(c.r, c.g), c.b);
  outColor = vec4(c * smoothstep(0.45, 1.0, l), 1.0);
}`;

const BLUR_FS = `#version 300 es
precision mediump float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uStep; out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227;
  c += (texture(uTex, vUv + uStep * 1.38).rgb + texture(uTex, vUv - uStep * 1.38).rgb) * 0.316;
  c += (texture(uTex, vUv + uStep * 3.23).rgb + texture(uTex, vUv - uStep * 3.23).rgb) * 0.070;
  outColor = vec4(c, 1.0);
}`;

const COMPOSE_FS = `#version 300 es
precision mediump float;
in vec2 vUv; uniform sampler2D uScene; uniform sampler2D uBloom; uniform float uBloomAmt; uniform float uShake;
out vec4 outColor;
void main() {
  vec2 uv = vUv;
  vec3 c = texture(uScene, uv).rgb;
  c.r = mix(c.r, texture(uScene, uv + vec2(uShake * 0.004, 0.0)).r, uShake);
  c += texture(uBloom, uv).rgb * uBloomAmt;
  vec2 q = uv - 0.5;
  c *= 1.0 - dot(q, q) * 0.55;
  c = c / (1.0 + c * 0.12);
  outColor = vec4(c, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function makeProgram(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  const attribs = {};
  const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < na; i++) {
    const info = gl.getActiveAttrib(p, i);
    attribs[info.name] = gl.getAttribLocation(p, info.name);
  }
  return { program: p, u: uniforms, a: attribs };
}

function makeTarget(gl, w, h, withDepth) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let depth = null;
  if (withDepth) {
    depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, depth, w, h };
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');
  const meshProg = makeProgram(gl, MESH_VS, MESH_FS);
  const skyProg = makeProgram(gl, SKY_VS, SKY_FS);
  const pointProg = makeProgram(gl, POINT_VS, POINT_FS);
  const brightProg = makeProgram(gl, POST_VS, BRIGHT_FS);
  const blurProg = makeProgram(gl, POST_VS, BLUR_FS);
  const composeProg = makeProgram(gl, POST_VS, COMPOSE_FS);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const pointBuf = gl.createBuffer();
  const pointVao = gl.createVertexArray();
  gl.bindVertexArray(pointVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
  const pa = pointProg.a;
  gl.enableVertexAttribArray(pa.aPos);
  gl.vertexAttribPointer(pa.aPos, 3, gl.FLOAT, false, POINT_STRIDE * 4, 0);
  gl.enableVertexAttribArray(pa.aCol);
  gl.vertexAttribPointer(pa.aCol, 4, gl.FLOAT, false, POINT_STRIDE * 4, 12);
  gl.enableVertexAttribArray(pa.aSize);
  gl.vertexAttribPointer(pa.aSize, 1, gl.FLOAT, false, POINT_STRIDE * 4, 28);
  gl.bindVertexArray(null);

  let targets = null;
  const frame = { viewProj: null, invViewProj: null, camPos: [0, 0, 0], sunDir: [0, 0.1, -1] };
  const env = { fogDensity: 0.00028, storm: 0, flash: 0, bloom: 1.15, shake: 0 };

  function resize(w, h) {
    canvas.width = w;
    canvas.height = h;
    targets = {
      scene: makeTarget(gl, w, h, true),
      half: makeTarget(gl, w >> 1, h >> 1, false),
      blurA: makeTarget(gl, w >> 2, h >> 2, false),
      blurB: makeTarget(gl, w >> 2, h >> 2, false),
    };
  }

  function createMesh(data, dynamic = false) {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const a = meshProg.a;
    const S = MESH_STRIDE * 4;
    gl.enableVertexAttribArray(a.aPos); gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(a.aNrm); gl.vertexAttribPointer(a.aNrm, 3, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(a.aCol); gl.vertexAttribPointer(a.aCol, 4, gl.FLOAT, false, S, 24);
    gl.enableVertexAttribArray(a.aEdge); gl.vertexAttribPointer(a.aEdge, 3, gl.FLOAT, false, S, 40);
    gl.enableVertexAttribArray(a.aBary); gl.vertexAttribPointer(a.aBary, 3, gl.FLOAT, false, S, 52);
    gl.bindVertexArray(null);
    return {
      vao, buf, count: data.length / MESH_STRIDE,
      update(newData) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, newData, gl.DYNAMIC_DRAW);
        this.count = newData.length / MESH_STRIDE;
      },
    };
  }

  function setSkyUniforms(prog) {
    const u = prog.u;
    gl.uniform3fv(u.uSunDir, frame.sunDir);
    gl.uniform3fv(u.uSkyTop, PALETTE.skyTop);
    gl.uniform3fv(u.uSkyMid, PALETTE.skyMid);
    gl.uniform3fv(u.uSkyHorizon, PALETTE.skyHorizon);
    gl.uniform1f(u.uStorm, env.storm);
    gl.uniform1f(u.uFlash, env.flash);
  }

  function beginFrame(viewProj, invViewProj, camPos, sunDir) {
    frame.viewProj = viewProj;
    frame.invViewProj = invViewProj;
    frame.camPos = camPos;
    frame.sunDir = sunDir;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
    gl.viewport(0, 0, targets.scene.w, targets.scene.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(skyProg.program);
    gl.uniformMatrix4fv(skyProg.u.uInvViewProj, false, invViewProj);
    gl.uniform3fv(skyProg.u.uSunCore, PALETTE.sunCore);
    gl.uniform3fv(skyProg.u.uSunEdge, PALETTE.sunEdge);
    setSkyUniforms(skyProg);
    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(meshProg.program);
    const u = meshProg.u;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform3fv(u.uCamPos, camPos);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    setSkyUniforms(meshProg);
  }

  function drawMesh(mesh, model, opts = {}) {
    if (!mesh.count) return;
    const u = meshProg.u;
    gl.useProgram(meshProg.program);
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform1f(u.uGlow, opts.glow ?? 1.0);
    gl.uniform1f(u.uEdgeGlow, opts.edgeGlow ?? 1.0);
    gl.uniform1f(u.uEdgeFade, opts.edgeFade ?? 1800);
    gl.uniform4fv(u.uTint, opts.tint ?? [0, 0, 0, 0]);
    if (opts.cull === false) gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function drawPoints(data, count) {
    if (!count) return;
    gl.useProgram(pointProg.program);
    const u = pointProg.u;
    gl.uniformMatrix4fv(u.uViewProj, false, frame.viewProj);
    gl.uniform1f(u.uPixelScale, targets.scene.h * 0.9);
    gl.uniform3fv(u.uCamPos, frame.camPos);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.bindVertexArray(pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * POINT_STRIDE), gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function postPass(prog, target, bindings, extra) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height);
    gl.useProgram(prog.program);
    let unit = 0;
    for (const [name, tex] of bindings) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(prog.u[name], unit);
      unit++;
    }
    if (extra) extra(prog.u);
    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function endFrame() {
    gl.disable(gl.DEPTH_TEST);
    const t = targets;
    postPass(brightProg, t.half, [['uTex', t.scene.tex]]);
    postPass(blurProg, t.blurA, [['uTex', t.half.tex]], (u) => gl.uniform2f(u.uStep, 1 / t.blurA.w, 0));
    postPass(blurProg, t.blurB, [['uTex', t.blurA.tex]], (u) => gl.uniform2f(u.uStep, 0, 1 / t.blurA.h));
    postPass(blurProg, t.blurA, [['uTex', t.blurB.tex]], (u) => gl.uniform2f(u.uStep, 2 / t.blurA.w, 0));
    postPass(blurProg, t.blurB, [['uTex', t.blurA.tex]], (u) => gl.uniform2f(u.uStep, 0, 2 / t.blurA.h));
    postPass(composeProg, null, [['uScene', t.scene.tex], ['uBloom', t.blurB.tex]], (u) => {
      gl.uniform1f(u.uBloomAmt, env.bloom);
      gl.uniform1f(u.uShake, env.shake);
    });
    gl.enable(gl.DEPTH_TEST);
  }

  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  return { gl, resize, createMesh, beginFrame, drawMesh, drawPoints, endFrame, env, POINT_STRIDE };
}

export { MESH_STRIDE, POINT_STRIDE };
