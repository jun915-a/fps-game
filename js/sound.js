/**
 * SoundSystem – Web Audio API による合成サウンド
 * 外部ファイル不要。全て手続き的に生成。
 */
class SoundSystem {
  constructor() {
    this.ctx         = null;
    this.masterGain  = null;
    this.reverbSend  = null;
    this._ready      = false;
    this.volume      = 0.7;
  }

  /* -------------------------------------------------- */
  /* init – ユーザー操作後に呼ぶ (AudioContext unlock)   */
  /* -------------------------------------------------- */
  init() {
    if (this._ready) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();

    // Master gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Reverb convolver
    this.reverbSend = this._buildReverb(1.4, 0.12);

    this._ready = true;
  }

  setVolume(v) {
    this.volume = v;
    if (this.masterGain) this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /* -------------------------------------------------- */
  /* Private helpers                                     */
  /* -------------------------------------------------- */
  _buildReverb(durationSec, wet) {
    const sr  = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
      }
    }
    const conv = this.ctx.createConvolver();
    conv.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = wet;
    conv.connect(g);
    g.connect(this.masterGain);
    return conv; // connect sources to this
  }

  /** noise burst with envelope */
  _noise(durationSec, gainPeak, filterFreq = 3000, filterType = 'lowpass') {
    if (!this._ready) return;
    const sr  = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d   = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filt = this.ctx.createBiquadFilter();
    filt.type            = filterType;
    filt.frequency.value = filterFreq;

    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    g.connect(this.reverbSend);
    src.start(now);
    src.stop(now + durationSec);
  }

  /** single oscillator tone */
  _tone(freq, durationSec, gainPeak, type = 'sine', detune = 0) {
    if (!this._ready) return;
    const osc = this.ctx.createOscillator();
    osc.type             = type;
    osc.frequency.value  = freq;
    osc.detune.value     = detune;

    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  /* -------------------------------------------------- */
  /* Public SFX                                          */
  /* -------------------------------------------------- */

  /** レーザー射撃音 – 高周波ザップ + 低音ノイズ */
  playShoot() {
    if (!this._ready) return;
    // Sharp zap
    this._noise(0.08, 0.55, 6000, 'highpass');
    this._noise(0.12, 0.35, 1200, 'lowpass');
    // Pitch sweep down
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const g   = this.ctx.createGain();
    const now = this.ctx.currentTime;
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.14);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g); g.connect(this.masterGain); g.connect(this.reverbSend);
    osc.start(now); osc.stop(now + 0.15);
  }

  /** ヒット音 – 金属スパーク */
  playHit() {
    if (!this._ready) return;
    this._noise(0.06, 0.4, 4000, 'highpass');
    this._tone(300, 0.07, 0.15, 'square');
  }

  /** 敵击破音 – 電気爆発 */
  playKill() {
    if (!this._ready) return;
    this._noise(0.35, 0.7, 800, 'lowpass');
    this._tone(80, 0.3, 0.3, 'sawtooth');
    this._tone(160, 0.2, 0.2, 'square', 50);
  }

  /** リロード音 – クリック×3 */
  playReload() {
    if (!this._ready) return;
    const times = [0, 340, 700];
    times.forEach((ms, i) => {
      setTimeout(() => {
        this._noise(0.04, 0.4, 2000, 'bandpass');
        this._tone(600 + i * 150, 0.04, 0.25, 'square');
      }, ms);
    });
  }

  /** 弾切れ音 */
  playEmpty() {
    if (!this._ready) return;
    this._tone(200, 0.08, 0.2, 'square');
    this._noise(0.05, 0.1, 800, 'highpass');
  }

  /** ダメージ受けた音 */
  playPlayerHit() {
    if (!this._ready) return;
    this._noise(0.18, 0.5, 400, 'lowpass');
    this._tone(120, 0.2, 0.25, 'sawtooth');
  }

  /** UI クリック */
  playUIClick() {
    if (!this._ready) return;
    this._tone(1100, 0.06, 0.08, 'sine');
  }

  /** UI ホバー */
  playUIHover() {
    if (!this._ready) return;
    this._tone(900, 0.04, 0.04, 'sine');
  }

  /** ゲーム開始ジングル */
  playStart() {
    if (!this._ready) return;
    const seq = [[440, 0], [550, 0.12], [660, 0.24], [880, 0.36]];
    seq.forEach(([f, t]) => {
      setTimeout(() => this._tone(f, 0.18, 0.15, 'sine'), t * 1000);
    });
  }

  /** カウントダウン警告ビープ */
  playWarningBeep() {
    if (!this._ready) return;
    this._tone(880, 0.08, 0.1, 'square');
  }

  /** 敵の射撃音（遠くから響くレーザー） */
  playEnemyShoot() {
    if (!this._ready) return;
    // low zap – 低めで不穏
    this._noise(0.12, 0.22, 900, 'lowpass');
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    const g   = this.ctx.createGain();
    const now = this.ctx.currentTime;
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.1);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g); g.connect(this.masterGain); g.connect(this.reverbSend);
    osc.start(now); osc.stop(now + 0.12);
  }

  /** 足音（歩行・走行） */
  playFootstep() {
    if (!this._ready) return;
    // 短いノイズでコンクリートの踏み音を近似
    const sr  = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.08);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d   = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass'; filt.frequency.value = 450; filt.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08 + Math.random() * 0.03, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
    src.connect(filt); filt.connect(g); g.connect(this.masterGain);
    src.start();
  }

  /** ヘッドショット命中音 */
  playHeadshot() {
    if (!this._ready) return;
    this._tone(1600, 0.05, 0.2, 'sine');
    this._tone(2400, 0.08, 0.15, 'sine', 40);
    this._noise(0.05, 0.3, 5000, 'highpass');
  }
}
