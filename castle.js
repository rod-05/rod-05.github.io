import * as THREE from 'three';
import { CSG } from './vendor/CSGMesh.js';
import { createGroundPlaneXZ } from './util.js';
import { createTorches } from './torches.js';
import { playDoorCloseSound, playDoorOpenSound, playLevelUpSound } from './soundEffects.js';
import { applyWorldTextureCoordinates, createNoiseTexture, createTerrainMaterials } from './environment.js';
import { ORB_TYPES } from './orbTypes.js';

export const CASTLE_GROUND_HEIGHT = 10;

const BRICK_WIDTH = 4;
const BRICK_HEIGHT = 2;
const BRICKS_PER_TEXTURE = 4;

function forEachBrick(context, canvas, drawBrick) {
    const brickPixelWidth = canvas.width / BRICKS_PER_TEXTURE;
    const brickPixelHeight = canvas.height / BRICKS_PER_TEXTURE;
    const mortar = 3;
    for (let row = 0; row < BRICKS_PER_TEXTURE; row++) {
        const offset = row % 2 === 0 ? 0 : brickPixelWidth / 2;
        for (let column = -1; column < BRICKS_PER_TEXTURE + 1; column++) {
            const x = column * brickPixelWidth - offset;
            const y = row * brickPixelHeight;
            drawBrick(context, x, y, brickPixelWidth, brickPixelHeight, mortar);
        }
    }
}

