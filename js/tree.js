/**
 * V8.1 Aurora Christmas Tree
 * Pure particle tree. No physical trunk, branches or foliage.
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';

let star = null;
let glowTexture = null;


let ribbonGroup = null;
let ribbonCore = null;
let ribbonBand = null;
let ribbonBandGeometry = null;
let ribbonGlow = null;
let ribbonFluff = null;
let ribbonGeometry = null;
let ribbonFluffGeometry = null;
let ribbonSpiralPoints = [];
let ribbonHeartPoints = [];
let ribbonMorph = 0;
const RIBBON_SEGMENTS = 220;
const RIBBON_FLUFF_POINTS = 1100;
let ribbonFluffSeeds = [];

function makeRibbonColors(count) {
    const colors = new Float32Array(count * 3);
    const stops = [
        new THREE.Color('#ffd86a'),
        new THREE.Color('#ff9fe8'),
        new THREE.Color('#d08bff'),
        new THREE.Color('#a9ddff')
    ];

    for (let i = 0; i < count; i++) {
        const t = i / Math.max(1, count - 1);
        const scaled = t * (stops.length - 1);
        const idx = Math.floor(scaled);
        const frac = scaled - idx;
        const c = stops[Math.min(idx, stops.length - 2)]
            .clone()
            .lerp(stops[Math.min(idx + 1, stops.length - 1)], frac);

        colors[i * 3 + 0] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }

    return colors;
}

function makeSpiralRibbonPoints() {
    const pts = [];
    const h = CONFIG.particles.treeHeight;
    const r = CONFIG.particles.treeRadius;

    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const t = i / (RIBBON_SEGMENTS - 1);
        const y = -h / 2 + 0.9 + t * (h - 1.8);

        const taper = 1.0 - t * 0.84;
        const angle = t * Math.PI * 10.5;
        const radius = Math.max(0.35, r * taper + 0.25);

        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;

        pts.push(new THREE.Vector3(x, y, z));
    }

    return pts;
}

function makeHeartRibbonPoints() {
    const pts = [];
    const scale = CONFIG.particles.treeRadius * 0.48;
    const yOffset = 1.6;

    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const t = (i / (RIBBON_SEGMENTS - 1)) * Math.PI * 2;

        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy =
            13 * Math.cos(t) -
            5 * Math.cos(2 * t) -
            2 * Math.cos(3 * t) -
            Math.cos(4 * t);

        const x = hx * scale * 0.085;
        const y = hy * scale * 0.085 + yOffset;
        const z = 0.0;

        pts.push(new THREE.Vector3(x, y, z));
    }

    return pts;
}

function initRibbon() {
    if (ribbonGroup) return;

    ribbonSpiralPoints = makeSpiralRibbonPoints();
    ribbonHeartPoints = makeHeartRibbonPoints();

    ribbonGeometry = new THREE.BufferGeometry().setFromPoints(
        ribbonSpiralPoints.map(p => p.clone())
    );
    ribbonGeometry.setAttribute(
        'color',
        new THREE.BufferAttribute(makeRibbonColors(RIBBON_SEGMENTS), 3)
    );

    const coreMaterial = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.86,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
    });

    const glowMaterial = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
    });

    ribbonCore = new THREE.Line(ribbonGeometry, coreMaterial);

    // 双侧顶点组成真正有宽度的半透明丝带
    const bandPositions = new Float32Array(RIBBON_SEGMENTS * 2 * 3);
    const bandColors = new Float32Array(RIBBON_SEGMENTS * 2 * 3);
    const bandIndices = [];

    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const j = i * 6;
        bandColors[j] = bandColors[j + 3] = 1;
        bandColors[j + 1] = bandColors[j + 4] = 0.65;
        bandColors[j + 2] = bandColors[j + 5] = 1;

        if (i < RIBBON_SEGMENTS - 1) {
            const a = i * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            bandIndices.push(a, b, c, b, d, c);
        }
    }

    ribbonBandGeometry = new THREE.BufferGeometry();
    ribbonBandGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(bandPositions, 3)
    );
    ribbonBandGeometry.setAttribute(
        'color',
        new THREE.BufferAttribute(bandColors, 3)
    );
    ribbonBandGeometry.setIndex(bandIndices);

    ribbonBand = new THREE.Mesh(
        ribbonBandGeometry,
        new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.30,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false
        })
    );
    ribbonBand.frustumCulled = false;


    ribbonGlow = new THREE.Line(ribbonGeometry, glowMaterial);

    ribbonCore.frustumCulled = false;
    ribbonGlow.frustumCulled = false;

    // 外层稍微放大，模拟更厚的发光边缘
    ribbonGlow.scale.set(1.055, 1.055, 1.055);

    if (!glowTexture) glowTexture = makeGlowTexture();

    const fluffPositions = new Float32Array(RIBBON_FLUFF_POINTS * 3);
    const fluffColors = new Float32Array(RIBBON_FLUFF_POINTS * 3);
    const pathColors = makeRibbonColors(RIBBON_FLUFF_POINTS);

    ribbonFluffSeeds = [];

    for (let i = 0; i < RIBBON_FLUFF_POINTS; i++) {
        fluffColors[i * 3 + 0] = pathColors[i * 3 + 0];
        fluffColors[i * 3 + 1] = pathColors[i * 3 + 1];
        fluffColors[i * 3 + 2] = pathColors[i * 3 + 2];

        ribbonFluffSeeds.push({
            t: i / Math.max(1, RIBBON_FLUFF_POINTS - 1),
            ox: (Math.random() - 0.5) * 2,
            oy: (Math.random() - 0.5) * 2,
            oz: (Math.random() - 0.5) * 2,
            phase: Math.random() * Math.PI * 2,
            amp: 0.04 + Math.random() * 0.08
        });
    }

    ribbonFluffGeometry = new THREE.BufferGeometry();
    ribbonFluffGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(fluffPositions, 3)
    );
    ribbonFluffGeometry.setAttribute(
        'color',
        new THREE.BufferAttribute(fluffColors, 3)
    );

    const fluffMaterial = new THREE.PointsMaterial({
        map: glowTexture,
        size: 0.82,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexColors: true,
        sizeAttenuation: true,
        fog: false
    });

    ribbonFluff = new THREE.Points(ribbonFluffGeometry, fluffMaterial);
    ribbonFluff.frustumCulled = false;

    ribbonGroup = new THREE.Group();
    ribbonGroup.add(ribbonBand);
    ribbonGroup.add(ribbonGlow);
    ribbonGroup.add(ribbonCore);
    ribbonGroup.add(ribbonFluff);

    mainGroup.add(ribbonGroup);
}

export function updateRibbon(dt = 0.016) {
    if (!ribbonGroup || !ribbonGeometry || !ribbonFluffGeometry) return;

    const targetMorph = STATE.mode === 'SCATTER' ? 1 : 0;
    const transitionDuration = 1.5;
    const step = Math.min(dt / transitionDuration, 1);

    if (ribbonMorph < targetMorph) {
        ribbonMorph = Math.min(1, ribbonMorph + step);
    } else if (ribbonMorph > targetMorph) {
        ribbonMorph = Math.max(0, ribbonMorph - step);
    }

    const u = ribbonMorph * ribbonMorph * (3 - 2 * ribbonMorph);

    const positions = ribbonGeometry.attributes.position.array;

    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const a = ribbonSpiralPoints[i];
        const b = ribbonHeartPoints[i];
        const j = i * 3;

        positions[j]     = THREE.MathUtils.lerp(a.x, b.x, u);
        positions[j + 1] = THREE.MathUtils.lerp(a.y, b.y, u);
        positions[j + 2] = THREE.MathUtils.lerp(a.z, b.z, u);
    }

    ribbonGeometry.attributes.position.needsUpdate = true;
    ribbonGeometry.computeBoundingSphere();

    // 根据当前轨迹生成带宽，保证螺旋和爱心都能保持丝带形状
    const bandPos = ribbonBandGeometry.attributes.position.array;
    const bandCol = ribbonBandGeometry.attributes.color.array;

    const spiralStops = [
        new THREE.Color('#ffd86a'),
        new THREE.Color('#ff9fe8'),
        new THREE.Color('#d08bff'),
        new THREE.Color('#a9ddff')
    ];
    const heartStops = [
        new THREE.Color('#ff72bd'),
        new THREE.Color('#f5a0e8'),
        new THREE.Color('#bd83ff'),
        new THREE.Color('#8875e8')
    ];

    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const prev = Math.max(0, i - 1) * 3;
        const next = Math.min(RIBBON_SEGMENTS - 1, i + 1) * 3;
        const cur = i * 3;

        const tangent = new THREE.Vector3(
            positions[next] - positions[prev],
            positions[next + 1] - positions[prev + 1],
            positions[next + 2] - positions[prev + 2]
        ).normalize();

        let side = new THREE.Vector3().crossVectors(
            tangent, new THREE.Vector3(0, 0, 1)
        );

        if (side.lengthSq() < 0.0001) {
            side.crossVectors(tangent, new THREE.Vector3(0, 1, 0));
        }
        side.normalize();

        const width = THREE.MathUtils.lerp(0.24, 0.32, u);
        const j = i * 6;

        bandPos[j]     = positions[cur]     + side.x * width;
        bandPos[j + 1] = positions[cur + 1] + side.y * width;
        bandPos[j + 2] = positions[cur + 2] + side.z * width;

        bandPos[j + 3] = positions[cur]     - side.x * width;
        bandPos[j + 4] = positions[cur + 1] - side.y * width;
        bandPos[j + 5] = positions[cur + 2] - side.z * width;

        const t = i / (RIBBON_SEGMENTS - 1);
        const palette = u > 0.5 ? heartStops : spiralStops;
        const blend = u > 0.5 ? (u - 0.5) * 2 : 0;
        const scaled = t * (palette.length - 1);
        const idx = Math.min(Math.floor(scaled), palette.length - 2);
        const frac = scaled - idx;

        const heartColor = palette[idx].clone().lerp(
            palette[idx + 1], frac
        );

        const baseScaled = t * (spiralStops.length - 1);
        const baseIdx = Math.min(
            Math.floor(baseScaled), spiralStops.length - 2
        );
        const baseColor = spiralStops[baseIdx].clone().lerp(
            spiralStops[baseIdx + 1], baseScaled - baseIdx
        );

        const color = baseColor.lerp(heartColor, blend);

        for (let k = 0; k < 2; k++) {
            const c = j + k * 3;
            bandCol[c] = color.r;
            bandCol[c + 1] = color.g;
            bandCol[c + 2] = color.b;
        }
    }

    ribbonBandGeometry.attributes.position.needsUpdate = true;
    ribbonBandGeometry.attributes.color.needsUpdate = true;
    ribbonBandGeometry.computeVertexNormals();
    ribbonBandGeometry.computeBoundingSphere();

    const fluffPos = ribbonFluffGeometry.attributes.position.array;

    for (let i = 0; i < RIBBON_FLUFF_POINTS; i++) {
        const seed = ribbonFluffSeeds[i];
        const f = seed.t * (RIBBON_SEGMENTS - 1);
        const i0 = Math.floor(f);
        const i1 = Math.min(i0 + 1, RIBBON_SEGMENTS - 1);
        const frac = f - i0;

        const a0 = i0 * 3;
        const a1 = i1 * 3;

        const bx = THREE.MathUtils.lerp(positions[a0],     positions[a1],     frac);
        const by = THREE.MathUtils.lerp(positions[a0 + 1], positions[a1 + 1], frac);
        const bz = THREE.MathUtils.lerp(positions[a0 + 2], positions[a1 + 2], frac);

        const spread = THREE.MathUtils.lerp(0.30, 0.22, u);
        const wobble = Math.sin(clock.elapsedTime * 2.3 + seed.phase) * seed.amp;

        const j = i * 3;
        fluffPos[j]     = bx + seed.ox * spread * 0.35 + wobble;
        fluffPos[j + 1] = by + seed.oy * spread * 0.22;
        fluffPos[j + 2] = bz + seed.oz * spread * 0.35 + Math.cos(clock.elapsedTime * 2.0 + seed.phase) * seed.amp * 0.65;
    }

    ribbonFluffGeometry.attributes.position.needsUpdate = true;
    ribbonFluffGeometry.computeBoundingSphere();

    if (ribbonMorph > 0.995) {
        ribbonGroup.rotation.y *= Math.exp(-6 * dt);
        ribbonGroup.position.y = 0;

        const pulse = 1 + Math.sin(clock.elapsedTime * 2.2) * 0.025;
        ribbonGroup.scale.set(pulse, pulse, 1);

        ribbonCore.material.opacity = 0.88;
        ribbonBand.material.opacity = 0.38;
        ribbonGlow.material.opacity = 0.38;
        ribbonFluff.material.opacity = 0.52;
    } else {
        ribbonGroup.scale.set(1, 1, 1);
        ribbonGroup.rotation.y += dt * 0.32;
        ribbonGroup.position.y = 0;

        ribbonCore.material.opacity = 0.82;
        ribbonBand.material.opacity = 0.30;
        ribbonGlow.material.opacity = 0.30;
        ribbonFluff.material.opacity = 0.44;
    }
}

function makeGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);

    g.addColorStop(0.00, 'rgba(255,255,255,1)');
    g.addColorStop(0.10, 'rgba(255,255,255,1)');
    g.addColorStop(0.24, 'rgba(255,255,255,0.88)');
    g.addColorStop(0.43, 'rgba(255,255,255,0.48)');
    g.addColorStop(0.68, 'rgba(255,255,255,0.15)');
    g.addColorStop(1.00, 'rgba(255,255,255,0)');

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function particleColor(t, variation) {
    const stops = [
        new THREE.Color('#a77bff'),
        new THREE.Color('#c18aff'),
        new THREE.Color('#e68be8'),
        new THREE.Color('#ffaddf'),
        new THREE.Color('#a9ddff'),
        new THREE.Color('#c2e2f7')
    ];

    const x = THREE.MathUtils.clamp(
        t * 0.88 + (variation - 0.5) * 0.20,
        0, 0.999
    );

    const scaled = x * (stops.length - 1);
    const i = Math.floor(scaled);
    const color = stops[i].clone().lerp(
        stops[i + 1], scaled - i
    );

    if (variation > 0.78) {
        color.lerp(new THREE.Color('#b9e5ff'), 0.28);
    } else if (variation < 0.16) {
        color.lerp(new THREE.Color('#e8a0ed'), 0.18);
    }

    return color;
}

export function createTree() {
    glowTexture = makeGlowTexture();

    const count = Math.max(7500, CONFIG.particles.count * 5);
    const geometry = new THREE.PlaneGeometry(1, 1);

    const material = new THREE.MeshBasicMaterial({
        map: glowTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
    });

    const instanced = new THREE.InstancedMesh(
        geometry, material, count
    );

    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instanced.frustumCulled = false;

    mainGroup.add(instanced);
    registerInstancedMesh(instanced);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();

        const size = Math.random() < 0.76
            ? 0.25 + Math.random() * 0.30
            : 0.48 + Math.random() * 0.25;

        holder.scale.set(size, size, size);
        holder.rotation.z = Math.random() * Math.PI * 2;

        const particle = new Particle(
            holder,
            'GLOW',
            false,
            { mesh: instanced, index: i }
        );

        // V8.4: denser layered particle canopy
        const treeT = Math.random();
        const treeY = treeT * CONFIG.particles.treeHeight
            - CONFIG.particles.treeHeight / 2;
        const maxR = Math.max(
            CONFIG.particles.treeRadius * (1 - treeT), 0.35
        );
        const angle = treeT * 34 * Math.PI
            + Math.random() * Math.PI * 2;
        const radius = maxR * (
            0.38 + Math.sqrt(Math.random()) * 0.62
        );

        particle.posTree.set(
            Math.cos(angle) * radius,
            treeY,
            Math.sin(angle) * radius
        );

        particle.baseScale = size;
        particleSystem.push(particle);

        const t = THREE.MathUtils.clamp(
            (particle.posTree.y + CONFIG.particles.treeHeight / 2) /
            CONFIG.particles.treeHeight,
            0, 1
        );

        const color = particleColor(t, Math.random());

        if (t < 0.78 && Math.random() < 0.075) {
            color.lerp(new THREE.Color('#f2fbff'), 0.62);
        } else if (Math.random() < 0.08) {
            color.lerp(new THREE.Color('#ffd2f3'), 0.42);
        }

        // Preserve pink / purple / ice-blue color separation.
        // Top-only attenuation: preserve the lower canopy brightness.
        const topFade = THREE.MathUtils.smoothstep(t, 0.72, 1.0);
        color.multiplyScalar(1.0 - topFade * 0.48);
        instanced.setColorAt(i, color);
    }

    instanced.instanceMatrix.needsUpdate = true;

    if (instanced.instanceColor) {
        instanced.instanceColor.needsUpdate = true;
    }

    star = createStar();
    mainGroup.add(star);
    initRibbon();
}

export function updateFoliageMode(_mode) {}

export function updateStar() {
    if (!star) return;

    star.lookAt(camera.position);
    star.material.emissiveIntensity =
        0.9 + 0.3 * Math.sin(clock.elapsedTime * 1.6);
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.5;
    const innerRadius = 0.7;

    for (let i = 0; i < points * 2; i++) {
        const angle = i * Math.PI / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;

        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }

    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2
    });

    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00,
        emissiveIntensity: 1.0,
        metalness: 1.0,
        roughness: 0
    });

    const result = new THREE.Mesh(geometry, material);

    result.position.set(
        0,
        CONFIG.particles.treeHeight / 2 + 1.2,
        0
    );

    return result;
}

export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08);

    const material = new THREE.MeshBasicMaterial({
        color: 0xffeebb,
        transparent: true,
        opacity: 0.8
    });

    const instanced = new THREE.InstancedMesh(
        geometry, material, count
    );

    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instanced.frustumCulled = false;

    mainGroup.add(instanced);
    registerInstancedMesh(instanced);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());

        particleSystem.push(
            new Particle(
                holder,
                'DUST',
                true,
                { mesh: instanced, index: i }
            )
        );
    }
}
