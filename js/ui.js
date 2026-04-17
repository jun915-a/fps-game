/**
 * UISystem – HUD・設定モーダル・全画面表示管理
 */
class UISystem {
  constructor(game) {
    this.game           = game;
    this._crosshairSpread = 0;
    this._maxPips         = 30;
    this._warningBeepTimer = 0;

    this._els = {};
    this._grab();
    this._buildAmmoPips();
    this._wireSettings();
    this._wireButtons();
  }

  /* ============================================================
     ELEMENT GRABBER
     ============================================================ */
  _grab() {
    const ids = [
      'hp-bar','hp-value','hp-panel',
      'ammo-current','ammo-res','reload-label','reload-bar',
      'ammo-pips','score-value','kill-count',
      'timer-value','timer-panel',
      'killfeed','crosshair',
      'damage-overlay','hit-marker',
      'lock-hint',
      'badge-sprint','badge-reload','badge-lowhp',
      'loading-bar','loading-status',
      'loading-screen','start-screen',
      'pause-screen','gameover-screen',
      'res-score','res-kills','res-accuracy','res-time','result-title',
      'settings-modal',
      'slider-sens','val-sens',
      'slider-vol','val-vol',
      'sel-quality','tog-shadows','tog-fullscreen',
      'minimap-canvas','damage-dir','kill-streak','offscreen-markers',
    ];
    ids.forEach(id => { this._els[id] = document.getElementById(id); });
    // ミニマップ描画キャッシュ
    this._mmCtx = this._els['minimap-canvas']
      ? this._els['minimap-canvas'].getContext('2d')
      : null;
    this._osMarkers = new Map(); // enemyId -> element
  }

