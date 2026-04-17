/**
 * NEON STRIKE – Main Game
 * Three.js FPS: プレイヤー制御・ゲームループ・全システム統合
 */

/* ============================================================
   QUALITY PRESETS
   ============================================================ */
const QUALITY = {
  low: {
    shadows: false, shadowMapSize: 512,
    pixelRatio: 0.75, fogDensity: 0.012, antialias: false,
  },
  medium: {
    shadows: true, shadowMapSize: 1024,
    pixelRatio: 1.0, fogDensity: 0.007, antialias: true,
  },
  high: {
    shadows: true, shadowMapSize: 2048,
    pixelRatio: Math.min(window.devicePixelRatio, 2), fogDensity: 0.004, antialias: true,
  },
};

/* ============================================================
   GAME CLASS
   ============================================================ */
class Game {
  constructor() {
    /* ---------- settings ---------- */
    this.settings = {
      sensitivity: 0.50,
      volume:      0.70,
      quality:     'medium',
    };

    /* ---------- player state ---------- */
    this.player = {
      hp: 100, maxHp: 100,
      ammo: 30, maxAmmo: 30, reserve: 120,
      score: 0, kills: 0,
      shotsFired: 0, shotsHit: 0,
      isReloading: false, reloadTimer: 0, reloadTime: 2.0,
      shootCooldown: 0, shootRate: 0.11,
      sprintBoost: 0,
    };

    /* ---------- game state ---------- */
    this.state       = 'loading';  // loading|start|playing|paused|gameover
    this.timeLeft    = 180;
    this._elapsed    = 0;
    this._warningBeeped = false;

    /* ---------- controls ---------- */
    this.keys   = { w:false,a:false,s:false,d:false,shift:false,space:false,r:false };
    this.mouse  = { down: false };
    this._isLocked = false;
    this._euler    = new THREE.Euler(0, 0, 0, 'YXZ');

    /* ---------- ADS ---------- */
    this._ads        = false;
    this._targetFOV  = 75;
    this._currentFOV = 75;
    this._gunHipPos  = new THREE.Vector3(0.115, -0.098, -0.24);
    this._gunADSPos  = new THREE.Vector3(0.0,   -0.075, -0.20);

    /* ---------- physics ---------- */
    this.PLAYER_HEIGHT = 1.72;
    this._yVel         = 0;
    this._onGround     = true;

    /* ---------- pools (avoid per-frame allocation) ---------- */
    this._raycaster = new THREE.Raycaster();
    this._tmpVec2   = new THREE.Vector2(0, 0);
    this._tmpV3a    = new THREE.Vector3();
    this._tmpV3b    = new THREE.Vector3();
    this._tmpV3c    = new THREE.Vector3();
    this._tmpEuler  = new THREE.Euler(0, 0, 0, 'YXZ');

    /* ---------- kill streak ---------- */
    this._killStreak      = 0;
    this._lastKillTime    = 0;
    this._killStreakTimeout = 4.0;

    /* ---------- footsteps ---------- */
    this._footstepTimer = 0;

    /* ---------- damage direction indicator ---------- */
    this._damageDir = null; // {angle, life}

    this._init();
  }

  /* ============================================================
     INIT
     ============================================================ */
  _init() {
    this._initRenderer();
    this._initScene();
    this._initLights();
    this._initCamera();
    this._initGun();

    this.sound   = new SoundSystem();
    this.ui      = new UISystem(this);   // must be after sound
    this.effects = new EffectsSystem(this.scene);

    this._initPointerLock();
    this._initInput();

    // World loading
    this.ui.showLoading();
    this._loadWorld(() => {
      this.ui.hideLoading();
      this.ui.showStart();
      this.state = 'start';
    });

    this.clock = new THREE.Clock();
    this._loop();
  }

