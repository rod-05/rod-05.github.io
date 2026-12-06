import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Tipos de projétil dos inimigos. Cada um combina com o modelo de quem atira:
// o slime cospe bolhas de gosma e o polvo lança bolas de tinta.
// As velocidades são bem menores que a do dardo do player (100).
export const PROJECTILE_TYPES = {
    slime: { speed: 18, radius: 0.45, maxLifetime: 6, build: buildSlimeBall },
    ink: { speed: 22, radius: 0.4, maxLifetime: 6, build: buildInkBall }
};

// Geometrias e materiais compartilhados entre projéteis do mesmo tipo
const sharedParts = {};

// Devolve as peças (geometrias e materiais) de um tipo de projétil, criando-as só na primeira vez
function getParts(key, createParts) {
    if (!sharedParts[key]) sharedParts[key] = createParts();
    return sharedParts[key];
}

// Cria uma esfera "irregular", deformando os vértices com senos, para parecer uma gota viscosa
function createBlobGeometry(radius, wobble) {
    let geometry = new THREE.IcosahedronGeometry(radius, 3);
    const position = geometry.attributes.position;
    const vertex = new THREE.Vector3();

    for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        const n = vertex.clone().normalize();
        const bump = Math.sin(n.x * 5.1 + 1.3) * Math.sin(n.y * 4.3 + 0.7) * Math.sin(n.z * 4.7 + 2.1);
        vertex.multiplyScalar(1 + wobble * bump);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }

    // junta os vértices repetidos para que as normais fiquem suaves
    geometry.deleteAttribute('normal');
    geometry.deleteAttribute('uv');
    geometry = mergeVertices(geometry);
    geometry.computeVertexNormals();
    return geometry;
}

// Cria as peças compartilhadas da bolha de gosma do slime
function createSlimeParts() {
    return {
        blob: createBlobGeometry(PROJECTILE_TYPES.slime.radius, 0.12),
        droplet: createBlobGeometry(0.16, 0.1),
        goo: new THREE.MeshStandardMaterial({
            color: 0xff7a2e,
            emissive: 0xff4a10,
            emissiveIntensity: 1.2,
            roughness: 0.15,
            metalness: 0,
            transparent: true,
            opacity: 0.9
        })
    };
}

// Monta uma bolha de gosma: uma gota principal que se estica e encolhe, seguida de gotinhas
function buildSlimeBall() {
    const parts = getParts('slime', createSlimeParts);
    const root = new THREE.Group();

    const blob = new THREE.Mesh(parts.blob, parts.goo);
    root.add(blob);

    // no espaço do projétil, a frente é +z, então as gotinhas ficam para trás (-z)
    const droplets = [];
    for (let i = 0; i < 3; i++) {
        const droplet = new THREE.Mesh(parts.droplet, parts.goo);
        droplet.position.z = -(0.55 + i * 0.32);
        droplet.scale.setScalar(1 - i * 0.25);
        root.add(droplet);
        droplets.push(droplet);
    }

    // Anima a gosma: a gota estica na direção do voo e as gotinhas balançam
    function animate(time) {
        const s = Math.sin(time * 12);
        blob.scale.set(1 - 0.08 * s, 1 - 0.08 * s, 1 + 0.16 * s);
        droplets.forEach((droplet, i) => {
            droplet.position.x = 0.07 * Math.sin(time * 9 + i * 1.7);
            droplet.position.y = 0.07 * Math.cos(time * 11 + i * 2.3);
        });
    }

    return { root, animate };
}

// Cria as peças compartilhadas da bola de tinta do polvo
function createInkParts() {
    return {
        core: createBlobGeometry(0.32, 0.08),
        halo: new THREE.SphereGeometry(PROJECTILE_TYPES.ink.radius + 0.12, 20, 14),
        droplet: createBlobGeometry(0.12, 0.1),
        ink: new THREE.MeshStandardMaterial({
            color: 0x140c30,
            emissive: 0x2f5dff,
            emissiveIntensity: 0.9,
            roughness: 0.25,
            metalness: 0.1
        }),
        glow: new THREE.MeshStandardMaterial({
            color: 0x000000,
            emissive: 0x5fa8ff,
            emissiveIntensity: 1.5,
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        })
    };
}

