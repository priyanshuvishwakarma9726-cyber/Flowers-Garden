// Synthesised garden ambience (no audio files): wind, rustling leaves and distant birdsong.
// Attempts immediate autoplay on load and unlocks cleanly on first user gesture if browser blocks it.
let ctx = null, master = null, chirpTimer = null, desired = false, unlockCleanup = null

function noiseBuffer(c, seconds = 3) {
  const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate)
  const d = b.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    last = (last + 0.02 * w) / 1.02 // brown-ish noise
    d[i] = last * 3.5
  }
  return b
}
function loopNoise(c, buf) {
  const s = c.createBufferSource()
  s.buffer = buf
  s.loop = true
  s.start(0, Math.random() * 2)
  return s
}
function lfo(c, freq, depth, target, offset = 0) {
  const o = c.createOscillator(), g = c.createGain()
  o.frequency.value = freq
  g.gain.value = depth
  o.connect(g).connect(target)
  o.start(c.currentTime + offset)
}

function scheduleChirp(delay) {
  clearTimeout(chirpTimer)
  chirpTimer = setTimeout(() => {
    chirpTimer = null
    if (!desired || !ctx || ctx.state !== 'running') return
    const t0 = ctx.currentTime, notes = 2 + Math.floor(Math.random() * 5), base = 2400 + Math.random() * 2200
    const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 2 - 1; p.connect(master)
    for (let i = 0; i < notes; i++) {
      const t = t0 + i * (0.09 + Math.random() * 0.08), o = ctx.createOscillator(), g = ctx.createGain()
      const f = base * (0.85 + Math.random() * 0.4)
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.45 : 0.7), t + 0.07)
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085)
      o.connect(g).connect(p); o.start(t); o.stop(t + 0.1)
    }
    scheduleChirp(1500 + Math.random() * 5500)
  }, delay)
}

function build() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return
  ctx = new AudioCtx()
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  const nb = noiseBuffer(ctx)

  // wind: low-passed noise whose brightness and loudness breathe slowly
  const wind = loopNoise(ctx, nb), wf = ctx.createBiquadFilter(), wg = ctx.createGain()
  wf.type = 'lowpass'; wf.frequency.value = 420; wg.gain.value = 0.22
  wind.connect(wf).connect(wg).connect(master)
  lfo(ctx, 0.06, 260, wf.frequency); lfo(ctx, 0.045, 0.12, wg.gain, 1.3)

  // leaves rustling: a light, high, breathy layer
  const rust = loopNoise(ctx, nb), hp = ctx.createBiquadFilter(), rg = ctx.createGain()
  hp.type = 'highpass'; hp.frequency.value = 2600; rg.gain.value = 0.03
  rust.connect(hp).connect(rg).connect(master)
  lfo(ctx, 0.09, 0.025, rg.gain, 0.6)
}

function rampMaster(on) {
  if (!ctx || !master) return
  const t = ctx.currentTime
  master.gain.cancelScheduledValues(t)
  master.gain.setValueAtTime(master.gain.value, t)
  master.gain.linearRampToValueAtTime(on ? 0.9 : 0, t + 1.5)
}

function removeUnlockListeners() {
  unlockCleanup?.()
  unlockCleanup = null
}

export function setAmbience(on) {
  desired = Boolean(on)
  removeUnlockListeners()
  if (!desired) {
    clearTimeout(chirpTimer)
    chirpTimer = null
    if (ctx) rampMaster(false)
    return Promise.resolve(false)
  }
  if (!ctx) build()
  if (!ctx) return Promise.resolve(false)
  rampMaster(true)
  return ctx.resume().then(() => {
    const active = desired && ctx.state === 'running'
    if (active && !chirpTimer) scheduleChirp(800)
    return active
  }).catch(() => false)
}

export function enableAutoplay(onActiveChange) {
  desired = true
  if (!ctx) build()
  if (!ctx) return () => {}
  rampMaster(true)

  const sync = () => {
    const active = Boolean(desired && ctx && ctx.state === 'running')
    if (active) {
      removeUnlockListeners()
      if (!chirpTimer) scheduleChirp(800)
    }
    onActiveChange?.(active)
    return active
  }

  const onStateChange = () => sync()
  ctx.addEventListener?.('statechange', onStateChange)
  ctx.resume().then(sync).catch(() => {})

  if (!sync()) {
    const unlock = (e) => {
      if (!desired) {
        removeUnlockListeners()
        return
      }
      if (e?.target instanceof Element && e.target.closest('[data-sound-toggle]')) return
      if (!ctx) build()
      if (!ctx) return
      rampMaster(true)
      ctx.resume().then(sync).catch(() => {})
    }
    const events = ['pointerdown', 'touchstart', 'keydown', 'click']
    events.forEach((ev) => window.addEventListener(ev, unlock, { capture: true, passive: true }))
    unlockCleanup = () => {
      events.forEach((ev) => window.removeEventListener(ev, unlock, { capture: true }))
      ctx?.removeEventListener?.('statechange', onStateChange)
    }
  } else {
    ctx.removeEventListener?.('statechange', onStateChange)
  }

  return () => removeUnlockListeners()
}
