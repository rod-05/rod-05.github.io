import * as THREE from 'three';

export function initRenderer(color = 'rgb(0, 0, 0)', shadowMapType = THREE.PCFShadowMap) {
    const renderer = new THREE.WebGLRenderer();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = shadowMapType;
    renderer.setClearColor(new THREE.Color(color));
    renderer.setSize(window.innerWidth, window.innerHeight);
    document.getElementById('webgl-output').appendChild(renderer.domElement);
    return renderer;
}

export function onWindowResize(camera, renderer, frustumSize = 5) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;

    if (camera instanceof THREE.PerspectiveCamera) {
        camera.aspect = aspect;
    }
    if (camera instanceof THREE.OrthographicCamera) {
        camera.left = -frustumSize * aspect / 2;
        camera.right = frustumSize * aspect / 2;
        camera.top = frustumSize / 2;
        camera.bottom = -frustumSize / 2;
    }

    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
}

export function createGroundPlaneXZ(width, height, widthSegments = 10, heightSegments = 10, color = 'rgb(200, 200, 200)') {
    const geometry = new THREE.PlaneGeometry(width, height, widthSegments, heightSegments);
    const material = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
    const plane = new THREE.Mesh(geometry, material);
    plane.receiveShadow = true;
    plane.matrixAutoUpdate = false;
    plane.matrix.makeTranslation(0, -0.1, 0).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    return plane;
}
