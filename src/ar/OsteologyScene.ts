import * as THREE from 'three';
import type { CalibrationProfile, ShaderConfig, TrackingFrame } from '../cv/types';
import {
  createOsteologyMaterial,
  getShaderPalette,
  updateOsteologyUniforms,
} from './shaders';
import { buildProceduralSkull, type SkullMeshBundle } from './skullGeometry';

const DEG_TO_RAD = Math.PI / 180;

/**
 * Self-contained Three.js WebGL scene synced to the video/image frame plane.
 * Positions, orients, and scales the procedural 3D cranial/maxillofacial mesh
 * directly onto tracked facial landmarks (nasion, zygomatic arches, chin/mandible).
 */
export class OsteologyScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private skullGroup: THREE.Group;
  private skull: SkullMeshBundle;
  private boneMat: THREE.ShaderMaterial;
  private cavityMat: THREE.ShaderMaterial;
  private wireMat: THREE.LineBasicMaterial;
  private sutureMat: THREE.LineBasicMaterial;
  private width = 640;
  private height = 480;
  private startedMs = performance.now();

  constructor(canvas: HTMLCanvasElement, initialShader: ShaderConfig) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true, // needed for clean snapshot & MediaRecorder compositing
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();

    // Camera intrinsics tuned for natural webcam/portrait perspective (~42° vertical FOV)
    this.camera = new THREE.PerspectiveCamera(42, 4 / 3, 0.1, 40);
    this.camera.position.set(0, 0, 5.2);

    this.boneMat = createOsteologyMaterial(initialShader, false);
    this.cavityMat = createOsteologyMaterial(initialShader, true);

    const palette = getShaderPalette(initialShader.colorTheme);
    this.wireMat = new THREE.LineBasicMaterial({
      color: palette.wire,
      transparent: true,
      opacity: initialShader.wireframeOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sutureMat = new THREE.LineBasicMaterial({
      color: palette.suture,
      transparent: true,
      opacity: Math.min(1, initialShader.wireframeOpacity * 1.2),
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.skull = buildProceduralSkull(
      this.boneMat,
      this.cavityMat,
      this.wireMat,
      this.sutureMat,
    );

    this.skullGroup = new THREE.Group();
    this.skullGroup.add(this.skull.root);
    this.scene.add(this.skullGroup);
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    if (safeW === this.width && safeH === this.height) return;
    this.width = safeW;
    this.height = safeH;
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, false);
  }

  render(
    frame: TrackingFrame,
    shader: ShaderConfig,
    calibration: CalibrationProfile,
    visible: boolean,
    mirrored: boolean,
  ): void {
    if (!visible || !frame.anchors || frame.status === 'lost') {
      this.renderer.clear();
      return;
    }

    const elapsedSec = (performance.now() - this.startedMs) * 0.001;
    updateOsteologyUniforms(this.boneMat, shader, elapsedSec);
    updateOsteologyUniforms(this.cavityMat, shader, elapsedSec);

    const palette = getShaderPalette(shader.colorTheme);
    this.wireMat.color.copy(palette.wire);
    this.wireMat.opacity = shader.wireframeOpacity;
    this.sutureMat.color.copy(palette.suture);
    this.sutureMat.opacity = Math.min(1, shader.wireframeOpacity * 1.15);

    for (const m of this.skull.volumeMeshes) m.visible = shader.showVolume;
    for (const m of this.skull.cavityMeshes) m.visible = shader.showVolume;
    for (const w of this.skull.wireMeshes) w.visible = shader.showWireframe;
    for (const s of this.skull.sutureLines) s.visible = shader.showSutures;

    // Frustum dimensions on Z = 0 plane
    const dist = this.camera.position.z;
    const viewHeight = 2 * Math.tan((this.camera.fov * 0.5) * DEG_TO_RAD) * dist;
    const viewWidth = viewHeight * this.camera.aspect;

    // Anchor lock: lock X to nasal/eye midline and Y directly to the inter-pupillary eye line
    const a = frame.anchors;
    const eyeMidX = (a.leftEyeCenter.x + a.rightEyeCenter.x) * 0.5;
    const eyeMidY = (a.leftEyeCenter.y + a.rightEyeCenter.y) * 0.5;
    const anchorXNorm = a.nasion.x * 0.55 + eyeMidX * 0.45;
    const anchorYNorm = eyeMidY;

    const mappedX = mirrored ? 1 - anchorXNorm : anchorXNorm;
    const worldX = (mappedX - 0.5) * viewWidth + calibration.offsetX;
    const worldEyeY = (0.5 - anchorYNorm) * viewHeight + calibration.offsetY;
    const worldZ = calibration.offsetZ;

    // Anatomical scaling from eye-to-chin span (skull orbits at y=+0.145, menton at y=-0.86 => delta=1.005)
    // blended with bi-zygomatic width (~1.42 skull units)
    const eyeToChinWorld = Math.max(0.05, Math.abs(a.chin.y - eyeMidY)) * viewHeight;
    const zygWidthWorld = Math.max(0.05, Math.abs(a.rightZygoma.x - a.leftZygoma.x)) * viewWidth;
    const scaleFromVertical = eyeToChinWorld / 1.005;
    const scaleFromWidth = zygWidthWorld / 1.42;
    const baseScale =
      (scaleFromVertical * 0.65 + scaleFromWidth * 0.35) *
      calibration.scaleMultiplier *
      0.96;

    // Apply calibrated neutral pose delta
    const relPitch = frame.pose.pitch - calibration.neutralPose.pitch;
    const relYaw = frame.pose.yaw - calibration.neutralPose.yaw;
    const relRoll = frame.pose.roll - calibration.neutralPose.roll;

    const signMirror = mirrored ? -1 : 1;

    // Shift skull origin down by orbital Y (+0.145) so orbits sit dead-center on the tracked eyes
    this.skullGroup.position.set(worldX, worldEyeY - baseScale * 0.145, worldZ);
    this.skullGroup.scale.setScalar(Math.max(0.15, Math.min(4.0, baseScale)));

    this.skullGroup.rotation.order = 'YXZ';
    this.skullGroup.rotation.set(
      relPitch * DEG_TO_RAD,
      relYaw * DEG_TO_RAD * signMirror,
      -relRoll * DEG_TO_RAD * signMirror,
    );

    // Subtle visual fade during grace hold so tracking loss feels honest, not frozen
    if (frame.status === 'grace_hold') {
      const holdFactor = Math.max(0.28, frame.confidence);
      this.boneMat.uniforms.uOpacity.value = shader.opacity * holdFactor;
      this.wireMat.opacity = shader.wireframeOpacity * holdFactor;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.skull.dispose();
    this.boneMat.dispose();
    this.cavityMat.dispose();
    this.wireMat.dispose();
    this.sutureMat.dispose();
    this.renderer.dispose();
  }
}