  /* ---------- renderer ---------- */
  _initRenderer() {
    const q = QUALITY[this.settings.quality];
    this.renderer = new THREE.WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(q.pixelRatio);
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace   = THREE.SRGBColorSpace;
    this.renderer.toneMapping        = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.id      = 'three-canvas';
    document.body.insertBefore(this.renderer.domElement, document.body.firstChild);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  /* ---------- scene ---------- */
  _initScene() {
    const q = QUALITY[this.settings.quality];
    this.scene = new THREE.Scene();
    // 昼間に近い明るい青空
    this.scene.background = new THREE.Color(0x4488cc);
    this.scene.fog = new THREE.FogExp2(0x4488cc, q.fogDensity * 0.35);
  }

  /* ---------- lights ---------- */
  _initLights() {
    const q = QUALITY[this.settings.quality];

    // 強い全体アンビエント
    this.scene.add(new THREE.AmbientLight(0x88aadd, 1.4));

    // 半球光（空=明るい青、地面=明るいグレー）
    this.scene.add(new THREE.HemisphereLight(0x6699ff, 0x334455, 1.2));

    // 主光源（昼間の太陽）
    this.sunLight = new THREE.DirectionalLight(0xfff5dd, 2.2);
    this.sunLight.position.set(80, 100, 50);
    this.sunLight.castShadow = q.shadows;
    if (q.shadows) {
      const sm = this.sunLight.shadow;
      sm.mapSize.width = sm.mapSize.height = q.shadowMapSize;
      sm.camera.near = 0.5;
      sm.camera.far  = 350;
      sm.camera.left  = sm.camera.bottom = -160;
      sm.camera.right = sm.camera.top    =  160;
      sm.bias = -0.0001;
    }
    this.scene.add(this.sunLight);

    // 反対側の補填光
    const fillLight = new THREE.DirectionalLight(0x99bbff, 0.7);
    fillLight.position.set(-60, 40, -40);
    this.scene.add(fillLight);
  }

  /* ---------- camera ---------- */
  _initCamera() {
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.08, 500);
    this.camera.position.set(0, this.PLAYER_HEIGHT, 0);
    this.scene.add(this.camera);
  }

