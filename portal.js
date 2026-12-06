import * as THREE from 'three';

const ringRadius = 3.5;
const ringTube = 0.35;
const openDuration = 1.6;
const enterRadius = 2.4;
const enterHeight = 8;
const particleCount = 140;
const lightIntensity = 60;

// Desenha num canvas a textura do vórtice: centro claro, braços em espiral e borda transparente
function createSwirlTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const center = size / 2;

    const gradient = context.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0, 'rgba(255, 240, 255, 1)');
    gradient.addColorStop(0.25, 'rgba(200, 120, 255, 0.95)');
    gradient.addColorStop(0.7, 'rgba(90, 30, 200, 0.7)');
    gradient.addColorStop(1, 'rgba(40, 0, 90, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);

    // braços da espiral
    context.lineCap = 'round';
    for (let arm = 0; arm < 5; arm++) {
        const offset = arm * (2 * Math.PI / 5);
        context.beginPath();
        for (let t = 0; t <= 1; t += 0.01) {
            const angle = offset + t * Math.PI * 2.2;
            const radius = t * center * 0.95;
            const x = center + Math.cos(angle) * radius;
            const y = center + Math.sin(angle) * radius;
            if (t === 0) context.moveTo(x, y);
            else context.lineTo(x, y);
        }
        context.strokeStyle = 'rgba(255, 220, 255, 0.55)';
        context.lineWidth = 6;
        context.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function createRingTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, '#48277a');
    gradient.addColorStop(0.5, '#b36aff');
    gradient.addColorStop(1, '#35165f');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.strokeStyle = 'rgba(230, 198, 255, 0.75)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, 12);
    context.lineTo(canvas.width, 12);
    context.moveTo(0, canvas.height - 12);
    context.lineTo(canvas.width, canvas.height - 12);
    context.stroke();

    for (let segment = 0; segment < 16; segment++) {
        const x = (segment + 0.5) * canvas.width / 16;
        const centerY = canvas.height / 2;
        context.strokeStyle = segment % 2 === 0 ? '#b9ffff' : '#ffe1ff';
        context.lineWidth = 4;
        context.lineJoin = 'round';
        context.beginPath();
        context.moveTo(x, centerY - 24);
        context.lineTo(x + 13, centerY);
        context.lineTo(x, centerY + 24);
        context.lineTo(x - 13, centerY);
        context.closePath();
        context.stroke();
        context.beginPath();
        context.arc(x, centerY, 5, 0, Math.PI * 2);
        context.fillStyle = '#ffffff';
        context.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

// Cria o portal (invisível até o piso central terminar de subir) e devolve a função que o atualiza
export function createPortal({ scene, platform, isOpenable, onEnter, facingY = Math.PI / 2 }) {
    const portal = new THREE.Group();
    portal.rotation.y = facingY;
    portal.visible = false;
    scene.add(portal);

    // anel de pedra mágica com brilho próprio
    const ringTexture = createRingTexture();
    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(ringRadius, ringTube, 16, 64),
        new THREE.MeshStandardMaterial({
            map: ringTexture,
            emissiveMap: ringTexture,
            emissive: 0x9b4dff,
            emissiveIntensity: 1.6,
            metalness: 0.6,
            roughness: 0.35
        })
    );
    portal.add(ring);

    // duas camadas do vórtice girando em sentidos opostos
    const swirlTexture = createSwirlTexture();
    const swirlMaterial = new THREE.MeshBasicMaterial({
        map: swirlTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    const swirlGeometry = new THREE.CircleGeometry(ringRadius - ringTube * 0.5, 48);
    const swirlBack = new THREE.Mesh(swirlGeometry, swirlMaterial);
    const swirlFront = new THREE.Mesh(swirlGeometry, swirlMaterial);
    swirlFront.scale.setScalar(0.75);
    swirlFront.position.z = 0.02;
    portal.add(swirlBack, swirlFront);

    // partículas que saem do anel e são sugadas em espiral para o centro
    const particlePositions = new Float32Array(particleCount * 3);
    const particleState = [];
    for (let i = 0; i < particleCount; i++) {
        particleState.push({
            angle: Math.random() * Math.PI * 2,
            radius: Math.random() * ringRadius,
            speed: 0.6 + Math.random() * 0.8
        });
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({
        color: 0xe3c4ff,
        size: 0.18,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    }));
    portal.add(particles);

    // a luz fica na cena desde o início (com intensidade 0) para não recompilar os shaders quando o portal abre
    const light = new THREE.PointLight(0xa66bff, 0, 35);
    scene.add(light);

    const platformPosition = new THREE.Vector3();
    let openProgress = 0;
    let time = 0;
    let entered = false;

    // Coloca o portal em pé no centro do piso central, na altura atual do piso
    function placeOnPlatform() {
        platform.getWorldPosition(platformPosition);
        const platformTop = platformPosition.y + platform.geometry.parameters.height / 2;
        portal.position.set(platformPosition.x, platformTop + ringRadius + ringTube + 0.3, platformPosition.z);
        light.position.copy(portal.position);
    }

    // Curva de abertura com um leve "passar do ponto" no final (easeOutBack)
    function easeOutBack(t) {
        const c = 1.70158;
        return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    }

    // Move as partículas em espiral para dentro e as recoloca no anel quando chegam ao centro
    function animateParticles(delta) {
        for (let i = 0; i < particleCount; i++) {
            const p = particleState[i];
            p.angle += p.speed * 2 * delta;
            p.radius -= p.speed * delta;
            if (p.radius < 0.1) p.radius = ringRadius;

            particlePositions[i * 3] = Math.cos(p.angle) * p.radius;
            particlePositions[i * 3 + 1] = Math.sin(p.angle) * p.radius;
            particlePositions[i * 3 + 2] = Math.sin(p.angle * 3) * 0.15;
        }
        particleGeometry.attributes.position.needsUpdate = true;
    }

    // Diz se o player está dentro do portal (perto do centro e na altura do vão)
    function isPlayerInside(playerPosition) {
        const dx = playerPosition.x - portal.position.x;
        const dz = playerPosition.z - portal.position.z;
        const portalBottom = portal.position.y - ringRadius;
        return Math.hypot(dx, dz) < enterRadius &&
            playerPosition.y > portalBottom &&
            playerPosition.y < portalBottom + enterHeight;
    }

    // Atualiza o portal a cada quadro: abre quando o piso subiu, acompanha o piso, anima e detecta a entrada do player
    function update(delta, playerPosition) {
        if (!portal.visible) {
            if (!isOpenable()) return;
            portal.visible = true;
        }

        // depois de aberto, o portal acompanha o piso (que desce se o player sair de cima dele)
        placeOnPlatform();

        time += delta;
        openProgress = Math.min(1, openProgress + delta / openDuration);
        const scale = Math.max(0.001, easeOutBack(openProgress));
        portal.scale.setScalar(scale);

        swirlBack.rotation.z = -time * 1.2;
        swirlFront.rotation.z = time * 2;
        ring.material.emissiveIntensity = 1.4 + 0.4 * Math.sin(time * 3);
        light.intensity = lightIntensity * openProgress * (0.85 + 0.15 * Math.sin(time * 5));
        animateParticles(delta);

        if (!entered && openProgress > 0.6 && isPlayerInside(playerPosition)) {
            entered = true;
            if (onEnter) onEnter();
        }
    }

    // Diz se o portal já apareceu
    function isOpen() {
        return portal.visible;
    }

    return { update, isOpen };
}
