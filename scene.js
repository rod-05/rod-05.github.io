import * as THREE from 'three';
import {
    initRenderer,
    onWindowResize,
} from './util.js';
import { CASTLE_GROUND_HEIGHT, createCastle } from './castle.js';
import { createPlayer } from './player.js';
import { createEnemy, ENEMY_TYPES } from './enemy.js';
import { createProjectileManager } from './enemyProjectiles.js';
import { createKeys } from './key.js';
import { createSceneShaders } from './shaders.js';
import { createPlayerHealth, showEndScreen, formatTime } from './hud.js';
import { createPortal } from './portal.js';
import { createEnvironment } from './environment.js';
import { ORB_TYPES } from './orbTypes.js';
import {
    playBowShotSound,
    playDamageSound,
    playXpOrbSound,
    toggleBackgroundMusic
} from './soundEffects.js';

const loadingScreen = document.getElementById('loading-screen');
const loadingStatus = document.getElementById('loading-status');
const loadingProgress = document.getElementById('loading-progress');
const loadingCount = document.getElementById('loading-count');
const loadingError = document.getElementById('loading-error');
const startButton = document.getElementById('start-button');
const loadingManager = THREE.DefaultLoadingManager;
let assetsReady = false;
let sceneReady = false;
let loadingFailed = false;
let hasStarted = false;

function updateStartAvailability() {
    if (!assetsReady || !sceneReady || loadingFailed || hasStarted) return;
    startButton.disabled = false;
    startButton.textContent = 'START';
}

loadingManager.onStart = (_url, loaded, total) => {
    if (hasStarted) return;
    loadingStatus.textContent = `Carregando recursos (${loaded}/${total})...`;
};
loadingManager.onProgress = (url, loaded, total) => {
    if (hasStarted) return;
    const percent = Math.round((loaded / total) * 100);
    loadingProgress.value = percent;
    loadingCount.textContent = `${percent}% - ${loaded}/${total} recursos`;
    loadingStatus.textContent = `Carregando ${url.split('/').pop()}...`;
};
loadingManager.onError = (url) => {
    loadingFailed = true;
    console.error(`Falha ao carregar recurso: ${url}`);
    if (hasStarted) return;
    loadingStatus.textContent = 'Não foi possível carregar todos os recursos.';
    loadingError.textContent = `Falha ao carregar: ${url}. Verifique a conexão e atualize a página.`;
    loadingError.hidden = false;
    startButton.disabled = true;
    startButton.textContent = 'ERRO NO CARREGAMENTO';
};
loadingManager.onLoad = () => {
    assetsReady = true;
    if (hasStarted || loadingFailed) return;
    loadingProgress.value = 100;
    loadingCount.textContent = '100% - recursos carregados';
    loadingStatus.textContent = 'Tudo pronto. Entre no castelo.';
    updateStartAvailability();
};

const scene = new THREE.Scene();
const renderer = initRenderer();

//luz geral
const ambientLight = new THREE.AmbientLight("rgb(255, 255, 255)", 0.3);
ambientLight.castShadow = false;
scene.add(ambientLight);
//é dia?
let dia = true;
// Cria uma luz direcional que projeta sombras sobre todo o cenário (usada para o dia e para a noite)
function createDirectionalLight(color, intensity, shadowIntensity) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(150, 500, 200);
    light.castShadow = true;
    light.shadow.intensity = shadowIntensity;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.camera.left = -900;
    light.shadow.camera.right = 900;
    light.shadow.camera.top = 900;
    light.shadow.camera.bottom = -900;
    light.shadow.camera.near = 2.0;
    light.shadow.camera.far = 1200;
    light.shadow.camera.updateProjectionMatrix();
    return light;
}
const oppositeLight = new THREE.DirectionalLight("rgb(255, 244, 220)", 0.5);
oppositeLight.position.set(-150, 500, -200);
oppositeLight.castShadow = false;
const dayLight = createDirectionalLight("rgb(255, 244, 220)", 5.0, 0.35);
const nightLight = createDirectionalLight("rgb(61, 75, 79)", 5.0, 1);
dayLight.visible = dia;
nightLight.visible = !dia;
scene.add(dayLight, nightLight, oppositeLight);

const shaders = createSceneShaders(scene);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.5, 1200);
camera.position.set(-5, 5.2 + CASTLE_GROUND_HEIGHT, -5);
camera.lookAt(new THREE.Vector3(-5, 5.2 + CASTLE_GROUND_HEIGHT, -4));
window.addEventListener('resize', () => onWindowResize(camera, renderer), false);

const castle = createCastle(scene);
// ambiente externo: caminho em volta da água, alameda de árvores e plano base (matriz 3x3)
const environment = createEnvironment(scene, CASTLE_GROUND_HEIGHT);
const enemies = [];
const keys = createKeys({
    scene,
    counterElement: document.getElementById('key-count'),
    onCollect: playXpOrbSound
});
const player = createPlayer({
    scene,
    renderer,
    camera,
    walls: castle.walls,
    ramps: castle.ramps,
    plane: castle.plane,
    castleGround: castle.castleGround,
    bridge: castle.bridge,
    centralPlatform: castle.centralPlatform,
    waterSurface: shaders.waterSurface,
    pillarCollisionObjects: castle.pillarCollisionObjects,
    extraGrounds: environment.grounds,
    extraCollisionObjects: environment.collisionObjects,
    updateDoors: castle.updateDoors,
    onShoot: playBowShotSound,
    enemies
});

let gameOver = false;

