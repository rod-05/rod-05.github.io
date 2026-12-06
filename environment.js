import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Ambiente externo inspirado no Bodiam Castle (Inglaterra): o fosso retangular fica rebaixado,
// cercado por um barranco gramado com um caminho de cascalho em volta da água. Da ponte norte
// sai uma alameda de árvores que leva ao "mundo externo". O conjunto castelo + água + caminho
// é a célula central de uma matriz 3x3; as outras 8 células formam o plano base com bosques.

// limites da água (o plano de 400 x 600 criado em castle.js)
const WATER_HALF_X = 200;
const WATER_HALF_Z = 300;
// largura do barranco entre a água e a borda da célula central
const BANK_MARGIN = 80;
const CELL_HALF_X = WATER_HALF_X + BANK_MARGIN; // 280 -> célula de 560
const CELL_HALF_Z = WATER_HALF_Z + BANK_MARGIN; // 380 -> célula de 760
const WORLD_HALF_X = CELL_HALF_X * 3;           // 840
const WORLD_HALF_Z = CELL_HALF_Z * 3;           // 1140

// caminho em volta da água: começa 12 unidades depois da margem e tem 16 de largura
const RING_INNER_OFFSET = 12;
const RING_WIDTH = 16;
// caminho que sai da ponte (mesma largura da ponte) em direção ao norte (-z)
const APPROACH_HALF_WIDTH = 10;

const WATER_LEVEL = -0.1;
const PATH_THICKNESS = 0.15;

const TREE_MODELS = {
    lowPoly: './assets/models/Trees/tree_low_poly_lowpoly.glb',
    animated: './assets/models/Trees/tree_animate.glb'
};

