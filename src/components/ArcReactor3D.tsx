import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Mic, MicOff, Volume2, Sparkles, AlertTriangle, Radio } from 'lucide-react';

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
  const [hovered, setHovered] = useState(false);

  // Mutable refs for animation loop
  const stateRef = useRef({
    isListening,
    isSpeaking,
    isThinking,
    isRecordingFallback,
    audioLevel,
    targetTiltX: 0,
    targetTiltY: 0,
    currentTiltX: 0,
    currentTiltY: 0,
  });

  useEffect(() => {
    stateRef.current.isListening = isListening;
    stateRef.current.isSpeaking = isSpeaking;
    stateRef.current.isThinking = isThinking;
    stateRef.current.isRecordingFallback = isRecordingFallback;
    stateRef.current.audioLevel = audioLevel;
  }, [isListening, isSpeaking, isThinking, isRecordingFallback, audioLevel]);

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
    setHovered(false);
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

    // Lighting Setup
    const ambientLight = new THREE.AmbientLight(0x0f172a, 1.5);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0x93c5fd, 1.8);
    dirLight.position.set(5, 5, 8);
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.2);
    rimLight.position.set(-5, -4, -4);
    scene.add(rimLight);

    // Central dynamic PointLight for plasma glow
    const corePointLight = new THREE.PointLight(0x00f0ff, 3.5, 12, 1.5);
    corePointLight.position.set(0, 0, 0.8);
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

    // 7. Glowing Central Orb (Hyper-concentrated energy)
    const orbGeo = new THREE.SphereGeometry(0.24, 24, 24);
    const orbMesh = new THREE.Mesh(orbGeo, innerLightMat);
    orbMesh.position.set(0, 0, 0.32);
    reactorGroup.add(orbMesh);

    // 8. Holographic Swirling Ion Particle Cloud
    const particleCount = 180;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const radius = 1.0 + Math.random() * 2.2;
      const theta = Math.random() * Math.PI * 2;
      const z = (Math.random() - 0.5) * 1.4;
      particlePositions[i * 3] = Math.cos(theta) * radius;
      particlePositions[i * 3 + 1] = Math.sin(theta) * radius;
      particlePositions[i * 3 + 2] = z;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.05,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    reactorGroup.add(particles);

    // Animation & Render Loop
    let animId: number;
    const clock = new THREE.Clock();

    const render = () => {
      const delta = clock.getDelta();
      const elapsed = clock.getElapsedTime();
      const state = stateRef.current;

      // Parallax Tilt Damping
      state.currentTiltX = THREE.MathUtils.damp(state.currentTiltX, state.targetTiltX, 6.0, delta);
      state.currentTiltY = THREE.MathUtils.damp(state.currentTiltY, state.targetTiltY, 6.0, delta);

      reactorGroup.rotation.x = state.currentTiltX;
      reactorGroup.rotation.y = state.currentTiltY;

      // Activity multiplier
      let spinSpeed = 0.6;
      let pulseAmp = 1.0;

      if (state.isSpeaking) {
        spinSpeed = 1.6;
        pulseAmp = 1.4 + (state.audioLevel / 100) * 1.2;
      } else if (state.isThinking || state.isRecordingFallback) {
        spinSpeed = 2.4;
        pulseAmp = 1.2 + Math.sin(elapsed * 8) * 0.3;
      } else if (state.isListening) {
        spinSpeed = 1.0;
        pulseAmp = 1.2 + (state.audioLevel / 100) * 1.5;
      }

      // Smooth Rotation of concentric rings
      dialRing1.rotation.z += delta * spinSpeed * 0.8;
      dialRing2.rotation.z -= delta * spinSpeed * 1.2;
      coilsGroup.rotation.z += delta * spinSpeed * 0.2;
      particles.rotation.z += delta * spinSpeed * 0.3;

      // Pulse Core Intensity
      const audioBoost = (state.audioLevel / 100) * 1.8;
      corePointLight.intensity = (3.5 + Math.sin(elapsed * 3) * 0.6 + audioBoost) * pulseAmp;

      const dynamicEmissive = Math.max(2.0, (2.8 + audioBoost * 1.5) * pulseAmp);
      coreTriangleMat.emissiveIntensity = dynamicEmissive;
      glowingCyanMat.emissiveIntensity = dynamicEmissive * 0.8;

      // Subtle breath scale on center core
      const coreScale = 1.0 + Math.sin(elapsed * 2.5) * 0.03 + (state.audioLevel / 100) * 0.15;
      triangleMesh.scale.set(coreScale, coreScale, coreScale);
      orbMesh.scale.set(coreScale, coreScale, coreScale);

      renderer.render(scene, camera);
      animId = requestAnimationFrame(render);
    };

    render();

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    // Cleanup on unmount
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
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
      particleGeo.dispose();
      titaniumMat.dispose();
      brushedRingMat.dispose();
      copperMat.dispose();
      glowingCyanMat.dispose();
      coreTriangleMat.dispose();
      innerLightMat.dispose();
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
    <div className="relative flex flex-col items-center justify-center p-5 rounded-3xl bg-slate-950/80 border border-cyan-500/30 backdrop-blur-xl shadow-[0_0_50px_rgba(6,182,212,0.15)] overflow-hidden select-none">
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
          <span className={`w-2 h-2 rounded-full ${
            isActive ? 'bg-cyan-400 animate-ping' : 'bg-cyan-500'
          }`} />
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
        onPointerEnter={() => setHovered(true)}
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
