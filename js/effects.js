/**
 * EffectsSystem – Three.js ビジュアルエフェクト
 * レーザービーム / ヒットスパーク / 爆発 / マズルフラッシュ
 */
class EffectsSystem {
  constructor(scene) {
    this.scene    = scene;
    this._lasers  = [];   // { meshes[], life, maxLife }
    this._sparks  = [];   // { pts, vels[], life, maxLife, gravity, light? }
    this._impacts = [];   // { mesh, life, maxLife }
  }

  /* ============================================================
     LASER BEAM
     ============================================================ */
  createLaser(start, end, color = 0x00d4ff) {
    const dir = end.clone().sub(start);
    const len = dir.length();
    if (len < 0.01) return;
    const mid = start.clone().lerp(end, 0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );

    // Core beam
    const core = this._makeLaserMesh(0.018, len, color, 0.95, quat, mid);
    // Glow halo
    const glow = this._makeLaserMesh(0.055, len, color, 0.22, quat, mid);

    const entry = { meshes: [core, glow], life: 0.09, maxLife: 0.09 };
    this._lasers.push(entry);
    return entry;
  }

  _makeLaserMesh(radius, length, color, opacity, quat, position) {
    const geo  = new THREE.CylinderGeometry(radius, radius, length, 5, 1, true);
    const mat  = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(position);
    mesh.quaternion.copy(quat);
    this.scene.add(mesh);
    return mesh;
  }