// gerador pseudoaleatório com semente, para as árvores ficarem sempre no mesmo lugar
function createRandom(seed) {
    return function random() {
        seed |= 0;
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// textura simples de ruído gerada num canvas (grama e cascalho), para não depender de imagens
export function createNoiseTexture(baseColor, variation, repeatX, repeatY, seed) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const random = createRandom(seed);
    const base = new THREE.Color(baseColor);
    const image = context.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
        const shade = 1 + (random() - 0.5) * variation;
        image.data[i * 4] = Math.min(255, base.r * 255 * shade);
        image.data[i * 4 + 1] = Math.min(255, base.g * 255 * shade);
        image.data[i * 4 + 2] = Math.min(255, base.b * 255 * shade);
        image.data[i * 4 + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

export function createTerrainMaterials() {
    return {
        grassMaterial: new THREE.MeshLambertMaterial({
            map: createNoiseTexture('rgb(92, 140, 62)', 0.25, 1, 1, 7)
        }),
        pathMaterial: new THREE.MeshLambertMaterial({
            map: createNoiseTexture('rgb(176, 160, 128)', 0.35, 1, 1, 11)
        })
    };
}

export function applyWorldTextureCoordinates(geometry, position, tile) {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const uvs = geometry.getAttribute('uv');

    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i) + position.x;
        const y = positions.getY(i) + position.y;
        const z = positions.getZ(i) + position.z;
        const normalX = Math.abs(normals.getX(i));
        const normalY = Math.abs(normals.getY(i));
        const normalZ = Math.abs(normals.getZ(i));

        if (normalY > normalX && normalY > normalZ) {
            uvs.setXY(i, x / tile, -z / tile);
        } else if (normalX > normalZ) {
            uvs.setXY(i, z / tile, y / tile);
        } else {
            uvs.setXY(i, x / tile, y / tile);
        }
    }

    uvs.needsUpdate = true;
}

export function createEnvironment(scene, groundHeight) {
    const root = new THREE.Group();
    root.name = 'environment';
    scene.add(root);

    const grounds = [];          // superfícies em que o player pode pisar
    const collisionObjects = []; // barrancos, troncos e limites do mundo

    const topY = groundHeight + 0.2; // mesma altura do chão do castelo e do topo da ponte

    const { grassMaterial, pathMaterial } = createTerrainMaterials();
    // ---------- barranco em volta do fosso (célula central) ----------
    // quatro blocos que vão do nível da água até o nível do gramado, com grama em todas as faces
    function addBank(minX, maxX, minZ, maxZ) {
        const width = maxX - minX;
        const depth = maxZ - minZ;
        const height = topY - WATER_LEVEL;
        const geometry = new THREE.BoxGeometry(width, height, depth);
        const bankPosition = new THREE.Vector3(
            (minX + maxX) / 2,
            WATER_LEVEL + height / 2,
            (minZ + maxZ) / 2
        );
        applyWorldTextureCoordinates(geometry, bankPosition, 12);
        const bank = new THREE.Mesh(
            geometry,
            grassMaterial
        );
        bank.position.copy(bankPosition);
        bank.receiveShadow = true;
        root.add(bank);
        grounds.push(bank);
        collisionObjects.push(bank);
    }
    addBank(-CELL_HALF_X, CELL_HALF_X, -CELL_HALF_Z, -WATER_HALF_Z); // norte
    addBank(-CELL_HALF_X, CELL_HALF_X, WATER_HALF_Z, CELL_HALF_Z);   // sul
    addBank(-CELL_HALF_X, -WATER_HALF_X, -WATER_HALF_Z, WATER_HALF_Z); // oeste
    addBank(WATER_HALF_X, CELL_HALF_X, -WATER_HALF_Z, WATER_HALF_Z);   // leste

    // ---------- caminhos ----------
    function addPath(minX, maxX, minZ, maxZ) {
        const width = maxX - minX;
        const depth = maxZ - minZ;
        const geometry = new THREE.BoxGeometry(width, PATH_THICKNESS, depth);
        const pathPosition = new THREE.Vector3(
            (minX + maxX) / 2,
            topY + PATH_THICKNESS / 2,
            (minZ + maxZ) / 2
        );
        applyWorldTextureCoordinates(geometry, pathPosition, 8);
        const path = new THREE.Mesh(geometry, pathMaterial);
        path.position.copy(pathPosition);
        path.receiveShadow = true;
        root.add(path);
        grounds.push(path);
    }

    // caminho retangular em volta da água (4 trechos sem sobreposição)
    const ringIn = RING_INNER_OFFSET;
    const ringOut = RING_INNER_OFFSET + RING_WIDTH;
    addPath(-WATER_HALF_X - ringOut, WATER_HALF_X + ringOut, -WATER_HALF_Z - ringOut, -WATER_HALF_Z - ringIn); // norte
    addPath(-WATER_HALF_X - ringOut, WATER_HALF_X + ringOut, WATER_HALF_Z + ringIn, WATER_HALF_Z + ringOut);   // sul
    addPath(-WATER_HALF_X - ringOut, -WATER_HALF_X - ringIn, -WATER_HALF_Z - ringIn, WATER_HALF_Z + ringIn);   // oeste
    addPath(WATER_HALF_X + ringIn, WATER_HALF_X + ringOut, -WATER_HALF_Z - ringIn, WATER_HALF_Z + ringIn);     // leste

    // ligação da ponte até o caminho em volta da água
    addPath(-APPROACH_HALF_WIDTH, APPROACH_HALF_WIDTH, -WATER_HALF_Z - ringIn, -WATER_HALF_Z);
    // estrada que sai do caminho em volta da água e vai até o limite do mundo (mundo externo)
    addPath(-APPROACH_HALF_WIDTH, APPROACH_HALF_WIDTH, -WORLD_HALF_Z, -WATER_HALF_Z - ringOut);

    // ---------- plano base: as 8 células externas da matriz 3x3 ----------
    const cellWidth = CELL_HALF_X * 2;
    const cellDepth = CELL_HALF_Z * 2;
    for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
            if (i === 0 && j === 0) continue; // a célula central é o castelo com a água
            const cellGeometry = new THREE.PlaneGeometry(cellWidth, cellDepth);
            cellGeometry.rotateX(-Math.PI / 2);
            const cell = new THREE.Mesh(cellGeometry, grassMaterial);
            cell.position.set(i * cellWidth, topY, j * cellDepth);
            applyWorldTextureCoordinates(cellGeometry, cell.position, 12);
            cell.receiveShadow = true;
            root.add(cell);
            grounds.push(cell);
        }
    }

    // paredes invisíveis no limite do mundo, para o player não cair para fora do plano
    function addBoundary(x, z, width, depth) {
        const boundary = new THREE.Mesh(new THREE.BoxGeometry(width, 200, depth));
        boundary.position.set(x, topY + 100, z);
        boundary.visible = false;
        boundary.userData.collisionOnly = true;
        root.add(boundary);
        collisionObjects.push(boundary);
    }
    addBoundary(0, -WORLD_HALF_Z, WORLD_HALF_X * 2, 2);
    addBoundary(0, WORLD_HALF_Z, WORLD_HALF_X * 2, 2);
    addBoundary(-WORLD_HALF_X, 0, 2, WORLD_HALF_Z * 2);
    addBoundary(WORLD_HALF_X, 0, 2, WORLD_HALF_Z * 2);

    // ---------- árvores ----------
    const treePlacements = planTrees();
    const trunkGeometries = new Map();
    for (const placement of treePlacements) {
        // tronco invisível para colisão (as árvores são instanciadas e carregam depois)
        if (!trunkGeometries.has(placement.trunkRadius)) {
            trunkGeometries.set(placement.trunkRadius, new THREE.CylinderGeometry(placement.trunkRadius, placement.trunkRadius, 30, 6));
        }
        const trunk = new THREE.Mesh(trunkGeometries.get(placement.trunkRadius));
        trunk.position.set(placement.x, topY + 15, placement.z);
        trunk.matrixAutoUpdate = false; // estático: a matriz é calculada uma vez só
        trunk.updateMatrix();
        trunk.visible = false;
        trunk.userData.collisionOnly = true;
        root.add(trunk);
        collisionObjects.push(trunk);
    }
    loadTrees(root, treePlacements, topY);

    return { root, grounds, collisionObjects };
}

