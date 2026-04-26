'use strict';

// ── State ─────────────────────────────────────────────
const S = {
  loaded: false, playing: false, recording: false,
  time: 0, animId: null,
  zoomDir: 'none',
  zoom: { speed: 1, max: 1.5, focusX: 0.5, focusY: 0.5 },
  camera: { panX: 0, panY: 0, rotate: 0 },
  fx: {
    glitch:     { on: false, val: 0.5 },
    rgb:        { on: false, val: 0.5 },
    vhs:        { on: false, val: 0.5 },
    dream:      { on: false, val: 0.5 },
    colorshift: { on: false, val: 0.5 },
    shake:      { on: false, val: 0.5 },
    noise:      { on: false, val: 0.4 },
    vignette:   { on: false, val: 0.6 },
    tint:       { on: false, val: 0.3, color: [0.486, 0.227, 0.929] },
  },
  duration: 5,
  fpsCount: { frames: 0, last: 0, val: 60 },
};

// ── Three.js ──────────────────────────────────────────
let renderer, scene, camera, mesh, mat;

// ── DOM ───────────────────────────────────────────────
const $ = id => document.getElementById(id);
const glCanvas   = $('glCanvas');
const placeholder = $('canvasPlaceholder');
const uploadZone = $('uploadZone');
const imageInput = $('imageInput');
const imageInfo  = $('imageInfo');
const imageName  = $('imageName');
const btnPlay    = $('btnPlay');
const btnReset   = $('btnReset');
const btnExport  = $('btnExport');
const playIcon   = $('playIcon');
const progressFill = $('progressFill');
const timeDisplay  = $('timeDisplay');
const recordingBar = $('recordingBar');
const recFill    = $('recProgressFill');
const recPct     = $('recPercent');
const recLbl     = $('recLabel');
const infoRes    = $('infoRes');
const infoFps    = $('infoFps');
const infoStatus = $('infoStatus');
const infoFxCount= $('infoFxCount');