  /* ============================================================
     AMMO PIPS
     ============================================================ */
  _buildAmmoPips() {
    const container = this._els['ammo-pips'];
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < this._maxPips; i++) {
      const pip = document.createElement('div');
      pip.className = 'ammo-pip';
      pip.dataset.idx = i;
      container.appendChild(pip);
    }
  }

  _updatePips(current) {
    const pips = this._els['ammo-pips'];
    if (!pips) return;
    pips.querySelectorAll('.ammo-pip').forEach((p, i) => {
      p.classList.toggle('empty', i >= current);
    });
  }

  /* ============================================================
     SETTINGS WIRING
     ============================================================ */
  _wireSettings() {
    const $ = id => this._els[id];

    // Sensitivity
    $('slider-sens').addEventListener('input', () => {
      const v = parseFloat($('slider-sens').value);
      $('val-sens').textContent = v;
      this.game.settings.sensitivity = v / 100;
      this.game.sound.playUIClick();
    });

    // Volume
    $('slider-vol').addEventListener('input', () => {
      const v = parseFloat($('slider-vol').value);
      $('val-vol').textContent = v;
      this.game.sound.setVolume(v / 100);
      this.game.sound.playUIClick();
    });

    // Quality
    $('sel-quality').addEventListener('change', () => {
      this.game.applyQuality($('sel-quality').value);
      this.game.sound.playUIClick();
    });

    // Shadows
    $('tog-shadows').addEventListener('change', () => {
      const on = $('tog-shadows').checked;
      this.game.renderer.shadowMap.enabled = on;
      this.game.sound.playUIClick();
    });

    // Fullscreen
    $('tog-fullscreen').addEventListener('change', () => {
      if ($('tog-fullscreen').checked) {
        document.documentElement.requestFullscreen().catch(() => {
          $('tog-fullscreen').checked = false;
        });
      } else {
        document.exitFullscreen().catch(() => {});
      }
      this.game.sound.playUIClick();
    });

    // Close / Apply
    document.getElementById('btn-settings-cancel').addEventListener('click', () => {
      this.closeSettings();
    });
    document.getElementById('btn-settings-apply').addEventListener('click', () => {
      this.closeSettings();
      this.game.sound.playUIClick();
    });

    // Hover sounds on all buttons
    document.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('mouseenter', () => this.game.sound.playUIHover());
    });
  }

  _wireButtons() {
    // Start
    document.getElementById('btn-start').addEventListener('click', () => {
      this.game.sound.playUIClick();
      this.game.startGame();
    });
    document.getElementById('btn-settings-start').addEventListener('click', () => {
      this.game.sound.playUIClick();
      this.openSettings();
    });

    // Pause
    document.getElementById('btn-resume').addEventListener('click', () => {
      this.game.sound.playUIClick();
      this.game.resume();
    });
    document.getElementById('btn-settings-pause').addEventListener('click', () => {
      this.game.sound.playUIClick();
      this.openSettings();
    });
    document.getElementById('btn-quit').addEventListener('click', () => {
      this.game.sound.playUIClick();
      this.game.endGame();
    });

    // Game over
    document.getElementById('btn-restart').addEventListener('click', () => {
      this.game.sound.playUIClick();
      location.reload();
    });
    document.getElementById('btn-main-menu').addEventListener('click', () => {
      this.game.sound.playUIClick();
      location.reload();
    });
  }

  /* ============================================================
     SCREENS
     ============================================================ */
  showLoading()  { this._els['loading-screen'].style.display = 'flex'; }
  hideLoading()  { this._els['loading-screen'].style.display = 'none'; }
  showStart()    { this._els['start-screen'].classList.add('active'); }
  hideStart()    { this._els['start-screen'].classList.remove('active'); }
  showPause()    { this._els['pause-screen'].classList.add('active'); }
  hidePause()    { this._els['pause-screen'].classList.remove('active'); }

  setLoadingProgress(p, label) {
    if (this._els['loading-bar'])    this._els['loading-bar'].style.width = (p * 100) + '%';
    if (this._els['loading-status']) this._els['loading-status'].textContent = label || '';
  }

  showGameOver({ score, kills, accuracy, time, win }) {
    const el = this._els['gameover-screen'];
    el.classList.add('active');
    this._els['result-title'].textContent = win ? 'MISSION COMPLETE' : 'KIA – MISSION FAILED';
    this._els['res-score'].textContent    = score;
    this._els['res-kills'].textContent    = kills;
    this._els['res-accuracy'].textContent = accuracy + '%';
    this._els['res-time'].textContent     = time;
  }
  hideGameOver() { this._els['gameover-screen'].classList.remove('active'); }

  openSettings()  { this._els['settings-modal'].classList.add('open'); }
  closeSettings() { this._els['settings-modal'].classList.remove('open'); }

  /* ============================================================
     HP
     ============================================================ */
  updateHP(hp, maxHp) {
    const ratio = Math.max(0, hp / maxHp);
    const pct   = (ratio * 100).toFixed(0);
    this._els['hp-bar'].style.width = pct + '%';
    this._els['hp-value'].textContent = Math.ceil(Math.max(0, hp));

    if (ratio < 0.25) {
      this._els['hp-bar'].style.background = 'linear-gradient(90deg,#ef4444,#ff6666)';
      this._els['hp-bar'].style.boxShadow  = '0 0 8px rgba(239,68,68,0.9)';
      this._els['hp-value'].style.color    = '#ef4444';
      this._els['badge-lowhp'].classList.add('active');
    } else if (ratio < 0.55) {
      this._els['hp-bar'].style.background = 'linear-gradient(90deg,#f59e0b,#fcd34d)';
      this._els['hp-bar'].style.boxShadow  = '0 0 8px rgba(245,158,11,0.9)';
      this._els['hp-value'].style.color    = '#f59e0b';
      this._els['badge-lowhp'].classList.remove('active');
    } else {
      this._els['hp-bar'].style.background = 'linear-gradient(90deg,#00d4ff,#00ff88)';
      this._els['hp-bar'].style.boxShadow  = '0 0 8px rgba(0,212,255,0.8)';
      this._els['hp-value'].style.color    = '#00d4ff';
      this._els['badge-lowhp'].classList.remove('active');
    }
  }

  flashDamage() {
    const hp = this._els['hp-panel'];
    const ov = this._els['damage-overlay'];
    hp.classList.remove('damaged'); void hp.offsetWidth;
    hp.classList.add('damaged');
    ov.classList.remove('flash'); void ov.offsetWidth;
    ov.classList.add('flash');
  }

  /* ============================================================
     AMMO
     ============================================================ */
  updateAmmo(current, reserve, reloading = false, reloadProgress = 0, reloadTime = 2) {
    this._els['ammo-current'].textContent = current;
    this._els['ammo-res'].textContent     = reserve;
    this._updatePips(current);

    if (reloading) {
      this._els['reload-label'].textContent = '⟳ RELOADING';
      this._els['reload-bar'].style.transition = `width ${reloadTime}s linear`;
      this._els['reload-bar'].style.width       = (reloadProgress * 100) + '%';
      this._els['badge-reload'].classList.add('active');
    } else {
      this._els['reload-label'].textContent = '';
      this._els['reload-bar'].style.transition = 'none';
      this._els['reload-bar'].style.width       = '0%';
      this._els['badge-reload'].classList.remove('active');
    }

    // Empty warning color
    const c = this._els['ammo-current'];
    if (current === 0 && !reloading) {
      c.style.color      = '#ef4444';
      c.style.textShadow = '0 0 10px rgba(239,68,68,0.9)';
    } else {
      c.style.color      = '';
      c.style.textShadow = '';
    }
  }

  animateAmmoShot() {
    const c = this._els['ammo-current'];
    c.classList.remove('shot'); void c.offsetWidth;
    c.classList.add('shot');
  }

  showHitMarker(headshot = false) {
    const hm = this._els['hit-marker'];
    hm.classList.remove('active', 'headshot'); void hm.offsetWidth;
    hm.classList.add('active');
    if (headshot) hm.classList.add('headshot');
  }

  /* ============================================================
     SCORE & TIMER
     ============================================================ */
  updateScore(score, kills) {
    const sv = this._els['score-value'];
    sv.textContent = score;
    sv.classList.remove('bump'); void sv.offsetWidth;
    sv.classList.add('bump');
    this._els['kill-count'].textContent = kills + ' KILLS';
  }

  updateTimer(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    this._els['timer-value'].textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    if (seconds <= 30) this._els['timer-value'].classList.add('warning');
    else               this._els['timer-value'].classList.remove('warning');
  }

  /* ============================================================
     SCORE POPUP
     ============================================================ */
  scorePopup(text, screenX, screenY, isKill = false, isCritical = false) {
    const el = document.createElement('div');
    el.className   = 'score-popup'
      + (isKill ? ' kill' : '')
      + (isCritical ? ' critical' : '');
    el.textContent = text;
    el.style.left  = screenX + 'px';
    el.style.top   = screenY + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  /* ============================================================
     KILL STREAK BANNER
     ============================================================ */
  showKillStreak(count) {
    const el = this._els['kill-streak'];
    if (!el) return;
    const labels = { 2: 'DOUBLE KILL', 3: 'TRIPLE KILL', 4: 'QUAD KILL', 5: 'RAMPAGE' };
    el.textContent = (labels[count] || `${count}x KILL STREAK`);
    el.classList.remove('show'); void el.offsetWidth;
    el.classList.add('show');
  }

  /* ============================================================
     KILL FEED
     ============================================================ */
  addKillFeed(text) {
    const el = document.createElement('div');
    el.className   = 'kf-item';
    el.textContent = text;
    this._els['killfeed'].prepend(el);
    setTimeout(() => {
      el.style.transition = 'opacity 0.4s';
      el.style.opacity    = '0';
      setTimeout(() => el.remove(), 420);
    }, 3200);
    // Limit feed to 4 items
    const all = this._els['killfeed'].children;
    while (all.length > 4) this._els['killfeed'].removeChild(all[all.length - 1]);
  }

  /* ============================================================
     CROSSHAIR
     ============================================================ */
  spreadCrosshair(amount = 1) { this._crosshairSpread = amount; }

  /* ============================================================
     ADS
     ============================================================ */
  setADS(on) {
    const ch  = this._els['crosshair'];
    const ind = document.getElementById('ads-indicator');
    ch.classList.toggle('ads', on);
    if (ind) ind.classList.toggle('active', on);
  }

  /* ============================================================
     SPRINT BADGE
     ============================================================ */
  setSprint(on) {
    this._els['badge-sprint'].classList.toggle('active', on);
  }

  /* ============================================================
     LOCK HINT
     ============================================================ */
  setLockHint(visible) {
    this._els['lock-hint'].classList.toggle('visible', visible);
  }

  /* ============================================================
     DAMAGE DIRECTION
     ============================================================ */
  showDamageDirection(angle, lifeRatio) {
    const el = this._els['damage-dir'];
    if (!el) return;
    el.style.opacity = String(lifeRatio * 0.9);
    el.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
    el.classList.add('active');
  }
  hideDamageDirection() {
    const el = this._els['damage-dir'];
    if (el) el.classList.remove('active');
  }

  /* ============================================================
     MINIMAP + OFFSCREEN MARKERS
     ============================================================ */
  updateMinimap(playerPos, yaw, enemies, mapSystem) {
    const ctx = this._mmCtx;
    if (!ctx) return;
    const c = this._els['minimap-canvas'];
    const W = c.width, H = c.height;
    const cx = W / 2, cy = H / 2;
    const range = 70; // 表示距離 (world units)
    const scale = cx / range;

    ctx.clearRect(0, 0, W, H);

    // 背景
    ctx.fillStyle = 'rgba(0, 10, 25, 0.62)';
    ctx.beginPath(); ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2); ctx.fill();

    // グリッドリング
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.22)';
    ctx.lineWidth = 1;
    for (let r = cx / 3; r < cx; r += cx / 3) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(cx, 2); ctx.lineTo(cx, H - 2);
    ctx.moveTo(2, cy); ctx.lineTo(W - 2, cy);
    ctx.stroke();

    // 建物（軽量・点で表現）
    if (mapSystem && mapSystem.aabbs) {
      ctx.fillStyle = 'rgba(120, 180, 220, 0.45)';
      for (const b of mapSystem.aabbs) {
        const bcx = (b.minX + b.maxX) / 2;
        const bcz = (b.minZ + b.maxZ) / 2;
        const dx = bcx - playerPos.x;
        const dz = bcz - playerPos.z;
        // プレイヤー視点に回転（yawで North=up）
        const sin = Math.sin(-yaw), cos = Math.cos(-yaw);
        const rx = dx * cos - dz * sin;
        const rz = dx * sin + dz * cos;
        const px = cx + rx * scale;
        const py = cy + rz * scale;
        if (px < 0 || py < 0 || px > W || py > H) continue;
        const w = (b.maxX - b.minX) * scale;
        const h = (b.maxZ - b.minZ) * scale;
        ctx.fillRect(px - w / 2, py - h / 2, Math.max(2, w), Math.max(2, h));
      }
    }

    // 敵
    ctx.fillStyle = '#ff3322';
    for (const e of enemies) {
      if (e.isDead) continue;
      const p = e.getPosition();
      const dx = p.x - playerPos.x;
      const dz = p.z - playerPos.z;
      const sin = Math.sin(-yaw), cos = Math.cos(-yaw);
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      const dist2 = rx * rx + rz * rz;
      if (dist2 > range * range) continue;
      const px = cx + rx * scale;
      const py = cy + rz * scale;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // プレイヤー（中央・三角形）
    ctx.fillStyle = '#00d4ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.closePath();
    ctx.fill();

    // 外枠
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2); ctx.stroke();

    // オフスクリーンマーカー（画面上の敵位置）
    this._updateOffscreenMarkers(enemies, playerPos, yaw);
  }

  _updateOffscreenMarkers(enemies, playerPos, yaw) {
    const container = this._els['offscreen-markers'];
    if (!container) return;
    const game = this.game;
    const camera = game && game.camera;
    if (!camera) return;

    const tmp = this._tmpMarkerV3 || (this._tmpMarkerV3 = new THREE.Vector3());
    const seen = new Set();

    for (const e of enemies) {
      if (e.isDead) continue;
      tmp.copy(e.getPosition()).setY(1.6);
      const proj = tmp.clone().project(camera);
      const onScreen = proj.z > -1 && proj.z < 1
        && proj.x > -1 && proj.x < 1 && proj.y > -1 && proj.y < 1;
      if (onScreen) continue;

      // 画面外 – 画面端に向かうベクトル
      const dx = e.getPosition().x - playerPos.x;
      const dz = e.getPosition().z - playerPos.z;
      const sin = Math.sin(-yaw), cos = Math.cos(-yaw);
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      // プレイヤー前方 -z、後方 +z、右 +x、左 -x
      const angle = Math.atan2(rx, -rz); // 0 = 正面、±π = 背面
      // 画面中心から半径220の円周上に配置
      const radius = Math.min(window.innerWidth, window.innerHeight) * 0.34;
      const cx = window.innerWidth / 2 + Math.sin(angle) * radius;
      const cy = window.innerHeight / 2 - Math.cos(angle) * radius;

      let mk = this._osMarkers.get(e.id);
      if (!mk) {
        mk = document.createElement('div');
        mk.className = 'offscreen-marker';
        container.appendChild(mk);
        this._osMarkers.set(e.id, mk);
      }
      mk.style.left = cx + 'px';
      mk.style.top  = cy + 'px';
      mk.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
      seen.add(e.id);
    }

    // 消えた敵のマーカーを除去
    for (const [id, mk] of this._osMarkers) {
      if (!seen.has(id)) { mk.remove(); this._osMarkers.delete(id); }
    }
  }

  /* ============================================================
     PER-FRAME UPDATE
     ============================================================ */
  update(dt) {
    // Crosshair spread decay
    this._crosshairSpread = Math.max(0, this._crosshairSpread - dt * 4.5);
    const ch = this._els['crosshair'];
    if (this._crosshairSpread > 0.05) {
      ch.classList.add('spread');
    } else {
      ch.classList.remove('spread');
    }
  }
}