// ---------- posicionamento das árvores ----------

// true se o ponto (x, z) está sobre a água, um caminho ou perto demais deles
function isBlocked(x, z, clearance) {
    const ringOut = RING_INNER_OFFSET + RING_WIDTH;
    // água + barranco interno + caminho em volta da água
    if (Math.abs(x) < WATER_HALF_X + ringOut + clearance && Math.abs(z) < WATER_HALF_Z + ringOut + clearance) return true;
    // estrada para o norte
    if (z < 0 && Math.abs(x) < APPROACH_HALF_WIDTH + clearance) return true;
    // fora do mundo
    if (Math.abs(x) > WORLD_HALF_X - 6 || Math.abs(z) > WORLD_HALF_Z - 6) return true;
    return false;
}

function planTrees() {
    const random = createRandom(1386); // ano de construção do Bodiam Castle
    const placements = [];
    const occupied = [];

    function isFree(x, z, minDistance) {
        for (const other of occupied) {
            const dx = other.x - x;
            const dz = other.z - z;
            if (dx * dx + dz * dz < minDistance * minDistance) return false;
        }
        return true;
    }

    // far = árvore dos bosques externos: não projeta sombra, para aliviar o desempenho
    function add(type, x, z, height, far = false) {
        placements.push({
            type,
            // 6 é divisível por 2 e por 3: a low poly tem 2 variantes e a animada tem 3
            variant: Math.floor(random() * 6),
            x,
            z,
            height,
            far,
            rotation: random() * Math.PI * 2,
            trunkRadius: type === 'animated' ? 1.4 : 1.2
        });
        occupied.push({ x, z });
    }

    // 1) alameda: de cada lado da estrada que sai do castelo, uma fileira interna (tipos
    //    alternados) e uma fileira externa de árvores low poly, intercalada com a interna
    const avenueStart = -WATER_HALF_Z - RING_INNER_OFFSET - RING_WIDTH - 14;
    const avenueSpacing = 18;
    let index = 0;
    for (let z = avenueStart; z > -WORLD_HALF_Z + 20; z -= avenueSpacing) {
        for (const side of [-1, 1]) {
            const x = side * (APPROACH_HALF_WIDTH + 9 + random() * 3);
            const type = (index + (side > 0 ? 1 : 0)) % 2 === 0 ? 'animated' : 'lowPoly';
            add(type, x, z + (random() - 0.5) * 4, type === 'animated' ? 32 + random() * 8 : 26 + random() * 6);

            const outerZ = z - avenueSpacing / 2;
            if (outerZ > -WORLD_HALF_Z + 20) {
                add('lowPoly', side * (APPROACH_HALF_WIDTH + 24 + random() * 4), outerZ + (random() - 0.5) * 4, 24 + random() * 8);
            }
        }
        index++;
    }

    // 2) gramado em volta do caminho da água: árvores espalhadas na célula central,
    //    ao longo de todo o contorno do caminho
    scatter(280, 7, 14, CELL_HALF_X, CELL_HALF_Z, () => true, 0.4, false);

    // 3) bosques nas 8 células externas (plano base), mais densos longe do castelo
    //    (quase só low poly, que é leve; a animada tem ~6 mil triângulos. Aqui as árvores não
    //    projetam sombra, para aliviar o desempenho)
    scatter(800, 6, 19, WORLD_HALF_X, WORLD_HALF_Z, (x, z) => {
        if (Math.abs(x) < CELL_HALF_X && Math.abs(z) < CELL_HALF_Z) return false;
        // deixa uma clareira gramada logo depois da célula central
        const distance = Math.max(Math.abs(x) - CELL_HALF_X, Math.abs(z) - CELL_HALF_Z);
        return distance > 40 || random() < 0.25;
    }, 0.12, true);

    // sorteia `count` árvores dentro de [-halfX, halfX] x [-halfZ, halfZ], fora dos caminhos/água
    // e afastadas pelo menos `minDistance` umas das outras
    function scatter(count, clearance, minDistance, halfX, halfZ, accept, animatedChance, far) {
        let placed = 0;
        for (let attempt = 0; attempt < count * 40 && placed < count; attempt++) {
            const x = (random() * 2 - 1) * halfX;
            const z = (random() * 2 - 1) * halfZ;
            if (isBlocked(x, z, clearance) || !accept(x, z) || !isFree(x, z, minDistance)) continue;
            const type = random() < animatedChance ? 'animated' : 'lowPoly';
            add(type, x, z, type === 'animated' ? 28 + random() * 14 : 22 + random() * 12, far);
            placed++;
        }
    }

    return placements;
}

