/**
 * Enemy – 個体の敵
 * EnemyManager – 全敵の管理・スポーン・更新
 */

/* ------------------------------------------------------------------
   Enemy
   ------------------------------------------------------------------ */
class Enemy {
  constructor(scene, position, id) {
    this.scene    = scene;
    this.id       = id;
    this.hp       = 100;
    this.maxHp    = 100;
    this.state    = 'patrol';   // patrol | chase | attack | dead
    this.speed    = { patrol: 2.2, chase: 4.8 };
    this.detectRange   = 36;
    this.shootRange    = 38;
    this.meleeRange    = 2.8;
    this.shootCd       = 1.4 + Math.random() * 0.8;
    this.meleeCd       = 0.9;
    this.attackTimer   = 1 + Math.random() * 1.2; // initial delay
    this.shootDamage   = 10;
    this.meleeDamage   = 22;
    this.isDead        = false;
    this.deathTimer    = 1.0;
    this._patrolPts    = [];
    this._patrolIdx    = 0;
    this._patrolWait   = 0;
    this._awareTimer   = 0;

    this._buildMesh(position);
    this._genPatrol(position);
  }

  /* ---- mesh construction ---- */
  _buildMesh(position) {
    this.root = new THREE.Group();

    // Body (armored suit) – 赤いアーマー
    const bodyGeo = new THREE.BoxGeometry(0.75, 1.5, 0.48);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x8b1a1a });
    const body    = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.75;
    body.castShadow = true;
    body.userData.hitZone = 'body';
    this.root.add(body);
    this.body = body;

    // Head – 濃い赤
    const headGeo = new THREE.BoxGeometry(0.46, 0.44, 0.44);
    const headMat = new THREE.MeshLambertMaterial({ color: 0x6b1010 });
    const head    = new THREE.Mesh(headGeo, headMat);
    head.position.y = 1.72;
    head.castShadow = true;
    head.userData.hitZone = 'head';
    this.root.add(head);
    this.head = head;

    // Visor glow (eye) – 明るいオレンジ
    const visorGeo = new THREE.PlaneGeometry(0.32, 0.08);
    const visorMat = new THREE.MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.95 });
    const visor    = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 1.72, 0.23);
    this.root.add(visor);
    this.visorMat = visorMat;

    // Neon shoulder accent – 明るい赤オレンジ
    const accentMat = new THREE.MeshBasicMaterial({ color: 0xff3300, transparent: true, opacity: 0.9 });
    [-0.38, 0.38].forEach(ox => {
      const ag = new THREE.BoxGeometry(0.06, 0.28, 0.28);
      const am = new THREE.Mesh(ag, accentMat.clone());
      am.position.set(ox, 1.05, 0);
      this.root.add(am);
    });

    // Neon outline shell (back-face trick) – 明るい赤アウトライン
    const outlineGeo = new THREE.BoxGeometry(0.82, 1.58, 0.55);
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0xff2200,
      transparent: true,
      opacity: 0.35,
      side: THREE.BackSide,
    });
    const outline = new THREE.Mesh(outlineGeo, outlineMat);
    outline.position.y = 0.75;
    this.root.add(outline);
    this.outlineMat = outlineMat;

    // HP billboard – 背景を赤に、バーを鮮やかな赤に
    this.hpRoot = new THREE.Group();
    this.hpRoot.position.y = 2.4;
    const bgG = new THREE.PlaneGeometry(1.1, 0.14);
    const bgM = new THREE.MeshBasicMaterial({ color: 0x550000, transparent: true, opacity: 0.85 });
    this.hpRoot.add(new THREE.Mesh(bgG, bgM));

    // HPバーの外枠
    const borderG = new THREE.PlaneGeometry(1.16, 0.20);
    const borderM = new THREE.MeshBasicMaterial({ color: 0xff2200, transparent: true, opacity: 0.6 });
    const border  = new THREE.Mesh(borderG, borderM);
    border.position.z = -0.001;
    this.hpRoot.add(border);

    this.hpBarGeo = new THREE.PlaneGeometry(1.1, 0.14);
    this.hpBarMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });
    this.hpBarMesh = new THREE.Mesh(this.hpBarGeo, this.hpBarMat);
    this.hpBarMesh.position.z = 0.005;
    this.hpRoot.add(this.hpBarMesh);
    this.root.add(this.hpRoot);

    this.root.position.copy(position);
    this.scene.add(this.root);
  }

  /* ---- patrol waypoints ---- */
  _genPatrol(origin) {
    for (let i = 0; i < 5; i++) {
      this._patrolPts.push(new THREE.Vector3(
        origin.x + (Math.random() - 0.5) * 24,
        0,
        origin.z + (Math.random() - 0.5) * 24
      ));
    }
  }

  /* ---- take damage, return true if killed ---- */
  takeDamage(amount) {
    if (this.isDead) return false;
    this.hp = Math.max(0, this.hp - amount);
    const ratio = this.hp / this.maxHp;
    this.hpBarMesh.scale.x = ratio;
    this.hpBarMesh.position.x = -(1 - ratio) / 2;

    // Flash white
    this.visorMat.color.setHex(0xffffff);
    setTimeout(() => { if (this.visorMat) this.visorMat.color.setHex(0xff6600); }, 90);

    if (this.hp <= 0) { this._die(); return true; }
    return false;
  }

  _die() {
    this.isDead    = true;
    this.state     = 'dead';
    this.deathTimer = 1.0;
    // Collapse
    this.root.rotation.x = Math.PI / 2;
    this.root.position.y  = -0.35;
  }

  /**
   * プレイヤーへの視線が通っているか（壁があると false）
   */
  hasLineOfSight(playerPos, mapSystem) {
    // 単純な線分サンプリング（建物AABBに当たらないか）
    const from = this.root.position;
    const to   = playerPos;
    const dx = to.x - from.x, dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return true;
    const steps = Math.min(16, Math.ceil(dist / 1.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = from.x + dx * t;
      const z = from.z + dz * t;
      if (mapSystem.checkCollision({ x, z }, 0.2)) return false;
    }
    return true;
  }

  /* ---- main update ---- */
  /**
   * @param {(dmg:number, srcPos:THREE.Vector3)=>void} onDamagePlayer
   * @param {(start:THREE.Vector3, end:THREE.Vector3)=>void} onEnemyShoot  視覚演出用コールバック
   */
  update(dt, playerPos, mapSystem, onDamagePlayer, onEnemyShoot) {
    if (this.isDead) {
      this.deathTimer -= dt;
      const alpha = Math.max(0, this.deathTimer);
      this.root.traverse(c => {
        if (c.material) { c.material.transparent = true; c.material.opacity = Math.min(c.material.opacity, alpha); }
      });
      return;
    }

    const dist = this.root.position.distanceTo(playerPos);
    const canSee = this.hasLineOfSight(playerPos, mapSystem);

    // State machine（LOS考慮）
    if (canSee && dist < this.meleeRange) {
      this.state = 'attack';
    } else if (canSee && dist < this.shootRange) {
      this.state = 'shoot';
      this._awareTimer = 3; // 視認後しばらく追尾
    } else if ((canSee && dist < this.detectRange) || this._awareTimer > 0) {
      this.state = 'chase';
      this._awareTimer = Math.max(0, this._awareTimer - dt);
    } else {
      this.state = 'patrol';
    }

    // HP bar always faces camera
    const hpWorldY = this.root.position.y + 2.4;
    this.hpRoot.lookAt(playerPos.x, hpWorldY, playerPos.z);

    // Eye pulse
    this.visorMat.opacity = 0.75 + Math.sin(Date.now() * 0.006) * 0.25;

    // Movement / attack
    this.attackTimer -= dt;
    if (this.state === 'attack') {
      this.root.lookAt(playerPos.x, this.root.position.y, playerPos.z);
      if (this.attackTimer <= 0) {
        this.attackTimer = this.meleeCd;
        onDamagePlayer(this.meleeDamage, this.root.position);
      }
    } else if (this.state === 'shoot') {
      this.root.lookAt(playerPos.x, this.root.position.y, playerPos.z);
      // 少し後退・ストレイフする気配はなし。射撃のみ。
      if (this.attackTimer <= 0) {
        this.attackTimer = this.shootCd + (Math.random() - 0.5) * 0.4;
        this._shootAtPlayer(playerPos, onDamagePlayer, onEnemyShoot);
      }
    } else if (this.state === 'chase') {
      this._moveToward(playerPos, this.speed.chase, dt, mapSystem);
    } else {
      this._patrol(dt, mapSystem);
    }

    this.root.position.y = 0;
  }

  /** 敵の射撃（視覚演出＋確率ダメージ） */
  _shootAtPlayer(playerPos, onDamage, onShoot) {
    // 銃口位置（腹の高さ）
    const origin = this.root.position.clone().setY(1.1);
    // 少しぶれを加える
    const aim = playerPos.clone().setY(1.5);
    const spread = 0.35;
    aim.x += (Math.random() - 0.5) * spread;
    aim.y += (Math.random() - 0.5) * spread * 0.4;
    aim.z += (Math.random() - 0.5) * spread;

    if (onShoot) onShoot(origin, aim);

    // ダメージ計算：距離と精度で確率ヒット
    const dist = origin.distanceTo(playerPos);
    const hitChance = Math.max(0.15, 0.85 - dist * 0.012);
    if (Math.random() < hitChance) {
      onDamage(this.shootDamage, this.root.position);
    }
  }

  _moveToward(target, speed, dt, mapSystem) {
    const dir = target.clone().sub(this.root.position);
    dir.y = 0;
    if (dir.length() < 0.1) return;
    dir.normalize();

    const next = this.root.position.clone().addScaledVector(dir, speed * dt);
    if (!mapSystem.checkCollision(next)) this.root.position.copy(next);
    this.root.lookAt(target.x, this.root.position.y, target.z);
  }

  _patrol(dt, mapSystem) {
    if (this._patrolPts.length === 0) return;
    const target = this._patrolPts[this._patrolIdx];
    const dist   = this.root.position.distanceTo(target);

    if (dist < 1.2 || this._patrolWait > 0) {
      this._patrolWait -= dt;
      if (this._patrolWait <= 0) {
        this._patrolIdx   = (this._patrolIdx + 1) % this._patrolPts.length;
        this._patrolWait  = 0.8 + Math.random() * 2.2;
      }
    } else {
      this._moveToward(target, this.speed.patrol, dt, mapSystem);
    }
  }

  getPosition() { return this.root.position; }
  getBBox()     {
    if (!this._tmpBBox) this._tmpBBox = new THREE.Box3();
    return this._tmpBBox.setFromObject(this.root);
  }
  /** 頭部のワールド座標（ヘッドショット判定用） */
  getHeadPosition(out) {
    out = out || new THREE.Vector3();
    return out.setFromMatrixPosition(this.head.matrixWorld);
  }
  remove() {
    this.scene.remove(this.root);
    // マテリアル/ジオメトリ開放
    this.root.traverse(c => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) {
        (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => m.dispose());
      }
    });
  }
}

