import * as THREE from 'three';
import Fire from '../libs/util/shaders/fire.js';

const FIRE_TEXTURE_PATH = '../assets/textures/fire.png';

export function createTorches(parent, placements) {

    const fireTexture = new THREE.TextureLoader().load(FIRE_TEXTURE_PATH);

    const woodMaterial = new THREE.MeshStandardMaterial({color: 0x4b2d19,roughness: 0.9
    });
    
    const ironMaterial = new THREE.MeshStandardMaterial({
        color: 0x4b4945,
        metalness: 0.65,
        roughness: 0.55
    });
    const shaftGeometry = new THREE.CylinderGeometry(0.09, 0.13, 1.2, 8);
    const cupGeometry = new THREE.CylinderGeometry(0.21, 0.14, 0.22, 8, 1, true);
    const rimGeometry = new THREE.TorusGeometry(0.2, 0.035, 6, 12);
    const fires = [];

    for (const placement of placements) {
        const torch = new THREE.Group();
        torch.position.set(
            placement.x,
            placement.y !== undefined ? placement.y : 0.2,
            placement.z
        );
        torch.rotation.y = placement.rotationY || 0;
        torch.scale.setScalar(placement.wallMounted && !placement.pillarMounted ? 1.85 : 1);
        if (placement.wallMounted && !placement.pillarMounted) {
            torch.position.add(
                new THREE.Vector3(0, 0, placement.towerMounted ? 0.35 : 0.2).applyAxisAngle(
                    new THREE.Vector3(0, 1, 0),
                    torch.rotation.y
                )
            );
        }

        if (placement.wallMounted) {
            const wallMount = new THREE.Mesh(
                new THREE.BoxGeometry(0.8, 0.8, 0.12),
                ironMaterial
            );
            wallMount.position.set(0, 0.55, placement.towerMounted ? -0.19 : -0.12);
            torch.add(wallMount);

            const bracket = new THREE.Mesh(
                new THREE.BoxGeometry(0.12, 0.12, placement.towerMounted ? 0.2 : 0.7),
                ironMaterial
            );
            bracket.position.set(0, 0.55, placement.towerMounted ? -0.1 : -0.32);
            torch.add(bracket);
        }

        const shaft = new THREE.Mesh(shaftGeometry, woodMaterial);
        shaft.position.y = 0.6;
        torch.add(shaft);

        const cup = new THREE.Mesh(cupGeometry, ironMaterial);
        cup.position.y = 1.2;
        torch.add(cup);

        const rim = new THREE.Mesh(rimGeometry, ironMaterial);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 1.31;
        torch.add(rim);

        const fire = new Fire(fireTexture);
        const flameScale = placement.flameScale || { x: 1, y: 3, z: 1 };
        fire.scale.set(flameScale.x, flameScale.y, flameScale.z);
        fire.position.y = 1.31 + flameScale.y / 2;
        fire.material.defines = {
            ...fire.material.defines,
            ITERATIONS: '12',
            OCTIVES: '2'
        };
        fire.material.needsUpdate = true;
        fire.userData.noShadows = true;
        fire.castShadow = false;
        fire.receiveShadow = false;
        torch.add(fire);
        fires.push(fire);

        const light = new THREE.PointLight(0xff8a35, 6.5, 48, 2);
        light.position.y = 1.5;
        torch.add(light);

        parent.add(torch);
    }

    return {
        update(clock) {
            const elapsedTime = clock.getElapsed();
            for (const fire of fires) fire.update(clock, elapsedTime);
        }
    };
}