// Monta uma bola de tinta: núcleo escuro, halo azul brilhante e um rastro de gotas de tinta
function buildInkBall() {
    const parts = getParts('ink', createInkParts);
    const root = new THREE.Group();

    const core = new THREE.Mesh(parts.core, parts.ink);
    root.add(core);

    const halo = new THREE.Mesh(parts.halo, parts.glow);
    root.add(halo);

    const droplets = [];
    for (let i = 0; i < 4; i++) {
        const droplet = new THREE.Mesh(parts.droplet, parts.ink);
        droplet.position.z = -(0.45 + i * 0.28);
        droplet.scale.setScalar(1 - i * 0.2);
        root.add(droplet);
        droplets.push(droplet);
    }

    // Anima a tinta: o núcleo gira, o halo pulsa e as gotas descrevem uma espiral
    function animate(time) {
        core.rotation.z = time * 6;
        halo.scale.setScalar(1 + 0.15 * Math.sin(time * 10));
        droplets.forEach((droplet, i) => {
            const angle = time * 8 + i * 1.2;
            droplet.position.x = 0.1 * Math.cos(angle);
            droplet.position.y = 0.1 * Math.sin(angle);
        });
    }

    return { root, animate };
}

// Cria o gerenciador dos projéteis inimigos: guarda os que estão no ar, move, anima e testa colisões
export function createProjectileManager({ scene, walls, playerHeight = 5, playerRadius = 1.2, onPlayerHit }) {
    const projectiles = [];
    const raycaster = new THREE.Raycaster();
    const forward = new THREE.Vector3(0, 0, 1);
    const step = new THREE.Vector3();
    const stepDirection = new THREE.Vector3();
    const closestPoint = new THREE.Vector3();
    const feet = new THREE.Vector3();
    const playerSegment = new THREE.Line3();

    // Lança um projétil do tipo indicado a partir de origin, voando na direção direction
    function spawn(typeName, origin, direction) {
        const type = PROJECTILE_TYPES[typeName];
        if (!type) {
            console.error('Tipo de projétil desconhecido:', typeName);
            return;
        }

        const visual = type.build();
        visual.root.position.copy(origin);
        visual.root.quaternion.setFromUnitVectors(forward, direction.clone().normalize());
        scene.add(visual.root);

        projectiles.push({
            type,
            visual,
            velocity: direction.clone().normalize().multiplyScalar(type.speed),
            age: 0
        });
    }

    // Tira da cena e da lista o projétil na posição index
    function removeAt(index) {
        scene.remove(projectiles[index].visual.root);
        projectiles.splice(index, 1);
    }

    // Diz se uma esfera (o projétil) encosta no corpo do player, tratado como uma cápsula vertical
    function hitsPlayer(position, radius, playerPosition) {
        feet.set(playerPosition.x, playerPosition.y - playerHeight, playerPosition.z);
        playerSegment.set(feet, playerPosition);
        playerSegment.closestPointToPoint(position, true, closestPoint);
        return closestPoint.distanceTo(position) <= radius + playerRadius;
    }

    // Diz se o projétil bate em alguma parede no trecho que vai percorrer neste quadro
    function hitsWall(position, movement, radius) {
        const distance = movement.length();
        if (distance === 0) return false;

        stepDirection.copy(movement).divideScalar(distance);
        raycaster.set(position, stepDirection);
        raycaster.far = distance + radius;
        return raycaster.intersectObjects(walls, true).length > 0;
    }

    // Avança todos os projéteis um quadro: movimento, animação e colisões com paredes e player
    function update(delta, playerPosition) {
        for (let i = projectiles.length - 1; i >= 0; i--) {
            const projectile = projectiles[i];
            const root = projectile.visual.root;

            projectile.age += delta;
            if (projectile.age > projectile.type.maxLifetime) {
                removeAt(i);
                continue;
            }

            step.copy(projectile.velocity).multiplyScalar(delta);

            if (hitsWall(root.position, step, projectile.type.radius)) {
                removeAt(i);
                continue;
            }

            root.position.add(step);
            projectile.visual.animate(projectile.age);

            if (hitsPlayer(root.position, projectile.type.radius, playerPosition)) {
                removeAt(i);
                if (onPlayerHit) onPlayerHit(projectile.type);
            }
        }
    }

    // Remove todos os projéteis no ar (por exemplo, quando os inimigos somem ao amanhecer)
    function clear() {
        for (let i = projectiles.length - 1; i >= 0; i--) removeAt(i);
    }

    return { spawn, update, clear };
}