// ── GLSL ──────────────────────────────────────────────
const VERT = `varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform float uTime;
// zoom
uniform int   uZoomDir; // 0=none 1=in 2=out 3=pulse
uniform float uZoomSpd, uZoomMax, uFocusX, uFocusY;
// camera
uniform float uPanX, uPanY, uRotate;
// fx
uniform bool  uGlitch,uRgb,uVhs,uDream,uColorshift,uShake,uNoise,uVignette,uTint;
uniform float uGlitchV,uRgbV,uVhsV,uDreamV,uColorshiftV,uShakeV,uNoiseV,uVignetteV,uTintV;
uniform vec3  uTintColor;
varying vec2 vUv;

float rand(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453);}

vec2 rotate2d(vec2 uv, float a){
  float s=sin(a),c=cos(a);
  uv-=0.5;
  uv=mat2(c,-s,s,c)*uv;
  return uv+0.5;
}

void main(){
  vec2 uv = vUv;
  float t = uTime;

  // ── Shake ──
  if(uShake){
    float s=uShakeV*0.02;
    uv.x+=s*sin(t*28.+rand(vec2(floor(t*14.),0.))*6.28);
    uv.y+=s*cos(t*22.+rand(vec2(0.,floor(t*14.))*6.28));
  }

  // ── Zoom ──
  float zScale=1.0;
  if(uZoomDir==1){ zScale=1.0+((uZoomMax-1.0)*fract(t*uZoomSpd*0.1)); }       // in
  else if(uZoomDir==2){ zScale=uZoomMax-(( uZoomMax-1.0)*fract(t*uZoomSpd*0.1)); } // out
  else if(uZoomDir==3){ zScale=1.0+((uZoomMax-1.0)*(sin(t*uZoomSpd*0.5)*0.5+0.5)); } // pulse
  vec2 focus=vec2(uFocusX,uFocusY);
  uv=(uv-focus)/zScale+focus;

  // ── Pan ──
  uv+=vec2(uPanX*0.005*sin(t*0.3), uPanY*0.005*cos(t*0.25));

  // ── Rotate ──
  if(uRotate!=0.0) uv=rotate2d(uv, uRotate*0.01*sin(t*0.4));

  // ── Glitch UV ──
  if(uGlitch){
    float bl=floor(uv.y*20.)/20.;
    float rr=rand(vec2(bl,floor(t*18.)));
    if(rr>1.0-uGlitchV*0.7) uv.x+=(rand(vec2(bl+.1,floor(t*18.)))-.5)*uGlitchV*0.25;
    float br=rand(vec2(floor(t*25.),0.));
    if(br>0.95) uv.y+=(rand(vec2(0.,floor(t*25.)))-.5)*uGlitchV*0.04;
  }

  uv=clamp(uv,0.0,1.0);

  // ── Sample ──
  vec4 col;

  if(uDream){
    vec4 dc=vec4(0.);
    float amt=uDreamV*0.014;
    for(int i=0;i<8;i++){
      float a=float(i)*0.7854;
      dc+=texture2D(uTex,clamp(uv+vec2(cos(a),sin(a))*amt,0.,1.));
    }
    col=mix(texture2D(uTex,uv),dc/8.0,0.7);
  } else if(uRgb){
    float ra=uRgbV*0.018*(0.5+0.5*sin(t*3.));
    col=vec4(
      texture2D(uTex,clamp(uv+vec2(ra,0.),0.,1.)).r,
      texture2D(uTex,uv).g,
      texture2D(uTex,clamp(uv-vec2(ra,0.),0.,1.)).b,
      1.0);
  } else {
    col=texture2D(uTex,uv);
  }

  // ── Color Shift ──
  if(uColorshift){
    float cs=uColorshiftV*0.3;
    col.r=texture2D(uTex,clamp(uv+vec2(sin(t)*uColorshiftV*0.006,0.),0.,1.)).r;
    col.b=texture2D(uTex,clamp(uv-vec2(sin(t)*uColorshiftV*0.006,0.),0.,1.)).b;
    col.rgb=mix(col.rgb,vec3(col.r*(1.+cs),col.g,col.b*(1.-cs*.5)),0.5*abs(sin(t*.7)));
  }

  // ── VHS ──
  if(uVhs){
    float ln=step(0.96,fract(vUv.y*80.+t*2.));
    col.rgb*=1.-ln*uVhsV*0.4;
    col.r+=rand(vUv+t*.01)*0.06*uVhsV;
    float hb=step(0.97,rand(vec2(floor(t*7.),0.)));
    float by=rand(vec2(floor(t*7.)+1.,0.));
    if(abs(vUv.y-by)<0.015&&hb>0.) col.rgb=mix(col.rgb,1.-col.rgb,uVhsV);
  }

  // ── Film Grain ──
  if(uNoise){
    float grain=rand(vUv+fract(t*100.))*uNoiseV*0.18;
    col.rgb+=grain-uNoiseV*0.09;
  }

  // ── Tint ──
  if(uTint) col.rgb=mix(col.rgb,uTintColor,uTintV);

  // ── Vignette ──
  if(uVignette){
    vec2 vg=vUv*2.-1.;
    float v=1.-smoothstep(0.3,1.4,length(vg)*uVignetteV*1.8);
    col.rgb*=v;
  }

  gl_FragColor=col;
}`;

// ── Init Three ────────────────────────────────────────
function initThree() {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, preserveDrawingBuffer: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  scene  = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-0.5,0.5,0.5,-0.5,0.1,10);
  camera.position.z = 1;

  mat = new THREE.ShaderMaterial({
    uniforms: {
      uTex:       { value: null },
      uTime:      { value: 0 },
      uZoomDir:   { value: 0 },
      uZoomSpd:   { value: 1 },
      uZoomMax:   { value: 1.5 },
      uFocusX:    { value: 0.5 },
      uFocusY:    { value: 0.5 },
      uPanX:      { value: 0 },
      uPanY:      { value: 0 },
      uRotate:    { value: 0 },
      uGlitch:    { value: false }, uGlitchV:    { value: 0.5 },
      uRgb:       { value: false }, uRgbV:       { value: 0.5 },
      uVhs:       { value: false }, uVhsV:       { value: 0.5 },
      uDream:     { value: false }, uDreamV:     { value: 0.5 },
      uColorshift:{ value: false }, uColorshiftV:{ value: 0.5 },
      uShake:     { value: false }, uShakeV:     { value: 0.5 },
      uNoise:     { value: false }, uNoiseV:     { value: 0.4 },
      uVignette:  { value: false }, uVignetteV:  { value: 0.6 },
      uTint:      { value: false }, uTintV:      { value: 0.3 },
      uTintColor: { value: new THREE.Color(0.486, 0.227, 0.929) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });

  mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1), mat);
  scene.add(mesh);
}

