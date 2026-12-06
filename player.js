import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { CASTLE_GROUND_HEIGHT, createWoodTexture } from './castle.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const playerHeight = 5;
const walkSpeed = 20;
const sprintMultiplier = 1.75;
const gravity = 32;
const jumpVelocity = 18;
const maxStepHeight = 2;
const shieldWalkMultiplier = 0.6;

// troca de armas (besta <-> escudo): na primeira metade da troca uma arma é guardada
// (desce e sai da tela) e na segunda metade a outra é sacada (sobe até a posição de uso)
const weaponSwapDuration = 0.4;          // tempo total da troca, em segundos
const shieldProtectionThreshold = 0.75;  // ponto da troca a partir do qual o escudo já protege

// poses das armas em relação à câmera (todas ficam além do plano near de 0.5)
// besta: em uso (no centro, embaixo) e guardada (abaixada, com a ponta para baixo, fora da tela)
const gunReadyPosition = new THREE.Vector3(0, -0.75, -2);
const gunReadyRotation = new THREE.Euler(0, 0, 0);
const gunLoweredPosition = new THREE.Vector3(0.3, -2.4, -2);
const gunLoweredRotation = new THREE.Euler(-0.7, 0, -0.25);
// escudo: guardado (abaixo da tela, inclinado) e levantado (saindo da base da tela, com o topo
// logo abaixo da mira, para cobrir a parte de baixo da tela sem esconder os inimigos à frente)
const shieldLoweredPosition = new THREE.Vector3(0, -2.9, -2.8);
const shieldLoweredRotation = new THREE.Euler(0.6, 0, 0);
const shieldRaisedPosition = new THREE.Vector3(0, -1.05, -2.8);
const shieldRaisedRotation = new THREE.Euler(0, 0, 0);

function createWeaponWoodTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const image = context.createImageData(size, size);
    for (let y = 0; y < size; y++) {
        const lengthPosition = y / size;
        const warp = 12 * Math.sin(lengthPosition * Math.PI * 6) +
            4 * Math.sin(lengthPosition * Math.PI * 18);
        for (let x = 0; x < size; x++) {
            const grainPosition = x + warp;
            const broadGrain = 24 * Math.sin(grainPosition * Math.PI * 2 / 80);
            const mediumGrain = 8 * Math.sin(grainPosition * Math.PI * 2 / 28 + lengthPosition * 3);
            const fineGrain = 2 * Math.sin(grainPosition * Math.PI * 2 / 10);
            const shade = 145 + broadGrain + mediumGrain + fineGrain;
            const pixel = (y * size + x) * 4;
            image.data[pixel] = shade * 1.15;
            image.data[pixel + 1] = shade * 0.72;
            image.data[pixel + 2] = shade * 0.39;
            image.data[pixel + 3] = 255;
        }
    }
    context.putImageData(image, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

function applyCrossbowWoodUVs(geometry) {
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    if (!positions || !uvs || positions.count % 3 !== 0) return;

    geometry.computeBoundingBox();
    const centerX = (geometry.boundingBox.min.x + geometry.boundingBox.max.x) / 2;
    const centerY = (geometry.boundingBox.min.y + geometry.boundingBox.max.y) / 2;
    const lengthStart = geometry.boundingBox.min.z;
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i) - centerX;
        const y = positions.getY(i) - centerY;
        const angle = Math.atan2(y, x);
        uvs.setXY(i, (angle + Math.PI) / (Math.PI * 2), positions.getZ(i) - lengthStart);
    }

    for (let i = 0; i < uvs.count; i += 3) {
        const u0 = uvs.getX(i);
        const u1 = uvs.getX(i + 1);
        const u2 = uvs.getX(i + 2);
        const minU = Math.min(u0, u1, u2);
        const maxU = Math.max(u0, u1, u2);
        if (maxU - minU > 0.5) {
            if (u0 < 0.5) uvs.setX(i, u0 + 1);
            if (u1 < 0.5) uvs.setX(i + 1, u1 + 1);
            if (u2 < 0.5) uvs.setX(i + 2, u2 + 1);
        }
    }
    uvs.needsUpdate = true;
}

