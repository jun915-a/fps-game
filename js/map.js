/**
 * MapSystem – 手続き的都市マップ生成
 *
 * グリッド: 6×6 ブロック / 各ブロック 32u / 通路 10u
 * 合計サイズ: 262 × 262 ユニット
 *
 * 含む要素:
 *  - コンクリート基部 + ガラス外壁の建物 (InstancedMesh)
 *  - アスファルト道路 / コンクリート歩道
 *  - 街灯 (PointLight 間引き)
 *  - ゴミ箱・標識などのプロップ
 *  - 影対応
 */
class MapSystem {
  constructor(scene) {
    this.scene      = scene;
    this.mapSize    = 262;
    this.textures   = {};
    this.aabbs      = [];    // building collision boxes {minX,maxX,minZ,maxZ}
    this.streetLights = [];

    // Grid config (computed once)
    this.BLOCK  = 32;
    this.STREET = 10;
    this.COLS   = 6;
    this.ROWS   = 6;
    // offset so origin is at center of central intersection
    this.OFFSET = (this.COLS * this.BLOCK + (this.COLS + 1) * this.STREET) / 2;
  }

  /* ============================================================
     PUBLIC
     ============================================================ */
  build(shadowsEnabled, onProgress) {
    const steps = [
      ['TEXTURES',   () => this._genTextures()],
      ['SKYBOX',     () => this._buildSkybox()],
      ['GROUND',     () => this._buildGround()],
      ['ROADS',      () => this._buildRoads()],
      ['SIDEWALKS',  () => this._buildSidewalks()],
      ['BUILDINGS',  () => this._buildBuildings(shadowsEnabled)],
      ['STREETLAMPS',() => this._buildStreetLamps(shadowsEnabled)],
      ['PROPS',      () => this._buildProps(shadowsEnabled)],
    ];
    steps.forEach(([label, fn], i) => {
      fn();
      onProgress && onProgress((i + 1) / steps.length, label);
    });
  }

  /** AABB 衝突判定 (XZ 平面) */
  checkCollision(pos, radius = 0.55) {
    const x = pos.x, z = pos.z;
    for (const b of this.aabbs) {
      if (x + radius > b.minX && x - radius < b.maxX &&
          z + radius > b.minZ && z - radius < b.maxZ) return true;
    }
    // World boundary
    const half = this.mapSize / 2 + 5;
    if (Math.abs(x) > half || Math.abs(z) > half) return true;
    return false;
  }

  /** ストリート上のスポーン位置を返す */
  getStreetSpawns(count) {
    const positions = [];
    const { BLOCK, STREET, COLS, ROWS, OFFSET } = this;
    for (let attempt = 0; positions.length < count && attempt < count * 8; attempt++) {
      // Random road intersection
      const ci = Math.floor(Math.random() * (COLS + 1));
      const ri = Math.floor(Math.random() * (ROWS + 1));
      const x  = -OFFSET + ci * (BLOCK + STREET) + (Math.random() - 0.5) * STREET * 0.8;
      const z  = -OFFSET + ri * (BLOCK + STREET) + (Math.random() - 0.5) * STREET * 0.8;
      if (Math.abs(x) < 15 && Math.abs(z) < 15) continue; // too close to player spawn
      if (!this.checkCollision({ x, z })) positions.push(new THREE.Vector3(x, 0, z));
    }
    return positions;
  }

  /* ============================================================
     TEXTURE GENERATION (Canvas)
     ============================================================ */
  _genTextures() {
    this.textures.concrete    = this._texConcrete(256);
    this.textures.glass       = this._texGlass(512);
    this.textures.road        = this._texRoad(256);
    this.textures.sidewalk    = this._texSidewalk(256);
    this.textures.rooftop     = this._texRooftop(128);
    this.textures.concreteDark= this._texConcrete(256, 70);
  }