/* ------------------------------------------------------------------
   EnemyManager
   ------------------------------------------------------------------ */
class EnemyManager {
  constructor(scene) {
    this.scene    = scene;
    this.enemies  = [];
    this._nextId  = 0;
    this._respawn = []; // { pos, timer }
  }

  spawn(position) {
    const e = new Enemy(this.scene, position, this._nextId++);
    this.enemies.push(e);
    return e;
  }

  spawnAll(positions) {
    positions.forEach(p => this.spawn(p));
  }

  /**
   * @param {Function} onDamage  (dmg) => void
   * @param {Function} onKill    (enemy) => void
   */
  update(dt, playerPos, mapSystem, onDamage, onKill, onEnemyShoot) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt, playerPos, mapSystem, onDamage, onEnemyShoot);

      // Remove fully dead (faded)
      if (e.isDead && e.deathTimer <= 0) {
        onKill && onKill(e);
        e.remove();
        this._respawn.push({ pos: e.getPosition().clone(), timer: 6 });
        this.enemies.splice(i, 1);
      }
    }

    // Respawn queue
    for (let i = this._respawn.length - 1; i >= 0; i--) {
      this._respawn[i].timer -= dt;
      if (this._respawn[i].timer <= 0) {
        this.spawn(this._respawn[i].pos);
        this._respawn.splice(i, 1);
      }
    }
  }

  /**
   * Raycaster との交差判定。
   * 最も近い敵 + ヘッドショット判定 + 最大距離内を返す。
   * @param {THREE.Raycaster} raycaster
   * @param {number} maxDist  レイの到達可能距離 (壁越しカット用)
   * @returns { enemy, distance, headshot, point } | null
   */
  checkBulletHit(raycaster, maxDist = Infinity) {
    const tmp    = this._tmpV1 || (this._tmpV1 = new THREE.Vector3());
    const tmpBox = this._tmpBox || (this._tmpBox = new THREE.Box3());
    const headSize = new THREE.Vector3(0.46, 0.44, 0.44);
    let best = null;

    for (const e of this.enemies) {
      if (e.isDead) continue;
      const bbox = e.getBBox();
      const hit = raycaster.ray.intersectBox(bbox, tmp);
      if (!hit) continue;
      const d = raycaster.ray.origin.distanceTo(tmp);
      if (d > maxDist) continue;
      if (best && d >= best.distance) continue;

      // Head AABB（ワールド座標系）
      const headPos = e.getHeadPosition();
      const headBox = tmpBox.setFromCenterAndSize(headPos, headSize);
      const headHit = raycaster.ray.intersectsBox(headBox);

      best = {
        enemy: e,
        distance: d,
        headshot: !!headHit,
        point: tmp.clone(),
      };
    }
    return best;
  }
}