// Cria o player: câmera em primeira pessoa/órbita, besta, dardos, escudo, movimento e controles
export function createPlayer({
    scene,
    renderer,
    camera,
    walls,
    ramps,
    plane,
    castleGround,
    bridge,
    centralPlatform,
    waterSurface,
    pillarCollisionObjects = [],
    extraGrounds = [],
    extraCollisionObjects = [],
    updateDoors,
    onShoot,
    enemies = []
}) {
    const movementCollisionObjects = walls.concat(pillarCollisionObjects, extraCollisionObjects);
    const groundSurfaces = [plane, castleGround, bridge, centralPlatform, waterSurface, ...extraGrounds].filter(Boolean);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0).normalize(), 0, playerHeight + maxStepHeight + 0.1);
    let cameraMode = 'firstPerson';
    let orbit;


    let gun;
    let pontaDaArma;
    let loadedBolt;
    const weaponWoodMaterial = new THREE.MeshStandardMaterial({
        map: createWeaponWoodTexture(),
        roughness: 0.82,
        side: THREE.DoubleSide
    });
    const crossbowDarkMetalMaterial = new THREE.MeshStandardMaterial({
        color: 0x4a4a4a,
        metalness: 0.7,
        roughness: 0.45,
        side: THREE.DoubleSide
    });
    const crossbowMetalMaterial = new THREE.MeshStandardMaterial({
        color: 0x92979c,
        metalness: 0.8,
        roughness: 0.35,
        side: THREE.DoubleSide
    });
    const crossbowStringMaterial = new THREE.MeshStandardMaterial({
        color: 0x3b2a1c,
        roughness: 0.9,
        side: THREE.DoubleSide
    });

    const boltShaftRadius = 0.025;
    const boltShaftLength = 0.8;
    const boltNockLength = 0.04;

    const cameraDirection = new THREE.Vector3();
    const pontaDaArmaPosition = new THREE.Vector3();

    // Cria a besta presa à câmera e carrega o modelo OBJ dela
    function createGun() {

        gun = new THREE.Group();

        gun.position.copy(gunReadyPosition);

        camera.add(gun);
        scene.add(camera);

        const loader = new OBJLoader();

        loader.load(
            './assets/models/crossbow/medieval_crossbow.obj',

            // Ao terminar de carregar: aplica material, ajusta escala/posição e coloca o dardo no trilho
            function (object) {
                const materialsByPart = {
                    body: weaponWoodMaterial,
                    nut: crossbowDarkMetalMaterial,
                    trigger: crossbowMetalMaterial,
                    prod: crossbowMetalMaterial,
                    bowstring: crossbowStringMaterial,
                    bolt: crossbowDarkMetalMaterial
                };
                object.traverse(function (child) {
                    if (child.isMesh) {
                        if (child.name === 'body') applyCrossbowWoodUVs(child.geometry);
                        child.material = materialsByPart[child.name] ?? weaponWoodMaterial;
                    }
                });

                const box = new THREE.Box3().setFromObject(object);

                const size = box.getSize(new THREE.Vector3());

                object.position.sub(box.getCenter(new THREE.Vector3()));

                const scale = 1.5 / Math.max(size.x, size.y, size.z);
                object.scale.setScalar(scale);
                object.rotation.y = Math.PI;

                // o virote que vem no OBJ é minúsculo e não combina com o dardo disparado,
                // então ele é escondido e substituído pelo mesmo dardo feito no three.js
                const modelBolt = object.getObjectByName('bolt');
                if (modelBolt) modelBolt.visible = false;

                gun.add(object);

                // caixas do corpo e da trava (nut) no espaço local da arma
                object.updateMatrix();
                const localBox = (name) => {
                    const part = object.getObjectByName(name);
                    if (!part) return null;
                    part.updateMatrix();
                    part.geometry.computeBoundingBox();
                    const matrix = new THREE.Matrix4().multiplyMatrices(object.matrix, part.matrix);
                    return part.geometry.boundingBox.clone().applyMatrix4(matrix);
                };
                const bodyBox = localBox('body');
                const nutBox = localBox('nut');

                // dardo apoiado no topo do trilho, com a traseira encostada na trava
                // (no espaço da arma, a frente é -z)
                const railTop = bodyBox ? bodyBox.max.y : 0;
                const rearZ = nutBox ? nutBox.min.z : 0.2;
                loadedBolt = createBolt();
                loadedBolt.position.set(0, railTop + boltShaftRadius, rearZ - boltNockLength - boltShaftLength / 2);
                gun.add(loadedBolt);

                // o dardo disparado nasce exatamente onde o dardo carregado está
                pontaDaArma = new THREE.Object3D();
                pontaDaArma.position.copy(loadedBolt.position);
                gun.add(pontaDaArma);

                console.log('Besta OBJ carregada!');
                console.log('Dimensões:', size);
                console.log('Escala aplicada:', scale);

            },

            // Mostra no console o progresso do carregamento
            function (xhr) {
                console.log('Carregamento:', (xhr.loaded / xhr.total * 100).toFixed(2) + '%');
            },

            // Mostra no console se o carregamento falhar
            function (error) {
                console.error('Erro ao carregar a besta OBJ:', error);
            }
        );
    }

    createGun();


    const bullets = [];
    const bulletSpeed = 100;
    const shotCooldownDuration = 0.4;
    let shotCooldownRemaining = 0;

    const bulletRaycaster = new THREE.Raycaster();
    const bulletDirection = new THREE.Vector3();

    // Cria um dardo disparado na posição indicada, apontado e voando na direção do tiro
    function createBullet(position, direction, origin) {
        const bullet = createBolt();

        bullet.position.copy(position);

        bullet.userData.direction = direction.clone().normalize();
        bullet.userData.active = true;
        bullet.userData.previousPosition = origin.clone();

        bullet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), bullet.userData.direction);

        scene.add(bullet);

        bullets.push(bullet);
    }

    // geometrias e materiais do dardo são criados uma única vez e compartilhados
    // por todos os dardos (o carregado na besta e os disparados)
    const boltParts = createBoltParts();

    // Cria as geometrias e materiais do dardo: haste, anel, ponta, nock, penas e amarrações
    function createBoltParts() {
        const r = boltShaftRadius;
        const halfShaft = boltShaftLength / 2;

        // no espaço do dardo, a frente (ponta) é -z e a traseira é +z
        const shaft = new THREE.CylinderGeometry(r, r * 0.9, boltShaftLength, 12).rotateX(Math.PI / 2);

        // anel metálico que prende a ponta à haste
        const ferruleLength = 0.05;
        const ferrule = new THREE.CylinderGeometry(r * 1.05, r * 1.25, ferruleLength, 12)
            .rotateX(Math.PI / 2)
            .translate(0, 0, -halfShaft - ferruleLength / 2 + 0.01);

        // ponta em lâmina: cone de 4 faces achatado, formando um losango afiado
        const headLength = 0.22;
        const head = new THREE.ConeGeometry(0.065, headLength, 4)
            .rotateX(-Math.PI / 2)
            .scale(1, 0.28, 1)
            .translate(0, 0, -halfShaft - ferruleLength - headLength / 2 + 0.01);

        // encaixe traseiro (nock), onde a corda empurra o dardo
        const nock = new THREE.CylinderGeometry(r * 1.15, r * 1.15, boltNockLength, 12)
            .rotateX(Math.PI / 2)
            .translate(0, 0, halfShaft + boltNockLength / 2);

        // pena (vane): perfil curvo desenhado em 2D (x = ao longo da haste, y = altura)
        const vaneLength = 0.2;
        const vaneHeight = 0.065;
        const vaneShape = new THREE.Shape();
        vaneShape.moveTo(0, 0);
        vaneShape.quadraticCurveTo(vaneLength * 0.55, vaneHeight * 0.15, vaneLength * 0.85, vaneHeight);
        vaneShape.lineTo(vaneLength, vaneHeight);
        vaneShape.lineTo(vaneLength, 0);
        vaneShape.lineTo(0, 0);
        const vaneStart = halfShaft - 0.03 - vaneLength;
        const vane = new THREE.ShapeGeometry(vaneShape, 8)
            .rotateY(-Math.PI / 2)
            .translate(0, r * 0.9, vaneStart);

        // amarrações de linha nas duas pontas da empenagem
        const bindingLength = 0.018;
        const binding = new THREE.CylinderGeometry(r * 1.08, r * 1.08, bindingLength, 12).rotateX(Math.PI / 2);
        const bindingPositions = [vaneStart - bindingLength / 2, vaneStart + vaneLength + bindingLength / 2];

        const wood = weaponWoodMaterial;
        const steel = new THREE.MeshStandardMaterial({
            color: 0xb8bec4,
            metalness: 0.9,
            roughness: 0.3,
            flatShading: true
        });
        const darkMetal = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, metalness: 0.7, roughness: 0.45 });
        const thread = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.9 });
        const cockFeather = new THREE.MeshStandardMaterial({ color: 0xa8231c, roughness: 0.85, side: THREE.DoubleSide });
        const feather = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.85, side: THREE.DoubleSide });

        return {
            shaft, ferrule, head, nock, vane, binding, bindingPositions,
            wood, steel, darkMetal, thread, cockFeather, feather
        };
    }

    // Monta um dardo (flecha) a partir das peças compartilhadas
    function createBolt() {
        const p = boltParts;
        const bolt = new THREE.Group();

        bolt.add(new THREE.Mesh(p.shaft, p.wood));
        bolt.add(new THREE.Mesh(p.ferrule, p.darkMetal));
        bolt.add(new THREE.Mesh(p.head, p.steel));
        bolt.add(new THREE.Mesh(p.nock, p.darkMetal));

        for (const z of p.bindingPositions) {
            const binding = new THREE.Mesh(p.binding, p.thread);
            binding.position.z = z;
            bolt.add(binding);
        }

        // três penas a 120°: a de cima (pena-guia) tem cor diferente
        for (let k = 0; k < 3; k++) {
            const vane = new THREE.Mesh(p.vane, k === 0 ? p.cockFeather : p.feather);
            vane.rotation.z = k * (2 * Math.PI / 3);
            bolt.add(vane);
        }

        bolt.traverse((child) => {
            if (child.isMesh) child.castShadow = true;
        });

        return bolt;
    }

    // as geometrias/materiais são compartilhados, então basta tirar o dardo da cena
    // Remove um dardo da cena e da lista (geometrias e materiais são compartilhados, então não são descartados)
    function removeBullet(index) {
        scene.remove(bullets[index]);
        bullets.splice(index, 1);
    }

    // Clique esquerdo: captura o mouse se ainda não estiver capturado; senão, atira
    renderer.domElement.addEventListener('click', function () {

        if (gamePaused || gameOver) return;
        if (cameraMode === "firstPerson" && !controls.isLocked) {
            controls.lock();
            return;
        }
        if (cameraMode === "firstPerson" && controls.isLocked) {
            shoot();
        }
    });

    // Dispara um dardo a partir da besta na direção da mira (só com a besta totalmente em mãos)
    function shoot() {

        if (cameraMode !== 'firstPerson' || shotCooldownRemaining > 0) return;

        // durante a troca de armas ou com o escudo levantado a besta não está em mãos
        if (weaponSwap > 0) return;

        if (!pontaDaArma) return;

        pontaDaArma.getWorldPosition(pontaDaArmaPosition);

        const shotDirection = camera.getWorldDirection(cameraDirection);

        shotDirection.y += 0.02;

        createBullet(pontaDaArmaPosition, shotDirection, camera.position);
        if (onShoot) onShoot();
        shotCooldownRemaining = shotCooldownDuration;
        if (loadedBolt) loadedBolt.visible = false;
    }

    // Move os dardos disparados, testa colisões com paredes e inimigos e recarrega a besta
    function updateBullets(delta) {
        shotCooldownRemaining = Math.max(0, shotCooldownRemaining - delta);
        if (loadedBolt && shotCooldownRemaining === 0) loadedBolt.visible = true;

        for (let i = bullets.length - 1; i >= 0; i--) {

            const bullet = bullets[i];

            if (!bullet.userData.active) {
                continue;
            }

            bulletDirection.copy(bullet.userData.direction);

            const movementDistance = bulletSpeed * delta;

            const previousPosition = bullet.userData.previousPosition;
            const nextPosition = bullet.position.clone().addScaledVector(bulletDirection, movementDistance);
            const segment = nextPosition.clone().sub(previousPosition);

            bulletRaycaster.set(previousPosition, segment.clone().normalize());

            bulletRaycaster.far = segment.length() + 0.5;

            const aliveEnemies = enemies.filter(enemy => !enemy.isDead());
            const targets = walls.concat(...aliveEnemies.map(enemy => enemy.hitboxes));

            const intersections = bulletRaycaster.intersectObjects(targets, true);

            if (intersections.length > 0) {

                const collision = intersections[0];

                const hitEnemy = aliveEnemies.find(enemy => enemy.hitboxes.includes(collision.object));
                if (hitEnemy) hitEnemy.hit();

                bullet.position.copy(collision.point);

                removeBullet(i);

                continue;
            }

            bullet.position.copy(nextPosition);
            previousPosition.copy(nextPosition);

            if (bullet.position.distanceTo(camera.position) > 1000) {

                removeBullet(i);
            }
        }
    }

    //end guns #peaceOnEarth

    let shield;
    let shieldHeld = false;
    // progresso da troca de armas: 0 = besta em mãos, 1 = escudo levantado
    let weaponSwap = 0;
    const gunReadyQuaternion = new THREE.Quaternion().setFromEuler(gunReadyRotation);
    const gunLoweredQuaternion = new THREE.Quaternion().setFromEuler(gunLoweredRotation);
    const shieldLoweredQuaternion = new THREE.Quaternion().setFromEuler(shieldLoweredRotation);
    const shieldRaisedQuaternion = new THREE.Quaternion().setFromEuler(shieldRaisedRotation);

    function createShieldGripTexture() {
        const width = 128;
        const height = 256;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        const leather = context.createLinearGradient(0, 0, width, 0);
        leather.addColorStop(0, '#3a2113');
        leather.addColorStop(0.5, '#684126');
        leather.addColorStop(1, '#3a2113');
        context.fillStyle = leather;
        context.fillRect(0, 0, width, height);

        for (let y = -height; y < height; y += 28) {
            context.beginPath();
            context.moveTo(0, y + 22);
            context.lineTo(width, y - 22);
            context.strokeStyle = 'rgba(24, 12, 6, 0.65)';
            context.lineWidth = 3;
            context.stroke();
            context.beginPath();
            context.moveTo(0, y + 17);
            context.lineTo(width, y - 27);
            context.strokeStyle = 'rgba(210, 156, 100, 0.3)';
            context.lineWidth = 2;
            context.stroke();
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 8;
        return texture;
    }

    // ==========================================
    // CRIAR ESCUDO
    // ==========================================
    // Cria o escudo redondo preso à câmera (começa guardado, abaixo da tela):
    // tábuas de madeira, aro de metal, faixas de ferro e alça de couro
    function createShield() {
        shield = new THREE.Group();
        shield.position.copy(shieldLoweredPosition);
        shield.quaternion.copy(shieldLoweredQuaternion);
        camera.add(shield);

        const radius = 0.95;
        const shieldWoodTexture = createWoodTexture();
        shieldWoodTexture.center.set(0.5, 0.5);
        shieldWoodTexture.rotation = Math.PI / 2;
        const wood = new THREE.MeshStandardMaterial({ map: shieldWoodTexture, roughness: 0.85 });
        const darkWood = new THREE.MeshStandardMaterial({ color: 0x321d12, roughness: 0.9 });
        const iron = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.85, roughness: 0.35 });
        const leather = new THREE.MeshStandardMaterial({ map: createShieldGripTexture(), roughness: 0.9 });

        // A face +z fica voltada para o jogador; só ela recebe a textura detalhada de madeira.
        const board = new THREE.Mesh(
            new THREE.CylinderGeometry(radius, radius, 0.08, 40),
            [darkWood, wood, darkWood]
        );
        board.rotation.x = Math.PI / 2;
        shield.add(board);

        const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.06, 10, 48), iron);
        shield.add(rim);

        // duas faixas horizontais de ferro
        for (const y of [-0.45, 0.45]) {
            const halfWidth = Math.sqrt(radius * radius - y * y);
            const band = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2, 0.08, 0.03), iron);
            band.position.set(0, y, 0.05);
            shield.add(band);
        }

        // alça de couro no centro, por onde a mão segura
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.1), leather);
        grip.position.z = 0.1;
        shield.add(grip);

        // marca as peças como "presas à câmera" para não projetarem sombra no chão
        shield.traverse((child) => {
            if (child.isMesh) child.userData.viewModel = true;
        });
    }

    createShield();

    // Anima a troca de armas: segurando o botão direito, a besta desce e sai da tela e depois o escudo sobe;
    // ao soltar, o caminho é feito ao contrário (o escudo desce e depois a besta volta)
    function updateWeapons(delta) {
        // avança o progresso da troca em velocidade constante, na direção da arma desejada
        const step = delta / weaponSwapDuration;
        weaponSwap = shieldHeld ? Math.min(1, weaponSwap + step) : Math.max(0, weaponSwap - step);

        // primeira metade da troca (0 a 0,5): a besta é guardada; segunda metade (0,5 a 1): o escudo sobe.
        // smoothstep suaviza o começo e o fim de cada movimento (ease-in-out)
        const gunLowering = THREE.MathUtils.smoothstep(weaponSwap * 2, 0, 1);
        const shieldRaising = THREE.MathUtils.smoothstep(weaponSwap * 2 - 1, 0, 1);

        gun.position.lerpVectors(gunReadyPosition, gunLoweredPosition, gunLowering);
        gun.quaternion.slerpQuaternions(gunReadyQuaternion, gunLoweredQuaternion, gunLowering);

        shield.position.lerpVectors(shieldLoweredPosition, shieldRaisedPosition, shieldRaising);
        shield.quaternion.slerpQuaternions(shieldLoweredQuaternion, shieldRaisedQuaternion, shieldRaising);
    }

    // Botão direito pressionado: começa a trocar a besta pelo escudo (só em primeira pessoa, com o jogo rodando)
    document.addEventListener('mousedown', (event) => {
        if (event.button !== 2) return;
        if (gamePaused || gameOver || cameraMode !== 'firstPerson') return;
        shieldHeld = true;
    });

    // Botão direito solto: desarma o escudo e começa a voltar para a besta
    document.addEventListener('mouseup', (event) => {
        if (event.button === 2) shieldHeld = false;
    });

    // Impede o menu de contexto do navegador de abrir ao usar o botão direito
    document.addEventListener('contextmenu', (event) => event.preventDefault());

    // Diz se o escudo está protegendo (o dano dos projéteis cai para 1%): o botão direito precisa estar
    // pressionado e o escudo já precisa ter subido o suficiente na animação de troca
    function isShieldActive() {
        return shieldHeld && weaponSwap >= shieldProtectionThreshold && cameraMode === 'firstPerson';
    }

    const controls = new PointerLockControls(camera, renderer.domElement);
    controls.pointerSpeed = 1.5;

    const firstPersonPosition = new THREE.Vector3();
    const firstPersonQuaternion = new THREE.Quaternion();

    // Alterna entre a câmera em primeira pessoa e a câmera orbital
    function toggleCamera() {
        if (cameraMode === "firstPerson") {
            switchToOrbit();
        } else {
            switchToFirstPerson();
        }
    }

    // Passa para a câmera orbital, guardando a posição do player para voltar depois
    function switchToOrbit() {

        firstPersonPosition.copy(camera.position);
        firstPersonQuaternion.copy(camera.quaternion);

        cameraMode = "orbit";

        gun.visible = false;
        shield.visible = false;
        shieldHeld = false;
        crosshair.style.display = 'none';

        controls.enabled = false;

        if (controls.isLocked) {
            controls.unlock();
        }

        orbit.enabled = true;
        orbit.target.set(0, 30 + CASTLE_GROUND_HEIGHT, 0);

        camera.position.set(0, 10 + CASTLE_GROUND_HEIGHT, -200);

        orbit.update();

        blocker.style.display = "none";

        renderer.domElement.style.cursor = "default";
        document.body.style.cursor = "default";
    }

    // Volta para a primeira pessoa na posição em que o player estava
    function switchToFirstPerson() {

        cameraMode = "firstPerson";

        orbit.enabled = false;

        controls.enabled = true;

        gun.visible = true;
        shield.visible = true;
        crosshair.style.display = 'block';

        camera.position.copy(firstPersonPosition);

        camera.quaternion.copy(firstPersonQuaternion);

        blocker.style.display = "none";

        controls.lock();
    }

    orbit = new OrbitControls(camera, renderer.domElement);

    orbit.enabled = false;

    orbit.target.set(0, 30 + CASTLE_GROUND_HEIGHT, 0);

    orbit.minDistance = 10;
    orbit.maxDistance = 400;

    orbit.enableRotate = true;

    orbit.enableZoom = true;

    orbit.enablePan = false;

    orbit.maxPolarAngle = Math.PI;

    orbit.minPolarAngle = 0.1;

    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;


    const blocker = document.getElementById('blocker');
    const instructions = document.getElementById('instructions');
    const crosshair = document.getElementById('crosshair');

    let gamePaused = false;
    let gameOver = false;

    // Clique na tela de instruções: despausa o jogo e captura o mouse
    function startControls() {
        if (gameOver) return;
        gamePaused = false;
        blocker.style.display = 'none';
        renderer.domElement.style.cursor = cameraMode === 'orbit' ? 'none' : 'auto';
        document.body.style.cursor = cameraMode === 'orbit' ? 'none' : 'auto';
        controls.lock();
    }

    instructions.addEventListener('click', startControls, false);

    // Esc: pausa o jogo, para o movimento e mostra a tela de instruções
    window.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || gameOver) return;

        gamePaused = true;
        shieldHeld = false;
        moveForward = false;
        moveBackward = false;
        moveLeft = false;
        moveRight = false;
        isSprinting = false;
        jumpRequested = false;
        renderer.domElement.style.cursor = 'auto';
        document.body.style.cursor = 'auto';
        blocker.style.display = 'flex';

        if (controls.isLocked) {
            controls.unlock();
        }
    });

    // Quando o mouse é capturado, esconde a tela de instruções
    controls.addEventListener('lock', function () {
        blocker.style.display = 'none';
    });

    let verticalVelocity = 0;
    let isGrounded = false;
    let jumpRequested = false;
    let isSprinting = false;
    const collisionRadius = 2.2; // mantém as paredes fora do plano near da câmera
    const movementProbeOffsets = [new THREE.Vector3()];
    for (let index = 0; index < 16; index++) {
        const angle = index * Math.PI * 2 / 16;
        movementProbeOffsets.push(new THREE.Vector3(
            Math.cos(angle) * collisionRadius,
            0,
            Math.sin(angle) * collisionRadius
        ));
    }
    const movementRaycaster = new THREE.Raycaster();
    const walkableSurfaces = [...groundSurfaces, ...ramps, ...walls];
    scene.updateMatrixWorld(true);
    raycaster.ray.origin.copy(camera.position);
    const initialGround = raycaster.intersectObjects(walkableSurfaces, false)[0];
    if (initialGround) {
        camera.position.y = initialGround.point.y + playerHeight;
        isGrounded = true;
    }
    camera.rotation.order = 'YXZ';
    camera.rotation.x = 0;
    camera.rotation.z = 0;

    let moveForward = false;
    let moveBackward = false;
    let moveLeft = false;
    let moveRight = false;

    // Tecla pressionada: liga o movimento correspondente, a corrida e o pulo
    window.addEventListener('keydown', (event) => {
        movementControls(event.keyCode, true);
        isSprinting = event.shiftKey;

        if (event.code === 'Space') {
            event.preventDefault();
            if (!event.repeat && !gamePaused && cameraMode === 'firstPerson') {
                jumpRequested = true;
            }
        }

        if (event.keyCode >= 37 && event.keyCode <= 40) {
            event.preventDefault();
        }
    });
    // Tecla solta: desliga o movimento correspondente e a corrida
    window.addEventListener('keyup', (event) => {
        movementControls(event.keyCode, false);
        isSprinting = event.shiftKey;
    });

    // Liga ou desliga a direção de movimento ligada à tecla (WASD ou setas)
    function movementControls(key, value) {
        switch (key) {
            case 87: // W
            case 38: // Seta para cima
                moveForward = value;
                break;
            case 83: // S
            case 40: // Seta para baixo
                moveBackward = value;
                break;
            case 65: // A
            case 37: // Seta para esquerda
                moveLeft = value;
                break;
            case 68: // D
            case 39: // Seta para direita
                moveRight = value;
                break;
        }
    }

    // Tecla C: alterna a câmera (desativada depois que o jogo termina)
    window.addEventListener("keydown", (event) => {
        if (gameOver) return;
        if (event.key.toLowerCase() === "c") {
            toggleCamera();
        }
    });

    function getMovementHit(position, movement) {
        const movementLength = movement.length();
        const movementDirection = movement.clone().normalize();
        let nearestHit;
        movementRaycaster.far = movementLength + 0.1;

        for (const offset of movementProbeOffsets) {
            movementRaycaster.set(position.clone().add(offset), movementDirection);
            const hit = movementRaycaster.intersectObjects(movementCollisionObjects, true)[0];
            if (hit && (!nearestHit || hit.distance < nearestHit.distance)) {
                nearestHit = hit;
            }
        }

        return nearestHit;
    }

    // Move o player em primeira pessoa: andar/correr com colisão nas paredes, pulo e gravidade
    function moveAnimate(delta) {

        if (gamePaused) return;

        if (cameraMode === "firstPerson") {

            const forward = new THREE.Vector3();
            const right = new THREE.Vector3();
            camera.getWorldDirection(forward);
            forward.y = 0;
            forward.normalize();

            right.crossVectors(new THREE.Vector3(0, 1, 0), forward).normalize();

            const movementSpeed = walkSpeed * (isSprinting ? sprintMultiplier : 1) * (shieldHeld ? shieldWalkMultiplier : 1);
            const desiredMove = new THREE.Vector3();
            if ((moveForward && moveRight) || (moveForward && moveLeft)) desiredMove.addScaledVector(forward, movementSpeed / 2 * delta);
            else if (moveForward) desiredMove.addScaledVector(forward, movementSpeed * delta);

            if ((moveBackward && moveRight) || (moveBackward && moveLeft)) desiredMove.addScaledVector(forward, -movementSpeed / 2 * delta);
            else if (moveBackward) desiredMove.addScaledVector(forward, -movementSpeed * delta);

            if (moveRight) desiredMove.addScaledVector(right, -movementSpeed * delta);
            if (moveLeft) desiredMove.addScaledVector(right, movementSpeed * delta);

            if (desiredMove.lengthSq() > 0) {
                const wallHit = getMovementHit(camera.position, desiredMove);

                if (!wallHit) {
                    camera.position.add(desiredMove);
                } else {
                    const wallNormal = wallHit.face.normal.clone().transformDirection(wallHit.object.matrixWorld).normalize();
                    const horizontalNormal = wallNormal.clone().setY(0).normalize();
                    const wallTangent = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), horizontalNormal).normalize();

                    if (wallTangent.lengthSq() > 0) {
                        const slideDir = wallTangent.dot(desiredMove.clone().setY(0)) >= 0 ? wallTangent : wallTangent.clone().multiplyScalar(-1);
                        const slideVector = slideDir.multiplyScalar(desiredMove.length());
                        const slideHit = getMovementHit(camera.position, slideVector);

                        if (!slideHit) {
                            camera.position.add(slideVector);
                        }
                    }
                }
            }

            raycaster.ray.origin.copy(camera.position);
            const groundHit = raycaster.intersectObjects(walkableSurfaces, false)[0];
            const footHeightAboveGround = groundHit
                ? camera.position.y - playerHeight - groundHit.point.y
                : Infinity;
            const wasGrounded = isGrounded;
            isGrounded = verticalVelocity <= 0 &&
                groundHit !== undefined &&
                (Math.abs(footHeightAboveGround) <= 0.05 ||
                    (wasGrounded && Math.abs(footHeightAboveGround) <= maxStepHeight));

            if (jumpRequested && isGrounded) {
                verticalVelocity = jumpVelocity;
                isGrounded = false;
            }
            jumpRequested = false;

            if (isGrounded) {
                camera.position.y = groundHit.point.y + playerHeight;
                verticalVelocity = 0;
            } else {
                verticalVelocity -= gravity * delta;
                camera.position.y += verticalVelocity * delta;

                if (verticalVelocity <= 0 && groundHit &&
                    camera.position.y - playerHeight <= groundHit.point.y) {
                    camera.position.y = groundHit.point.y + playerHeight;
                    verticalVelocity = 0;
                    isGrounded = true;
                }
            }

        }
    }


    // Atualiza o player a cada quadro: portas, movimento, dardos e troca de armas
    function update(delta) {
        updateDoors(camera, cameraMode);
        if (!gamePaused) {
            moveAnimate(delta);
            updateBullets(delta);
            updateWeapons(delta);
        }
    }

    // Diz se o jogo está rodando em primeira pessoa (sem pausa e sem ter terminado)
    function isActive() {
        return !gamePaused && !gameOver && cameraMode === 'firstPerson';
    }

    // Encerra o jogo (morte ou vitória): para o player, solta o mouse e esconde mira, besta e escudo
    function endGame() {
        if (gameOver) return;

        gameOver = true;
        gamePaused = true;
        shieldHeld = false;
        moveForward = false;
        moveBackward = false;
        moveLeft = false;
        moveRight = false;
        isSprinting = false;
        jumpRequested = false;

        crosshair.style.display = 'none';
        blocker.style.display = 'none';
        gun.visible = false;
        shield.visible = false;
        renderer.domElement.style.cursor = 'auto';
        document.body.style.cursor = 'auto';

        if (controls.isLocked) controls.unlock();
    }

    return { update, isActive, isShieldActive, endGame, startControls };
}