  /* ---------- gun model (camera child) ---------- */
  _initGun() {
    this.gunGroup = new THREE.Group();

    // Main body
    const bodyGeo = new THREE.BoxGeometry(0.048, 0.055, 0.22);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1a2233 });
    this.gunGroup.add(new THREE.Mesh(bodyGeo, bodyMat));

    // Barrel
    const barrelGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.18, 7);
    const barrelMat = new THREE.MeshLambertMaterial({ color: 0x2a3a4a });
    const barrel    = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, -0.17);
    this.gunGroup.add(barrel);

    // Neon trim
    const neonGeo = new THREE.BoxGeometry(0.05, 0.008, 0.18);
    const neonMat = new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.85 });
    const neonTrim = new THREE.Mesh(neonGeo, neonMat);
    neonTrim.position.set(0, -0.032, 0);
    this.gunGroup.add(neonTrim);

    // Sight
    const sightMat = new THREE.MeshLambertMaterial({ color: 0x0e1a28 });
    const sightA   = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.028, 0.032), sightMat);
    sightA.position.set(0, 0.038, -0.04);
    this.gunGroup.add(sightA);

    // Energy cell (magazine)
    const cellMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.8 });
    const cell    = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.05, 0.06), cellMat);
    cell.position.set(0, -0.05, 0.04);
    this.gunGroup.add(cell);

    this.gunGroup.position.set(0.115, -0.098, -0.24);
    this.camera.add(this.gunGroup);

    // Muzzle point in local gun space
    this.muzzleLocal = new THREE.Vector3(0, 0, -0.28);
  }

  /* ---------- pointer lock ---------- */
  _initPointerLock() {
    document.addEventListener('pointerlockchange', () => {
      this._isLocked = document.pointerLockElement === this.renderer.domElement;
      if (!this._isLocked && this.state === 'playing') this.pause();
      this.ui.setLockHint(!this._isLocked && this.state === 'playing');
    });

    this.renderer.domElement.addEventListener('click', () => {
      if (this.state === 'playing' && !this._isLocked) {
        this.renderer.domElement.requestPointerLock();
      }
    });

    document.addEventListener('mousemove', e => {
      if (!this._isLocked || this.state !== 'playing') return;
      // ADSは感度60%に落とす
      const adsMult = this._ads ? 0.5 : 1.0;
      const sens = this.settings.sensitivity * 0.0022 * adsMult;
      this._euler.setFromQuaternion(this.camera.quaternion);
      this._euler.y -= e.movementX * sens;
      this._euler.x -= e.movementY * sens;
      this._euler.x  = Math.max(-Math.PI / 2.1, Math.min(Math.PI / 2.1, this._euler.x));
      this.camera.quaternion.setFromEuler(this._euler);
    });
  }

  /* ---------- keyboard / mouse ---------- */
  _initInput() {
    document.addEventListener('keydown', e => {
      switch (e.code) {
        case 'KeyW': this.keys.w = true; break;
        case 'KeyA': this.keys.a = true; break;
        case 'KeyS': this.keys.s = true; break;
        case 'KeyD': this.keys.d = true; break;
        case 'ShiftLeft': case 'ShiftRight': this.keys.shift = true; break;
        case 'Space':
          e.preventDefault();
          if (this.state === 'playing' && this._onGround) {
            this._yVel      = 6.5;
            this._onGround  = false;
          }
          break;
        case 'KeyR':
          if (this.state === 'playing') this._tryReload();
          break;
        case 'Escape':
          if (this.state === 'playing') this.pause();
          else if (this.state === 'paused') this.resume();
          break;
      }
    });

    document.addEventListener('keyup', e => {
      switch (e.code) {
        case 'KeyW': this.keys.w = false; break;
        case 'KeyA': this.keys.a = false; break;
        case 'KeyS': this.keys.s = false; break;
        case 'KeyD': this.keys.d = false; break;
        case 'ShiftLeft': case 'ShiftRight': this.keys.shift = false; break;
      }
    });

    document.addEventListener('mousedown', e => {
      if (e.button === 0) this.mouse.down = true;
      if (e.button === 2 && this.state === 'playing' && this._isLocked) this._startADS();
    });
    document.addEventListener('mouseup', e => {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this._endADS();
    });
    // 右クリックメニューを無効化
    this.renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('contextmenu', e => {
      if (this.state === 'playing') e.preventDefault();
    });
  }

  /* ---------- ADS ---------- */
  _startADS() {
    this._ads       = true;
    this._targetFOV = 38;
    this.ui.setADS(true);
  }

  _endADS() {
    this._ads       = false;
    this._targetFOV = 75;
    this.ui.setADS(false);
  }

  /* ============================================================
     WORLD LOADING (async steps with progress)
     ============================================================ */
  _loadWorld(done) {
    this.mapSystem    = new MapSystem(this.scene);
    this.enemyManager = new EnemyManager(this.scene);

    const q = QUALITY[this.settings.quality];
    let step = 0;
    const totalSteps = 8;

    this.mapSystem.build(q.shadows, (prog, label) => {
      step++;
      this.ui.setLoadingProgress(step / totalSteps, label);
    });

    // Spawn enemies on streets
    const spawns = this.mapSystem.getStreetSpawns(12);
    this.enemyManager.spawnAll(spawns);
    this.ui.setLoadingProgress(1.0, 'READY');

    setTimeout(done, 300);
  }

  /* ============================================================
     GAME STATE
     ============================================================ */
  startGame() {
    this.sound.init();
    this.ui.hideStart();
    this.state    = 'playing';
    this.timeLeft = 180;
    this._elapsed = 0;
    this._warningBeeped = false;

    // Reset player
    Object.assign(this.player, {
      hp: 100, ammo: 30, reserve: 120,
      score: 0, kills: 0,
      shotsFired: 0, shotsHit: 0,
      isReloading: false, reloadTimer: 0,
      shootCooldown: 0,
    });

    this.camera.position.set(0, this.PLAYER_HEIGHT, 0);
    this._euler.set(0, 0, 0);
    this.camera.quaternion.setFromEuler(this._euler);

    this.renderer.domElement.requestPointerLock();

    this.ui.updateHP(100, 100);
    this.ui.updateAmmo(30, 120);
    this.ui.updateScore(0, 0);
    this.ui.updateTimer(180);

    this.sound.playStart();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this._endADS();
    document.exitPointerLock();
    this.ui.showPause();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hidePause();
    this.renderer.domElement.requestPointerLock();
  }

  endGame() {
    this.state = 'gameover';
    document.exitPointerLock();
    this.ui.hidePause();

    const acc  = this.player.shotsFired > 0
      ? Math.round(this.player.shotsHit / this.player.shotsFired * 100) : 0;
    const elapsed = 180 - this.timeLeft;
    const m = Math.floor(elapsed / 60), s = Math.floor(elapsed % 60);
    this.ui.showGameOver({
      score:    this.player.score,
      kills:    this.player.kills,
      accuracy: acc,
      time:     `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`,
      win:      this.player.hp > 0,
    });
  }

  /* ============================================================
     QUALITY
     ============================================================ */
  applyQuality(preset) {
    const q = QUALITY[preset] || QUALITY.medium;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.setPixelRatio(q.pixelRatio);
    if (this.scene.fog) this.scene.fog.density = q.fogDensity * 0.35;
    this.sunLight.castShadow = q.shadows;
    this.settings.quality = preset;
  }

  /* ============================================================
     SHOOTING – 最短敵命中 + ヘッドショット + 壁越し禁止
     ============================================================ */
  _shoot() {
    if (!this._isLocked)               return;
    if (this.player.isReloading)       return;
    if (this.player.shootCooldown > 0) return;
    if (this.player.ammo <= 0) { this._tryReload(); this.sound.playEmpty(); return; }

    this.player.ammo--;
    this.player.shootCooldown = this.player.shootRate;
    this.player.shotsFired++;

    this.sound.playShoot();
    this.ui.animateAmmoShot();
    this.ui.spreadCrosshair(this._ads ? 0.4 : 1);
    this.ui.updateAmmo(this.player.ammo, this.player.reserve, false);

    // ADSはリコイル半減
    this._euler.x += this._ads ? 0.008 : 0.018;
    this.camera.quaternion.setFromEuler(this._euler);
    this._gunRecoil();

    // 銃口（ワールド座標）
    const muzzleWorld = this._tmpV3a.copy(this.muzzleLocal);
    this.camera.localToWorld(muzzleWorld);

    // レイ（画面中央）
    const ray = this._raycaster;
    ray.setFromCamera(this._tmpVec2.set(0, 0), this.camera);

    // 短いトレーサー
    const tracerEnd = this._tmpV3b.copy(ray.ray.direction).multiplyScalar(2).add(muzzleWorld);
    this.effects.createTracer(muzzleWorld, tracerEnd);

    // 壁・地面との最短交点（敵貫通防止）
    const wallHits = ray.intersectObjects(this._shootTargets(), false);
    const wallHit  = (wallHits && wallHits.length > 0 && wallHits[0].distance < 200) ? wallHits[0] : null;
    const wallDist = wallHit ? wallHit.distance : Infinity;

    // 敵ヒット判定（壁より手前の敵だけ有効）
    const hit = this.enemyManager.checkBulletHit(ray, wallDist);

    if (hit) {
      const dmg     = hit.headshot ? 100 : 25;
      const killed  = hit.enemy.takeDamage(dmg);
      this.player.shotsHit++;
      this.sound.playHit();
      this.ui.showHitMarker(hit.headshot);

      const hitPos = hit.point;
      const sparkColor = hit.headshot ? 0xffcc00 : 0xff4400;
      this.effects.createHitSpark(hitPos, sparkColor, hit.headshot ? 30 : 20);
      this.effects.createImpactMark(hitPos, this._tmpV3c.copy(ray.ray.direction).negate(), sparkColor);

      // ヘッドショット時のUI演出
      if (hit.headshot) {
        this.ui.scorePopup('CRITICAL!', window.innerWidth / 2, window.innerHeight / 2 - 60, false, true);
      }

      if (killed) {
        const baseScore = hit.headshot ? 150 : 100;
        this.player.kills++;
        this._registerKill(hit.headshot);
        const comboBonus = Math.min(this._killStreak - 1, 5) * 25;
        const totalScore = baseScore + comboBonus;
        this.player.score += totalScore;
        this.ui.updateScore(this.player.score, this.player.kills);
        this.ui.addKillFeed(hit.headshot ? '⚡ HEADSHOT ELIMINATION' : '⚡ ENEMY ELIMINATED');
        this.ui.scorePopup(`+${totalScore}`, window.innerWidth / 2, window.innerHeight / 2 - 40, true);
        if (this._killStreak >= 2) {
          this.ui.showKillStreak(this._killStreak);
        }
        this.effects.createExplosion(hit.enemy.getPosition().clone().setY(hit.enemy.getPosition().y + 0.9));
        this.sound.playKill();
      }
    } else if (wallHit) {
      // 壁・地面ヒット
      const hp = wallHit.point;
      const nr = wallHit.face
        ? this._tmpV3c.copy(wallHit.face.normal).transformDirection(wallHit.object.matrixWorld)
        : this._tmpV3c.set(0, 1, 0);
      this.effects.createWallSpark(hp, nr);
      this.effects.createImpactMark(hp, nr, 0x00d4ff);
    }
  }

  /** Ray交差対象を返す（敵は除外／動的に変わらないので毎回子を列挙でOK） */
  _shootTargets() {
    // シーン直下の子ノードのみ（敵ルートはEnemyManagerが担当、トレーサー/インパクト等は透過） 
    return this.scene.children.filter(c => c.isMesh && !c.userData.noRaycast);
  }

  /* ============================================================
     KILL STREAK
     ============================================================ */
  _registerKill(headshot) {
    const now = performance.now() / 1000;
    if (now - this._lastKillTime < this._killStreakTimeout) {
      this._killStreak++;
    } else {
      this._killStreak = 1;
    }
    this._lastKillTime = now;
  }

  /** 被弾源からカメラ向きへの相対角度を登録 */
  _registerDamageDirection(srcPos) {
    const toSrc = this._tmpV3a.subVectors(srcPos, this.camera.position);
    toSrc.y = 0;
    if (toSrc.lengthSq() < 0.0001) return;
    // ワールド上でプレイヤーの向きは -Z（euler.y=0 で北向き）
    // atan2(x, -z) でプレイヤー前方基準の角度
    const srcAngle = Math.atan2(toSrc.x, -toSrc.z); // 北=0
    const rel = srcAngle - this._euler.y;
    // 正規化 -π..π
    const norm = Math.atan2(Math.sin(rel), Math.cos(rel));
    this._damageDir = { angle: norm, life: 1.4, max: 1.4 };
  }

  _gunRecoil() {
    const origZ = this.gunGroup.position.z;
    this.gunGroup.position.z = origZ + 0.032;
    this.gunGroup.rotation.x = -0.12;
    setTimeout(() => {
      this.gunGroup.position.z = origZ;
      this.gunGroup.rotation.x = 0;
    }, 75);
  }

  /* ============================================================
     RELOAD
     ============================================================ */
  _tryReload() {
    const p = this.player;
    if (p.isReloading)                  return;
    if (p.ammo === p.maxAmmo)           return;
    if (p.reserve <= 0)                 return;
    p.isReloading = true;
    p.reloadTimer = 0;
    this.sound.playReload();
    this.ui.updateAmmo(p.ammo, p.reserve, true, 0, p.reloadTime);
  }

  _finishReload() {
    const p = this.player;
    const need     = p.maxAmmo - p.ammo;
    const given    = Math.min(need, p.reserve);
    p.ammo        += given;
    p.reserve     -= given;
    p.isReloading  = false;
    this.ui.updateAmmo(p.ammo, p.reserve, false);
  }

  /* ============================================================
     RELOAD GUN ANIMATION
     4フェーズのイージング付きアニメーション
       0.00→0.32: 銃を傾けて下ろす（クリップ排出）
       0.32→0.62: 低い位置で静止（クリップ装填）
       0.62→0.92: 銃を戻す（チャンバー装填準備）
       0.92→1.00: 前後スナップ（チャンバー装填）
     ============================================================ */
  _updateReloadAnimation(progress) {
    // イーズイン・アウト
    const eio = t => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

    const hx = this._gunHipPos.x;
    const hy = this._gunHipPos.y;
    const hz = this._gunHipPos.z;
    let rx = 0, rz = 0, px = hx, py = hy, pz = hz;

    if (progress < 0.32) {
      // フェーズ1: 銃を右に傾け下ろす
      const t = eio(progress / 0.32);
      rx = t * 0.50;           // 前に倒れる
      rz = t * 0.65;           // 右に傾く
      py = hy - t * 0.09;
      px = hx + t * 0.025;
    } else if (progress < 0.62) {
      // フェーズ2: 下で静止（マガジン交換中）
      const t = eio((progress - 0.32) / 0.30);
      rx = 0.50 - t * 0.12;   // わずかに動く（挿入動作）
      rz = 0.65;
      py = hy - 0.09;
      px = hx + 0.025;
    } else if (progress < 0.92) {
      // フェーズ3: 銃を戻す
      const t = eio((progress - 0.62) / 0.30);
      rx = 0.38 * (1 - t);
      rz = 0.65 * (1 - t);
      py = hy - 0.09 + t * 0.09;
      px = hx + 0.025 * (1 - t);
    } else {
      // フェーズ4: チャンバー装填（前後スナップ）
      const t = (progress - 0.92) / 0.08;
      const snap = Math.sin(t * Math.PI); // 0→1→0
      rx = -0.08 * snap;       // 後ろに引いて前に戻す
      pz = hz + 0.04 * snap;   // 少し前に出る
    }

    this.gunGroup.rotation.x = rx;
    this.gunGroup.rotation.z = rz;
    this.gunGroup.position.set(px, py, pz);
  }

  /** framerate-independent exponential smoothing */
  _damp(current, target, rate60, dt) {
    const k = 1 - Math.pow(1 - rate60, dt * 60);
    return current + (target - current) * k;
  }

  /* ============================================================
     PLAYER UPDATE (movement, reload, shooting)
     ============================================================ */
  _updatePlayer(dt) {
    const p = this.player;

    /* -- shooting -- */
    if (p.shootCooldown > 0) p.shootCooldown -= dt;
    if (this.mouse.down)     this._shoot();

    /* -- reload progress -- */
    if (p.isReloading) {
      p.reloadTimer += dt;
      const prog = p.reloadTimer / p.reloadTime;
      this.ui.updateAmmo(p.ammo, p.reserve, true, prog, p.reloadTime);
      if (p.reloadTimer >= p.reloadTime) this._finishReload();
    }

    /* -- movement -- */
    const isMoving    = this.keys.w || this.keys.a || this.keys.s || this.keys.d;
    const isSprinting = this.keys.shift && isMoving;
    const baseSpeed   = isSprinting ? 9.5 : 5.0;
    this.ui.setSprint(isSprinting);

    const dir = this._tmpV3a.set(0, 0, 0);
    if (this.keys.w) dir.z -= 1;
    if (this.keys.s) dir.z += 1;
    if (this.keys.a) dir.x -= 1;
    if (this.keys.d) dir.x += 1;
    if (dir.lengthSq() > 0) {
      dir.normalize().applyEuler(this._tmpEuler.set(0, this._euler.y, 0));
    }

    // XZ分離のスライディング衝突
    const pos   = this.camera.position;
    const stepX = this._tmpV3b.set(pos.x + dir.x * baseSpeed * dt, 0, pos.z);
    const stepZ = this._tmpV3c.set(pos.x, 0, pos.z + dir.z * baseSpeed * dt);
    if (!this.mapSystem.checkCollision(stepX)) pos.x = stepX.x;
    if (!this.mapSystem.checkCollision(stepZ)) pos.z = stepZ.z;

    /* -- footsteps (接地 + 移動中のみ) -- */
    if (isMoving && this._onGround) {
      this._footstepTimer -= dt;
      if (this._footstepTimer <= 0) {
        this._footstepTimer = isSprinting ? 0.32 : 0.45;
        this.sound.playFootstep && this.sound.playFootstep();
      }
    } else {
      this._footstepTimer = 0;
    }

    /* -- gravity / jump -- */
    this._yVel   -= 16 * dt;
    pos.y        += this._yVel * dt;
    if (pos.y <= this.PLAYER_HEIGHT) {
      pos.y       = this.PLAYER_HEIGHT;
      this._yVel  = 0;
      this._onGround = true;
    }

    /* -- timer -- */
    this.timeLeft -= dt;
    this._elapsed += dt;
    this.ui.updateTimer(Math.max(0, this.timeLeft));

    if (this.timeLeft <= 30 && !this._warningBeeped) {
      this._warningBeeped = true;
    }

    if (this.timeLeft <= 0) this.endGame();

    /* -- FOV: ADS優先、次にスプリントキック、デフォルト75 -- */
    let fovTarget;
    if (this._ads) fovTarget = 38;
    else if (isSprinting) fovTarget = 82;
    else fovTarget = 75;
    this._targetFOV = fovTarget;

    if (Math.abs(this._currentFOV - this._targetFOV) > 0.05) {
      this._currentFOV = this._damp(this._currentFOV, this._targetFOV, 0.18, dt);
      this.camera.fov = this._currentFOV;
      this.camera.updateProjectionMatrix();
    }

    /* -- 銃アニメーション -- */
    if (p.isReloading) {
      this._updateReloadAnimation(p.reloadTimer / p.reloadTime);
    } else {
      this.gunGroup.rotation.x = this._damp(this.gunGroup.rotation.x, 0, 0.15, dt);
      this.gunGroup.rotation.z = this._damp(this.gunGroup.rotation.z, 0, 0.15, dt);

      const gunTarget = this._ads ? this._gunADSPos : this._gunHipPos;
      this.gunGroup.position.x = this._damp(this.gunGroup.position.x, gunTarget.x, 0.18, dt);
      this.gunGroup.position.y = this._damp(this.gunGroup.position.y, gunTarget.y, 0.18, dt);
      this.gunGroup.position.z = this._damp(this.gunGroup.position.z, gunTarget.z, 0.18, dt);

      if (!this._ads) {
        const t = performance.now() * 0.001;
        // 通常揺れ + 移動時は縦揺れ強め（ヘッドボブ）
        const bobAmp = isMoving ? (isSprinting ? 0.004 : 0.0025) : 0.001;
        this.gunGroup.position.x += Math.sin(t * (isSprinting ? 4 : 2.5)) * 0.002;
        this.gunGroup.position.y += Math.sin(t * (isSprinting ? 8 : 5)) * bobAmp;
      }
    }
  }

  /* ============================================================
     MAIN LOOP
     ============================================================ */
  _loop() {
    requestAnimationFrame(() => this._loop());
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.state === 'playing') {
      this._updatePlayer(dt);

      this.enemyManager.update(dt, this.camera.position, this.mapSystem,
        /* onDamage */ (dmg, srcPos) => {
          this.player.hp -= dmg;
          this.ui.updateHP(this.player.hp, this.player.maxHp);
          this.ui.flashDamage();
          this.sound.playPlayerHit();
          // 被弾方向の算出（カメラYaw基準で -π..π）
          if (srcPos) this._registerDamageDirection(srcPos);
          if (this.player.hp <= 0) this.endGame();
        },
        /* onKill */ () => {},
        /* onEnemyShoot */ (origin, target) => {
          this.effects.createEnemyShot(origin, target, 0xff4400);
          this.sound.playEnemyShoot && this.sound.playEnemyShoot();
        }
      );

      this.effects.update(dt);
      this.ui.update(dt);
      // ミニマップ更新
      this.ui.updateMinimap(this.camera.position, this._euler.y,
        this.enemyManager.enemies, this.mapSystem);
      // 被弾方向UIの更新
      if (this._damageDir) {
        this._damageDir.life -= dt;
        if (this._damageDir.life <= 0) {
          this._damageDir = null;
          this.ui.hideDamageDirection();
        } else {
          this.ui.showDamageDirection(this._damageDir.angle, this._damageDir.life / this._damageDir.max);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}

/* ============================================================
   BOOTSTRAP
   ============================================================ */
window.addEventListener('DOMContentLoaded', () => {
  window.game = new Game();
});