// ---------- carregamento e instanciamento dos modelos ----------

// O tree_animate.glb usa a extensão antiga KHR_materials_pbrSpecularGlossiness, que o GLTFLoader
// atual não lê mais (as texturas ficariam de fora). Este plugin pega só a textura difusa e a cor.
class SpecularGlossinessPlugin {
    constructor(parser) {
        this.parser = parser;
        this.name = 'KHR_materials_pbrSpecularGlossiness';
    }

    extendMaterialParams(materialIndex, materialParams) {
        const extension = this.parser.json.materials[materialIndex].extensions?.[this.name];
        if (!extension) return Promise.resolve();

        if (Array.isArray(extension.diffuseFactor)) {
            const [r, g, b] = extension.diffuseFactor;
            materialParams.color = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
        }
        if (extension.diffuseTexture === undefined) return Promise.resolve();
        return this.parser.assignTexture(materialParams, 'map', extension.diffuseTexture, THREE.SRGBColorSpace);
    }
}

// Converte um material do GLTF (PBR) para Lambert, igual ao resto da cena e mais barato de desenhar
const lambertCache = new Map();
function toLambert(material) {
    if (lambertCache.has(material)) return lambertCache.get(material);
    const isFoliage = /leaf|branch/i.test(material.name);
    const lambert = new THREE.MeshLambertMaterial({
        name: material.name,
        map: material.map,
        color: material.color,
        side: THREE.DoubleSide,
        // folhas são planos com textura recortada: descarta os pixels transparentes
        alphaTest: material.alphaTest > 0 ? material.alphaTest : (isFoliage ? 0.5 : 0),
        transparent: false
    });
    lambertCache.set(material, lambert);
    return lambert;
}

// Copia um atributo para Float32 (o GLTF pode usar dados intercalados ou quantizados).
// Se `indices` for dado, copia só esses vértices, nessa ordem.
function toFloatAttribute(attribute, indices = null) {
    const getters = ['getX', 'getY', 'getZ', 'getW'];
    const count = indices ? indices.length : attribute.count;
    const array = new Float32Array(count * attribute.itemSize);
    for (let i = 0; i < count; i++) {
        const source = indices ? indices[i] : i;
        for (let k = 0; k < attribute.itemSize; k++) {
            array[i * attribute.itemSize + k] = attribute[getters[k]](source);
        }
    }
    return new THREE.BufferAttribute(array, attribute.itemSize);
}

// Calcula a matriz que leva as partes de uma árvore para "base em y = 0, centrada em x/z
// e com 1 unidade de altura". Cada parte guarda essa matriz em baseMatrix.
function normalizeParts(parts) {
    const box = new THREE.Box3();
    const partBox = new THREE.Box3();
    for (const part of parts) {
        part.geometry.computeBoundingBox();
        partBox.copy(part.geometry.boundingBox).applyMatrix4(part.matrix);
        box.union(partBox);
    }
    const center = box.getCenter(new THREE.Vector3());
    const height = box.max.y - box.min.y;
    const normalize = new THREE.Matrix4().makeScale(1 / height, 1 / height, 1 / height)
        .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
    for (const part of parts) {
        part.baseMatrix = normalize.clone().multiply(part.matrix);
        part.geometry.computeBoundingSphere();
    }
    return parts;
}