// ── Load Image ────────────────────────────────────────
function fitCanvas(imgW, imgH) {
  const wrap  = $('canvasWrapper');
  const maxW  = wrap.clientWidth  - 32;
  const maxH  = wrap.clientHeight - 32;
  const aspect = imgW / imgH;
  let w = maxW, h = maxW / aspect;
  if (h > maxH) { h = maxH; w = maxH * aspect; }
  renderer.setSize(Math.round(w), Math.round(h));
}

function loadImage(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  new THREE.TextureLoader().load(url, tex => {
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    mat.uniforms.uTex.value = tex;
    fitCanvas(tex.image.width, tex.image.height);
    glCanvas.style.display = 'block';
    placeholder.style.display = 'none';
    S.loaded = true; S.time = 0;
    imageName.textContent = file.name;
    imageInfo.style.display = 'flex';
    infoRes.textContent = `${tex.image.width}×${tex.image.height}`;
    [btnPlay, btnReset, btnExport].forEach(b => b.disabled = false);
    URL.revokeObjectURL(url);
    if (!S.playing) play();
  });
}

// ── Animation ─────────────────────────────────────────
let lastTime = 0;
function play() {
  S.playing = true;
  playIcon.textContent = '⏸';
  setStatus('Reproduciendo','status-playing');
  lastTime = performance.now();
  loop();
}
function pause() {
  S.playing = false;
  playIcon.textContent = '▶';
  setStatus('Pausado','status-idle');
  cancelAnimationFrame(S.animId);
}
function setStatus(txt, cls) {
  infoStatus.textContent = txt;
  infoStatus.className = 'info-value ' + cls;
}

function loop() {
  if (!S.playing) return;
  S.animId = requestAnimationFrame(loop);
  const now = performance.now();
  const dt  = Math.min((now - lastTime) / 1000, 0.1);
  lastTime  = now;
  S.time   += dt;
  if (S.time > S.duration) S.time = 0;
  syncUniforms();
  renderer.render(scene, camera);
  const pct = (S.time / S.duration) * 100;
  progressFill.style.width = pct + '%';
  timeDisplay.textContent  = S.time.toFixed(1) + 's';
  // FPS
  S.fpsCount.frames++;
  if (now - S.fpsCount.last > 600) {
    S.fpsCount.val = Math.round(S.fpsCount.frames * 1000 / (now - S.fpsCount.last));
    S.fpsCount.frames = 0; S.fpsCount.last = now;
    infoFps.textContent = S.fpsCount.val;
  }
}

function syncUniforms() {
  const u = mat.uniforms;
  u.uTime.value    = S.time;
  u.uZoomDir.value = { none:0, in:1, out:2, pulse:3 }[S.zoomDir] ?? 0;
  u.uZoomSpd.value = S.zoom.speed;
  u.uZoomMax.value = S.zoom.max;
  u.uFocusX.value  = S.zoom.focusX;
  u.uFocusY.value  = S.zoom.focusY;
  u.uPanX.value    = S.camera.panX;
  u.uPanY.value    = S.camera.panY;
  u.uRotate.value  = S.camera.rotate;

  const fx = S.fx;
  u.uGlitch.value     = fx.glitch.on;     u.uGlitchV.value     = fx.glitch.val;
  u.uRgb.value        = fx.rgb.on;        u.uRgbV.value        = fx.rgb.val;
  u.uVhs.value        = fx.vhs.on;        u.uVhsV.value        = fx.vhs.val;
  u.uDream.value      = fx.dream.on;      u.uDreamV.value      = fx.dream.val;
  u.uColorshift.value = fx.colorshift.on; u.uColorshiftV.value = fx.colorshift.val;
  u.uShake.value      = fx.shake.on;      u.uShakeV.value      = fx.shake.val;
  u.uNoise.value      = fx.noise.on;      u.uNoiseV.value      = fx.noise.val;
  u.uVignette.value   = fx.vignette.on;   u.uVignetteV.value   = fx.vignette.val;
  u.uTint.value       = fx.tint.on;       u.uTintV.value       = fx.tint.val;
  u.uTintColor.value.setRGB(...fx.tint.color);

  infoFxCount.textContent = Object.values(fx).filter(f => f.on).length;
}