  _makeCanvasTex(size, fn, repeat = 1) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    fn(cv.getContext('2d'), size);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    return t;
  }

  _texConcrete(size, baseGray = 100) {
    return this._makeCanvasTex(size, (ctx, s) => {
      ctx.fillStyle = `rgb(${baseGray},${baseGray},${baseGray})`;
      ctx.fillRect(0, 0, s, s);
      // noise
      for (let i = 0; i < s * s * 0.25; i++) {
        const x = Math.random() * s | 0;
        const y = Math.random() * s | 0;
        const v = (baseGray + (Math.random() * 36 - 18)) | 0;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
      // horizontal panel lines
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1;
      for (let y = 0; y < s; y += s / 6) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
      }
      // vertical seams
      ctx.strokeStyle = 'rgba(0,0,0,0.1)';
      for (let x = 0; x < s; x += s / 4) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke();
      }
    });
  }

  _texGlass(size) {
    return this._makeCanvasTex(size, (ctx, s) => {
      ctx.fillStyle = '#08141e';
      ctx.fillRect(0, 0, s, s);
      const cols = 4, rows = 5;
      const pw = s / cols, ph = s / rows;
      const pad = 3;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lit = Math.random() > 0.35;
          const x = c * pw + pad, y = r * ph + pad;
          const w = pw - pad * 2, h = ph - pad * 2;
          if (lit) {
            const warm = Math.random() > 0.6;
            if (warm) {
              ctx.fillStyle = `rgba(255,220,140,${0.2 + Math.random() * 0.25})`;
            } else {
              ctx.fillStyle = `rgba(140,200,255,${0.18 + Math.random() * 0.2})`;
            }
            ctx.fillRect(x, y, w, h);
            // reflection glint
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.fillRect(x, y, w * 0.35, h * 0.25);
          } else {
            ctx.fillStyle = 'rgba(10,25,40,0.9)';
            ctx.fillRect(x, y, w, h);
          }
        }
      }
      // Frame lines
      ctx.strokeStyle = 'rgba(80,130,180,0.28)';
      ctx.lineWidth = 2;
      for (let c = 0; c <= cols; c++) {
        ctx.beginPath(); ctx.moveTo(c * pw, 0); ctx.lineTo(c * pw, s); ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath(); ctx.moveTo(0, r * ph); ctx.lineTo(s, r * ph); ctx.stroke();
      }
    });
  }

  _texRoad(size) {
    return this._makeCanvasTex(size, (ctx, s) => {
      ctx.fillStyle = '#161616';
      ctx.fillRect(0, 0, s, s);
      // Noise grain
      for (let i = 0; i < s * s * 0.12; i++) {
        const x = Math.random() * s | 0, y = Math.random() * s | 0;
        const v = Math.random() * 28 | 0;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 1, 1);
      }
      // Centre lane dashes
      ctx.setLineDash([24, 16]);
      ctx.strokeStyle = 'rgba(240,230,140,0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s); ctx.stroke();
      ctx.setLineDash([]);
    }, 6);
  }

  _texSidewalk(size) {
    return this._makeCanvasTex(size, (ctx, s) => {
      const tiles = 4;
      const ts    = s / tiles;
      for (let r = 0; r < tiles; r++) {
        for (let c = 0; c < tiles; c++) {
          const v = 150 + (Math.random() * 22 - 11) | 0;
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(c * ts, r * ts, ts, ts);
        }
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= tiles; i++) {
        ctx.beginPath(); ctx.moveTo(i * ts, 0);  ctx.lineTo(i * ts, s);  ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * ts);   ctx.lineTo(s, i * ts);  ctx.stroke();
      }
    }, 3);
  }

  _texRooftop(size) {
    return this._makeCanvasTex(size, (ctx, s) => {
      ctx.fillStyle = '#555560';
      ctx.fillRect(0, 0, s, s);
      // HVAC rectangles
      for (let i = 0; i < 4; i++) {
        const rx = Math.random() * (s - 25), ry = Math.random() * (s - 18);
        ctx.fillStyle = '#646475';
        ctx.fillRect(rx, ry, 20 + Math.random() * 25, 14 + Math.random() * 18);
      }
    });
  }

  /* ============================================================
     SKYBOX – 明るい昼間の空
     ============================================================ */
  _buildSkybox() {
    // 上部：明るい青空
    const skyGeo = new THREE.SphereGeometry(420, 24, 24);
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x4488cc, side: THREE.BackSide });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // 地平線：白みがかった明るいグラデ帯
    const horizonGeo = new THREE.CylinderGeometry(390, 395, 60, 32, 1, true);
    const horizonMat = new THREE.MeshBasicMaterial({
      color: 0xaad4ff,
      transparent: true,
      opacity: 0.55,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.position.y = -20;
    this.scene.add(horizon);

    // 太陽ハロー（オレンジ帯）
    const sunHaloGeo = new THREE.CylinderGeometry(370, 375, 20, 32, 1, true);
    const sunHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffcc88,
      transparent: true,
      opacity: 0.2,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const sunHalo = new THREE.Mesh(sunHaloGeo, sunHaloMat);
    sunHalo.position.y = -22;
    this.scene.add(sunHalo);
  }

  /* ============================================================
     GROUND
     ============================================================ */
  _buildGround() {
    const roadTex = this.textures.road.clone();
    roadTex.repeat.set(50, 50); roadTex.needsUpdate = true;

    // 昼間のアスファルト（グレー気味）
    const mat  = new THREE.MeshLambertMaterial({ map: roadTex, color: 0x3a3a3a });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat);
    mesh.rotation.x   = -Math.PI / 2;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  /* ============================================================
     ROADS (flat planes, slightly raised)
     ============================================================ */
  _buildRoads() {
    const { BLOCK, STREET, COLS, ROWS, OFFSET } = this;
    const TOTAL = COLS * (BLOCK + STREET) + STREET;

    // Share one material across all road segments
    const roadMat = new THREE.MeshLambertMaterial({
      map: this.textures.road,
      color: 0x1a1a1a,
    });

    // N–S roads
    for (let c = 0; c <= COLS; c++) {
      const cx = -OFFSET + c * (BLOCK + STREET) + STREET / 2;
      const geo = new THREE.PlaneGeometry(STREET, TOTAL + STREET);
      const m   = new THREE.Mesh(geo, roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx, 0.015, 0);
      m.receiveShadow = true;
      this.scene.add(m);
    }
    // E–W roads
    for (let r = 0; r <= ROWS; r++) {
      const rz = -OFFSET + r * (BLOCK + STREET) + STREET / 2;
      const geo = new THREE.PlaneGeometry(TOTAL + STREET, STREET);
      const m   = new THREE.Mesh(geo, roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0.015, rz);
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  /* ============================================================
     SIDEWALKS
     ============================================================ */
  _buildSidewalks() {
    const { BLOCK, STREET, COLS, ROWS, OFFSET } = this;
    const H       = 0.14;
    const W       = 1.8;
    const sideMat = new THREE.MeshLambertMaterial({ map: this.textures.sidewalk, color: 0xbbbbbb });

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const bx = -OFFSET + STREET + c * (BLOCK + STREET) + BLOCK / 2;
        const bz = -OFFSET + STREET + r * (BLOCK + STREET) + BLOCK / 2;

        const sides = [
          [bx, H / 2, bz - BLOCK / 2 - W / 2, BLOCK, H, W],
          [bx, H / 2, bz + BLOCK / 2 + W / 2, BLOCK, H, W],
          [bx - BLOCK / 2 - W / 2, H / 2, bz, W, H, BLOCK + W * 2],
          [bx + BLOCK / 2 + W / 2, H / 2, bz, W, H, BLOCK + W * 2],
        ];
        // Share material across all sidewalk segments
        sides.forEach(([px, py, pz, sx, sy, sz]) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), sideMat);
          m.position.set(px, py, pz);
          m.receiveShadow = true;
          this.scene.add(m);
        });
      }
    }
  }

  /* ============================================================
     BUILDINGS – カラーバリエーション付き
     ============================================================ */
  _buildBuildings(shadows) {
    const { BLOCK, STREET, COLS, ROWS, OFFSET } = this;

    // 建物ごとにカラーを変える（昼間で見やすい明るめ色）
    const BASE_COLORS  = [0xb8c0cc, 0xa0b0c0, 0xc8b8a8, 0xb0b898, 0xa8b8c8, 0xc0b090];
    const GLASS_COLORS = [0x88bbee, 0x6699dd, 0x99bbcc, 0x77aadd, 0xaa99cc, 0x88ccee];
    const roofMat      = new THREE.MeshLambertMaterial({ map: this.textures.rooftop, color: 0x708090 });
    const darkMat      = new THREE.MeshLambertMaterial({ map: this.textures.concreteDark, color: 0x556070 });

    const SKIP = new Set(['2,2', '3,3']); // open plazas

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (SKIP.has(`${c},${r}`)) continue;

        const bx = -OFFSET + STREET + c * (BLOCK + STREET) + BLOCK / 2;
        const bz = -OFFSET + STREET + r * (BLOCK + STREET) + BLOCK / 2;

        const spread  = 0.62 + Math.random() * 0.28;
        const bW      = BLOCK * spread;
        const bD      = BLOCK * spread * (0.85 + Math.random() * 0.3);
        const floors  = 3 + Math.floor(Math.random() * 12);
        const fH      = 3.4;
        const totalH  = floors * fH;

        // 建物ごとの色
        const ci        = (c + r * 3) % BASE_COLORS.length;
        const baseColor = BASE_COLORS[ci];
        const glassColor= GLASS_COLORS[ci];

        // Ground floor – concrete（各建物で微妙に色違い）
        const concMat = new THREE.MeshLambertMaterial({ map: this.textures.concrete, color: baseColor });
        this._addBox(bx, fH / 2, bz, bW, fH, bD, concMat, shadows);

        // Upper façade – glass
        if (floors > 1) {
          const upH    = (floors - 1) * fH;
          const facTex = this.textures.glass.clone();
          facTex.repeat.set(Math.max(1, Math.ceil(bW / 10)), Math.max(1, Math.ceil(upH / 4)));
          facTex.needsUpdate = true;
          const facMat = new THREE.MeshLambertMaterial({ map: facTex, color: glassColor });
          this._addBox(bx, fH + upH / 2, bz, bW, upH, bD, facMat, shadows);
        }

        // Roof slab
        this._addBox(bx, totalH + 0.25, bz, bW, 0.5, bD, roofMat, false);

        // Rooftop structures
        if (Math.random() > 0.45) {
          const rw = bW * (0.15 + Math.random() * 0.2);
          const rd = bD * (0.15 + Math.random() * 0.2);
          const rh = 2 + Math.random() * 4;
          const rx = bx + (Math.random() - 0.5) * bW * 0.4;
          const rz = bz + (Math.random() - 0.5) * bD * 0.4;
          this._addBox(rx, totalH + 0.5 + rh / 2, rz, rw, rh, rd, darkMat, false);
        }

        // ネオンアクセントストリップ（確率高め）
        if (Math.random() > 0.35) {
          const neonColors = [0x00d4ff, 0xa855f7, 0xff3366, 0x00ff88, 0xff8800, 0xffee00];
          const nc   = neonColors[Math.floor(Math.random() * neonColors.length)];
          const nMat = new THREE.MeshBasicMaterial({ color: nc });
          const stripY = fH + (Math.random() * (totalH - fH - 2));
          // 全4面に貼る
          this._addBox(bx, stripY, bz - bD / 2 - 0.01, bW, 0.2, 0.04, nMat, false);
          this._addBox(bx, stripY, bz + bD / 2 + 0.01, bW, 0.2, 0.04, nMat, false);
        }

        // AABB for collision
        this.aabbs.push({ minX: bx - bW / 2, maxX: bx + bW / 2, minZ: bz - bD / 2, maxZ: bz + bD / 2 });
      }
    }
  }

  _addBox(x, y, z, w, h, d, mat, shadows) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow    = shadows;
    m.receiveShadow = shadows;
    this.scene.add(m);
    return m;
  }

  /* ============================================================
     STREET LAMPS
     ============================================================ */
  _buildStreetLamps(shadows) {
    const { BLOCK, STREET, COLS, ROWS, OFFSET } = this;
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x3a3a4a });
    const headMat = new THREE.MeshLambertMaterial({ color: 0x222230 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xaaddff, transparent: true, opacity: 0.85 });

    let lightIndex = 0;
    for (let c = 0; c <= COLS; c++) {
      for (let r = 0; r <= ROWS; r++) {
        const lx = -OFFSET + c * (BLOCK + STREET);
        const lz = -OFFSET + r * (BLOCK + STREET);

        // Pole
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.5, 6), poleMat.clone());
        pole.position.set(lx + 1.5, 3.25, lz + 1.5);
        pole.castShadow = shadows;
        this.scene.add(pole);

        // Arm
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 4), poleMat.clone());
        arm.rotation.z = Math.PI / 2;
        arm.position.set(lx + 2.5, 6.6, lz + 1.5);
        this.scene.add(arm);

        // Head box
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.28), headMat.clone());
        head.position.set(lx + 3.5, 6.6, lz + 1.5);
        this.scene.add(head);

        // Glow panel underneath
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.28), glowMat.clone());
        glow.position.set(lx + 3.5, 6.44, lz + 1.5);
        glow.rotation.x = Math.PI / 2;
        this.scene.add(glow);

        // Point light (every other lamp for perf) - 明るさアップ
        if (lightIndex % 2 === 0) {
          const pt = new THREE.PointLight(0xfff5cc, 1.8, 35, 2);
          pt.position.set(lx + 3.5, 6.2, lz + 1.5);
          pt.castShadow = false;
          this.scene.add(pt);
          this.streetLights.push(pt);
        }
        lightIndex++;
      }
    }
  }

  /* ============================================================
     PROPS  (trash cans / signs)
     ============================================================ */
  _buildProps(shadows) {
    const { BLOCK, STREET, COLS, ROWS, OFFSET } = this;
    const trashMat = new THREE.MeshLambertMaterial({ color: 0x2a3a2a });
    const signMat  = new THREE.MeshLambertMaterial({ color: 0x1a2a3a });
    const poleMat  = new THREE.MeshLambertMaterial({ color: 0x445566 });

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const bx = -OFFSET + STREET + c * (BLOCK + STREET);
        const bz = -OFFSET + STREET + r * (BLOCK + STREET);

        // 1-3 props along sidewalk of each block
        const count = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < count; i++) {
          const side = Math.floor(Math.random() * 4);
          let px, pz;
          switch (side) {
            case 0: px = bx + Math.random() * BLOCK; pz = bz - 2;          break;
            case 1: px = bx + Math.random() * BLOCK; pz = bz + BLOCK + 2;  break;
            case 2: px = bx - 2;         pz = bz + Math.random() * BLOCK;  break;
            default: px = bx + BLOCK + 2; pz = bz + Math.random() * BLOCK; break;
          }

          if (Math.random() > 0.5) {
            // Trash can
            const tc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.75, 8), trashMat.clone());
            tc.position.set(px, 0.375, pz);
            tc.castShadow = shadows;
            this.scene.add(tc);
          } else {
            // Sign post
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6), poleMat.clone());
            pole.position.set(px, 1.3, pz);
            pole.castShadow = shadows;
            this.scene.add(pole);

            const sign = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.38, 0.04), signMat.clone());
            sign.position.set(px, 2.2, pz);
            this.scene.add(sign);

            // Neon frame on sign
            const nColors = [0x00d4ff, 0xa855f7, 0xff3344];
            const nMat = new THREE.MeshBasicMaterial({ color: nColors[i % nColors.length] });
            const neon = new THREE.Mesh(new THREE.BoxGeometry(0.77, 0.4, 0.02), nMat);
            neon.position.set(px, 2.2, pz - 0.03);
            this.scene.add(neon);
          }
        }
      }
    }
  }
}