// tree_low_poly_lowpoly.glb: o arquivo traz 2 árvores, cada uma numa malha separada.
// Cada malha vira uma variante (a geometria é usada como está; a posição dela no arquivo
// é compensada pela baseMatrix calculada em normalizeParts).
function buildMeshVariants(gltf) {
    gltf.scene.updateMatrixWorld(true);
    const variants = [];
    gltf.scene.traverse((object) => {
        if (!object.isMesh) return;
        variants.push(normalizeParts([{
            geometry: object.geometry,
            material: toLambert(object.material),
            matrix: object.matrixWorld.clone()
        }]));
    });
    return variants;
}

// Copia só os triângulos `triangleIndices` da geometria.
function extractTriangles(geometry, triangleIndices) {
    const index = geometry.index;
    const remap = new Map();
    const vertices = [];
    const newIndex = [];
    for (const triangle of triangleIndices) {
        for (let corner = 0; corner < 3; corner++) {
            const vertex = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
            if (!remap.has(vertex)) {
                remap.set(vertex, vertices.length);
                vertices.push(vertex);
            }
            newIndex.push(remap.get(vertex));
        }
    }

    const piece = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
        const attribute = geometry.getAttribute(name);
        if (attribute) piece.setAttribute(name, toFloatAttribute(attribute, vertices));
    }
    piece.setIndex(newIndex);
    return piece;
}

// tree_animate.glb: o arquivo traz 3 árvores diferentes lado a lado no eixo x (troncos em
// x ≈ -155, -75 e 0). Cada triângulo vai para a árvore da faixa de x em que está seu centro;
// assim o mesmo arquivo dá 3 variantes de árvore.
function buildSplitVariants(gltf, xThresholds) {
    gltf.scene.updateMatrixWorld(true);
    const variants = Array.from({ length: xThresholds.length + 1 }, () => []);
    const vertex = new THREE.Vector3();

    gltf.scene.traverse((object) => {
        if (!object.isMesh) return;
        const geometry = object.geometry;
        const position = geometry.getAttribute('position');
        const index = geometry.index;
        const triangleCount = index ? index.count / 3 : position.count / 3;
        const buckets = variants.map(() => []);

        for (let triangle = 0; triangle < triangleCount; triangle++) {
            let centerX = 0;
            for (let corner = 0; corner < 3; corner++) {
                const v = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
                centerX += vertex.fromBufferAttribute(position, v).applyMatrix4(object.matrixWorld).x / 3;
            }
            buckets[xThresholds.filter(threshold => centerX > threshold).length].push(triangle);
        }

        buckets.forEach((triangles, variant) => {
            if (triangles.length === 0) return;
            variants[variant].push({
                geometry: extractTriangles(geometry, triangles),
                material: toLambert(object.material),
                matrix: object.matrixWorld.clone()
            });
        });
    });

    return variants.filter(parts => parts.length > 0).map(normalizeParts);
}

// Carrega os dois modelos e desenha todas as árvores com InstancedMesh (uma malha instanciada
// por variante, material e grupo perto/longe, em vez de uma malha por árvore).
function loadTrees(root, placements, groundY) {
    const loader = new GLTFLoader();
    loader.register(parser => new SpecularGlossinessPlugin(parser));

    Promise.all([
        loader.loadAsync(TREE_MODELS.lowPoly),
        loader.loadAsync(TREE_MODELS.animated)
    ]).then(([lowPoly, animated]) => {
        const variants = {
            lowPoly: buildMeshVariants(lowPoly),
            animated: buildSplitVariants(animated, [-105, -35])
        };

        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0);

        for (const type of Object.keys(variants)) {
            variants[type].forEach((parts, variantIndex) => {
                for (const far of [false, true]) {
                    const instances = placements.filter(p =>
                        p.type === type && p.variant % variants[type].length === variantIndex && p.far === far);
                    if (instances.length === 0) continue;

                    for (const part of parts) {
                        const mesh = new THREE.InstancedMesh(part.geometry, part.material, instances.length);
                        instances.forEach((placement, i) => {
                            position.set(placement.x, groundY - 0.05, placement.z);
                            rotation.setFromAxisAngle(up, placement.rotation);
                            scale.setScalar(placement.height);
                            matrix.compose(position, rotation, scale).multiply(part.baseMatrix);
                            mesh.setMatrixAt(i, matrix);
                        });
                        mesh.instanceMatrix.needsUpdate = true;
                        mesh.computeBoundingSphere();
                        mesh.castShadow = !far;
                        mesh.receiveShadow = !/leaf|branch/i.test(part.material.name);
                        mesh.name = `${type}-${variantIndex}-${far ? 'far' : 'near'}-${part.material.name}`;

                        root.add(mesh);
                    }
                }
            });
        }
    }).catch((error) => console.error('Erro ao carregar as árvores:', error));

}