// ── Video Export (MP4 via ffmpeg.wasm) ────────────────
let ffmpegLoaded = false;
let ffmpegInst   = null;

async function getFFmpeg() {
  if (ffmpegLoaded) return ffmpegInst;
  recLbl.textContent = 'Cargando ffmpeg…';
  const { createFFmpeg } = FFmpeg;
  ffmpegInst = createFFmpeg({
    log: false,
    corePath: 'https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js',
  });
  await ffmpegInst.load();
  ffmpegLoaded = true;
  return ffmpegInst;
}

async function startRecording() {
  if (!S.loaded || S.recording) return;
  const res  = parseInt($('exportRes').value);
  const fps  = parseInt($('exportFps').value);
  const qual = $('exportQuality').value;
  const dur  = parseInt($('exportDuration').value);
  const tex  = mat.uniforms.uTex.value;
  const aspect = tex.image.width / tex.image.height;
  renderer.setSize(Math.round(res * aspect), res);

  const bitrate = { low:2e6, medium:6e6, high:12e6 }[qual];
  const stream  = glCanvas.captureStream(fps);
  const chunks  = [];
  const mime    = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  const rec     = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });

  rec.ondataavailable = e => e.data.size && chunks.push(e.data);

  S.recording = true; S.playing = false;
  cancelAnimationFrame(S.animId);
  recordingBar.style.display = 'flex';
  btnExport.disabled = true;
  $('exportLabel').textContent = 'Grabando…';
  setStatus('Grabando','status-recording');

  const total = Math.ceil(dur * fps);
  let frame = 0;
  S.time = 0;

  await new Promise(resolve => {
    rec.onstop = resolve;
    rec.start();
    function recFrame() {
      if (frame >= total) { rec.stop(); return; }
      S.time = frame / fps;
      syncUniforms();
      renderer.render(scene, camera);
      recFill.style.width = (frame / total * 50) + '%';
      recPct.textContent  = Math.round(frame / total * 50) + '%';
      recLbl.textContent  = `Grabando frame ${frame + 1}/${total}`;
      frame++;
      requestAnimationFrame(recFrame);
    }
    recFrame();
  });

  // ── Convert to MP4 ──
  recLbl.textContent = 'Convirtiendo a MP4…';
  recFill.style.width = '50%';
  recPct.textContent = '50%';

  try {
    const webmBlob = new Blob(chunks, { type: mime });
    const ff = await getFFmpeg();
    ff.setProgress(({ ratio }) => {
      const pct = 50 + Math.round((ratio || 0) * 50);
      recFill.style.width = pct + '%';
      recPct.textContent  = pct + '%';
    });
    const webmBuf = new Uint8Array(await webmBlob.arrayBuffer());
    ff.FS('writeFile', 'in.webm', webmBuf);
    const crf = { high:'18', medium:'23', low:'28' }[qual];
    await ff.run('-i','in.webm','-c:v','libx264','-preset','fast','-crf',crf,'-pix_fmt','yuv420p','-movflags','+faststart','out.mp4');
    const mp4 = ff.FS('readFile', 'out.mp4');
    const a   = document.createElement('a');
    a.href     = URL.createObjectURL(new Blob([mp4.buffer], { type:'video/mp4' }));
    a.download = `flyerfx-${Date.now()}.mp4`;
    a.click();
    URL.revokeObjectURL(a.href);
    try { ff.FS('unlink','in.webm'); ff.FS('unlink','out.mp4'); } catch(_) {}
  } catch(err) {
    console.warn('ffmpeg error — descargando WebM como fallback:', err);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type: mime }));
    a.download = `flyerfx-${Date.now()}.webm`;
    a.click();
  }

  finishRecording();
}

