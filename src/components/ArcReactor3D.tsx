import React, { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Mic, MicOff, Volume2, AlertTriangle, Radio } from 'lucide-react';

interface Props {
  isListening: boolean;
  isAlwaysListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  audioLevel: number;
  interimTranscript: string;
  micPermissionState?: 'prompt' | 'granted' | 'denied';
  errorMessage?: string | null;
  isRecordingFallback?: boolean;
  onToggleAlwaysListening: () => void;
  onStartListeningOnce: () => void;
  onStopListening?: () => void;
  onStopSpeaking: () => void;
  onRequestMicPermission?: () => Promise<boolean>;
  onStartFallbackRecording?: () => void;
  onStopFallbackRecording?: () => void;
}

export const ArcReactor3D: React.FC<Props> = ({
  isListening,
  isAlwaysListening,
  isSpeaking,
  isThinking,
  audioLevel,
  interimTranscript,
  micPermissionState = 'prompt',
  errorMessage,
  isRecordingFallback = false,
  onToggleAlwaysListening,
  onStartListeningOnce,
  onStopListening,
  onStopSpeaking,
  onRequestMicPermission,
  onStartFallbackRecording,
  onStopFallbackRecording,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  // Mutable refs for animation loop
  const stateRef = useRef({
    isListening,
    isSpeaking,
    isThinking,
    isRecordingFallback,
    audioLevel,
    hovered: false,
    targetTiltX: 0,
    targetTiltY: 0,
    currentTiltX: 0,
    currentTiltY: 0,
    currentScale: 1,
    micDenied: micPermissionState === 'denied',
  });

  useEffect(() => {
    stateRef.current.isListening = isListening;
    stateRef.current.isSpeaking = isSpeaking;
    stateRef.current.isThinking = isThinking;
    stateRef.current.isRecordingFallback = isRecordingFallback;
    stateRef.current.audioLevel = audioLevel;
    stateRef.current.micDenied = micPermissionState === 'denied';
  }, [isListening, isSpeaking, isThinking, isRecordingFallback, audioLevel, micPermissionState]);

  // Pointer move for 3D parallax tilt
  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    stateRef.current.targetTiltX = y * 0.35;
    stateRef.current.targetTiltY = x * 0.45;
  }, []);

  const handlePointerLeave = useCallback(() => {
    stateRef.current.targetTiltX = 0;
    stateRef.current.targetTiltY = 0;
    stateRef.current.hovered = false;
  }, []);

  // Three.js Scene Setup & Lifecycle
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 400;
    const height = container.clientHeight || 400;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0, 7.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    container.appendChild(renderer.domElement);

    // Studio Environment Reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Balanced Studio & Holographic Lighting Setup
    const ambientLight = new THREE.AmbientLight(0x0f172a, 1.35);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0b1120, 0.95);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xe0f2fe, 2.1);
    dirLight.position.set(5, 5, 8);
    scene.add(dirLight);

    const warmRimLight = new THREE.DirectionalLight(0xfbbf24, 0.65);
    warmRimLight.position.set(4, -5, -2);
    scene.add(warmRimLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.5);
    rimLight.position.set(-5, -4, -4);
    scene.add(rimLight);

    // Central dynamic PointLight for plasma glow
    const corePointLight = new THREE.PointLight(0x00f0ff, 3.8, 14, 1.4);
    corePointLight.position.set(0, 0, 0.9);
    scene.add(corePointLight);

    // Master 3D Group for Arc Reactor
    const reactorGroup = new THREE.Group();
    scene.add(reactorGroup);

    // Materials Pool
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.92,
      roughness: 0.18,
    });

    const brushedRingMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.88,
      roughness: 0.35,
    });

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      metalness: 0.95,
      roughness: 0.22,
    });

    const glowingCyanMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.5,
      roughness: 0.1,
      metalness: 0.3,
    });

    const coreTriangleMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x00e5ff,
      emissiveIntensity: 3.2,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.92,
    });

    const innerLightMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });

    // 1. Primary Outer Heavy Housing Ring
    const outerRingGeo = new THREE.TorusGeometry(2.35, 0.18, 32, 64);
    const outerRing = new THREE.Mesh(outerRingGeo, titaniumMat);
    reactorGroup.add(outerRing);

    // 2. Beveled Inner Chassis Ring
    const chassisGeo = new THREE.CylinderGeometry(2.3, 2.3, 0.32, 48, 1, true);
    const chassisMesh = new THREE.Mesh(chassisGeo, brushedRingMat);
    chassisMesh.rotation.x = Math.PI / 2;
    reactorGroup.add(chassisMesh);

    // 3. 10 Symmetrical Outer Fastener Brackets
    const bracketGeo = new THREE.BoxGeometry(0.18, 0.45, 0.38);
    const bracketGroup = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const bracket = new THREE.Mesh(bracketGeo, titaniumMat);
      bracket.position.x = Math.cos(angle) * 2.35;
      bracket.position.y = Math.sin(angle) * 2.35;
      bracket.position.z = 0.02;
      bracket.rotation.z = angle + Math.PI / 2;
      bracketGroup.add(bracket);
    }
    reactorGroup.add(bracketGroup);

    // 4. 10 Iconic Copper Induction Coils with Luminous Core Bed
    const coilBedGeo = new THREE.TorusGeometry(1.82, 0.08, 24, 64);
    const coilBed = new THREE.Mesh(coilBedGeo, glowingCyanMat);
    reactorGroup.add(coilBed);

    const coilGeo = new THREE.TorusGeometry(0.24, 0.07, 16, 28);
    const coilsGroup = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const coil = new THREE.Mesh(coilGeo, copperMat);
      coil.position.x = Math.cos(angle) * 1.82;
      coil.position.y = Math.sin(angle) * 1.82;
      coil.position.z = 0.06;
      coil.rotation.z = angle + Math.PI / 2;
      coilsGroup.add(coil);
    }
    reactorGroup.add(coilsGroup);

    // 5. Counter-Rotating Mechanical Dial Rings
    const dialRing1 = new THREE.Group();
    const dial1Geo = new THREE.TorusGeometry(1.42, 0.04, 16, 48);
    const dial1Mesh = new THREE.Mesh(dial1Geo, brushedRingMat);
    dialRing1.add(dial1Mesh);

    // Tooth segments on Dial 1
    const toothGeo = new THREE.BoxGeometry(0.06, 0.14, 0.08);
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, titaniumMat);
      tooth.position.x = Math.cos(angle) * 1.42;
      tooth.position.y = Math.sin(angle) * 1.42;
      tooth.rotation.z = angle;
      dialRing1.add(tooth);
    }
    dialRing1.position.z = 0.1;
    reactorGroup.add(dialRing1);

    const dialRing2 = new THREE.Group();
    const dial2Geo = new THREE.TorusGeometry(1.15, 0.03, 16, 48);
    const dial2Mesh = new THREE.Mesh(dial2Geo, glowingCyanMat);
    dialRing2.add(dial2Mesh);
    dialRing2.position.z = 0.14;
    reactorGroup.add(dialRing2);

    // 6. Center Mark VI Triangular Palladium/Vibranium Core
    const triShape = new THREE.Shape();
    const triSize = 0.82;
    // Inverted Triangle matching Mark VI
    triShape.moveTo(-triSize, triSize * 0.58);
    triShape.lineTo(triSize, triSize * 0.58);
    triShape.lineTo(0, -triSize * 1.05);
    triShape.closePath();

    const extrudeSettings = {
      depth: 0.22,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.06,
      bevelThickness: 0.06,
    };
    const triangleGeo = new THREE.ExtrudeGeometry(triShape, extrudeSettings);
    triangleGeo.center();
    const triangleMesh = new THREE.Mesh(triangleGeo, coreTriangleMat);
    triangleMesh.position.z = 0.22;
    reactorGroup.add(triangleMesh);

    // Inner Luminous Core Arc
    const innerTriShape = new THREE.Shape();
    const innerSize = 0.48;
    innerTriShape.moveTo(-innerSize, innerSize * 0.58);
    innerTriShape.lineTo(innerSize, innerSize * 0.58);
    innerTriShape.lineTo(0, -innerSize * 1.05);
    innerTriShape.closePath();

    const innerTriGeo = new THREE.ExtrudeGeometry(innerTriShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.04,
      bevelThickness: 0.04,
    });
    innerTriGeo.center();
    const innerTriMesh = new THREE.Mesh(innerTriGeo, innerLightMat);
    innerTriMesh.position.z = 0.28;
    reactorGroup.add(innerTriMesh);

    // 7. Glowing Central Orb + Volumetric Procedural Plasma Glow Sprite
    const orbGeo = new THREE.SphereGeometry(0.24, 24, 24);
    const orbMesh = new THREE.Mesh(orbGeo, innerLightMat);
    orbMesh.position.set(0, 0, 0.32);
    reactorGroup.add(orbMesh);

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gctx = glowCanvas.getContext('2d');
    if (gctx) {
      const grad = gctx.createRadialGradient(128, 128, 4, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.18, 'rgba(186, 230, 253, 0.72)');
      grad.addColorStop(0.42, 'rgba(14, 165, 233, 0.34)');
      grad.addColorStop(0.75, 'rgba(2, 132, 199, 0.08)');
      grad.addColorStop(1, 'rgba(2, 132, 199, 0.0)');
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 256, 256);
    }
    const coreGlowTex = new THREE.CanvasTexture(glowCanvas);
    coreGlowTex.colorSpace = THREE.SRGBColorSpace;
    const coreGlowMat = new THREE.SpriteMaterial({
      map: coreGlowTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreGlowSprite = new THREE.Sprite(coreGlowMat);
    coreGlowSprite.scale.set(2.8, 2.8, 1);
    coreGlowSprite.position.set(0, 0, 0.34);
    reactorGroup.add(coreGlowSprite);

    // 7b. Outer Holographic Telemetry Dial Ring (procedural CanvasTexture)
    const hudDialCanvas = document.createElement('canvas');
    hudDialCanvas.width = 512;
    hudDialCanvas.height = 512;
    const hctx = hudDialCanvas.getContext('2d');
    if (hctx) {
      const hc = 256;
      hctx.clearRect(0, 0, 512, 512);
      hctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      hctx.lineWidth = 2;
      hctx.beginPath();
      hctx.arc(hc, hc, 236, 0, Math.PI * 2);
      hctx.stroke();
      for (let t = 0; t < 72; t++) {
        const a = (t / 72) * Math.PI * 2;
        const major = t % 6 === 0;
        const r0 = major ? 214 : 224;
        hctx.strokeStyle = major ? 'rgba(224, 242, 254, 0.85)' : 'rgba(56, 189, 248, 0.45)';
        hctx.lineWidth = major ? 2.6 : 1.2;
        hctx.beginPath();
        hctx.moveTo(hc + Math.cos(a) * r0, hc + Math.sin(a) * r0);
        hctx.lineTo(hc + Math.cos(a) * 234, hc + Math.sin(a) * 234);
        hctx.stroke();
      }
      // 3 crisp glowing segmented outer arcs
      for (let aIdx = 0; aIdx < 3; aIdx++) {
        const s = aIdx * ((Math.PI * 2) / 3) + 0.15;
        hctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
        hctx.lineWidth = 4;
        hctx.beginPath();
        hctx.arc(hc, hc, 246, s, s + 0.95);
        hctx.stroke();
      }
    }
    const hudDialTex = new THREE.CanvasTexture(hudDialCanvas);
    hudDialTex.colorSpace = THREE.SRGBColorSpace;
    hudDialTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const hudDialGeo = new THREE.PlaneGeometry(6.0, 6.0);
    const hudDialMat = new THREE.MeshBasicMaterial({
      map: hudDialTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const hudDialMesh = new THREE.Mesh(hudDialGeo, hudDialMat);
    hudDialMesh.position.z = -0.18;
    reactorGroup.add(hudDialMesh);

    // 8. Holographic Swirling Ion Particle Cloud
    const particleCount = 220;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const radius = 1.0 + Math.random() * 2.4;
      const theta = Math.random() * Math.PI * 2;
      const z = (Math.random() - 0.5) * 1.6;
      particlePositions[i * 3] = Math.cos(theta) * radius;
      particlePositions[i * 3 + 1] = Math.sin(theta) * radius;
      particlePositions[i * 3 + 2] = z;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.055,
      map: coreGlowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    reactorGroup.add(particles);

    // WebGL context-loss handling
    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Animation & Render Loop
    let animId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const scheduleNext = (cb: () => void) => {
      if (disposed) return;
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl?.fenceSync) {
          animId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            animId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            animId = window.setTimeout(cb, 80);
          }
        };
        animId = window.setTimeout(poll, 5);
      } else {
        animId = requestAnimationFrame(cb);
      }
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const motionFactor = prefersReducedMotion ? 0.2 : 1.0;

    const _targetColor = new THREE.Color(0x00f0ff);
    const _particleTargetColor = new THREE.Color(0x7dd3fc);

    const render = () => {
      if (disposed) return;
      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const state = stateRef.current;

      // Parallax Tilt & Tactile Hover Scale Damping
      state.currentTiltX = THREE.MathUtils.damp(state.currentTiltX, state.targetTiltX * motionFactor, 6.0, delta);
      state.currentTiltY = THREE.MathUtils.damp(state.currentTiltY, state.targetTiltY * motionFactor, 6.0, delta);
      state.currentScale = THREE.MathUtils.damp(state.currentScale, state.hovered ? 1.045 : 1.0, 7.5, delta);

      reactorGroup.rotation.x = state.currentTiltX;
      reactorGroup.rotation.y = state.currentTiltY;
      reactorGroup.scale.setScalar(state.currentScale);

      // Activity multiplier + dynamic state color response
      let spinSpeed = 0.6;
      let pulseAmp = 1.0;

      if (state.micDenied) {
        _targetColor.setHex(0xf43f5e);
        _particleTargetColor.setHex(0xfda4af);
      } else if (state.isSpeaking) {
        spinSpeed = 1.6;
        pulseAmp = 1.4 + (state.audioLevel / 100) * 1.2;
        _targetColor.setHex(0x7dd3fc);
        _particleTargetColor.setHex(0xe0f2fe);
      } else if (state.isThinking || state.isRecordingFallback) {
        spinSpeed = 2.4;
        pulseAmp = 1.2 + Math.sin(elapsed * 8) * 0.3;
        _targetColor.setHex(state.isRecordingFallback ? 0xa855f7 : 0xfbbf24);
        _particleTargetColor.setHex(state.isRecordingFallback ? 0xd8b4fe : 0xfde68a);
      } else if (state.isListening) {
        spinSpeed = 1.0;
        pulseAmp = 1.2 + (state.audioLevel / 100) * 1.5;
        _targetColor.setHex(0x2dd4bf);
        _particleTargetColor.setHex(0x99f6e4);
      } else {
        _targetColor.setHex(0x00f0ff);
        _particleTargetColor.setHex(0x7dd3fc);
      }

      const colorLerp = Math.min(1, delta * 5.0);
      corePointLight.color.lerp(_targetColor, colorLerp);
      coreTriangleMat.emissive.lerp(_targetColor, colorLerp);
      glowingCyanMat.emissive.lerp(_targetColor, colorLerp);
      particleMat.color.lerp(_particleTargetColor, colorLerp);

      // Smooth Rotation of concentric rings
      const scaledSpin = spinSpeed * motionFactor;
      dialRing1.rotation.z += delta * scaledSpin * 0.8;
      dialRing2.rotation.z -= delta * scaledSpin * 1.2;
      coilsGroup.rotation.z += delta * scaledSpin * 0.2;
      hudDialMesh.rotation.z += delta * scaledSpin * 0.14;
      particles.rotation.z += delta * scaledSpin * 0.28;

      // Pulse Core Intensity
      const audioBoost = (state.audioLevel / 100) * 1.8;
      corePointLight.intensity = (3.8 + Math.sin(elapsed * 3) * 0.65 + audioBoost) * pulseAmp;

      const dynamicEmissive = Math.max(2.0, (2.8 + audioBoost * 1.5) * pulseAmp);
      coreTriangleMat.emissiveIntensity = dynamicEmissive;
      glowingCyanMat.emissiveIntensity = dynamicEmissive * 0.85;

      // Subtle breath scale on center core & volumetric sprite
      const coreScale = 1.0 + Math.sin(elapsed * 2.5) * 0.03 + (state.audioLevel / 100) * 0.15;
      triangleMesh.scale.set(coreScale, coreScale, coreScale);
      orbMesh.scale.set(coreScale, coreScale, coreScale);
      const glowScale = 2.6 + Math.sin(elapsed * 2.5) * 0.22 + (state.audioLevel / 100) * 0.85;
      coreGlowSprite.scale.set(glowScale, glowScale, 1);

      if (!contextLost) {
        renderer.render(scene, camera);
      }
      scheduleNext(render);
    };

    render();

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObs?.observe(container);

    // Cleanup on unmount
    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      clearTimeout(animId);
      window.removeEventListener('resize', handleResize);
      resizeObs?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.dispose();
      outerRingGeo.dispose();
      chassisGeo.dispose();
      bracketGeo.dispose();
      coilBedGeo.dispose();
      coilGeo.dispose();
      dial1Geo.dispose();
      dial2Geo.dispose();
      toothGeo.dispose();
      triangleGeo.dispose();
      innerTriGeo.dispose();
      orbGeo.dispose();
      hudDialGeo.dispose();
      particleGeo.dispose();
      titaniumMat.dispose();
      brushedRingMat.dispose();
      copperMat.dispose();
      glowingCyanMat.dispose();
      coreTriangleMat.dispose();
      innerLightMat.dispose();
      coreGlowMat.dispose();
      coreGlowTex.dispose();
      hudDialMat.dispose();
      hudDialTex.dispose();
      particleMat.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const isActive = isListening || isSpeaking || isThinking || isRecordingFallback;

  let statusLabel = 'J.A.R.V.I.S. ONLINE';
  let statusBadgeStyle = 'border-cyan-500/40 text-cyan-300 bg-cyan-950/40 shadow-[0_0_15px_rgba(6,182,212,0.2)]';

  if (micPermissionState === 'denied') {
    statusLabel = 'MIKROFON GESPERRT';
    statusBadgeStyle = 'border-rose-500/50 text-rose-300 bg-rose-950/50 shadow-[0_0_15px_rgba(244,63,94,0.2)]';
  } else if (isRecordingFallback) {
    statusLabel = 'AUFNAHME AKTIV (GEMINI)';
    statusBadgeStyle = 'border-purple-500/50 text-purple-300 bg-purple-950/50 shadow-[0_0_15px_rgba(168,85,247,0.2)]';
  } else if (isThinking) {
    statusLabel = 'BERECHNE ANTWORT...';
    statusBadgeStyle = 'border-amber-500/40 text-amber-300 bg-amber-950/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]';
  } else if (isSpeaking) {
    statusLabel = 'J.A.R.V.I.S. ANTWORTET';
    statusBadgeStyle = 'border-sky-400/50 text-sky-200 bg-sky-950/50 shadow-[0_0_20px_rgba(56,189,248,0.3)]';
  } else if (isListening) {
    statusLabel = isAlwaysListening ? 'DAUERHAFT AKTIV' : 'HÖRE ZU...';
    statusBadgeStyle = 'border-emerald-500/50 text-emerald-300 bg-emerald-950/50 shadow-[0_0_20px_rgba(16,185,129,0.3)]';
  }

  const handleReactorClick = () => {
    if (isSpeaking) {
      onStopSpeaking();
    } else if (micPermissionState === 'denied' && onRequestMicPermission) {
      onRequestMicPermission();
    } else {
      onStartListeningOnce();
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center p-5 rounded-3xl bg-slate-950/92 border border-cyan-500/30 shadow-[0_0_50px_rgba(6,182,212,0.15)] overflow-hidden select-none">
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.12)_0%,transparent_70%)] pointer-events-none" />

      {/* Permission alert if mic blocked */}
      {errorMessage && (
        <div className="relative z-30 w-full mb-3 p-3 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs flex items-center justify-between gap-3 shadow-md">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          {onRequestMicPermission && (
            <button
              onClick={onRequestMicPermission}
              className="px-3 py-1 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold text-xs transition cursor-pointer shrink-0"
            >
              Erlauben
            </button>
          )}
        </div>
      )}

      {/* Top Streamlined Status Badge */}
      <div className="relative z-20 w-full flex items-center justify-between gap-2 mb-2 font-mono text-xs">
        <div className={`px-3 py-1 rounded-full border tracking-wider text-[11px] font-bold flex items-center gap-2 ${statusBadgeStyle}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-cyan-300' : 'bg-cyan-500/80'}`} />
          {statusLabel}
        </div>

        <button
          onClick={onToggleAlwaysListening}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] transition-all cursor-pointer ${
            isAlwaysListening
              ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
              : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-cyan-300 hover:border-cyan-500/40'
          }`}
          title="Dauerhaftes Zuhören an-/ausschalten"
        >
          <Radio className="w-3 h-3" />
          <span>Auto-Listen: {isAlwaysListening ? 'EIN' : 'AUS'}</span>
        </button>
      </div>

      {/* 3D WebGL Arc Reactor Viewport with Mouse Parallax & Click Interaction */}
      <div
        className="relative w-full max-w-sm aspect-square my-2 flex items-center justify-center cursor-pointer group"
        onPointerMove={handlePointerMove}
        onPointerEnter={() => {
          stateRef.current.hovered = true;
        }}
        onPointerLeave={handlePointerLeave}
        onClick={handleReactorClick}
      >
        {/* Three.js Canvas Container */}
        <div ref={mountRef} className="w-full h-full" />

        {/* Subtle click prompt overlay */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/80 border border-cyan-500/30 text-[10px] font-mono text-cyan-400/80 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
          {isSpeaking ? 'Klicken zum Stummschalten' : 'Klicken zum Sprechen'}
        </div>
      </div>

      {/* Live Interim Transcript Bubble if active */}
      {interimTranscript && (
        <div className="relative z-20 w-full mb-3 px-4 py-2.5 rounded-2xl bg-cyan-950/50 border border-cyan-500/40 text-cyan-200 text-xs text-center font-mono animate-fade-in shadow-inner">
          <span className="text-slate-400 mr-2">Ich höre:</span>
          "{interimTranscript}"
        </div>
      )}

      {/* Clean Bottom Voice Trigger Controls */}
      <div className="relative z-20 w-full flex items-center justify-center gap-3 mt-1">
        <button
          onClick={handleReactorClick}
          className={`flex-1 py-3 px-4 rounded-2xl border font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg ${
            isListening
              ? 'bg-rose-500 hover:bg-rose-400 text-slate-950 border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.4)]'
              : 'bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 border-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.35)]'
          }`}
        >
          {isListening ? (
            <>
              <MicOff className="w-4 h-4" />
              <span>Zuhören beenden</span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              <span>Sprechen</span>
            </>
          )}
        </button>

        {isSpeaking && (
          <button
            onClick={onStopSpeaking}
            className="px-4 py-3 rounded-2xl border border-sky-400/50 bg-sky-950/70 hover:bg-sky-900 text-sky-200 text-xs font-bold transition cursor-pointer flex items-center gap-2 shadow-md"
            title="Stimme stummschalten"
          >
            <Volume2 className="w-4 h-4 text-sky-400" />
            <span>Stopp</span>
          </button>
        )}
      </div>
    </div>
  );
};