  /* ============================================================
     BULLET TRACER – 銃口から短距離だけ可視化
     ============================================================ */
  createTracer(start, end, color = 0x00d4ff) {
    const dir = end.clone().sub(start);
    const len = dir.length();
    if (len < 0.01) return;
    const mid  = start.clone().lerp(end, 0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), dir.normalize()
    );
    const geo  = new THREE.CylinderGeometry(0.012, 0.003, len, 4, 1, true);
    const mat  = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(mid);
    mesh.quaternion.copy(quat);
    mesh.userData.noRaycast = true;
    this.scene.add(mesh);
    this._lasers.push({ meshes: [mesh], geos: [geo], mats: [mat], life: 0.07, maxLife: 0.07 });
  }

  /* ============================================================
     IMPACT MARK – 着弾点の光るデカール
     ============================================================ */
  createImpactMark(position, normal, color = 0x00d4ff) {
    // 外側の光るリング
    const ringGeo = new THREE.RingGeometry(0.06, 0.18, 12);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);

    // 中央の光る円
    const coreGeo = new THREE.CircleGeometry(0.055, 10);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.z = 0.001;

    const group = new THREE.Group();
    group.add(ring);
    group.add(core);
    group.userData.noRaycast = true;

    // 法線方向に向ける（壁に貼り付く）
    const safNormal = normal.clone().normalize();
    if (safNormal.lengthSq() > 0.01) {
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), safNormal);
    }
    // サーフェスから少し浮かせる
    group.position.copy(position).addScaledVector(safNormal, 0.03);
    this.scene.add(group);

    // 即時フラッシュ → フェードアウト
    this._impacts.push({
      mesh: group, life: 3.5, maxLife: 3.5,
      ringMat, coreMat, ringGeo, coreGeo,
    });

    // 一瞬の発光
    const pt = new THREE.PointLight(color, 2.5, 4);
    pt.position.copy(position);
    this.scene.add(pt);
    setTimeout(() => this.scene.remove(pt), 80);
  }

  /* ============================================================
     MUZZLE FLASH
     ============================================================ */
  createMuzzleFlash(position, color = 0x00d4ff) {
    const geo  = new THREE.SphereGeometry(0.08, 6, 6);
    const mat  = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(position);
    this.scene.add(mesh);

    // Point light flash
    const lt = new THREE.PointLight(color, 2.5, 8);
    lt.position.copy(position);
    this.scene.add(lt);

    this._lasers.push({ meshes: [mesh, lt], life: 0.055, maxLife: 0.055 });
  }

  /* ============================================================
     HIT SPARK – small metallic sparks
     ============================================================ */
  createHitSpark(position, color = 0x00d4ff, count = 14) {
    this._spawnParticles(position, color, count, {
      speed: [3, 9],
      size: 0.07,
      life: 0.55,
      gravity: -11,
    });
  }

  /* ============================================================
     EXPLOSION – enemy death
     ============================================================ */
  createExplosion(position) {
    // Orange / fire core particles
    this._spawnParticles(position, 0xff5500, 60, {
      speed: [3, 12],
      size: 0.22,
      life: 1.1,
      gravity: -7,
      lightColor: 0xff4400,
      lightIntensity: 4,
      lightRange: 16,
      lightDuration: 0.35,
    });

    // Debris (dark brown, smaller)
    this._spawnParticles(
      new THREE.Vector3(position.x, position.y + 0.3, position.z),
      0x885522, 35,
      { speed: [4, 14], size: 0.1, life: 1.6, gravity: -13 }
    );

    // Neon blue plasma sparks
    this._spawnParticles(position, 0x00d4ff, 20, {
      speed: [5, 10],
      size: 0.08,
      life: 0.6,
      gravity: -5,
    });
  }

  /* ============================================================
     BULLET IMPACT – wall hit
     ============================================================ */
  createWallSpark(position, normal) {
    const pos = position.clone().add(normal.clone().multiplyScalar(0.05));
    this._spawnParticles(pos, 0x8899aa, 8, {
      speed: [1, 5],
      size: 0.05,
      life: 0.3,
      gravity: -8,
    });
  }

  /* ============================================================
     Private: generic particle emitter
     ============================================================ */
  _spawnParticles(position, color, count, opts) {
    const { speed, size, life, gravity,
            lightColor, lightIntensity, lightRange, lightDuration } = opts;

    const geo       = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const velocities = [];

    for (let i = 0; i < count; i++) {
      positions[i * 3]     = position.x;
      positions[i * 3 + 1] = position.y + 0.1;
      positions[i * 3 + 2] = position.z;

      const s     = speed[0] + Math.random() * (speed[1] - speed[0]);
      const theta = Math.random() * Math.PI * 2;
      const phi   = Math.random() * Math.PI;
      velocities.push(new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * s,
        Math.cos(phi) * s * 0.6 + 1.5,
        Math.sin(phi) * Math.sin(theta) * s
      ));
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const pts = new THREE.Points(geo, mat);
    pts.userData.noRaycast = true;
    this.scene.add(pts);

    let lt = null;
    let ltInitIntensity = 0;
    if (lightColor) {
      lt = new THREE.PointLight(lightColor, lightIntensity, lightRange);
      lt.position.copy(position);
      ltInitIntensity = lightIntensity;
      this.scene.add(lt);
    }

    this._sparks.push({
      pts, geo, mat, velocities, life, maxLife: life, gravity,
      lt, ltInitIntensity, lightDuration: lightDuration || 0,
    });
  }

  /* ============================================================
     UPDATE – called every frame
     ============================================================ */
  update(dt) {
    // Lasers / tracers (short-lived, hard cut)
    for (let i = this._lasers.length - 1; i >= 0; i--) {
      const entry = this._lasers[i];
      entry.life -= dt;
      if (entry.life <= 0) {
        entry.meshes.forEach(m => this.scene.remove(m));
        if (entry.geos) entry.geos.forEach(g => g.dispose && g.dispose());
        if (entry.mats) entry.mats.forEach(m => m.dispose && m.dispose());
        this._lasers.splice(i, 1);
      }
    }

    // Impact marks (slow fade)
    for (let i = this._impacts.length - 1; i >= 0; i--) {
      const imp = this._impacts[i];
      imp.life -= dt;
      const alpha = imp.life < 0.5 ? imp.life / 0.5 : 1;
      imp.ringMat.opacity = 0.9 * alpha;
      imp.coreMat.opacity = 0.8 * alpha;
      // リングが広がるアニメ（最初の0.15秒）
      if (imp.life > imp.maxLife - 0.15) {
        const expand = (imp.maxLife - imp.life) / 0.15;
        imp.mesh.scale.setScalar(0.5 + expand * 0.5);
      }
      if (imp.life <= 0) {
        this.scene.remove(imp.mesh);
        if (imp.ringGeo) imp.ringGeo.dispose();
        if (imp.coreGeo) imp.coreGeo.dispose();
        if (imp.ringMat) imp.ringMat.dispose();
        if (imp.coreMat) imp.coreMat.dispose();
        this._impacts.splice(i, 1);
      }
    }

    // Sparks / particles
    for (let i = this._sparks.length - 1; i >= 0; i--) {
      const sp  = this._sparks[i];
      sp.life  -= dt;
      const t   = Math.max(0, sp.life / sp.maxLife);

      const pos = sp.pts.geometry.attributes.position.array;
      for (let j = 0; j < sp.velocities.length; j++) {
        sp.velocities[j].y += sp.gravity * dt;

        pos[j * 3]     += sp.velocities[j].x * dt;
        pos[j * 3 + 1] += sp.velocities[j].y * dt;
        pos[j * 3 + 2] += sp.velocities[j].z * dt;

        // simple ground bounce
        if (pos[j * 3 + 1] < 0.01) {
          pos[j * 3 + 1] = 0.01;
          sp.velocities[j].y *= -0.28;
          sp.velocities[j].x *= 0.75;
          sp.velocities[j].z *= 0.75;
        }
      }
      sp.pts.geometry.attributes.position.needsUpdate = true;
      sp.pts.material.opacity = t * t; // quadratic fade

      // Flash light decay (linear fade over lightDuration seconds)
      if (sp.lt && sp.lightDuration > 0) {
        const elapsed = sp.maxLife - sp.life;
        const ltRatio  = Math.max(0, 1 - elapsed / sp.lightDuration);
        sp.lt.intensity = sp.ltInitIntensity * ltRatio;
        if (ltRatio <= 0) {
          this.scene.remove(sp.lt);
          sp.lt = null;
        }
      }

      if (sp.life <= 0) {
        this.scene.remove(sp.pts);
        if (sp.geo) sp.geo.dispose();
        if (sp.mat) sp.mat.dispose();
        if (sp.lt) this.scene.remove(sp.lt);
        this._sparks.splice(i, 1);
      }
    }
  }

  /** EnemyManager と同形のフラッシュ要素を発射（プレイヤーへの被弾演出用） */
  createEnemyShot(start, end, color = 0xff4400) {
    // 細めのビーム
    const dir = end.clone().sub(start);
    const len = dir.length();
    if (len < 0.01) return;
    const mid  = start.clone().lerp(end, 0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), dir.normalize()
    );
    const geo  = new THREE.CylinderGeometry(0.04, 0.018, len, 5, 1, true);
    const mat  = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(mid);
    mesh.quaternion.copy(quat);
    mesh.userData.noRaycast = true;
    this.scene.add(mesh);
    this._lasers.push({ meshes: [mesh], geos: [geo], mats: [mat], life: 0.12, maxLife: 0.12 });

    // マズルフラッシュ（短命）
    const flashMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const flashGeo = new THREE.SphereGeometry(0.18, 6, 6);
    const flash    = new THREE.Mesh(flashGeo, flashMat);
    flash.position.copy(start);
    flash.userData.noRaycast = true;
    this.scene.add(flash);
    this._lasers.push({ meshes: [flash], geos: [flashGeo], mats: [flashMat], life: 0.09, maxLife: 0.09 });
  }
}