function finishRecording() {
  S.recording = false;
  recordingBar.style.display = 'none';
  btnExport.disabled = false;
  $('exportLabel').textContent = 'Exportar MP4';
  const tex = mat.uniforms.uTex.value;
  if (tex) fitCanvas(tex.image.width, tex.image.height);
  play();
}

// ── Presets ───────────────────────────────────────────
const PRESETS = {
  cinematic: { zoomDir:'in', zoomSpeed:25, zoomMax:140, fx:{ vignette:{on:true,val:.7} } },
  cyberpunk:  { zoomDir:'pulse', zoomSpeed:50, zoomMax:120, fx:{ glitch:{on:true,val:.6}, rgb:{on:true,val:.6}, noise:{on:true,val:.4} } },
  dreamy:     { zoomDir:'in', zoomSpeed:20, zoomMax:120, fx:{ dream:{on:true,val:.6}, tint:{on:true,val:.25,color:[0.94,0.67,0.99]}, vignette:{on:true,val:.5} } },
  retro:      { zoomDir:'none', zoomSpeed:30, zoomMax:110, fx:{ vhs:{on:true,val:.7}, shake:{on:true,val:.3}, noise:{on:true,val:.5} } },
  energy:     { zoomDir:'pulse', zoomSpeed:80, zoomMax:130, fx:{ rgb:{on:true,val:.7}, colorshift:{on:true,val:.6}, noise:{on:true,val:.3} } },
  horror:     { zoomDir:'pulse', zoomSpeed:40, zoomMax:150, fx:{ glitch:{on:true,val:.8}, shake:{on:true,val:.6}, vignette:{on:true,val:.9}, noise:{on:true,val:.5}, tint:{on:true,val:.2,color:[0.8,0,0]} } },
  reset:      { zoomDir:'none', zoomSpeed:30, zoomMax:150, fx:{} },
};

function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  // Reset all fx
  Object.keys(S.fx).forEach(k => { S.fx[k].on = false; });
  // Apply zoom
  S.zoomDir = p.zoomDir;
  document.querySelectorAll('.zoom-dir-btn').forEach(b => b.classList.toggle('active', b.dataset.dir === p.zoomDir));
  setSlider('zoomSpeed', p.zoomSpeed);
  setSlider('zoomMax', p.zoomMax);
  // Apply fx
  if (p.fx) {
    Object.entries(p.fx).forEach(([k, v]) => {
      if (S.fx[k]) {
        S.fx[k].on  = v.on ?? false;
        if (v.val !== undefined) S.fx[k].val = v.val;
        if (v.color && S.fx[k].color) S.fx[k].color = v.color;
      }
    });
  }
  // Sync UI checkboxes + sliders
  Object.entries(S.fx).forEach(([k, f]) => {
    const chk = $(`fx-${k}`);
    const sld = $(`fxi-${k}`);
    const row = $(`fxrow-${k}`);
    if (chk) chk.checked = f.on;
    if (sld) { sld.disabled = !f.on; if (f.val !== undefined) sld.value = f.val * 100; }
    if (row) row.classList.toggle('active', f.on);
    updateFxVal(k);
  });
}

function setSlider(id, val) {
  const el = $(id);
  if (el) { el.value = val; el.dispatchEvent(new Event('input')); }
}

function updateFxVal(key) {
  const el = $(`fxv-${key}`);
  if (el) el.textContent = S.fx[key]?.on ? Math.round(S.fx[key].val * 100) + '%' : '—';
}

