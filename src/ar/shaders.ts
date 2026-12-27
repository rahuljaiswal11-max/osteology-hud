import * as THREE from 'three';
import type { ShaderConfig } from '../cv/types';

export interface ThemePalette {
  primary: THREE.Color;
  core: THREE.Color;
  wire: THREE.Color;
  scan: THREE.Color;
  cavity: THREE.Color;
  suture: THREE.Color;
}

export function getShaderPalette(theme: ShaderConfig['colorTheme']): ThemePalette {
  if (theme === 'xray_white') {
    return {
      primary: new THREE.Color('#f4f7fa'),
      core: new THREE.Color('#98a4b0'),
      wire: new THREE.Color('#ffffff'),
      scan: new THREE.Color('#e2e8f0'),
      cavity: new THREE.Color('#060709'),
      suture: new THREE.Color('#eef2f7'),
    };
  }
  if (theme === 'ct_bone') {
    return {
      primary: new THREE.Color('#dbe8ee'),
      core: new THREE.Color('#869aa8'),
      wire: new THREE.Color('#f4f9fc'),
      scan: new THREE.Color('#8ce8f5'),
      cavity: new THREE.Color('#131b22'),
      suture: new THREE.Color('#d2e4ee'),
    };
  }
  if (theme === 'lab_amber') {
    return {
      primary: new THREE.Color('#ffd27d'),
      core: new THREE.Color('#9c6f28'),
      wire: new THREE.Color('#ffe6b0'),
      scan: new THREE.Color('#5ee7f0'),
      cavity: new THREE.Color('#1c140a'),
      suture: new THREE.Color('#f5b942'),
    };
  }
  // default: ice_cyan
  return {
    primary: new THREE.Color('#93f2f8'),
    core: new THREE.Color('#278294'),
    wire: new THREE.Color('#c8fbff'),
    scan: new THREE.Color('#5ee7f0'),
    cavity: new THREE.Color('#091318'),
    suture: new THREE.Color('#74e8f2'),
  };
}

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    vLocalPos = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vec4 mvPosition = viewMatrix * worldPosition;
    vViewPos = -mvPosition.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform vec3 uScanColor;
  uniform float uOpacity;
  uniform float uFresnelPower;
  uniform float uTime;
  uniform float uScanlineSpeed;
  uniform float uScanlineIntensity;
  uniform float uClipY;
  uniform float uClipZ;
  uniform float uOcclusionFeather;
  uniform float uIsCavity;

  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    // Adjustable axial (Y) and coronal (Z) CT-like slice clipping
    if (vLocalPos.y > uClipY || vLocalPos.z > uClipZ) {
      discard;
    }

    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    float ndv = abs(dot(N, V));

    // Grazing-angle CT/holographic Fresnel
    float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), uFresnelPower);

    // Subtle micro-slice CT banding along vertical skull axis
    float fineSlices = 0.5 + 0.5 * sin(vLocalPos.y * 86.0);
    float sliceAccent = smoothstep(0.75, 1.0, fineSlices) * 0.16;

    // Animated vertical scanline sweep across face
    float scanPos = mix(-1.25, 1.25, fract(uTime * uScanlineSpeed * 0.22));
    float distScan = abs(vLocalPos.y - scanPos);
    float scanBand = exp(-distScan * distScan * 42.0) * uScanlineIntensity;

    // Slice edge highlight right next to active clip planes
    float clipEdgeY = exp(-pow((uClipY - vLocalPos.y) * 28.0, 2.0)) * step(-0.98, 0.99 - uClipY);
    float clipEdgeZ = exp(-pow((uClipZ - vLocalPos.z) * 28.0, 2.0)) * step(-0.98, 0.99 - uClipZ);
    float clipHighlight = clamp(clipEdgeY + clipEdgeZ, 0.0, 1.0) * 0.7;

    // Soft peripheral feathering so beard/headphones/hairline edges blend cleanly
    float radial = length(vec2(vLocalPos.x * 1.12, (vLocalPos.y + 0.12) * 0.9));
    float feather = 1.0 - smoothstep(
      mix(1.35, 0.62, uOcclusionFeather),
      mix(1.65, 1.18, uOcclusionFeather),
      radial
    );

    if (uIsCavity > 0.5) {
      // Recessed orbits & piriform nasal aperture read dark for instant bone contrast
      float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.2);
      vec3 cavCol = mix(vec3(0.02, 0.05, 0.07), uPrimaryColor * 0.45, rim);
      float cavAlpha = uOpacity * (0.48 + rim * 0.28) * feather;
      gl_FragColor = vec4(cavCol, cavAlpha);
      return;
    }

    vec3 baseCol = mix(uCoreColor, uPrimaryColor, clamp(fresnel * 1.25 + sliceAccent, 0.0, 1.0));
    baseCol += uScanColor * (scanBand * 0.85 + clipHighlight * 0.95);

    // Radiographic density feel: thicker edges, clearer interior
    float alpha = (0.14 + fresnel * 0.78 + sliceAccent * 0.5 + scanBand * 0.42 + clipHighlight * 0.5);
    alpha *= uOpacity * feather;

    gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.95));
  }
`;

export function createOsteologyMaterial(
  config: ShaderConfig,
  isCavity = false,
): THREE.ShaderMaterial {
  const palette = getShaderPalette(config.colorTheme);
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: isCavity,
    side: THREE.DoubleSide,
    blending: isCavity ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uPrimaryColor: { value: palette.primary.clone() },
      uCoreColor: { value: palette.core.clone() },
      uScanColor: { value: palette.scan.clone() },
      uOpacity: { value: config.opacity },
      uFresnelPower: { value: config.fresnelPower },
      uTime: { value: 0 },
      uScanlineSpeed: { value: config.scanlineSpeed },
      uScanlineIntensity: { value: config.scanlineIntensity },
      uClipY: { value: config.clipY * 1.25 },
      uClipZ: { value: config.clipZ * 1.25 },
      uOcclusionFeather: { value: config.occlusionFeather },
      uIsCavity: { value: isCavity ? 1.0 : 0.0 },
    },
  });
}

export function updateOsteologyUniforms(
  material: THREE.ShaderMaterial,
  config: ShaderConfig,
  elapsedSec: number,
): void {
  const palette = getShaderPalette(config.colorTheme);
  material.uniforms.uPrimaryColor.value.copy(palette.primary);
  material.uniforms.uCoreColor.value.copy(palette.core);
  material.uniforms.uScanColor.value.copy(palette.scan);
  material.uniforms.uOpacity.value = config.opacity;
  material.uniforms.uFresnelPower.value = config.fresnelPower;
  material.uniforms.uTime.value = elapsedSec;
  material.uniforms.uScanlineSpeed.value = config.scanlineSpeed;
  material.uniforms.uScanlineIntensity.value = config.scanlineIntensity;
  // Map UI -1..1 sliders to full anatomical skull Y/Z bounds
  material.uniforms.uClipY.value = config.clipY * 1.25;
  material.uniforms.uClipZ.value = config.clipZ * 1.25;
  material.uniforms.uOcclusionFeather.value = config.occlusionFeather;
}