function createBrickBumpMap() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.fillStyle = 'rgb(35, 35, 35)';
    context.fillRect(0, 0, canvas.width, canvas.height);

    forEachBrick(context, canvas, (brickContext, x, y, brickWidth, brickHeight, mortar) => {
        const width = brickWidth - mortar * 2;
        const height = brickHeight - mortar * 2;
        brickContext.fillStyle = 'rgb(155, 155, 155)';
        brickContext.fillRect(x + mortar, y + mortar, width, height);
        brickContext.fillStyle = 'rgb(205, 205, 205)';
        brickContext.fillRect(x + mortar, y + mortar, width, 2);
        brickContext.fillRect(x + mortar, y + mortar, 2, height);
        brickContext.fillStyle = 'rgb(95, 95, 95)';
        brickContext.fillRect(x + mortar, y + brickHeight - mortar - 2, width, 2);
        brickContext.fillRect(x + brickWidth - mortar - 2, y + mortar, 2, height);
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
}

function createBrickColorMap(grainCanvas) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.fillStyle = 'rgb(195, 195, 195)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const grainPattern = context.createPattern(grainCanvas, 'repeat');

    forEachBrick(context, canvas, (brickContext, x, y, brickWidth, brickHeight, mortar) => {
        brickContext.fillStyle = grainPattern;
        brickContext.fillRect(x + mortar, y + mortar, brickWidth - mortar * 2, brickHeight - mortar * 2);
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export function createWoodTexture({ plankCount = 6, baseShade = 145 } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const context = canvas.getContext('2d');
    const image = context.createImageData(canvas.width, canvas.height);
    const hasPlankSeams = plankCount > 1;
    const plankHeight = hasPlankSeams ? canvas.height / plankCount : canvas.height;
    const plankShades = [-7, 4, -3, 7, -5, 2];
    const grainWarpScale = hasPlankSeams ? 1 : 0.35;
    const grainStrength = hasPlankSeams ? 1 : 0.4;

    for (let y = 0; y < canvas.height; y++) {
        const plankIndex = hasPlankSeams ? Math.floor(y / plankHeight) : 0;
        const plankV = hasPlankSeams ? (y % plankHeight) / plankHeight : y / canvas.height;
        const seamDistance = Math.min(plankV, 1 - plankV);
        const seamShade = hasPlankSeams ? (seamDistance < 0.035 ? -52 : seamDistance < 0.09 ? -16 : 0) : 0;
        for (let x = 0; x < canvas.width; x++) {
            const u = x / canvas.width;
            const warpedV = plankV + grainWarpScale * (0.006 * Math.sin(2 * Math.PI * u * 3) + 0.002 * Math.sin(2 * Math.PI * (u * 11 + plankV * 2)));
            const broadGrain = Math.sin(2 * Math.PI * warpedV * 9);
            const fineGrain = Math.sin(2 * Math.PI * (warpedV * 37 + 0.08 * Math.sin(2 * Math.PI * u * 5)));
            const variation = grainStrength * (3.5 * broadGrain + 1.7 * fineGrain + Math.sin(2 * Math.PI * (u * 17 + plankV * 13)));
            const baseShadeValue = baseShade + (hasPlankSeams ? plankShades[plankIndex] : 0) + seamShade + variation;
            const pixel = (y * canvas.width + x) * 4;
            image.data[pixel] = THREE.MathUtils.clamp(baseShadeValue * 1.15, 0, 255);
            image.data[pixel + 1] = THREE.MathUtils.clamp(baseShadeValue * 0.72, 0, 255);
            image.data[pixel + 2] = THREE.MathUtils.clamp(baseShadeValue * 0.39, 0, 255);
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

function createPedestalTexture(type, variant) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const color = `#${type.color.toString(16).padStart(6, '0')}`;
    const background = context.createLinearGradient(0, 0, size, size);
    background.addColorStop(0, '#403b49');
    background.addColorStop(1, '#1c1924');
    context.fillStyle = background;
    context.fillRect(0, 0, size, size);

    context.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    context.lineWidth = 3;
    context.strokeRect(16, 16, size - 32, size - 32);
    context.strokeStyle = color;
    context.lineWidth = 6;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.beginPath();
    if (variant === 0) {
        context.arc(128, 128, 46, 0, Math.PI * 2);
        context.moveTo(128, 75);
        context.lineTo(128, 177);
        context.moveTo(103, 128);
        context.lineTo(153, 128);
        context.arc(128, 190, 8, 0, Math.PI * 2);
    } else if (variant === 1) {
        context.moveTo(128, 68);
        context.lineTo(184, 128);
        context.lineTo(128, 188);
        context.lineTo(72, 128);
        context.closePath();
        context.moveTo(128, 96);
        context.lineTo(128, 160);
        context.moveTo(96, 128);
        context.lineTo(160, 128);
    } else if (variant === 2) {
        context.moveTo(128, 65);
        context.lineTo(183, 166);
        context.lineTo(73, 166);
        context.closePath();
        context.moveTo(128, 104);
        context.lineTo(128, 166);
        context.moveTo(101, 140);
        context.lineTo(155, 140);
    } else {
        context.arc(128, 128, 46, 0, Math.PI * 2);
        context.moveTo(128, 73);
        context.lineTo(128, 183);
        context.moveTo(73, 128);
        context.lineTo(183, 128);
        context.moveTo(91, 91);
        context.lineTo(165, 165);
        context.moveTo(165, 91);
        context.lineTo(91, 165);
    }
    context.stroke();

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

function applyDoorWoodUVs(geometry) {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const uvs = geometry.getAttribute('uv');
    if (!positions || !normals || !uvs) return;

    const woodGrainScale = 16;
    const doorPlankScale = 20;
    const normal = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
        normal.fromBufferAttribute(normals, i);
        const normalX = Math.abs(normal.x);
        const normalY = Math.abs(normal.y);
        const normalZ = Math.abs(normal.z);
        const x = positions.getX(i);
        const y = positions.getY(i);
        const z = positions.getZ(i);

        if (normalZ > normalX && normalZ > normalY) {
            uvs.setXY(i, y / woodGrainScale, x / doorPlankScale);
        } else if (normalX > normalY && normalX > normalZ) {
            uvs.setXY(i, y / woodGrainScale, z / doorPlankScale);
        } else {
            uvs.setXY(i, x / doorPlankScale, z / woodGrainScale);
        }
    }
    uvs.needsUpdate = true;
}

function applyBrickUVs(mesh, castleWorldToLocal) {
    const geometry = mesh.geometry;
    const cylinderRadius = mesh.userData.brickRadius;
    if (cylinderRadius && geometry.index) {
        // Split shared vertices so each side of the cylinder's UV seam can unwrap independently.
        const nonIndexedGeometry = geometry.toNonIndexed();
        nonIndexedGeometry.userData = { ...geometry.userData };
        mesh.geometry = nonIndexedGeometry;
        return applyBrickUVs(mesh, castleWorldToLocal);
    }

    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const uvs = geometry.getAttribute('uv');
    if (!positions || !normals || !uvs) return false;
    const hasCutoutMaterial = Array.isArray(mesh.material) && mesh.material.length === 3 && geometry.groups.some(group => group.materialIndex === 1);
    const index = geometry.getIndex();
    const textureWorldWidth = BRICK_WIDTH * BRICKS_PER_TEXTURE;
    const textureWorldHeight = BRICK_HEIGHT * BRICKS_PER_TEXTURE;
    const meshToCastle = new THREE.Matrix4().multiplyMatrices(castleWorldToLocal, mesh.matrixWorld);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(meshToCastle);
    const wallTangent = new THREE.Vector3(1, 0, 0).transformDirection(meshToCastle);
    const tangentIsX = Math.abs(wallTangent.x) >= Math.abs(wallTangent.z);
    const hasWallProjection = mesh.userData.brickWallSurface || geometry.userData.brickWallSurface;
    const position = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const cutoutVertices = new Set();
    const curvedCutoutUvs = new Map();
    if (hasCutoutMaterial) {
        const linearMatrix = new THREE.Matrix3().setFromMatrix4(meshToCastle);
        const positionA = new THREE.Vector3();
        const positionB = new THREE.Vector3();
        const positionC = new THREE.Vector3();
        const edgeA = new THREE.Vector3();
        const edgeB = new THREE.Vector3();
        const derivativeU = new THREE.Vector3();
        const derivativeV = new THREE.Vector3();
        const depthAxis = new THREE.Vector3();
        const sourceUvA = new THREE.Vector2();
        const sourceUvB = new THREE.Vector2();
        const sourceUvC = new THREE.Vector2();
        const worldPosition = new THREE.Vector3();
        for (const group of geometry.groups) {
            if (group.materialIndex !== 1 && group.materialIndex !== 2) continue;
            for (let i = group.start; i < group.start + group.count; i += 3) {
                const vertices = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
                if (group.materialIndex === 1) {
                    for (const vertex of vertices) cutoutVertices.add(vertex);
                    continue;
                }

                positionA.fromBufferAttribute(positions, vertices[0]);
                positionB.fromBufferAttribute(positions, vertices[1]);
                positionC.fromBufferAttribute(positions, vertices[2]);
                sourceUvA.fromBufferAttribute(uvs, vertices[0]);
                sourceUvB.fromBufferAttribute(uvs, vertices[1]);
                sourceUvC.fromBufferAttribute(uvs, vertices[2]);
                const duA = sourceUvB.x - sourceUvA.x;
                const dvA = sourceUvB.y - sourceUvA.y;
                const duB = sourceUvC.x - sourceUvA.x;
                const dvB = sourceUvC.y - sourceUvA.y;
                const determinant = duA * dvB - duB * dvA;
                if (Math.abs(determinant) < 1e-10) throw new Error('Curved cutout triangle has degenerate UVs');

                edgeA.subVectors(positionB, positionA);
                edgeB.subVectors(positionC, positionA);
                derivativeU.copy(edgeA).multiplyScalar(dvB).addScaledVector(edgeB, -dvA).divideScalar(determinant).applyMatrix3(linearMatrix);
                derivativeV.copy(edgeB).multiplyScalar(duA).addScaledVector(edgeA, -duB).divideScalar(determinant).applyMatrix3(linearMatrix);
                const arcLengthPerUv = derivativeU.length();
                depthAxis.copy(derivativeV);
                if (arcLengthPerUv === 0 || depthAxis.lengthSq() === 0) throw new Error('Curved cutout triangle has invalid world dimensions');
                depthAxis.normalize();

                for (const vertex of vertices) {
                    worldPosition.fromBufferAttribute(positions, vertex).applyMatrix4(meshToCastle);
                    const u = uvs.getX(vertex) * arcLengthPerUv / textureWorldWidth;
                    const v = worldPosition.dot(depthAxis) / textureWorldHeight;
                    curvedCutoutUvs.set(vertex, [u, v]);
                }
            }
        }
    }

    for (let i = 0; i < positions.count; i++) {
        const curvedUv = curvedCutoutUvs.get(i);
        if (curvedUv) {
            uvs.setXY(i, curvedUv[0], curvedUv[1]);
            continue;
        }
        position.fromBufferAttribute(positions, i).applyMatrix4(meshToCastle);
        normal.fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
        const x = position.x;
        const y = position.y;
        const z = position.z;
        const normalX = Math.abs(normal.x);
        const normalY = Math.abs(normal.y);
        const normalZ = Math.abs(normal.z);
        if (cylinderRadius && !cutoutVertices.has(i) && !(normalY > normalX && normalY > normalZ)) {
            const cylinderX = positions.getX(i);
            const cylinderZ = positions.getZ(i);
            const angle = Math.atan2(cylinderZ, cylinderX);
            const vertexRadius = Math.hypot(cylinderX, cylinderZ);
            const cylinderTextureRepeat = Math.round((Math.PI * 2 * vertexRadius) / textureWorldWidth);
            const u = (angle / (Math.PI * 2) + 0.5) * cylinderTextureRepeat;
            uvs.setXY(i, u, positions.getY(i) / textureWorldHeight);
            continue;
        }

        const wallNormal = tangentIsX ? normalZ : normalX;
        if (hasWallProjection && y < 61 && normalY > 0.05 && normalY < 0.999 && wallNormal < 0.05) {
            const tangentPosition = tangentIsX ? x : z;
            uvs.setXY(i, y / textureWorldHeight, tangentPosition / textureWorldWidth);
            continue;
        }

        if (normalY > normalX && normalY > normalZ) {
            uvs.setXY(i, x / textureWorldWidth, z / textureWorldHeight);
        } else if (normalX > normalZ) {
            uvs.setXY(i, z / textureWorldWidth, y / textureWorldHeight);
        } else {
            uvs.setXY(i, x / textureWorldWidth, y / textureWorldHeight);
        }
    }

    if (cylinderRadius && !index) {
        for (const group of geometry.groups) {
            if (group.materialIndex !== 0) continue;
            for (let i = group.start; i < group.start + group.count; i += 3) {
                const vertices = [i, i + 1, i + 2];
                const vertexRadii = vertices.map(vertex => Math.hypot(positions.getX(vertex), positions.getZ(vertex)));
                if (vertexRadii.some(radius => radius < cylinderRadius * 0.7)) continue;
                if (vertices.some(vertex => Math.abs(normals.getY(vertex)) > 0.05)) continue;

                const cylinderTextureRepeat = Math.round((Math.PI * 2 * (vertexRadii[0] + vertexRadii[1] + vertexRadii[2]) / 3) / textureWorldWidth);
                const vertexUs = vertices.map(vertex => uvs.getX(vertex));
                if (Math.max(...vertexUs) - Math.min(...vertexUs) <= cylinderTextureRepeat / 2) continue;

                for (const vertex of vertices) {
                    if (uvs.getX(vertex) < cylinderTextureRepeat / 2) uvs.setX(vertex, uvs.getX(vertex) + cylinderTextureRepeat);
                }
            }
        }
    }

    uvs.needsUpdate = true;
    if (Array.isArray(mesh.material) && !hasCutoutMaterial) return false;

    const elementCount = index ? index.count : positions.count;
    const sourceGroups = hasCutoutMaterial ? geometry.groups : [{ start: 0, count: elementCount, materialIndex: 0 }];
    const materialGroups = [];
    let groupStart = 0;
    let groupMaterial = null;
    let hasTopFaces = false;
    for (const sourceGroup of sourceGroups) {
        for (let i = sourceGroup.start; i < sourceGroup.start + sourceGroup.count; i += 3) {
            const vertexA = index ? index.getX(i) : i;
            const vertexB = index ? index.getX(i + 1) : i + 1;
            const vertexC = index ? index.getX(i + 2) : i + 2;
            const isCutoutFace = sourceGroup.materialIndex === 1 || sourceGroup.materialIndex === 2;
            const isTopFace = !isCutoutFace && [vertexA, vertexB, vertexC].every(vertex => normal.fromBufferAttribute(normals, vertex).applyMatrix3(normalMatrix).normalize().y > 0.999);
            const material = isCutoutFace ? 1 : isTopFace ? (hasCutoutMaterial ? 2 : 1) : 0;
            hasTopFaces = hasTopFaces || isTopFace;
            if (groupMaterial !== null && material !== groupMaterial) {
                materialGroups.push({ start: groupStart, count: i - groupStart, materialIndex: groupMaterial });
                groupStart = i;
            }
            groupMaterial = material;
        }
    }
    if (groupMaterial !== null) materialGroups.push({ start: groupStart, count: elementCount - groupStart, materialIndex: groupMaterial });
    if (!hasTopFaces) return false;

    geometry.clearGroups();
    for (const group of materialGroups) geometry.addGroup(group.start, group.count, group.materialIndex);
    return true;
}

export function createCastle(scene) {
    const walls = [];
    const ramps = [];
    const externalGroundedStructures = [];

    function extendDownToGround(mesh) {
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.computeBoundingBox();

        const geometryHeight = mesh.geometry.boundingBox.max.y - mesh.geometry.boundingBox.min.y;
        mesh.geometry.scale(1, (geometryHeight + CASTLE_GROUND_HEIGHT + 0.1) / geometryHeight, 1);
        mesh.geometry.translate(0, -(CASTLE_GROUND_HEIGHT + 0.1) / 2, 0);
    }

    // create the ground plane
    const plane = createGroundPlaneXZ(400, 600);
    scene.add(plane);

    const castleRoot = new THREE.Group();
    scene.add(castleRoot);

    //castle materials
    const brickBumpMap = createBrickBumpMap();
    const brickGrainCanvas = createNoiseTexture('rgb(245, 245, 245)', 0.12, 1, 1, 29).image;
    const brickColorMap = createBrickColorMap(brickGrainCanvas);
    const castleDarkGrainMap = createNoiseTexture('rgb(112, 112, 112)', 0.25, 2, 1, 13);
    const castleLightGrainMap = createNoiseTexture('rgb(177, 174, 174)', 0.25, 2, 1, 19);
    const castleWoodTexture = createWoodTexture();
    const castleWoodMaterial = new THREE.MeshLambertMaterial({ map: castleWoodTexture });
    const castleStairGrainMap = createNoiseTexture('rgb(145, 91, 47)', 0.25, 1, 1, 23);
    const castleStairMaterial = new THREE.MeshLambertMaterial({ map: castleStairGrainMap });
    const castleGroundGrainMap = createNoiseTexture('rgb(177, 174, 174)', 0.25, 1, 1, 19);
    var castleMaterial = new THREE.MeshLambertMaterial({ color: "rgb(112, 112, 112)", map: brickColorMap, bumpMap: brickBumpMap, bumpScale: 0.12 });
    var castleMaterial2 = new THREE.MeshLambertMaterial({ color: "rgb(177, 174, 174)", map: brickColorMap, bumpMap: brickBumpMap, bumpScale: 0.12 });
    const castleTopMaterial = new THREE.MeshLambertMaterial({ map: castleDarkGrainMap });
    const castleMaterial2Top = new THREE.MeshLambertMaterial({ map: castleLightGrainMap });
    const castleCutoutMaterial = new THREE.MeshLambertMaterial({ map: castleDarkGrainMap });
    const castleMaterial2Cutout = new THREE.MeshLambertMaterial({ map: castleLightGrainMap });
    const castleMaterial2CutoutFaces = [castleMaterial2, castleMaterial2Cutout, castleMaterial2Cutout];
    const castleMaterial2DoorPositiveZFaces = [castleMaterial2, castleMaterial2, castleMaterial2Top, castleMaterial2, castleMaterial2Cutout, castleMaterial2];
    const castleMaterial2DoorNegativeZFaces = [castleMaterial2, castleMaterial2, castleMaterial2Top, castleMaterial2, castleMaterial2, castleMaterial2Cutout];
    const castleMaterial2DoorHeaderFaces = [castleMaterial2, castleMaterial2, castleMaterial2Top, castleMaterial2Cutout, castleMaterial2, castleMaterial2];
    const castleMaterial2RightGatePassageFaces = [castleMaterial2, castleMaterial2Cutout, castleMaterial2Top, castleMaterial2, castleMaterial2, castleMaterial2Cutout];
    const castleMaterial2LeftGatePassageFaces = [castleMaterial2Cutout, castleMaterial2, castleMaterial2Top, castleMaterial2, castleMaterial2, castleMaterial2Cutout];
    const castleMaterial2LeftGatePillarFaces = [castleMaterial2Cutout, castleMaterial2, castleMaterial2Top, castleMaterial2, castleMaterial2, castleMaterial2];
    const castleMaterial2RightGatePillarFaces = [castleMaterial2, castleMaterial2Cutout, castleMaterial2Top, castleMaterial2, castleMaterial2, castleMaterial2];
    const towerMerlonMaterials = [castleMaterial, castleMaterial, castleTopMaterial, castleMaterial, castleMaterial, castleMaterial];
    const { grassMaterial: externalGrassMaterial, pathMaterial: externalPathMaterial } = createTerrainMaterials();
    const slitLowerHeight = 10;
    const towerRadius = 25;
    const towerInteriorRadius = 20;
    const wallTop = 60;

    function createArchedSlit(centerX, centerZ, rotationY, wallDepth, springY = 24) {
        const cutterDepth = wallDepth + 2;

        const lowerOpening = new THREE.Mesh(new THREE.BoxGeometry(7, slitLowerHeight, cutterDepth));
        lowerOpening.position.set(centerX, springY - slitLowerHeight / 2, centerZ);
        lowerOpening.rotation.y = rotationY;
        lowerOpening.updateMatrix();

        const roundedTop = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, cutterDepth, 32));
        roundedTop.position.set(centerX, springY, centerZ);
        const depthRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
        roundedTop.quaternion.copy(depthRotation);
        roundedTop.updateMatrix();

        return CSG.fromMesh(lowerOpening, 1).union(CSG.fromMesh(roundedTop, 2));
    }

    function createArchedOpening(centerX, centerZ, width, bottomY, springY, wallDepth) {
        const cutterDepth = wallDepth + 2;
        const radius = width / 2;
        const lowerHeight = springY - bottomY;

        const lowerOpening = new THREE.Mesh(new THREE.BoxGeometry(width, lowerHeight, cutterDepth));
        lowerOpening.position.set(centerX, bottomY + lowerHeight / 2, centerZ);
        lowerOpening.updateMatrix();

        const roundedTop = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, cutterDepth, 32));
        roundedTop.position.set(centerX, springY, centerZ);
        roundedTop.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
        roundedTop.updateMatrix();

        return CSG.fromMesh(lowerOpening, 1).union(CSG.fromMesh(roundedTop, 2));
    }

    function createMeshWithArchedSlitAndDoorway(mesh, centerX, centerZ, springY, wallDepth, smoothDoorwaySides = false) {
        mesh.updateMatrix();
        const slit = createArchedSlit(centerX, centerZ, 0, wallDepth, springY);
        const doorway = createArchedOpening(centerX, centerZ, 20, -10.1, 20, wallDepth);
        const openings = slit.union(doorway);
        const structureCSG = CSG.fromMesh(mesh, 0).subtract(openings);
        if (smoothDoorwaySides) {
            for (const polygon of structureCSG.polygons) {
                if (polygon.shared !== 0 || Math.abs(polygon.plane.normal.x) < 0.99) continue;
                const centerX = polygon.vertices.reduce((sum, vertex) => sum + vertex.pos.x, 0) / polygon.vertices.length;
                if (Math.abs(Math.abs(centerX) - 10) < 0.01) polygon.shared = 1;
            }
        }
        const result = CSG.toMesh(structureCSG, new THREE.Matrix4());
        const cutoutMaterial = mesh.material === castleMaterial ? castleCutoutMaterial : castleMaterial2Cutout;
        result.material = [mesh.material, cutoutMaterial, cutoutMaterial];
        result.userData.brickWallSurface = true;
        return result;
    }

    function createWallWithSlits(geometry, slitPositions, openingSide = 0) {
        const base = new THREE.Mesh(geometry);
        base.updateMatrix();
        let wallCSG = CSG.fromMesh(base, 0);
        if (slitPositions.length === 0) {
            return CSG.toMesh(wallCSG, new THREE.Matrix4()).geometry;
        }

        const slitCSG = slitPositions.map(slitX => createArchedSlit(slitX, 0, 0, geometry.parameters.depth)).reduce((union, slit) => union.union(slit));
        wallCSG = wallCSG.subtract(slitCSG);
        if (openingSide !== 0) {
            for (const polygon of wallCSG.polygons) {
                if (polygon.shared !== 0 || polygon.plane.normal.x * openingSide < 0.99) continue;
                const centerX = polygon.vertices.reduce((sum, vertex) => sum + vertex.pos.x, 0) / polygon.vertices.length;
                if (Math.abs(centerX - openingSide * geometry.parameters.width / 2) < 0.01) polygon.shared = 1;
            }
        }
        const wallGeometryWithSlits = CSG.toMesh(wallCSG, new THREE.Matrix4()).geometry;
        wallGeometryWithSlits.userData.brickWallSurface = true;
        return wallGeometryWithSlits;
    }

    function createTowerSlits() {
        return createArchedSlit(22, 0, Math.PI / 2, towerRadius * 2, 30).union(createArchedSlit(0, 22, 0, towerRadius * 2, 30));
    }

    function createWallMerlons(position, length, wallDepth, wallTop, rotationY = 0, merlonQuantity = null, depthSide = 1, innerMerlonsToRemove = 0, innerMerlonAtPositiveEnd = true, longitudinalOffset = 0, excludedOffsets = [], strictExcludedOffsets = []) {
        const quantity = merlonQuantity ?? Math.max(1, Math.floor(length / (8 + 8)));
        const merlonGeometry = new THREE.BoxGeometry(8, 8, wallDepth / 2);

        for (let i = 0; i < quantity; i++) {
            const isInnerMerlon = innerMerlonAtPositiveEnd
                ? i >= quantity - innerMerlonsToRemove
                : i < innerMerlonsToRemove;
            if (isInnerMerlon) continue;

            const offset = (i - (quantity - 1) / 2) * (length / quantity) + longitudinalOffset;
            const merlonOffset = offset - longitudinalOffset;
            const overlapsOpening = excludedOffsets.some(([start, end]) => {
                const extraMerlonClearance = end - start > 8 * 2
                    ? 8
                    : 0;
                const openingStart = start + extraMerlonClearance;
                const openingEnd = end - extraMerlonClearance;
                return merlonOffset + 8 / 2 >= openingStart &&
                    merlonOffset - 8 / 2 <= openingEnd;
            }) || strictExcludedOffsets.some(([start, end]) =>
                merlonOffset + 8 / 2 >= start &&
                merlonOffset - 8 / 2 <= end
            );
            if (overlapsOpening) continue;
            const merlon = new THREE.Mesh(merlonGeometry, castleMaterial2);
            merlon.position.set(position.x + Math.cos(rotationY) * offset + Math.sin(rotationY) * wallDepth / 4 * depthSide, wallTop + 8 / 2, position.z - Math.sin(rotationY) * offset + Math.cos(rotationY) * wallDepth / 4 * depthSide);
            merlon.rotation.y = rotationY;
            castleRoot.add(merlon);
            walls.push(merlon);
        }
    }

    function createTowerMerlons(tower, radius, towerTop, merlonQuantity = 12) {
        for (let i = 0; i < merlonQuantity; i++) {
            const angle = (i / merlonQuantity) * Math.PI * 2 + tower.rotation.y;
            const merlon = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 8), towerMerlonMaterials);
            merlon.position.set(tower.position.x + Math.cos(angle) * radius, towerTop + 8 / 2, tower.position.z + Math.sin(angle) * radius);
            merlon.rotation.y = Math.PI / 2 - angle;
            castleRoot.add(merlon);
            walls.push(merlon);
        }
    }

    function createTower(position, xPassageThickness, zPassageThickness, rotationY = 0) {
        const extensionScale = (90 + CASTLE_GROUND_HEIGHT + 0.1) / 90;
        const openingBottom = (wallTop + 0.1 - position.y + (CASTLE_GROUND_HEIGHT + 0.1) / 2) / extensionScale;
        const towerGeometry = new THREE.CylinderGeometry(towerRadius, towerRadius, 90, 32);
        const towerBase = new THREE.Mesh(towerGeometry, castleMaterial);
        towerBase.updateMatrix();

        let towerCSG = CSG.fromMesh(towerBase, 0);
        const towerTop = towerGeometry.parameters.height / 2;
        const interiorOpeningHeight = towerTop - openingBottom + 0.2;
        const towerInterior = new THREE.Mesh(new THREE.CylinderGeometry(towerInteriorRadius, towerInteriorRadius, interiorOpeningHeight, 32));
        towerInterior.position.y = (openingBottom + towerTop) / 2 + 0.1;
        towerInterior.updateMatrix();
        towerCSG = towerCSG.subtract(CSG.fromMesh(towerInterior, 0));

        const xOpeningLength = 25.2 + zPassageThickness / 2;
        const zOpeningLength = 25.2 + xPassageThickness / 2;

        const xOpening = new THREE.Mesh(new THREE.BoxGeometry(xOpeningLength, 20, xPassageThickness + 0.2));
        xOpening.position.set(-25.2 + xOpeningLength / 2, openingBottom + 20 / 2, 0);
        xOpening.updateMatrix();
        let openingCSG = CSG.fromMesh(xOpening, 1);

        const zOpening = new THREE.Mesh(new THREE.BoxGeometry(zPassageThickness + 0.2, 20, zOpeningLength));
        zOpening.position.set(0, openingBottom + 20 / 2, -25.2 + zOpeningLength / 2);
        zOpening.updateMatrix();
        openingCSG = openingCSG.union(CSG.fromMesh(zOpening, 1));

        openingCSG = openingCSG.union(createTowerSlits());
        towerCSG = towerCSG.subtract(openingCSG);
        const tower = CSG.toMesh(towerCSG, new THREE.Matrix4());
        tower.material = [castleMaterial, castleCutoutMaterial, castleCutoutMaterial];
        tower.position.copy(position);
        tower.rotation.y = rotationY;
        tower.userData.brickRadius = towerRadius;
        return tower;
    }

    function createWallPassageBlock(geometry, position, passageAxis, wallThickness, passageOffset, slit) {
        const extensionScale = (geometry.parameters.height + CASTLE_GROUND_HEIGHT + 0.1) / geometry.parameters.height;
        const openingBottom = (59.5 - position.y + (CASTLE_GROUND_HEIGHT + 0.1) / 2) / extensionScale;
        const openingGeometry = passageAxis === 'x'
            ? new THREE.BoxGeometry(geometry.parameters.width + 0.2, 20, wallThickness + 0.2)
            : new THREE.BoxGeometry(wallThickness + 0.2, 20, geometry.parameters.depth + 0.2);
        const opening = new THREE.Mesh(openingGeometry);
        if (passageAxis === 'x') opening.position.z = passageOffset;
        else opening.position.x = passageOffset;
        opening.position.y = openingBottom + 20 / 2;
        opening.updateMatrix();

        let openingCSG = CSG.fromMesh(opening, 1);
        if (slit) {
            openingCSG = openingCSG.union(createArchedSlit(slit.x, slit.z, slit.rotationY, slit.wallDepth, slit.springY));
        }

        const base = new THREE.Mesh(geometry, castleMaterial);
        base.updateMatrix();
        const block = CSG.toMesh(CSG.fromMesh(base, 0).subtract(openingCSG), new THREE.Matrix4());
        block.material = [castleMaterial, castleCutoutMaterial, castleCutoutMaterial];
        block.position.copy(position);
        block.userData.brickWallSurface = true;
        return block;
    }

    // create towers
    //
    let tower = createTower(new THREE.Vector3(100.0, 45, 100.0), 15, 15);
    externalGroundedStructures.push(tower);
    castleRoot.add(tower);
    walls.push(tower);
    createTowerMerlons(tower, 25, 90);

    tower = createTower(new THREE.Vector3(-100.0, 45, 100.0), 15, 15, -Math.PI / 2);
    externalGroundedStructures.push(tower);
    castleRoot.add(tower);
    walls.push(tower);
    createTowerMerlons(tower, 25, 90);

    tower = createTower(new THREE.Vector3(100.0, 45, -100.0), 10, 25, Math.PI / 2);
    externalGroundedStructures.push(tower);
    castleRoot.add(tower);
    walls.push(tower);
    createTowerMerlons(tower, 25, 90);

    tower = createTower(new THREE.Vector3(-100.0, 45, -100.0), 25, 15, Math.PI);
    externalGroundedStructures.push(tower);
    castleRoot.add(tower);
    walls.push(tower);
    createTowerMerlons(tower, 25, 90);
    //
    //end towers

    // create walls
    //
    var wallGeometry = new THREE.BoxGeometry(215, 60, 15);
    var rightWallGeometry = new THREE.BoxGeometry(127.5, 60, 15);
    var rightWallGeometry2 = new THREE.BoxGeometry(50, 60, 10);
    var rightWallGeometry3 = new THREE.BoxGeometry(45, 60, 10);

    let backWall = new THREE.Mesh(createWallWithSlits(wallGeometry, [-70, -27, 27, 70]), castleMaterial2CutoutFaces);
    backWall.position.set(0.0, wallGeometry.parameters.height / 2, 100.0);
    externalGroundedStructures.push(backWall);
    castleRoot.add(backWall);
    walls.push(backWall);
    createWallMerlons(backWall.position, wallGeometry.parameters.width, wallGeometry.parameters.depth, wallGeometry.parameters.height, 0, null, 1, 0, true, 0, [[-25, 25]], [[-107.5, -75], [75, 107.5]]);

    let frontWallGeometry = new THREE.BoxGeometry(97.5, 60, 25);
    let frontWallLeft = new THREE.Mesh(createWallWithSlits(frontWallGeometry, [-8, 15], 1), castleMaterial2CutoutFaces);
    frontWallLeft.position.set(-58.75, frontWallGeometry.parameters.height / 2, -100.0);
    externalGroundedStructures.push(frontWallLeft);
    castleRoot.add(frontWallLeft);
    walls.push(frontWallLeft);
    createWallMerlons(frontWallLeft.position, frontWallGeometry.parameters.width, frontWallGeometry.parameters.depth, frontWallGeometry.parameters.height, 0, null, -1, 2, true, 6, [], [[-48.75, -20]]);

    let frontWallRight = new THREE.Mesh(createWallWithSlits(frontWallGeometry, [-15, 8], -1), castleMaterial2CutoutFaces);
    frontWallRight.position.set(58.75, frontWallGeometry.parameters.height / 2, -100.0);
    externalGroundedStructures.push(frontWallRight);
    castleRoot.add(frontWallRight);
    walls.push(frontWallRight);
    createWallMerlons(frontWallRight.position, frontWallGeometry.parameters.width, frontWallGeometry.parameters.depth, frontWallGeometry.parameters.height, 0, null, -1, 2, false, -6, [], [[20, 48.75]]);

    let leftWalls = new THREE.Mesh(createWallWithSlits(wallGeometry, [-45, 45]), castleMaterial2CutoutFaces);
    leftWalls.rotation.y = Math.PI / 2;
    leftWalls.position.set(-100.0, wallGeometry.parameters.height / 2, 0.0);
    externalGroundedStructures.push(leftWalls);
    castleRoot.add(leftWalls);
    walls.push(leftWalls);
    createWallMerlons(leftWalls.position, wallGeometry.parameters.width, wallGeometry.parameters.depth, wallGeometry.parameters.height, leftWalls.rotation.y, null, -1, 0, true, 0, [[-25, 25]], [[-107.5, -75], [75, 107.5]]);

    let rightWall = new THREE.Mesh(createWallWithSlits(rightWallGeometry, [0]), castleMaterial2CutoutFaces);
    rightWall.rotation.y = Math.PI / 2;
    rightWall.position.set(100.0, wallGeometry.parameters.height / 2, 43.75);
    externalGroundedStructures.push(rightWall);
    castleRoot.add(rightWall);
    walls.push(rightWall);
    createWallMerlons(rightWall.position, rightWallGeometry.parameters.width, rightWallGeometry.parameters.depth, rightWallGeometry.parameters.height, rightWall.rotation.y, null, 1, 0, true, 0, [[23.75, 63.75]], [[-63.75, -38.75]]);

    let rightWall2 = new THREE.Mesh(createWallWithSlits(rightWallGeometry2, [0]), castleMaterial2CutoutFaces);
    rightWall2.rotation.y = Math.PI / 2;
    rightWall2.position.set(110.0, wallGeometry.parameters.height / 2, -40.0);
    externalGroundedStructures.push(rightWall2);
    castleRoot.add(rightWall2);
    walls.push(rightWall2);
    createWallMerlons(rightWall2.position, rightWallGeometry2.parameters.width, rightWallGeometry2.parameters.depth, rightWallGeometry2.parameters.height, rightWall2.rotation.y, null, 1, 0, true, 0, [], [[-25, -15]]);

    let rightWall3 = new THREE.Mesh(rightWallGeometry3, castleMaterial2);
    rightWall3.rotation.y = Math.PI / 2;
    rightWall3.position.set(100.2, wallGeometry.parameters.height / 2, -77.5);
    externalGroundedStructures.push(rightWall3);
    castleRoot.add(rightWall3);
    walls.push(rightWall3);
    createWallMerlons(rightWall3.position, rightWallGeometry3.parameters.width, rightWallGeometry3.parameters.depth, rightWallGeometry3.parameters.height, rightWall3.rotation.y, null, 1, 0, true, 0, [], [[12.5, 22.5]]);

    const connectingWallGeometry = new THREE.BoxGeometry(17.25, 60, 5);
    const connectingWall = new THREE.Mesh(connectingWallGeometry, castleMaterial2);
    connectingWall.position.set(96.375, connectingWallGeometry.parameters.height / 2, -22.5);
    externalGroundedStructures.push(connectingWall);
    castleRoot.add(connectingWall);
    walls.push(connectingWall);

    //create side structures
    //
    var sideStructureGeometry = new THREE.BoxGeometry(39.5, 90, 40);
    let sideStructure = createWallPassageBlock(sideStructureGeometry, new THREE.Vector3(107.5, sideStructureGeometry.parameters.height / 2, 0), 'z', 15, -7.5, { x: 0, z: 0, rotationY: Math.PI / 2, wallDepth: sideStructureGeometry.parameters.width, springY: 32 });
    externalGroundedStructures.push(sideStructure);
    castleRoot.add(sideStructure);
    walls.push(sideStructure);

    sideStructure = createWallPassageBlock(sideStructureGeometry, new THREE.Vector3(-107.5, sideStructureGeometry.parameters.height / 2, 0), 'z', 15, 7.5, { x: 0, z: 0, rotationY: Math.PI / 2, wallDepth: sideStructureGeometry.parameters.width, springY: 32 });
    externalGroundedStructures.push(sideStructure);
    castleRoot.add(sideStructure);
    walls.push(sideStructure);

    sideStructure = createWallPassageBlock(sideStructureGeometry, new THREE.Vector3(0, sideStructureGeometry.parameters.height / 2, 107.5), 'x', 15, -7.5, { x: 0, z: 0, rotationY: 0, wallDepth: sideStructureGeometry.parameters.depth, springY: 32 });
    externalGroundedStructures.push(sideStructure);
    castleRoot.add(sideStructure);
    walls.push(sideStructure);
    //
    //end side structures

    //create front structure above door
    //
    var frontStructureGeometry = new THREE.BoxGeometry(20, wallGeometry.parameters.height - 20, 25);
    var frontStructure = new THREE.Mesh(frontStructureGeometry, castleMaterial2);
    frontStructure.position.set(0, (wallGeometry.parameters.height - 20) / 2 + 20, -100);
    frontStructure.updateMatrix();
    //
    //end front structure

    //create entrance structures
    //
    const entrancePieces = [];
    for (const side of [-1, 1]) {
        const outerSupport = new THREE.Mesh(new THREE.BoxGeometry(15, 90, 15), castleMaterial2);
        outerSupport.position.set(side * 17.5, 45, -120);
        extendDownToGround(outerSupport);
        outerSupport.updateMatrix();
        entrancePieces.push(outerSupport);

        const innerSupport = new THREE.Mesh(new THREE.BoxGeometry(20, 90, 10), castleMaterial2);
        innerSupport.position.set(side * 20, 45, -117.5);
        extendDownToGround(innerSupport);
        innerSupport.updateMatrix();
        entrancePieces.push(innerSupport);
    }

    const entranceHeader = new THREE.Mesh(new THREE.BoxGeometry(40, 70, 15), castleMaterial2);
    entranceHeader.position.set(0, 55, -120);
    entranceHeader.updateMatrix();
    entrancePieces.push(entranceHeader);

    const entranceRoof = new THREE.Mesh(new THREE.BoxGeometry(70, 30, 25), castleMaterial2);
    entranceRoof.position.set(0, 75, -100);
    entranceRoof.updateMatrix();
    entrancePieces.push(entranceRoof);

    const entranceUnion = entrancePieces.map(piece => CSG.fromMesh(piece, 0)).reduce((union, piece) => union.union(piece));
    const entranceSlit = createArchedSlit(0, -105, 0, 65, 56.5);
    const entranceDoorway = createArchedOpening(0, -105, 20, -10.1, 20, 65);
    const entranceStructureCSG = entranceUnion.subtract(entranceSlit).subtract(entranceDoorway);
    for (const polygon of entranceStructureCSG.polygons) {
        if (polygon.shared !== 0 || Math.abs(polygon.plane.normal.x) < 0.99) continue;
        const centerX = polygon.vertices.reduce((sum, vertex) => sum + vertex.pos.x, 0) / polygon.vertices.length;
        const centerY = polygon.vertices.reduce((sum, vertex) => sum + vertex.pos.y, 0) / polygon.vertices.length;
        const centerZ = polygon.vertices.reduce((sum, vertex) => sum + vertex.pos.z, 0) / polygon.vertices.length;
        if (Math.abs(Math.abs(centerX) - 10) < 0.01 && centerY >= -10.1 && centerY <= 20 && centerZ >= -127.6 && centerZ <= -112.4) polygon.shared = 1;
    }
    const entranceStructure = CSG.toMesh(entranceStructureCSG, new THREE.Matrix4());
    entranceStructure.material = castleMaterial2CutoutFaces;
    entranceStructure.userData.brickWallSurface = true;
    castleRoot.add(entranceStructure);
    walls.push(entranceStructure);

    const frontStructureWithSlit = createMeshWithArchedSlitAndDoorway(frontStructure, 0, frontStructure.position.z, 56.5, frontStructure.geometry.parameters.depth, true);
    castleRoot.add(frontStructureWithSlit);
    walls.push(frontStructureWithSlit);
    //
    //end entrance structures

    //Doors

    const doorMaterial = castleWoodMaterial;

    const doorSets = [];

    function createArchedDoorHalf(side, width, bottomY, springY, depth) {
        const shape = new THREE.Shape();
        const radius = width / 2;

        if (side < 0) {
            shape.moveTo(0, bottomY);
            shape.lineTo(radius, bottomY);
            shape.lineTo(radius, springY);
            shape.lineTo(radius, springY + radius);
            shape.absarc(radius, springY, radius, Math.PI / 2, Math.PI, false);
            shape.closePath();
        } else {
            shape.moveTo(-radius, bottomY);
            shape.lineTo(0, bottomY);
            shape.lineTo(0, springY);
            shape.absarc(-radius, springY, radius, 0, Math.PI / 2, false);
            shape.closePath();
        }

        const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
        geometry.translate(0, 0, -depth);
        return new THREE.Mesh(geometry, doorMaterial);
    }

    function createDoorSet(position, rotationY = 0, extendDown = false, options = {}) {
        const { width = 20, lowerHeight = 20, springY = 20, arched = false, opensOutward = false } = options;
        const doorSet = new THREE.Group();
        doorSet.position.copy(position);
        doorSet.rotation.y = rotationY;

        const leftHinge = new THREE.Group();
        leftHinge.position.set(arched ? -width / 2 : width / 2, arched ? 0 : lowerHeight / 2, 0);
        const leftDoor = arched
            ? createArchedDoorHalf(-1, width, -10.1, springY, 2)
            : new THREE.Mesh(new THREE.BoxGeometry(width / 2, lowerHeight, 2), doorMaterial);
        if (!arched) leftDoor.position.set(-width / 4, 0, -1);
        if (extendDown && !arched) extendDownToGround(leftDoor);
        applyDoorWoodUVs(leftDoor.geometry);
        leftHinge.add(leftDoor);

        const rightHinge = new THREE.Group();
        rightHinge.position.set(arched ? width / 2 : -width / 2, arched ? 0 : lowerHeight / 2, 0);
        const rightDoor = arched
            ? createArchedDoorHalf(1, width, -10.1, springY, 2)
            : new THREE.Mesh(new THREE.BoxGeometry(width / 2, lowerHeight, 2), doorMaterial);
        if (!arched) rightDoor.position.set(width / 4, 0, -1);
        if (extendDown && !arched) extendDownToGround(rightDoor);
        applyDoorWoodUVs(rightDoor.geometry);
        rightHinge.add(rightDoor);

        doorSet.add(leftHinge, rightHinge);
        castleRoot.add(doorSet);
        walls.push(doorSet);

        const result = { doorSet, leftHinge, rightHinge, target: 0, opensOutward };
        doorSets.push(result);
        return result;
    }

    createDoorSet(new THREE.Vector3(0, 0, -100), 0, true, { width: 20, lowerHeight: 20, springY: 20, arched: true, opensOutward: true });

    function checkDoorDistance(camera, cameraMode) {
        if (cameraMode !== "firstPerson") return;

        for (const doorSet of doorSets) {
            const doorPosition = new THREE.Vector3();
            doorSet.doorSet.getWorldPosition(doorPosition);
            const distance = camera.position.distanceTo(doorPosition);
            const shouldOpen = distance < 30;
            const isOpen = doorSet.target > 0;
            if (shouldOpen !== isOpen) {
                if (shouldOpen) playDoorOpenSound();
                else playDoorCloseSound();
            }
            doorSet.target = shouldOpen ? THREE.MathUtils.degToRad(85) : 0;
        }
    }


    function animateDoors(cameraMode) {
        if (cameraMode !== "firstPerson") return;

        for (const doorSet of doorSets) {
            const leftTarget = doorSet.opensOutward ? doorSet.target : -doorSet.target;
            const rightTarget = -leftTarget;
            doorSet.leftHinge.rotation.y +=
                (leftTarget - doorSet.leftHinge.rotation.y) * 0.1;

            doorSet.rightHinge.rotation.y +=
                (rightTarget - doorSet.rightHinge.rotation.y) * 0.1;
        }
    }

    //
    //end doors

    //create exit structure
    //
    var exitStructureGeometry = new THREE.BoxGeometry(39.5, 70, 10);
    var exitStructure = new THREE.Mesh(exitStructureGeometry, castleMaterial2);
    exitStructure.position.set(0.0, exitStructureGeometry.parameters.height / 2 + 20, -82.5);
    exitStructure = createMeshWithArchedSlitAndDoorway(exitStructure, 0, -82.5, 56.5, exitStructureGeometry.parameters.depth);
    castleRoot.add(exitStructure);
    walls.push(exitStructure);

    var pilarStructureGeometry = new THREE.BoxGeometry(10, 20, 10);
    var pilarStructure = new THREE.Mesh(pilarStructureGeometry, castleMaterial2LeftGatePillarFaces);
    pilarStructure.position.set(-15, pilarStructureGeometry.parameters.height / 2, -82.5);
    externalGroundedStructures.push(pilarStructure);
    castleRoot.add(pilarStructure);
    walls.push(pilarStructure);

    pilarStructureGeometry = new THREE.BoxGeometry(10, 20, 10);
    pilarStructure = new THREE.Mesh(pilarStructureGeometry, castleMaterial2RightGatePillarFaces);
    pilarStructure.position.set(15, pilarStructureGeometry.parameters.height / 2, -82.5);
    externalGroundedStructures.push(pilarStructure);
    castleRoot.add(pilarStructure);
    walls.push(pilarStructure);
    //
    //end exit structure

    //create stair steps
    //
    function createStair(width, height, depth, positionX, positionY, positionZ, angle, stepsQuantity) {

        var stairStepGeometry, stairsStep;
        for (var i = 1; i <= stepsQuantity; i++) {
            if (angle == 0 || angle == 360) {
                stairStepGeometry = new THREE.BoxGeometry(width, height / stepsQuantity, depth / stepsQuantity * (stepsQuantity - i + 1));
                stairsStep = new THREE.Mesh(stairStepGeometry, castleStairMaterial);
                stairsStep.position.set(positionX, (positionY + (height * (i - 1) / stepsQuantity)) + (stairStepGeometry.parameters.height / 2), positionZ + (depth / stepsQuantity * (i - 1) / 2));
            } else if (angle == 90) {
                stairStepGeometry = new THREE.BoxGeometry(width / stepsQuantity * (stepsQuantity - i + 1), height / stepsQuantity, depth);
                stairsStep = new THREE.Mesh(stairStepGeometry, castleStairMaterial);
                stairsStep.position.set(positionX + (width / stepsQuantity * (i - 1) / 2), (positionY + (height * (i - 1) / stepsQuantity)) + (stairStepGeometry.parameters.height / 2), positionZ);
            } else if (angle == 180) {
                stairStepGeometry = new THREE.BoxGeometry(width, height / stepsQuantity, depth / stepsQuantity * (stepsQuantity - i + 1));
                stairsStep = new THREE.Mesh(stairStepGeometry, castleStairMaterial);
                stairsStep.position.set(positionX, (positionY + (height * (i - 1) / stepsQuantity)) + (stairStepGeometry.parameters.height / 2), positionZ - (depth / stepsQuantity * (i - 1) / 2));
            } else if (angle == 270) {
                stairStepGeometry = new THREE.BoxGeometry(width / stepsQuantity * (stepsQuantity - i + 1), height / stepsQuantity, depth);
                stairsStep = new THREE.Mesh(stairStepGeometry, castleStairMaterial);
                stairsStep.position.set(positionX - (width / stepsQuantity * (i - 1) / 2), (positionY + (height * (i - 1) / stepsQuantity)) + (stairStepGeometry.parameters.height / 2), positionZ);
            }
            applyWorldTextureCoordinates(stairStepGeometry, stairsStep.position, 12);
            castleRoot.add(stairsStep);
            walls.push(stairsStep);
        }

        const rampWidth = angle == 90 || angle == 270 ? depth : width;
        const rampDepth = angle == 90 || angle == 270 ? width + width / stepsQuantity : depth;
        const rampNormalLength = Math.sqrt(rampDepth * rampDepth + height * height);
        const thicknessOffsetY = 0.5 * rampDepth / rampNormalLength;
        const thicknessOffsetZ = 0.5 * height / rampNormalLength;
        const rampVertices = new Float32Array([
            -rampWidth / 2, 0, 0,
            rampWidth / 2, 0, 0,
            -rampWidth / 2, height, rampDepth,
            rampWidth / 2, height, rampDepth,
            -rampWidth / 2, thicknessOffsetY, -thicknessOffsetZ,
            rampWidth / 2, thicknessOffsetY, -thicknessOffsetZ,
            -rampWidth / 2, height + thicknessOffsetY, rampDepth - thicknessOffsetZ,
            rampWidth / 2, height + thicknessOffsetY, rampDepth - thicknessOffsetZ
        ]);
        const rampGeometry = new THREE.BufferGeometry();
        rampGeometry.setAttribute('position', new THREE.BufferAttribute(rampVertices, 3));
        rampGeometry.setIndex([
            0, 1, 2,
            1, 3, 2,
            4, 6, 5,
            5, 6, 7,
            0, 4, 1,
            1, 4, 5,
            1, 5, 3,
            3, 5, 7,
            3, 7, 2,
            2, 7, 6,
            2, 6, 0,
            0, 6, 4
        ]);
        rampGeometry.computeVertexNormals();

        const ramp = new THREE.Mesh(rampGeometry, castleMaterial);
        ramp.visible = false;
        ramp.rotation.y = THREE.MathUtils.degToRad(angle);
        ramp.rotation.x = Math.PI;

        if (angle == 0 || angle == 360) {
            ramp.position.set(positionX, positionY + height + 0.25, positionZ + depth / 2 - depth / stepsQuantity);
        } else if (angle == 90) {
            ramp.position.set(positionX + width / 2 - width / stepsQuantity, positionY + height + 0.25, positionZ);
        } else if (angle == 180) {
            ramp.position.set(positionX, positionY + height + 0.25, positionZ - depth / 2 + depth / stepsQuantity);
        } else if (angle == 270) {
            ramp.position.set(positionX - width / 2 + width / stepsQuantity, positionY + height + 0.25, positionZ);
        }

        castleRoot.add(ramp);
        ramps.push(ramp);
    }

    createStair(39.5, 40, 40, 0, 0, 67.5, 0, 24);
    //
    //end stair steps

    //create rooms
    //
    var roomSideWallGeometry = new THREE.BoxGeometry(15, 40, 90);
    const roomSideWallGatePassageDepth = frontWallGeometry.parameters.depth / 2;
    const roomSideWallGatePassageGeometry = new THREE.BoxGeometry(roomSideWallGeometry.parameters.width, roomSideWallGeometry.parameters.height, roomSideWallGatePassageDepth);
    const roomSideWallMainPassageGeometry = new THREE.BoxGeometry(roomSideWallGeometry.parameters.width, roomSideWallGeometry.parameters.height, roomSideWallGeometry.parameters.depth - roomSideWallGatePassageDepth);
    var roomSideWallRight1 = new THREE.Mesh(roomSideWallGatePassageGeometry, castleMaterial2RightGatePassageFaces);
    roomSideWallRight1.position.set(27.25, roomSideWallGeometry.parameters.height / 2, -100 + roomSideWallGatePassageDepth / 2);
    castleRoot.add(roomSideWallRight1);
    walls.push(roomSideWallRight1);

    var roomSideWallRightPassage = new THREE.Mesh(roomSideWallMainPassageGeometry, castleMaterial2DoorPositiveZFaces);
    roomSideWallRightPassage.position.set(27.25, roomSideWallGeometry.parameters.height / 2, -100 + roomSideWallGatePassageDepth + roomSideWallMainPassageGeometry.parameters.depth / 2);
    castleRoot.add(roomSideWallRightPassage);
    walls.push(roomSideWallRightPassage);

    var roomSideWallRight2 = new THREE.Mesh(roomSideWallGeometry, castleMaterial2DoorNegativeZFaces);
    roomSideWallRight2.position.set(27.25, roomSideWallGeometry.parameters.height / 2, 55);
    castleRoot.add(roomSideWallRight2);
    walls.push(roomSideWallRight2);

    var roomSideWallRightTop = new THREE.Mesh(new THREE.BoxGeometry(15, 20, 20), castleMaterial2DoorHeaderFaces);
    roomSideWallRightTop.position.set(27.25, roomSideWallGeometry.parameters.height - 10, 0);
    castleRoot.add(roomSideWallRightTop);
    walls.push(roomSideWallRightTop);

    var roomSideWallLeft1 = new THREE.Mesh(roomSideWallGatePassageGeometry, castleMaterial2LeftGatePassageFaces);
    roomSideWallLeft1.position.set(-27.25, roomSideWallGeometry.parameters.height / 2, -100 + roomSideWallGatePassageDepth / 2);
    castleRoot.add(roomSideWallLeft1);
    walls.push(roomSideWallLeft1);

    var roomSideWallLeftPassage = new THREE.Mesh(roomSideWallMainPassageGeometry, castleMaterial2DoorPositiveZFaces);
    roomSideWallLeftPassage.position.set(-27.25, roomSideWallGeometry.parameters.height / 2, -100 + roomSideWallGatePassageDepth + roomSideWallMainPassageGeometry.parameters.depth / 2);
    castleRoot.add(roomSideWallLeftPassage);
    walls.push(roomSideWallLeftPassage);

    var roomSideWallLeft2 = new THREE.Mesh(roomSideWallGeometry, castleMaterial2DoorNegativeZFaces);
    roomSideWallLeft2.position.set(-27.25, roomSideWallGeometry.parameters.height / 2, 55);
    castleRoot.add(roomSideWallLeft2);
    walls.push(roomSideWallLeft2);

    var roomSideWallLeftTop = new THREE.Mesh(new THREE.BoxGeometry(15, 20, 20), castleMaterial2DoorHeaderFaces);
    roomSideWallLeftTop.position.set(-27.25, roomSideWallGeometry.parameters.height - 10, 0);
    castleRoot.add(roomSideWallLeftTop);
    walls.push(roomSideWallLeftTop);

    createDoorSet(new THREE.Vector3(27.25, 0, 0), -Math.PI / 2);
    createDoorSet(new THREE.Vector3(-27.25, 0, 0), Math.PI / 2);

    const circularFloorRadius = 14;
    const circularFloorHeight = 0.4;
    const circularFloorGeometry = new THREE.CylinderGeometry(circularFloorRadius, circularFloorRadius, circularFloorHeight, 48);
    const circularFloorSideMaterial = new THREE.MeshLambertMaterial({ color: 0x382417 });
    const circularFloor = new THREE.Mesh(circularFloorGeometry, [
        circularFloorSideMaterial,
        castleWoodMaterial,
        castleWoodMaterial
    ]);
    circularFloor.position.set(67.5, 0.2 + circularFloorHeight / 2, 0);
    castleRoot.add(circularFloor);

    const pillarDistance = 17;
    const pillarBaseHeight = 0.8;
    const pillarShaftHeight = 1.5;
    const pillarCapitalHeight = 0.8;
    const pillarBaseGeometry = new THREE.CylinderGeometry(2.5, 2.5, 0.8, 16);
    const pillarShaftGeometry = new THREE.CylinderGeometry(1.5, 1.5, pillarShaftHeight, 16);
    const pillarCapitalGeometry = new THREE.CylinderGeometry(2.2, 1.5, pillarCapitalHeight, 16);
    const pillarBaseY = 0.2 + circularFloorHeight + pillarBaseHeight / 2;
    const pillarShaftY = 0.2 + circularFloorHeight + pillarBaseHeight + pillarShaftHeight / 2;
    const pillarCapitalY = 0.2 + circularFloorHeight + pillarBaseHeight + pillarShaftHeight + pillarCapitalHeight / 2;
    const pillarActivationRadius = 6;
    const pillarStates = [];
    const pillarCollisionObjects = [];
    const circularFloorStartY = circularFloor.position.y;
    const circularFloorRiseHeight = 12;
    const circularFloorRiseSpeed = 4;
    // distância vertical máxima entre o olho do player e o topo do piso para ele contar como "em cima"
    // (folgada para que um pulo durante a subida não faça o piso descer)
    const circularFloorStandHeight = 12;
    const orbGeometry = new THREE.SphereGeometry(0.65, 24, 16);
    const pedestalPanelGeometry = new THREE.CylinderGeometry(1.56, 1.56, 1.15, 16, 1, true, -0.36, 0.72);
    const pedestalTraceGeometry = new THREE.BoxGeometry(0.12, 1.15, 0.06);
    const pedestalTraceRingGeometry = new THREE.TorusGeometry(1.5, 0.04, 8, 32);

    for (let i = 0; i < ORB_TYPES.length; i++) {
        const type = ORB_TYPES[i];
        const angle = i * Math.PI / 2;
        const x = 67.5 + Math.cos(angle) * pillarDistance;
        const z = Math.sin(angle) * pillarDistance;
        const pillarParts = [
            new THREE.Mesh(pillarBaseGeometry, castleTopMaterial),
            new THREE.Mesh(pillarShaftGeometry, castleTopMaterial),
            new THREE.Mesh(pillarCapitalGeometry, castleTopMaterial)
        ];
        pillarParts[0].position.set(x, pillarBaseY, z);
        pillarParts[1].position.set(x, pillarShaftY, z);
        pillarParts[2].position.set(x, pillarCapitalY, z);

        for (const pillarPart of pillarParts) {
            castleRoot.add(pillarPart);
            walls.push(pillarPart);
        }

        const panelTexture = createPedestalTexture(type, i);
        const panelFaceMaterial = new THREE.MeshStandardMaterial({
            map: panelTexture,
            emissive: type.emissive,
            emissiveMap: panelTexture,
            emissiveIntensity: 0.25,
            metalness: 0.4,
            roughness: 0.4,
            side: THREE.DoubleSide
        });
        for (const side of [-1, 1]) {
            const panel = new THREE.Mesh(pedestalPanelGeometry, panelFaceMaterial);
            const outwardX = Math.cos(angle) * side;
            const outwardZ = Math.sin(angle) * side;
            panel.position.set(x, pillarShaftY, z);
            panel.rotation.y = Math.atan2(outwardX, outwardZ);
            panel.userData.pedestalKeyType = type.id;
            castleRoot.add(panel);
            walls.push(panel);
        }

        const traceMaterial = new THREE.MeshStandardMaterial({
            color: 0x37323d,
            emissive: type.emissive,
            emissiveIntensity: 0,
            metalness: 0.4,
            roughness: 0.35
        });
        const traces = new THREE.Group();
        traces.userData.pedestalKeyType = type.id;
        for (let traceIndex = 0; traceIndex < 4; traceIndex++) {
            const traceAngle = angle + Math.PI / 4 + traceIndex * Math.PI / 2;
            const verticalTrace = new THREE.Mesh(pedestalTraceGeometry, traceMaterial);
            verticalTrace.position.set(
                x + Math.sin(traceAngle) * 1.5,
                pillarShaftY,
                z + Math.cos(traceAngle) * 1.5
            );
            verticalTrace.rotation.y = traceAngle;
            traces.add(verticalTrace);
        }
        for (const heightOffset of [-0.5, 0.5]) {
            const horizontalTrace = new THREE.Mesh(pedestalTraceRingGeometry, traceMaterial);
            horizontalTrace.position.set(x, pillarShaftY + heightOffset, z);
            horizontalTrace.rotation.x = Math.PI / 2;
            traces.add(horizontalTrace);
        }
        castleRoot.add(traces);

        const pillarCollision = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 8, 16), new THREE.MeshBasicMaterial());
        pillarCollision.position.set(x, 4, z);
        pillarCollision.visible = false;
        castleRoot.add(pillarCollision);
        pillarCollisionObjects.push(pillarCollision);

        const orb = new THREE.Group();
        orb.add(new THREE.Mesh(orbGeometry, new THREE.MeshStandardMaterial({
            color: type.color,
            emissive: type.emissive,
            emissiveIntensity: 3,
            roughness: 0.25
        })));
        orb.add(new THREE.PointLight(type.color, 3, 12));
        orb.position.set(x, 0.2 + circularFloorHeight + pillarBaseHeight + pillarShaftHeight + pillarCapitalHeight + 0.7, z);
        orb.visible = false;
        castleRoot.add(orb);
        pillarStates.push({ x, z, orb, traceMaterial, keyType: type.id, keyColor: type.color, activated: false });
    }

    function updatePillars(playerPosition, consumeKeys, delta) {
        const activationRadiusSquared = pillarActivationRadius * pillarActivationRadius;
        for (const pillar of pillarStates) {
            if (pillar.activated) continue;

            const dx = playerPosition.x - pillar.x;
            const dz = playerPosition.z - pillar.z;
            if (dx * dx + dz * dz > activationRadiusSquared || !consumeKeys(pillar.keyType)) continue;

            pillar.activated = true;
            pillar.orb.visible = true;
            pillar.traceMaterial.color.setHex(pillar.keyColor);
            pillar.traceMaterial.emissiveIntensity = 1.8;
            playLevelUpSound();
        }

        // com os 4 pilares ativos, o piso sobe enquanto o player está em cima dele;
        // se o player sair, o piso volta a descer, para que ele sempre consiga subir de novo
        const allPillarsActivated = pillarStates.every(pillar => pillar.activated);
        const targetY = allPillarsActivated && isPlayerOnCentralPlatform(playerPosition)
            ? circularFloorStartY + circularFloorRiseHeight
            : circularFloorStartY;
        const step = circularFloorRiseSpeed * delta;
        circularFloor.position.y += THREE.MathUtils.clamp(targetY - circularFloor.position.y, -step, step);
    }

    // Diz se o player está de pé sobre o piso central (dentro do círculo e logo acima do topo dele)
    function isPlayerOnCentralPlatform(playerPosition) {
        const dx = playerPosition.x - circularFloor.position.x;
        const dz = playerPosition.z - circularFloor.position.z;
        const platformTop = castleRoot.position.y + circularFloor.position.y + circularFloorHeight / 2;
        const heightAboveTop = playerPosition.y - platformTop;
        return dx * dx + dz * dz < circularFloorRadius * circularFloorRadius &&
            heightAboveTop > 0 && heightAboveTop < circularFloorStandHeight;
    }

    // Diz se o piso central já terminou de subir (é quando o portal pode abrir)
    function isCentralPlatformRaised() {
        return circularFloor.position.y >= circularFloorStartY + circularFloorRiseHeight;
    }

    var roomCeilingGeometry = new THREE.BoxGeometry(75, 10, 200);
    var roomCeilingRight = new THREE.Mesh(roomCeilingGeometry, castleMaterial2);
    roomCeilingRight.position.set(67.5, roomSideWallGeometry.parameters.height - roomCeilingGeometry.parameters.height / 2, 0);
    castleRoot.add(roomCeilingRight);
    walls.push(roomCeilingRight);

    createStair(30, 20, 20, 50, roomSideWallGeometry.parameters.height, 82.5, 0, 15);

    var roomCeilingLeft = new THREE.Mesh(roomCeilingGeometry, castleMaterial2);
    roomCeilingLeft.position.set(-67.5, roomSideWallGeometry.parameters.height - roomCeilingGeometry.parameters.height / 2, 0);
    castleRoot.add(roomCeilingLeft);
    walls.push(roomCeilingLeft);

    createStair(30, 20, 20, -50, roomSideWallGeometry.parameters.height, 82.5, 0, 15);
    //
    //end rooms

    //create grounds
    //
    var castleGroundGeometry = new THREE.BoxGeometry(210, CASTLE_GROUND_HEIGHT, 200);
    var castleGroundMaterial = new THREE.MeshLambertMaterial({ map: castleGroundGrainMap });
    const castleGroundBase = new THREE.Mesh(castleGroundGeometry);
    castleGroundBase.updateMatrix();
    const centralOpening = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.5, CASTLE_GROUND_HEIGHT + 2, 48));
    centralOpening.position.x = 67.5;
    centralOpening.updateMatrix();
    const castleGroundGeometryWithOpening = CSG.toMesh(CSG.fromMesh(castleGroundBase).subtract(CSG.fromMesh(centralOpening)), new THREE.Matrix4()).geometry;
    var castleGround = new THREE.Mesh(castleGroundGeometryWithOpening, castleGroundMaterial);
    castleGround.position.set(0.0, 0.2 - CASTLE_GROUND_HEIGHT / 2, 0.0);
    applyWorldTextureCoordinates(castleGroundGeometryWithOpening, castleGround.position, 12);
    castleRoot.add(castleGround);

    const centralOpeningWall = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.5, CASTLE_GROUND_HEIGHT + 0.4, 48, 1, true), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    centralOpeningWall.position.set(67.5, -CASTLE_GROUND_HEIGHT / 2, 0);
    centralOpeningWall.userData.collisionOnly = true;
    castleRoot.add(centralOpeningWall);
    walls.push(centralOpeningWall);

    const originalExternalGroundHeight = 8;
    const externalGroundHeight = 12.6;
    const externalGroundY = -CASTLE_GROUND_HEIGHT - 0.1 + originalExternalGroundHeight / 2;
    var externalGroundGeometry = new THREE.BoxGeometry(30, externalGroundHeight, 115);
    var externalGround = new THREE.Mesh(externalGroundGeometry, externalGrassMaterial);
    externalGround.position.set(0.0, externalGroundY, -100 - 115 / 2);
    applyWorldTextureCoordinates(externalGroundGeometry, externalGround.position.clone().add(new THREE.Vector3(0, CASTLE_GROUND_HEIGHT, 0)), 12);
    castleRoot.add(externalGround);
    walls.push(externalGround);

    var externalGroundGeometry2 = new THREE.CylinderGeometry(35, 35, externalGroundHeight, 8, 1, false, Math.PI / 8);
    var externalGround2 = new THREE.Mesh(externalGroundGeometry2, externalGrassMaterial);
    const externalGrassEdgeZ = -300;
    const externalGround2ZRadius = 35 * Math.cos(Math.PI / 8);
    externalGround2.position.set(0.0, externalGroundY, externalGrassEdgeZ + externalGround2ZRadius);
    applyWorldTextureCoordinates(externalGroundGeometry2, externalGround2.position.clone().add(new THREE.Vector3(0, CASTLE_GROUND_HEIGHT, 0)), 12);
    castleRoot.add(externalGround2);
    walls.push(externalGround2);

    const yellowBridgeHeight = 2.3;
    const yellowBridgeLength = 135 + 70 * Math.cos(Math.PI / 8) + 0.5;
    const yellowBridgeGeometry = new THREE.BoxGeometry(20, yellowBridgeHeight, yellowBridgeLength);
    const yellowBridge = new THREE.Mesh(yellowBridgeGeometry, externalPathMaterial);
    yellowBridge.position.set(0, 0.35 - yellowBridgeHeight / 2, -100 - yellowBridgeLength / 2);
    applyWorldTextureCoordinates(yellowBridgeGeometry, yellowBridge.position.clone().add(new THREE.Vector3(0, CASTLE_GROUND_HEIGHT, 0)), 8);
    castleRoot.add(yellowBridge);

    const bridgeSideWall = new THREE.Mesh(new THREE.BoxGeometry(4, 30, 30), castleMaterial);
    bridgeSideWall.position.set(-12, -CASTLE_GROUND_HEIGHT - 0.1 + 8 + 30 / 2, -180);
    castleRoot.add(bridgeSideWall);
    walls.push(bridgeSideWall);
    //
    //end grounds


    function updateDoors(camera, cameraMode) {
        checkDoorDistance(camera, cameraMode);
        animateDoors(cameraMode);
    }

    for (const structure of externalGroundedStructures) {
        extendDownToGround(structure);
    }

    castleRoot.updateMatrixWorld(true);
    const castleWorldToLocal = castleRoot.matrixWorld.clone().invert();
    const brickGeometries = new Set();
    castleRoot.traverse(object => {
        if (!object.isMesh) {
            return;
        }

        const materials = Array.isArray(object.material) ? object.material : [object.material];
        if (!materials.includes(castleMaterial) && !materials.includes(castleMaterial2)) {
            return;
        }

        if (brickGeometries.has(object.geometry)) {
            object.geometry = object.geometry.clone();
        } else {
            brickGeometries.add(object.geometry);
        }

        const hasTopFaces = applyBrickUVs(object, castleWorldToLocal);
        if (hasTopFaces) {
            const baseMaterial = materials[0];
            const topMaterial = baseMaterial === castleMaterial ? castleTopMaterial : castleMaterial2Top;
            object.material = materials.length === 3 ? [baseMaterial, materials[1], topMaterial] : [baseMaterial, topMaterial];
        }
    });

    castleRoot.position.y = CASTLE_GROUND_HEIGHT;
    const torchPlacements = [
        { x: -17.5, y: 18, z: -127.5, rotationY: Math.PI, wallMounted: true, flameScale: { x: 0.72, y: 2.2, z: 0.72 } },
        { x: 17.5, y: 18, z: -127.5, rotationY: Math.PI, wallMounted: true, flameScale: { x: 0.72, y: 2.2, z: 0.72 } },
        { x: -55, y: 18, z: 92.5, rotationY: Math.PI, wallMounted: true, flameScale: { x: 0.62, y: 1.8, z: 0.62 } },
        { x: 55, y: 18, z: 92.5, rotationY: Math.PI, wallMounted: true, flameScale: { x: 0.62, y: 1.8, z: 0.62 } },
        { x: -92.5, y: 18, z: -45, rotationY: Math.PI / 2, wallMounted: true, flameScale: { x: 0.62, y: 1.8, z: 0.62 } },
        { x: 92.5, y: 18, z: 45, rotationY: -Math.PI / 2, wallMounted: true, flameScale: { x: 0.62, y: 1.8, z: 0.62 } }
    ];

    const towerTorchAnchors = [
        { x: 100, z: 100, rotationY: 0 },
        { x: -100, z: 100, rotationY: -Math.PI / 2 },
        { x: 100, z: -100, rotationY: Math.PI / 2 },
        { x: -100, z: -100, rotationY: Math.PI }
    ];
    const towerTorchOffset = 10 * Math.sqrt(3);
    for (const tower of towerTorchAnchors) {
        for (const torchAnchor of [
            { x: -10, z: towerTorchOffset, rotationY: 5 * Math.PI / 6 },
            { x: towerTorchOffset, z: -10, rotationY: -Math.PI / 3 }
        ]) {
            const cos = Math.cos(tower.rotationY);
            const sin = Math.sin(tower.rotationY);
            torchPlacements.push({
                x: tower.x + cos * torchAnchor.x + sin * torchAnchor.z,
                y: 71,
                z: tower.z - sin * torchAnchor.x + cos * torchAnchor.z,
                rotationY: tower.rotationY + torchAnchor.rotationY,
                wallMounted: true,
                towerMounted: true,
                flameScale: { x: 0.62, y: 1.8, z: 0.62 }
            });
        }
    }

    for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2;
        torchPlacements.push({
            x: 67.5 + Math.cos(angle) * 19.2,
            y: 2.8,
            z: Math.sin(angle) * 19.2,
            rotationY: Math.PI / 2 - angle,
            wallMounted: true,
            pillarMounted: true,
            flameScale: { x: 0.52, y: 1.4, z: 0.52 }
        });
    }

    const torches = createTorches(castleRoot, torchPlacements);

    return {
        walls,
        ramps,
        plane,
        castleGround,
        bridge: yellowBridge,
        centralPlatform: circularFloor,
        pillarCollisionObjects,
        updateDoors,
        updatePillars,
        updateTorches: torches.update,
        isCentralPlatformRaised
    };
}