// ── Bind UI ───────────────────────────────────────────
function bindUI() {
  // Upload
  uploadZone.addEventListener('click', () => imageInput.click());
  $('btnUploadBig').addEventListener('click', () => imageInput.click());
  uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', e => {
    e.preventDefault(); uploadZone.classList.remove('dragover');
    if (e.dataTransfer.files[0]) loadImage(e.dataTransfer.files[0]);
  });
  imageInput.addEventListener('change', () => { if (imageInput.files[0]) loadImage(imageInput.files[0]); });

  // Remove
  $('removeImage').addEventListener('click', () => {
    pause(); S.loaded = false;
    mat.uniforms.uTex.value = null;
    glCanvas.style.display = 'none';
    placeholder.style.display = 'flex';
    imageInfo.style.display = 'none';
    [btnPlay,btnReset,btnExport].forEach(b => b.disabled = true);
    infoRes.textContent = '—';
    setStatus('Esperando','status-idle');
    progressFill.style.width = '0%';
    timeDisplay.textContent = '0.0s';
    imageInput.value = '';
  });

  // Play/Pause
  btnPlay.addEventListener('click', () => { if (S.loaded) S.playing ? pause() : play(); });
  btnReset.addEventListener('click', () => {
    S.time = 0;
    progressFill.style.width = '0%';
    timeDisplay.textContent = '0.0s';
    if (!S.playing && S.loaded) { syncUniforms(); renderer.render(scene, camera); }
  });

  // Zoom direction
  document.querySelectorAll('.zoom-dir-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      S.zoomDir = btn.dataset.dir;
      document.querySelectorAll('.zoom-dir-btn').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  // Zoom sliders
  const zoomSliders = {
    zoomSpeed: (v) => { S.zoom.speed = v/30; $('zoomSpeedVal').textContent = (v/30).toFixed(1)+'x'; },
    zoomMax:   (v) => { S.zoom.max   = v/100; $('zoomMaxVal').textContent   = (v/100).toFixed(1)+'x'; },
    zoomFocusX:(v) => { S.zoom.focusX = v/100; $('zoomFocusXVal').textContent = v+'%'; },
    zoomFocusY:(v) => { S.zoom.focusY = v/100; $('zoomFocusYVal').textContent = v+'%'; },
    panX:      (v) => { S.camera.panX = v;   $('panXVal').textContent = v+'%'; },
    panY:      (v) => { S.camera.panY = v;   $('panYVal').textContent = v+'%'; },
    rotate:    (v) => { S.camera.rotate = v; $('rotateVal').textContent = v+'°'; },
  };
  Object.entries(zoomSliders).forEach(([id, fn]) => {
    const el = $(id); if (!el) return;
    el.addEventListener('input', () => fn(parseFloat(el.value)));
    fn(parseFloat(el.value));
  });

  // FX toggles + sliders
  Object.keys(S.fx).forEach(key => {
    const chk = $(`fx-${key}`);
    const sld = $(`fxi-${key}`);
    const row = $(`fxrow-${key}`);
    if (chk) chk.addEventListener('change', () => {
      S.fx[key].on = chk.checked;
      if (sld) sld.disabled = !chk.checked;
      if (row) row.classList.toggle('active', chk.checked);
      updateFxVal(key);
    });
    if (sld) sld.addEventListener('input', () => {
      if (key === 'tint') S.fx.tint.val = parseFloat(sld.value) / 80;
      else S.fx[key].val = parseFloat(sld.value) / 100;
      $(`fxv-${key}`).textContent = S.fx[key].on ? Math.round(S.fx[key].val * 100) + '%' : '—';
    });
  });

  // Tint color
  $('tintColor').addEventListener('input', e => {
    const hex = e.target.value;
    S.fx.tint.color = [
      parseInt(hex.slice(1,3),16)/255,
      parseInt(hex.slice(3,5),16)/255,
      parseInt(hex.slice(5,7),16)/255
    ];
  });

  // Presets
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
  });

  // Duration — sync preview loop with selector
  const durSel = $('exportDuration');
  const syncDuration = () => {
    S.duration = parseInt(durSel.value);
    S.time = Math.min(S.time, S.duration); // clamp current time
  };
  durSel.addEventListener('change', syncDuration);
  syncDuration(); // init

  // Export
  btnExport.addEventListener('click', () => { if (S.loaded && !S.recording) startRecording().catch(console.error); });
}

// ── Boot ──────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  initThree();
  bindUI();
  btnPlay.disabled = true;
  btnReset.disabled = true;
  btnExport.disabled = true;
});

window.addEventListener('resize', () => {
  if (!S.loaded) return;
  const tex = mat.uniforms.uTex.value;
  if (tex) fitCanvas(tex.image.width, tex.image.height);
});
