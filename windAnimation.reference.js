/*
Reference only: the previous tree-leaf wind-animation approach.
This file is intentionally not imported or used by the game.

const WIND_PHASES = 4;
const mixers = [];
const phaseMeshes = [];
const animatedMeshes = [];

const clip = animated.animations[0];
if (clip) {
    for (let phase = 0; phase < WIND_PHASES; phase++) {
        const clone = animated.scene.clone();
        const mixer = new THREE.AnimationMixer(clone);
        mixer.clipAction(clip).play();
        mixer.setTime(clip.duration * phase / WIND_PHASES);
        mixers.push(mixer);
        phaseMeshes.push(listMeshes(clone));
    }
}

const animatable =
    part.meshIndex >= 0 &&
    part.geometry.morphAttributes.position &&
    phaseMeshes.length > 0;
if (animatable) {
    const phases = instances.map((_, i) => i % WIND_PHASES);
    instances.forEach((_, i) => {
        mesh.setMorphAt(i, phaseMeshes[phases[i]][part.meshIndex]);
    });
    animatedMeshes.push({ mesh, meshIndex: part.meshIndex, phases });
}

function update(delta) {
    if (animatedMeshes.length === 0) return;
    for (const mixer of mixers) mixer.update(delta);
    for (const { mesh, meshIndex, phases } of animatedMeshes) {
        for (let i = 0; i < phases.length; i++) {
            mesh.setMorphAt(i, phaseMeshes[phases[i]][meshIndex]);
        }
        mesh.morphTexture.needsUpdate = true;
    }
}
*/
