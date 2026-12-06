import * as THREE from 'three';

export function createSceneShaders(scene) {
    let dayFactor = 1;

    const sky = new THREE.Mesh(
        new THREE.SphereGeometry(950, 24, 12),
        new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            uniforms: {
                uDayFactor: { value: 1 },
                uTime: { value: 0 },
            },
            vertexShader: `
                varying vec3 vPosition;
                void main() {
                    vPosition = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uDayFactor;
                uniform float uTime;
                varying vec3 vPosition;

                float hash(vec3 p) {
                    p = fract(p * 0.3183099 + 0.1);
                    p *= 17.0;
                    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
                }
                float valueNoise(vec3 p) {
                    vec3 cell = floor(p);
                    vec3 f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);

                    float n000 = hash(cell);
                    float n100 = hash(cell + vec3(1.0, 0.0, 0.0));
                    float n010 = hash(cell + vec3(0.0, 1.0, 0.0));
                    float n110 = hash(cell + vec3(1.0, 1.0, 0.0));
                    float n001 = hash(cell + vec3(0.0, 0.0, 1.0));
                    float n101 = hash(cell + vec3(1.0, 0.0, 1.0));
                    float n011 = hash(cell + vec3(0.0, 1.0, 1.0));
                    float n111 = hash(cell + vec3(1.0, 1.0, 1.0));

                    float lower = mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y);
                    float upper = mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y);
                    return mix(lower, upper, f.z);
                }

                void main() {
                    vec3 dir = normalize(vPosition);
                    float horizon = smoothstep(-0.18, 0.42, dir.y);
                    vec3 daySky = mix(vec3(0.72, 0.86, 1.0), vec3(0.05, 0.28, 0.68), horizon);
                    vec3 nightSky = mix(vec3(0.025, 0.035, 0.12), vec3(0.002, 0.008, 0.035), horizon);
                    vec3 color = mix(nightSky, daySky, uDayFactor);

                    vec3 cloudPosition = dir * vec3(9.0, 5.5, 9.0) +
                                         vec3(uTime * 0.010, 0.0, uTime * 0.055);
                    float warp = valueNoise(cloudPosition * 0.45 + vec3(3.2, 7.1, 1.8));
                    cloudPosition += vec3(warp - 0.5, (warp - 0.5) * 0.8, warp - 0.5) * 2.5;
                    float cloudDensity = valueNoise(cloudPosition);
                    float clouds = smoothstep(0.42, 0.68, cloudDensity);
                    clouds *= smoothstep(-0.15, 0.2, dir.y) * 0.34 * uDayFactor;
                    color = mix(color, vec3(0.96, 0.98, 1.0), clouds);

                    float stars = step(0.992, hash(floor(dir * 260.0)));
                    stars *= smoothstep(0.15, 0.8, dir.y) * (1.0 - uDayFactor);
                    gl_FragColor = vec4(color + stars * 0.8, 1.0);
                }
            `,
        })
    );
    sky.name = 'AnimatedDayNightSky';
    sky.renderOrder = -1000;
    sky.userData.noShadows = true;
    scene.add(sky);

    const water = new THREE.Mesh(
        new THREE.PlaneGeometry(400, 600, 32, 48),
        new THREE.ShaderMaterial({
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
            uniforms: {
                uTime: { value: 0 },
            },
            vertexShader: `
                uniform float uTime;
                varying vec3 vWorldPosition;
                varying vec3 vWaterNormal;
                void main() {
                    vec3 p = position;
                    float phaseA = p.x * 0.055 + p.y * 0.035 + uTime * 0.8;
                    float phaseB = p.x * 0.11 - p.y * 0.075 - uTime * 1.15;
                    p.z += sin(phaseA) * 0.42 + sin(phaseB) * 0.16;

                    float slopeX = cos(phaseA) * 0.055 * 0.42 +
                                   cos(phaseB) * 0.11 * 0.16;
                    float slopeY = cos(phaseA) * 0.035 * 0.42 -
                                   cos(phaseB) * 0.075 * 0.16;
                    vWorldPosition = (modelMatrix * vec4(p, 1.0)).xyz;
                    vWaterNormal = normalize(mat3(modelMatrix) * vec3(-slopeX, -slopeY, 1.0));
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uTime;
                varying vec3 vWorldPosition;
                varying vec3 vWaterNormal;
                void main() {
                    vec3 normal = normalize(vWaterNormal);
                    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
                    vec3 lightDirection = normalize(vec3(-0.35, 0.8, 0.3));
                    vec3 halfDirection = normalize(lightDirection + viewDirection);

                    float broadWave = sin(vWorldPosition.x * 0.035 +
                                          vWorldPosition.z * 0.022 - uTime * 0.65);
                    float fineWave = sin((vWorldPosition.x + vWorldPosition.z) * 0.13 +
                                         uTime * 0.9) *
                                     cos((vWorldPosition.x - vWorldPosition.z) * 0.09 -
                                         uTime * 0.75);
                    float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
                    float reflection = pow(max(dot(normal, halfDirection), 0.0), 72.0);
                    float variation = broadWave * 0.5 + fineWave * 0.12;
                    float foam = smoothstep(0.55, 0.85, broadWave * 0.72 + fineWave * 0.38);

                    vec3 deepWater = vec3(0.015, 0.13, 0.22);
                    vec3 sunlitWater = vec3(0.035, 0.34, 0.43);
                    vec3 color = mix(deepWater, sunlitWater, clamp(0.45 + variation, 0.0, 1.0));
                    color = mix(color, vec3(0.22, 0.58, 0.67), fresnel * 0.55);
                    color += vec3(0.65, 0.82, 0.9) * reflection * 0.65;
                    color = mix(color, vec3(0.92, 0.98, 1.0), foam * 0.92);
                    gl_FragColor = vec4(color, mix(0.92, 0.98, foam));
                }
            `,
        })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 6.5;
    water.name = 'AnimatedCastleWater';
    water.userData.noShadows = true;
    scene.add(water);

    return {
        waterSurface: water,
        setDay(isDay) {
            dayFactor = isDay ? 1 : 0;
        },
        update(camera, delta, elapsed) {
            sky.position.copy(camera.position);
            sky.material.uniforms.uTime.value = elapsed;
            sky.material.uniforms.uDayFactor.value = THREE.MathUtils.lerp(
                sky.material.uniforms.uDayFactor.value,
                dayFactor,
                1 - Math.exp(-delta * 2)
            );
            water.material.uniforms.uTime.value += delta * 0.45;
        },
    };
}
