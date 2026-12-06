import * as THREE from 'three';
import { ORB_TYPES } from './orbTypes.js';

const keyRadius = 0.6;
const floatHeight = 1.5;
const floatAmplitude = 0.4;
const floatSpeed = 2.5;
const pickupRadius = 3;
const pickupHeight = 7;

const keyGeometry = new THREE.SphereGeometry(keyRadius, 24, 16);
const keyMaterials = new Map(ORB_TYPES.map(type => [
    type.id,
    new THREE.MeshPhongMaterial({
        color: type.color,
        emissive: type.emissive,
        emissiveIntensity: 3,
        shininess: 60
    })
]));

function createKeyCounts() {
    return new Map(ORB_TYPES.map(type => [type.id, 0]));
}

function countKeys(counts) {
    return [...counts.values()].reduce((total, count) => total + count, 0);
}

function requireOrbType(typeId) {
    const type = ORB_TYPES.find(candidate => candidate.id === typeId);
    if (!type) throw new Error(`Unknown key type: ${typeId}`);
    return type;
}

export function createKeys({ scene, counterElement, onCollect }) {
    const keys = [];
    const inventory = createKeyCounts();
    const consumedByType = createKeyCounts();
    let collected = 0;
    let consumed = 0;
    let allKeysEnabled = false;
    let debugInventory = null;
    let debugSnapshot = null;
    let totalKeys = null;
    let time = 0;
    const toPlayer = new THREE.Vector3();

    function updateCounter() {
        if (counterElement) counterElement.textContent = collected;
    }
    updateCounter();

    function spawn(position, typeId) {
        const type = requireOrbType(typeId);
        const alreadySpawned = keys.some(key => key.userData.typeId === typeId);
        if (consumedByType.get(typeId) > 0 || inventory.get(typeId) > 0 || alreadySpawned) return;
        if (allKeysEnabled && debugInventory.get(typeId) > 0) return;
        if (totalKeys !== null && consumed + collected + keys.length >= totalKeys) return;

        const key = new THREE.Mesh(keyGeometry, keyMaterials.get(typeId));
        key.add(new THREE.PointLight(type.emissive, 3, 12));
        key.position.copy(position);
        key.userData.baseY = position.y + floatHeight;
        key.userData.phase = Math.random() * Math.PI * 2;
        key.userData.typeId = typeId;
        scene.add(key);
        keys.push(key);
    }

    function update(delta, playerPosition) {
        time += delta;

        for (let i = keys.length - 1; i >= 0; i--) {
            const key = keys[i];

            key.position.y = key.userData.baseY +
                Math.sin(time * floatSpeed + key.userData.phase) * floatAmplitude;

            toPlayer.subVectors(playerPosition, key.position);
            const verticalDistance = Math.abs(toPlayer.y);
            const horizontalDistance = toPlayer.setY(0).length();

            if (horizontalDistance < pickupRadius && verticalDistance < pickupHeight) {
                scene.remove(key);
                keys.splice(i, 1);
                let wasCollected = false;
                const typeId = key.userData.typeId;
                if (!allKeysEnabled && consumedByType.get(typeId) === 0 &&
                    (totalKeys === null || consumed + collected < totalKeys)) {
                    inventory.set(typeId, 1);
                    collected++;
                    wasCollected = true;
                }
                updateCounter();
                if (wasCollected && onCollect) onCollect();
            }
        }
    }

    function toggleAll(keyLimit) {
        totalKeys = Math.max(0, Math.floor(keyLimit));
        if (allKeysEnabled) {
            for (const type of ORB_TYPES) {
                inventory.set(type.id, consumedByType.get(type.id) > 0 ? 0 : debugSnapshot.get(type.id));
            }
            collected = countKeys(inventory);
            debugInventory = null;
            debugSnapshot = null;
        } else {
            debugSnapshot = new Map(inventory);
            debugInventory = createKeyCounts();
            ORB_TYPES.forEach((type, index) => {
                if (index < totalKeys && consumedByType.get(type.id) === 0) debugInventory.set(type.id, 1);
            });
            collected = countKeys(debugInventory);
        }

        allKeysEnabled = !allKeysEnabled;
        updateCounter();
    }

    function getCount() {
        return collected;
    }

    function consume(typeId) {
        requireOrbType(typeId);
        const counts = allKeysEnabled ? debugInventory : inventory;
        if (counts.get(typeId) === 0) return false;

        counts.set(typeId, counts.get(typeId) - 1);
        collected--;
        consumed++;
        consumedByType.set(typeId, consumedByType.get(typeId) + 1);
        updateCounter();
        return true;
    }

    return { spawn, update, getCount, consume, toggleAll };
}