window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyQ' || event.repeat) return;
    toggleBackgroundMusic();
});
let playTime = 0;

// vida do player e barra de HP; quando zera, o jogo termina com a tela de morte
const playerHealth = createPlayerHealth({
    maxHealth: 100,
    onDeath: () => endGame('death'),
    onDamage: playDamageSound
});

// projéteis disparados pelos inimigos; cada acerto tira 10% da vida (1% com o escudo levantado)
const enemyProjectiles = createProjectileManager({
    scene,
    walls: castle.walls,
    onPlayerHit: () => playerHealth.takeHit(player.isShieldActive())
});

const enemySpawns = [
    { x: -70, y: 60, z: 96, type: ENEMY_TYPES.red, keyType: ORB_TYPES[0].id, defeated: false },
    { x: -62, y: 0, z: 50, type: ENEMY_TYPES.blue, keyType: ORB_TYPES[1].id, defeated: false },
    { x: 67.5, y: 0, z: 50, type: ENEMY_TYPES.red, keyType: ORB_TYPES[2].id, defeated: false },
    { x: 0, y: 0, z: -140, type: ENEMY_TYPES.blue, keyType: ORB_TYPES[3].id, defeated: false },
];

// Tecla K: dá (ou tira) todas as chaves de uma vez, para testes
window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyK' || event.repeat) return;

    keys.toggleAll(enemySpawns.length);
});

// Cria os inimigos que ainda não foram derrotados, nas posições de enemySpawns
function spawnEnemies() {
    for (const spawn of enemySpawns) {
        if (spawn.defeated) continue;

        enemies.push(createEnemy({
            scene,
            walls: castle.walls,
            grounds: [castle.plane, castle.castleGround, castle.bridge, castle.centralPlatform, ...castle.ramps, ...castle.walls, ...environment.grounds],
            position: new THREE.Vector3(spawn.x, spawn.y + 0.2 + CASTLE_GROUND_HEIGHT, spawn.z),
            type: spawn.type,
            projectiles: enemyProjectiles,
            onDeath: (position) => {
                spawn.defeated = true;
                keys.spawn(position, spawn.keyType);
            }
        }));
    }
}

// Remove todos os inimigos e os projéteis que eles deixaram no ar
function removeEnemies() {
    for (const enemy of enemies) enemy.remove();
    enemies.length = 0;
    enemyProjectiles.clear();
}

// Tecla G (debug): liga/desliga o modo invencível; ao desligar, a barra de HP volta ao que era antes
window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyG' || event.repeat || gameOver) return;

    playerHealth.toggleInvincibility();
});

// Tecla H: alterna entre dia e noite; à noite os inimigos aparecem, de dia eles somem
window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyH' || event.repeat || gameOver) return;

    dia = !dia;
    dayLight.visible = dia;
    nightLight.visible = !dia;
    shaders.setDay(dia);

    if (dia) removeEnemies();
    else spawnEnemies();
});

if (!dia) {
    spawnEnemies();
}

// Liga as sombras em todos os objetos visíveis da cena (menos os presos à câmera, como o escudo)
scene.traverse((obj) => {
    if (obj.isMesh && !obj.userData.collisionOnly && !obj.userData.viewModel) {
        obj.castShadow = !obj.userData.noShadows;
        obj.receiveShadow = !obj.userData.noShadows;
    }
});

// portal que abre sobre o piso central quando ele termina de subir; entrar nele vence o jogo
// (criado depois de ligar as sombras para o vórtice transparente não projetar sombra)
const portal = createPortal({
    scene,
    platform: castle.centralPlatform,
    isOpenable: castle.isCentralPlatformRaised,
    onEnter: () => endGame('victory')
});

sceneReady = true;
updateStartAvailability();
startButton.addEventListener('click', () => {
    if (!assetsReady || !sceneReady || loadingFailed || hasStarted) return;
    hasStarted = true;
    startButton.disabled = true;
    loadingScreen.classList.add('dismissed');
    player.startControls();
    render();
});

// Termina o jogo: congela o player e mostra a tela de morte ou de vitória com a opção de reiniciar
function endGame(result) {
    if (gameOver) return;
    gameOver = true;
    player.endGame();

    const defeated = enemySpawns.filter(spawn => spawn.defeated).length;
    const details = [
        `Tempo de jogo: ${formatTime(playTime)}`,
        `Inimigos derrotados: ${defeated} de ${enemySpawns.length}`
    ];

    if (result === 'death') {
        showEndScreen({
            variant: 'death',
            title: 'GAME OVER',
            message: 'Os monstros do castelo foram mais fortes desta vez.',
            details
        });
    } else {
        showEndScreen({
            variant: 'victory',
            title: 'Vitória!',
            message: 'Você atravessou o portal e escapou do castelo.',
            details
        });
    }
}

const clock = new THREE.Timer();

// Laço principal: atualiza player, inimigos, projéteis, chaves, pilares e portal, e desenha a cena
function render() {
    clock.update();
    const delta = clock.getDelta();
    castle.updateTorches(clock);
    shaders.update(camera, delta, clock.getElapsed());
    player.update(delta);
    if (player.isActive()) {
        playTime += delta;
        for (const enemy of enemies) enemy.update(delta, camera.position);
        enemyProjectiles.update(delta, camera.position);
        keys.update(delta, camera.position);
        castle.updatePillars(camera.position, keys.consume, delta);
    }
    // o portal continua girando atrás da tela de vitória
    if (player.isActive() || gameOver) portal.update(delta, camera.position);
    requestAnimationFrame(render);
    renderer.render(scene, camera);
}
