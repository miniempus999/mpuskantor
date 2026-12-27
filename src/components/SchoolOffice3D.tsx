import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getTeacherDeskWorldTransform } from '../data/defaultSchool';
import {
  CameraMode,
  CampusItem,
  SchoolDay,
  TeacherProfile,
  TeacherTask,
  UniformPjokOverride,
  UniformTeacherOverride,
  WeeklyRosterEntry,
} from '../types/school';

export type SimulationCommand = 'routine' | 'work' | 'meeting' | 'break';

export interface TourStateInfo {
  active: boolean;
  label: string;
  index: number;
  total: number;
}

export interface SchoolOffice3DHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  rotateStep: () => void;
  resetView: () => void;
  focusBuilding: (buildingId: string) => void;
  focusTeachersRoom: () => void;
  startCampusTour: () => void;
  stopCampusTour: () => void;
  nextTourStop: () => void;
}

interface SchoolOffice3DProps {
  schoolName: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  tasks: TeacherTask[];
  selectedTeacherId: string | null;
  selectedCampusItemId: string | null;
  layoutMode: boolean;
  transparentRoofs: boolean;
  hideLabels: boolean;
  clockHour: number;
  activeDay?: SchoolDay;
  weeklyRoster?: WeeklyRosterEntry[];
  cameraMode: CameraMode;
  paused: boolean;
  simCommand: SimulationCommand;
  studentCount: number;
  studentsVisible?: boolean;
  teachersVisible?: boolean;
  uniformTeacher: UniformTeacherOverride;
  uniformPjok: UniformPjokOverride;
  logoDinasUrl?: string;
  logoTutWuriUrl?: string;
  logoSekolahUrl?: string;
  onSelectTeacher: (teacherId: string | null) => void;
  onSelectCampusItem: (itemId: string | null) => void;
  onMoveCampusItem: (itemId: string, x: number, z: number) => void;
  onOpenTask: (taskId: string) => void;
  onOpenTeacherTaskModal: (teacherId: string) => void;
  onExitFollow: () => void;
  onTourStateChange?: (state: TourStateInfo) => void;
}

// Pre-allocated scratch vectors & colors (zero GC inside animation loop)
const _projVec = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _dragHit = new THREE.Vector3();
const _skyColor = new THREE.Color();
const _zenithColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _sunGlowColor = new THREE.Color();
const _cloudColor = new THREE.Color();
const _grassColor = new THREE.Color();
const _hemiSkyColor = new THREE.Color();
const _hemiGroundColor = new THREE.Color();
const _fillColor = new THREE.Color();
const _atmosTint = new THREE.Color();
const _baseHillCol = new THREE.Color();
const _valleyTint = new THREE.Color();
const _sunSkyDir = new THREE.Vector3(0.4, 0.5, -0.7).normalize();

const COL_NIGHT = new THREE.Color(0x060b19);
const COL_DAWN = new THREE.Color(0xf4b28a);
const COL_MORNING = new THREE.Color(0xc5e6fb);
const COL_NOON = new THREE.Color(0xd0ecfc);
const COL_SUNSET = new THREE.Color(0xf28d57);
const COL_DUSK = new THREE.Color(0x28264a);

const ZENITH_NIGHT = new THREE.Color(0x030611);
const ZENITH_DAWN = new THREE.Color(0x4c74b8);
const ZENITH_MORNING = new THREE.Color(0x5aa7e6);
const ZENITH_NOON = new THREE.Color(0x4698e0);
const ZENITH_SUNSET = new THREE.Color(0x3f4f8c);
const ZENITH_DUSK = new THREE.Color(0x0e1530);

const SUN_MORNING = new THREE.Color(0xffdfa8);
const SUN_NOON = new THREE.Color(0xfff4dd);
const SUN_SUNSET = new THREE.Color(0xff8e48);
const SUN_MOON = new THREE.Color(0x7c9fe0);

const CLOUD_DAWN = new THREE.Color(0xffdec9);
const CLOUD_DAY = new THREE.Color(0xf8fafc);
const CLOUD_SUNSET = new THREE.Color(0xffc99e);
const CLOUD_NIGHT = new THREE.Color(0x1f2d4d);

const GRASS_MORNING = new THREE.Color(0x73b047);
const GRASS_NOON = new THREE.Color(0x6cb04a);
const GRASS_SUNSET = new THREE.Color(0x7da03e);
const SCHOOL_GRASS_NIGHT = new THREE.Color(0x436e38);
const VALLEY_GRASS_MORNING = new THREE.Color(0xf5fce8);
const VALLEY_GRASS_NOON = new THREE.Color(0xffffff);
const VALLEY_GRASS_SUNSET = new THREE.Color(0xffe7c9);
const VALLEY_GRASS_NIGHT = new THREE.Color(0x889ec4);

const HEMI_DAY_SKY = new THREE.Color(0xd8ecff);
const HEMI_DAY_GROUND = new THREE.Color(0x2d5a34);
const HEMI_NIGHT_SKY = new THREE.Color(0x182548);
const HEMI_NIGHT_GROUND = new THREE.Color(0x070b18);
const FILL_DAY_COLOR = new THREE.Color(0x93c5fd);
const FILL_NIGHT_COLOR = new THREE.Color(0x385088);
const COL_WHITE = new THREE.Color(0xffffff);

const WALLED_KINDS = new Set([
  'kelas',
  'ruang_guru',
  'ruang_kepsek',
  'ruang_tu',
  'lab',
  'pos_satpam',
  'perpustakaan',
  'uks',
  'musholla',
  'toilet',
  'aula',
  'gudang',
]);

type LegoUniformType =
  | 'khaki'
  | 'kepsek'
  | 'korpri'
  | 'pgri'
  | 'pjok'
  | 'penjaga'
  | 'sd_boy'
  | 'sd_girl';

interface BuildingCollider {
  id: string;
  item: CampusItem;
  halfW: number;
  halfD: number;
  doorOutX: number;
  doorOutZ: number;
  doorInX: number;
  doorInZ: number;
}

interface TeacherRuntime {
  profile: TeacherProfile;
  group: THREE.Group;
  hips: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  x: number;
  z: number;
  angle: number;
  targetX: number;
  targetZ: number;
  targetAngle: number;
  targetBuildingId: string | null;
  waypoints: { x: number; z: number }[];
  lastRouteKey: string;
  state: 'sit' | 'stand' | 'walk';
  walkSeed: number;
  nextWanderAt: number;
  sayText: string;
  sayVariant: 'active' | 'drafting' | 'review' | 'done';
  sayUntil: number;
  lastStatus: string;
  caretakerTask?: 'patrol' | 'sweep' | 'water' | 'plant';
}

interface StudentRuntime {
  group: THREE.Group;
  hips: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  activity: 'soccer' | 'basket' | 'volley' | 'play' | 'study';
  itemId: string;
  localX: number;
  localZ: number;
  angle: number;
  seed: number;
  wx: number;
  wz: number;
  curAngle: number;
}

interface FishRuntime {
  mesh: THREE.Group;
  pondId: string;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
}

interface MonitorRuntime {
  teacherId: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  lastSignature: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function localToWorld(
  item: CampusItem,
  lx: number,
  lz: number,
): { wx: number; wz: number; rad: number } {
  const rad = ((item.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    wx: item.x + lx * cos + lz * sin,
    wz: item.z - lx * sin + lz * cos,
    rad,
  };
}

function worldToLocal(item: CampusItem, wx: number, wz: number): { lx: number; lz: number } {
  const rad = ((item.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = wx - item.x;
  const dz = wz - item.z;
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

function computeNightFactor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 18.2 || h < 5.2) return 1;
  if (h >= 5.2 && h < 6.6) return 1 - (h - 5.2) / 1.4;
  if (h >= 16.5 && h < 18.2) return (h - 16.5) / 1.7;
  return 0;
}

function resolveUniformStyle(
  teacher: TeacherProfile,
  uniformTeacher: UniformTeacherOverride = 'auto',
  uniformPjok: UniformPjokOverride = 'pjok',
): LegoUniformType {
  const isPenjaga =
    teacher.uniformStyle === 'penjaga' ||
    /penjaga|kebersihan|tukang\s*kebun|pesuruh|caraka/i.test(teacher.role);
  if (isPenjaga) {
    return 'penjaga';
  }
  const isPjok =
    teacher.uniformStyle === 'pjok' || /pjok|olahraga/i.test(teacher.role);
  if (isPjok) {
    return uniformPjok === 'pjok' ? 'pjok' : uniformPjok;
  }
  const isKepsek =
    teacher.uniformStyle === 'kepsek' ||
    teacher.accountRole === 'kepsek' ||
    /kepala\s*sekolah/i.test(teacher.role);
  if (uniformTeacher !== 'auto') {
    return uniformTeacher;
  }
  if (teacher.uniformStyle) return teacher.uniformStyle;
  if (isKepsek) return 'kepsek';
  if (teacher.gender === 'female') return teacher.hijab ? 'pgri' : 'korpri';
  return 'khaki';
}

export const SchoolOffice3D = React.forwardRef<SchoolOffice3DHandle, SchoolOffice3DProps>(
  function SchoolOffice3D(
    {
      schoolName,
      campusItems,
      teachers,
      tasks,
      selectedTeacherId,
      selectedCampusItemId,
      layoutMode,
      transparentRoofs,
      hideLabels,
      clockHour,
      activeDay = 'Senin',
      weeklyRoster = [],
      cameraMode,
      paused,
      simCommand,
      studentCount,
      studentsVisible = true,
      teachersVisible = true,
      uniformTeacher,
      uniformPjok,
      logoDinasUrl,
      logoTutWuriUrl,
      logoSekolahUrl,
      onSelectTeacher,
      onSelectCampusItem,
      onMoveCampusItem,
      onOpenTask,
      onOpenTeacherTaskModal,
      onExitFollow,
      onTourStateChange,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const teacherLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const campusLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const [webglError, setWebglError] = useState<string | null>(null);

    const propsRef = useRef({
      schoolName,
      campusItems,
      teachers,
      tasks,
      selectedTeacherId,
      selectedCampusItemId,
      layoutMode,
      transparentRoofs,
      hideLabels,
      clockHour,
      activeDay,
      weeklyRoster,
      cameraMode,
      paused,
      simCommand,
      studentCount,
      studentsVisible,
      teachersVisible,
      uniformTeacher,
      uniformPjok,
      logoDinasUrl,
      logoTutWuriUrl,
      logoSekolahUrl,
      onSelectTeacher,
      onSelectCampusItem,
      onMoveCampusItem,
      onOpenTask,
      onOpenTeacherTaskModal,
      onExitFollow,
      onTourStateChange,
    });
    propsRef.current = {
      schoolName,
      campusItems,
      teachers,
      tasks,
      selectedTeacherId,
      selectedCampusItemId,
      layoutMode,
      transparentRoofs,
      hideLabels,
      clockHour,
      activeDay,
      weeklyRoster,
      cameraMode,
      paused,
      simCommand,
      studentCount,
      studentsVisible,
      teachersVisible,
      uniformTeacher,
      uniformPjok,
      logoDinasUrl,
      logoTutWuriUrl,
      logoSekolahUrl,
      onSelectTeacher,
      onSelectCampusItem,
      onMoveCampusItem,
      onOpenTask,
      onOpenTeacherTaskModal,
      onExitFollow,
      onTourStateChange,
    };

    const sceneApiRef = useRef<{
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      setOverviewCamera: () => void;
      focusPoint: (x: number, z: number, dist?: number) => void;
      rebuildCampus: (items: CampusItem[], nextTeachers: TeacherProfile[]) => void;
      updateSchoolSign: (
        name: string,
        dinasUrl?: string,
        sekolahUrl?: string,
        tutWuriUrl?: string,
      ) => void;
      updateSelectionHighlight: (selectedId: string | null, isLayout: boolean) => void;
      requestSoftTransition: (camPos: THREE.Vector3, targetPos: THREE.Vector3) => void;
      startCampusTour: () => void;
      stopCampusTour: () => void;
      nextTourStop: () => void;
    } | null>(null);
    const didMountRebuildRef = useRef(false);

    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        const api = sceneApiRef.current;
        if (!api) return;
        api.stopCampusTour();
        const dir = api.camera.position.clone().sub(api.controls.target);
        dir.multiplyScalar(0.8);
        if (dir.length() >= 6) {
          api.requestSoftTransition(api.controls.target.clone().add(dir), api.controls.target.clone());
        }
      },
      zoomOut: () => {
        const api = sceneApiRef.current;
        if (!api) return;
        api.stopCampusTour();
        const dir = api.camera.position.clone().sub(api.controls.target);
        dir.multiplyScalar(1.25);
        if (dir.length() <= 96) {
          api.requestSoftTransition(api.controls.target.clone().add(dir), api.controls.target.clone());
        }
      },
      rotateStep: () => {
        const api = sceneApiRef.current;
        if (!api) return;
        api.stopCampusTour();
        const offset = api.camera.position.clone().sub(api.controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
        api.requestSoftTransition(api.controls.target.clone().add(offset), api.controls.target.clone());
      },
      resetView: () => {
        const api = sceneApiRef.current;
        if (!api) return;
        api.stopCampusTour();
        propsRef.current.onExitFollow();
        api.setOverviewCamera();
      },
      focusBuilding: (buildingId: string) => {
        const api = sceneApiRef.current;
        if (!api) return;
        const item = propsRef.current.campusItems.find((c) => c.id === buildingId);
        if (!item) return;
        api.stopCampusTour();
        propsRef.current.onExitFollow();
        api.focusPoint(item.x, item.z, Math.max(12.5, Math.max(item.width, item.depth) * 1.9));
      },
      focusTeachersRoom: () => {
        const api = sceneApiRef.current;
        if (!api) return;
        const rg =
          propsRef.current.campusItems.find((c) => c.kind === 'ruang_guru') ||
          propsRef.current.campusItems[0];
        if (!rg) return;
        api.stopCampusTour();
        propsRef.current.onExitFollow();
        api.focusPoint(rg.x, rg.z, 13.5);
      },
      startCampusTour: () => {
        const api = sceneApiRef.current;
        if (!api) return;
        propsRef.current.onExitFollow();
        api.startCampusTour();
      },
      stopCampusTour: () => {
        sceneApiRef.current?.stopCampusTour();
      },
      nextTourStop: () => {
        sceneApiRef.current?.nextTourStop();
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        try {
          const probe = document.createElement('canvas').getContext('webgl2');
          if (!probe) return true;
          const ext = probe.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
          const gpu = String(probe.getParameter(param));
          probe.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return true;
        }
      })();

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
        });
      } catch {
        setWebglError('Browser ini belum mendukung akselerasi WebGL untuk tampilan 3D.');
        return;
      }

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.9;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setWebglError('Konteks grafis 3D terhenti sementara.');
      };
      const handleContextRestored = () => setWebglError(null);
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xd0ecfc);
      const sceneFog = new THREE.Fog(0xd0ecfc, 112, 250);
      scene.fog = sceneFog;

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.42;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(36, width / height, 0.2, 420);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.075;
      controls.minPolarAngle = 0.22;
      controls.maxPolarAngle = Math.PI / 2 - 0.08;
      controls.minDistance = 6;
      controls.maxDistance = 96;

      // Dynamic Day/Night Lights (calibrated to KecamatanDiorama3D across Pagi, Siang, Sore, Malam)
      const hemi = new THREE.HemisphereLight(0xd8ecff, 0x2d5a34, 0.48);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff0d4, 1.15);
      sun.position.set(36, 54, 28);
      sun.castShadow = !isSoftwareGl;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -40;
      sun.shadow.camera.right = 40;
      sun.shadow.camera.top = 30;
      sun.shadow.camera.bottom = -30;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 140;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
      scene.add(sun);

      const fill = new THREE.DirectionalLight(0x93c5fd, 0.28);
      fill.position.set(-40, 26, -34);
      scene.add(fill);

      const campusNightLights: THREE.PointLight[] = [];
      const campusNightLightRoles: ('lamp' | 'room')[] = [];
      for (let i = 0; i < 22; i++) {
        const pl = new THREE.PointLight(0xffbe62, 0, 22, 1.6);
        pl.position.set(0, 3.0, 0);
        scene.add(pl);
        campusNightLights.push(pl);
        campusNightLightRoles.push('lamp');
      }

      // Procedural moon surface + soft lunar halo visible at night
      const moonCanvas = document.createElement('canvas');
      moonCanvas.width = 128;
      moonCanvas.height = 128;
      const mCtx = moonCanvas.getContext('2d')!;
      mCtx.fillStyle = '#fef6dc';
      mCtx.fillRect(0, 0, 128, 128);
      for (const [cx, cy, cr, alpha] of [
        [38, 44, 18, 0.16],
        [74, 34, 12, 0.13],
        [82, 76, 21, 0.18],
        [46, 86, 11, 0.12],
        [62, 58, 14, 0.1],
      ] as const) {
        mCtx.fillStyle = `rgba(148, 163, 184, ${alpha})`;
        mCtx.beginPath();
        mCtx.arc(cx, cy, cr, 0, Math.PI * 2);
        mCtx.fill();
      }
      const moonTex = new THREE.CanvasTexture(moonCanvas);
      moonTex.colorSpace = THREE.SRGBColorSpace;

      const moonGeo = new THREE.SphereGeometry(4.2, 20, 16);
      const moonMat = new THREE.MeshBasicMaterial({
        map: moonTex,
        color: 0xfef3c7,
        fog: false,
        toneMapped: false,
      });
      const moonMesh = new THREE.Mesh(moonGeo, moonMat);
      moonMesh.position.set(-72, 64, -128);
      moonMesh.visible = false;
      scene.add(moonMesh);

      const moonHaloCanvas = document.createElement('canvas');
      moonHaloCanvas.width = 128;
      moonHaloCanvas.height = 128;
      const mhCtx = moonHaloCanvas.getContext('2d')!;
      const mhGrad = mhCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
      mhGrad.addColorStop(0, 'rgba(219, 234, 254, 0.72)');
      mhGrad.addColorStop(0.35, 'rgba(147, 197, 253, 0.28)');
      mhGrad.addColorStop(1, 'rgba(96, 165, 250, 0)');
      mhCtx.fillStyle = mhGrad;
      mhCtx.fillRect(0, 0, 128, 128);
      const moonHaloTex = new THREE.CanvasTexture(moonHaloCanvas);
      moonHaloTex.colorSpace = THREE.SRGBColorSpace;
      const moonHaloMat = new THREE.SpriteMaterial({
        map: moonHaloTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const moonHaloSprite = new THREE.Sprite(moonHaloMat);
      moonHaloSprite.scale.set(28, 28, 1);
      moonMesh.add(moonHaloSprite);

      // Rich two-layer starfield matching Kecamatan sky dome (steady stars + twinkling bright stars)
      const starPositions = new Float32Array(360 * 3);
      for (let i = 0; i < 360; i++) {
        const theta = (i * 2.399963) % (Math.PI * 2);
        const phi = ((i * 0.61803) % 1) * Math.PI * 0.44;
        const r = 242;
        starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        starPositions[i * 3 + 1] = Math.max(20, r * Math.cos(phi));
        starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      const starMat = new THREE.PointsMaterial({
        color: 0xe2ecff,
        size: 1.55,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      });
      scene.add(new THREE.Points(starGeo, starMat));

      const starTwinklePositions = new Float32Array(120 * 3);
      for (let i = 0; i < 120; i++) {
        const theta = (i * 3.14159 + 0.7) % (Math.PI * 2);
        const phi = ((i * 0.38196) % 1) * Math.PI * 0.41;
        const r = 234;
        starTwinklePositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        starTwinklePositions[i * 3 + 1] = Math.max(26, r * Math.cos(phi));
        starTwinklePositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      }
      const starTwinkleGeo = new THREE.BufferGeometry();
      starTwinkleGeo.setAttribute('position', new THREE.BufferAttribute(starTwinklePositions, 3));
      const starTwinkleMat = new THREE.PointsMaterial({
        color: 0xfef3c7,
        size: 2.15,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      });
      scene.add(new THREE.Points(starTwinkleGeo, starTwinkleMat));

      // Drifting night fireflies (kunang-kunang) around campus greenery
      const fireflyCanvas = document.createElement('canvas');
      fireflyCanvas.width = 64;
      fireflyCanvas.height = 64;
      const ffCtx = fireflyCanvas.getContext('2d')!;
      const ffGrad = ffCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
      ffGrad.addColorStop(0, 'rgba(255, 248, 175, 1)');
      ffGrad.addColorStop(0.4, 'rgba(234, 218, 92, 0.55)');
      ffGrad.addColorStop(1, 'rgba(234, 218, 92, 0)');
      ffCtx.fillStyle = ffGrad;
      ffCtx.fillRect(0, 0, 64, 64);
      const fireflyTex = new THREE.CanvasTexture(fireflyCanvas);
      fireflyTex.colorSpace = THREE.SRGBColorSpace;

      const FIREFLY_COUNT = 36;
      const fireflyOrigins: { x: number; y: number; z: number; phase: number; speed: number; radius: number }[] = [];
      const fireflyPositions = new Float32Array(FIREFLY_COUNT * 3);
      for (let i = 0; i < FIREFLY_COUNT; i++) {
        fireflyOrigins.push({
          x: (Math.random() - 0.5) * 44,
          y: 0.7 + Math.random() * 1.6,
          z: (Math.random() - 0.5) * 26,
          phase: Math.random() * Math.PI * 2,
          speed: 0.5 + Math.random() * 0.7,
          radius: 0.7 + Math.random() * 1.2,
        });
        fireflyPositions[i * 3] = fireflyOrigins[i].x;
        fireflyPositions[i * 3 + 1] = fireflyOrigins[i].y;
        fireflyPositions[i * 3 + 2] = fireflyOrigins[i].z;
      }
      const fireflyGeo = new THREE.BufferGeometry();
      const fireflyPosAttr = new THREE.BufferAttribute(fireflyPositions, 3);
      fireflyGeo.setAttribute('position', fireflyPosAttr);
      const fireflyMat = new THREE.PointsMaterial({
        map: fireflyTex,
        color: 0xffe57f,
        size: 0.52,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const fireflyPoints = new THREE.Points(fireflyGeo, fireflyMat);
      fireflyPoints.visible = false;
      scene.add(fireflyPoints);

      // Atmospheric Gradient Sky Dome + Solar Horizon Scattering (matching Kecamatan diorama)
      const skyDomeGeo = new THREE.SphereGeometry(285, 32, 20);
      const skyDomeMat = new THREE.ShaderMaterial({
        uniforms: {
          uTopColor: { value: new THREE.Color(0x5aa7e6) },
          uHorizonColor: { value: new THREE.Color(0xc5e6fb) },
          uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7) },
          uSunGlowColor: { value: new THREE.Color(0xffdfa8) },
          uSunGlowStrength: { value: 0.35 },
        },
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunGlowColor;
          uniform float uSunGlowStrength;
          varying vec3 vWorldDir;
          void main() {
            vec3 dir = normalize(vWorldDir);
            float h = clamp(dir.y, 0.0, 1.0);
            float grad = pow(h, 0.55);
            vec3 col = mix(uHorizonColor, uTopColor, grad);
            float below = clamp(-dir.y * 4.0, 0.0, 1.0);
            col = mix(col, uHorizonColor * 0.9, below);
            float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
            float halo = pow(sunAmt, 5.0) * 0.65 + pow(sunAmt, 24.0) * 0.55;
            col += uSunGlowColor * halo * uSunGlowStrength;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });
      const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
      skyDome.renderOrder = -10;
      scene.add(skyDome);

      // Visible Sun Disc + Warm Solar Corona (arcs visibly behind distant mountain horizon)
      const sunGeo = new THREE.SphereGeometry(5.2, 20, 16);
      const sunMat = new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        fog: false,
        toneMapped: false,
      });
      const sunMesh = new THREE.Mesh(sunGeo, sunMat);
      sunMesh.position.set(60, 56, -120);
      scene.add(sunMesh);

      const sunHaloCanvas = document.createElement('canvas');
      sunHaloCanvas.width = 128;
      sunHaloCanvas.height = 128;
      const shCtx = sunHaloCanvas.getContext('2d')!;
      const shGrad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
      shGrad.addColorStop(0, 'rgba(255, 246, 198, 0.92)');
      shGrad.addColorStop(0.32, 'rgba(255, 210, 130, 0.42)');
      shGrad.addColorStop(1, 'rgba(255, 175, 95, 0)');
      shCtx.fillStyle = shGrad;
      shCtx.fillRect(0, 0, 128, 128);
      const sunHaloTex = new THREE.CanvasTexture(sunHaloCanvas);
      sunHaloTex.colorSpace = THREE.SRGBColorSpace;
      const sunHaloMat = new THREE.SpriteMaterial({
        map: sunHaloTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const sunHaloSprite = new THREE.Sprite(sunHaloMat);
      sunHaloSprite.scale.set(36, 36, 1);
      sunMesh.add(sunHaloSprite);

      // Faceted Stylized Sky Clouds (matching Kecamatan diorama)
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xfff3e0,
        emissiveIntensity: 0.08,
        roughness: 0.92,
        metalness: 0,
        transparent: true,
        opacity: 0.84,
        fog: false,
      });
      const cloudPuffGeo = new THREE.DodecahedronGeometry(1.5, 0);
      const cloudPuffSideGeo = new THREE.DodecahedronGeometry(1.15, 0);
      const cloudGroup = new THREE.Group();
      const cloudClusters: {
        group: THREE.Group;
        baseY: number;
        z: number;
        speed: number;
        phase: number;
      }[] = [];
      const cloudPresets = [
        { x: -38, y: 26, z: -48, s: 1.25, speed: 0.72 },
        { x: 14, y: 29, z: -56, s: 1.45, speed: 0.56 },
        { x: -22, y: 28, z: 32, s: 1.05, speed: 0.64 },
        { x: 34, y: 27, z: 24, s: 1.22, speed: 0.68 },
        { x: -68, y: 31, z: -76, s: 1.9, speed: 0.45 },
        { x: 64, y: 30, z: -74, s: 1.75, speed: 0.52 },
        { x: 0, y: 32, z: 68, s: 1.65, speed: 0.48 },
      ];
      cloudPresets.forEach((cp, idx) => {
        const cg = new THREE.Group();
        const p1 = new THREE.Mesh(cloudPuffGeo, cloudMat);
        const p2 = new THREE.Mesh(cloudPuffSideGeo, cloudMat);
        p2.position.set(1.25, -0.18, 0.25);
        const p3 = new THREE.Mesh(cloudPuffSideGeo, cloudMat);
        p3.position.set(-1.15, -0.22, -0.15);
        p3.scale.setScalar(0.92);
        cg.add(p1, p2, p3);
        cg.position.set(cp.x, cp.y, cp.z);
        cg.scale.set(cp.s * 1.4, cp.s * 0.58, cp.s);
        cloudGroup.add(cg);
        cloudClusters.push({
          group: cg,
          baseY: cp.y,
          z: cp.z,
          speed: cp.speed,
          phase: idx * 1.15,
        });
      });
      scene.add(cloudGroup);

      // Soaring Daytime Campus Birds (gentle circling silhouettes during pagi - sore)
      const birdWingGeo = new THREE.BoxGeometry(0.46, 0.04, 0.14);
      const birdMat = new THREE.MeshBasicMaterial({
        color: 0x263244,
        transparent: true,
        opacity: 0.78,
        fog: false,
      });
      const birdGroup = new THREE.Group();
      const soaringBirds: {
        group: THREE.Group;
        leftWing: THREE.Mesh;
        rightWing: THREE.Mesh;
        cx: number;
        cz: number;
        y: number;
        radius: number;
        speed: number;
        phase: number;
      }[] = [];
      for (let i = 0; i < 6; i++) {
        const bg = new THREE.Group();
        const lw = new THREE.Mesh(birdWingGeo, birdMat);
        lw.position.set(-0.2, 0, 0);
        const rw = new THREE.Mesh(birdWingGeo, birdMat);
        rw.position.set(0.2, 0, 0);
        bg.add(lw, rw);
        birdGroup.add(bg);
        soaringBirds.push({
          group: bg,
          leftWing: lw,
          rightWing: rw,
          cx: -10 + (i % 3) * 11,
          cz: -10 + Math.floor(i / 3) * 14,
          y: 13.5 + (i % 3) * 2.4,
          radius: 7 + (i % 4) * 2.6,
          speed: 0.24 + (i % 3) * 0.05,
          phase: i * 1.25,
        });
      }
      scene.add(birdGroup);

      // Morning & Golden-Hour Floating Sun-Motes (pollen/warm dust drifting in sunlight)
      const SUN_DUST_COUNT = 30;
      const sunDustOrigins: { x: number; y: number; z: number; phase: number; speed: number }[] = [];
      const sunDustPositions = new Float32Array(SUN_DUST_COUNT * 3);
      for (let i = 0; i < SUN_DUST_COUNT; i++) {
        sunDustOrigins.push({
          x: (Math.random() - 0.5) * 44,
          y: 0.9 + Math.random() * 3.8,
          z: (Math.random() - 0.5) * 28,
          phase: Math.random() * Math.PI * 2,
          speed: 0.35 + Math.random() * 0.45,
        });
        sunDustPositions[i * 3] = sunDustOrigins[i].x;
        sunDustPositions[i * 3 + 1] = sunDustOrigins[i].y;
        sunDustPositions[i * 3 + 2] = sunDustOrigins[i].z;
      }
      const sunDustGeo = new THREE.BufferGeometry();
      const sunDustPosAttr = new THREE.BufferAttribute(sunDustPositions, 3);
      sunDustGeo.setAttribute('position', sunDustPosAttr);
      const sunDustMat = new THREE.PointsMaterial({
        map: fireflyTex,
        color: 0xfff0b8,
        size: 0.36,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sunDustPoints = new THREE.Points(sunDustGeo, sunDustMat);
      scene.add(sunDustPoints);

      // Continuous Patched Countryside Valley Meadow (matching Kecamatan diorama horizon ground)
      const valleyCanvas = document.createElement('canvas');
      valleyCanvas.width = 256;
      valleyCanvas.height = 256;
      const vCtx = valleyCanvas.getContext('2d')!;
      vCtx.fillStyle = '#478b46';
      vCtx.fillRect(0, 0, 256, 256);
      const patchCols = ['#4d934b', '#3f8141', '#549a4e', '#448745'];
      for (let py = 0; py < 8; py++) {
        for (let px = 0; px < 8; px++) {
          vCtx.fillStyle = patchCols[(px * 3 + py * 5) % patchCols.length];
          vCtx.fillRect(px * 32 + 1, py * 32 + 1, 30, 30);
        }
      }
      const valleyGroundTex = new THREE.CanvasTexture(valleyCanvas);
      valleyGroundTex.colorSpace = THREE.SRGBColorSpace;
      valleyGroundTex.wrapS = THREE.RepeatWrapping;
      valleyGroundTex.wrapT = THREE.RepeatWrapping;
      valleyGroundTex.repeat.set(22, 22);
      valleyGroundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

      const outerGroundGeo = new THREE.CircleGeometry(275, 64);
      const outerGroundMat = new THREE.MeshStandardMaterial({
        map: valleyGroundTex,
        roughness: 0.92,
        metalness: 0.01,
      });
      const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
      outerGround.rotation.x = -Math.PI / 2;
      outerGround.position.set(0, -0.22, 0);
      outerGround.receiveShadow = true;
      scene.add(outerGround);

      // LEGO Baseplate grass lawn (with subtle LEGO plastic gloss)
      const grassBaseGeo = new THREE.BoxGeometry(68, 0.2, 46);
      const grassBaseMat = new THREE.MeshStandardMaterial({
        color: 0x6ba644,
        roughness: 0.56,
        metalness: 0.03,
      });
      const grassBase = new THREE.Mesh(grassBaseGeo, grassBaseMat);
      grassBase.position.set(-1, -0.11, 0.5);
      grassBase.receiveShadow = true;
      scene.add(grassBase);

      // Surrounding Highway (Jalan Raya Utama in front of school gate), Distant Hills, Outer Trees & Mist
      const sceneryGroup = new THREE.Group();
      scene.add(sceneryGroup);

      // Track disposables created for surrounding scenery
      const sceneryGeos: THREE.BufferGeometry[] = [];
      const sceneryMats: THREE.Material[] = [];
      const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
        sceneryGeos.push(g);
        return g;
      };
      const trackMat = <T extends THREE.Material>(m: T): T => {
        sceneryMats.push(m);
        return m;
      };

      // 1) Jalan Raya Utama (2-lane arterial highway along z = 27.6 extending out toward horizon foothills)
      const roadAsphaltMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x363d47, roughness: 0.82, metalness: 0.04 }),
      );
      const roadAsphalt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(340, 0.1, 7.2)), roadAsphaltMat);
      roadAsphalt.position.set(0, -0.18, 27.6);
      roadAsphalt.receiveShadow = true;
      sceneryGroup.add(roadAsphalt);

      // Sidewalks (Trotoar) + Driveway Apron connecting School Gate to Highway
      const sidewalkMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd8d0c1, roughness: 0.72, metalness: 0.02 }),
      );
      const northWalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(340, 0.14, 1.35)), sidewalkMat);
      northWalk.position.set(0, -0.15, 23.85);
      northWalk.receiveShadow = true;
      const southWalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(340, 0.14, 1.45)), sidewalkMat);
      southWalk.position.set(0, -0.15, 31.85);
      southWalk.receiveShadow = true;
      const gateApron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 0.14, 5.4)), sidewalkMat);
      gateApron.position.set(0, -0.07, 21.8);
      gateApron.receiveShadow = true;
      sceneryGroup.add(northWalk, southWalk, gateApron);

      // Perpendicular Kecamatan Arterial Country Roads flanking outer East & West countryside
      const crossRoadLen = 196;
      for (const rx of [-64, 64]) {
        const crWalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 0.12, crossRoadLen)), sidewalkMat);
        crWalk.position.set(rx, -0.17, -74.0);
        const crAsph = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.06, crossRoadLen)), roadAsphaltMat);
        crAsph.position.set(rx, -0.12, -74.0);
        const srWalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 0.12, 138)), sidewalkMat);
        srWalk.position.set(rx, -0.17, 101.0);
        const srAsph = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.06, 138)), roadAsphaltMat);
        srAsph.position.set(rx, -0.12, 101.0);
        sceneryGroup.add(crWalk, crAsph, srWalk, srAsph);
      }

      // ZoSS (Zona Selamat Sekolah) red band & correctly oriented Zebra Cross (horizontal bars across N-S crossing)
      const zossMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb93d32, roughness: 0.78 }),
      );
      const zossBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.4, 0.02, 7.12)), zossMat);
      zossBand.position.set(0, -0.128, 27.6);
      sceneryGroup.add(zossBand);

      const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
      const zebraGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.024, 0.54));
      for (let zi = 0; zi < 7; zi++) {
        const zMesh = new THREE.Mesh(zebraGeo, stripeMat);
        zMesh.position.set(0, -0.122, 24.75 + zi * 0.95);
        sceneryGroup.add(zMesh);
      }

      // Dashed center road divider lines (InstancedMesh)
      const dashGeo = trackGeo(new THREE.BoxGeometry(2.2, 0.02, 0.18));
      const dashCount = 66;
      const dashInst = new THREE.InstancedMesh(dashGeo, stripeMat, dashCount);
      const dummyObj = new THREE.Object3D();
      let dashIdx = 0;
      for (let i = 0; i < dashCount; i++) {
        const dx = -165 + i * 5.1;
        if (Math.abs(dx) < 3.6 || Math.abs(Math.abs(dx) - 64) < 3.6) continue;
        dummyObj.position.set(dx, -0.124, 27.6);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(1, 1, 1);
        dummyObj.updateMatrix();
        dashInst.setMatrixAt(dashIdx++, dummyObj.matrix);
      }
      dashInst.count = dashIdx;
      dashInst.instanceMatrix.needsUpdate = true;
      dashInst.computeBoundingSphere();
      sceneryGroup.add(dashInst);

      // Additive Headlight Beam & Road Streetlight Pool Textures
      const beamCanvas = document.createElement('canvas');
      beamCanvas.width = 128;
      beamCanvas.height = 64;
      const bCtx = beamCanvas.getContext('2d')!;
      const bGrad = bCtx.createLinearGradient(0, 32, 128, 32);
      bGrad.addColorStop(0, 'rgba(255, 246, 196, 0.85)');
      bGrad.addColorStop(0.45, 'rgba(255, 232, 160, 0.35)');
      bGrad.addColorStop(1, 'rgba(255, 224, 130, 0)');
      bCtx.fillStyle = bGrad;
      bCtx.beginPath();
      bCtx.moveTo(0, 26);
      bCtx.lineTo(128, 2);
      bCtx.lineTo(128, 62);
      bCtx.lineTo(0, 38);
      bCtx.closePath();
      bCtx.fill();
      const beamTex = new THREE.CanvasTexture(beamCanvas);
      beamTex.colorSpace = THREE.SRGBColorSpace;
      const carBeamMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: beamTex,
          color: 0xfff1b8,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );

      const pjuCanvas = document.createElement('canvas');
      pjuCanvas.width = 128;
      pjuCanvas.height = 128;
      const pCtx = pjuCanvas.getContext('2d')!;
      const pGrad = pCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
      pGrad.addColorStop(0, 'rgba(255, 224, 145, 0.72)');
      pGrad.addColorStop(0.5, 'rgba(255, 198, 102, 0.25)');
      pGrad.addColorStop(1, 'rgba(255, 180, 75, 0)');
      pCtx.fillStyle = pGrad;
      pCtx.fillRect(0, 0, 128, 128);
      const pjuPoolTex = new THREE.CanvasTexture(pjuCanvas);
      pjuPoolTex.colorSpace = THREE.SRGBColorSpace;
      const pjuPoolMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: pjuPoolTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );

      // Roadside Streetlights (PJU) + Night Ground Light Pools along far sidewalk
      const poleMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.45, metalness: 0.5 }),
      );
      const pjuBulbMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff6d6,
          emissive: 0xffc663,
          emissiveIntensity: 0,
          roughness: 0.2,
          toneMapped: false,
        }),
      );
      const pjuPoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 3.8, 8));
      const pjuArmGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.08, 1.15));
      const pjuLampGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.09, 0.5));
      const pjuPoolGeo = trackGeo(new THREE.PlaneGeometry(7.2, 7.2));
      const pjuPools: THREE.Mesh[] = [];
      for (const px of [-54, -36, -18, 18, 36, 54]) {
        const pole = new THREE.Mesh(pjuPoleGeo, poleMat);
        pole.position.set(px, 1.78, 32.25);
        const arm = new THREE.Mesh(pjuArmGeo, poleMat);
        arm.position.set(px, 3.66, 31.72);
        const bulb = new THREE.Mesh(pjuLampGeo, pjuBulbMat);
        bulb.position.set(px, 3.6, 31.26);
        const pPool = new THREE.Mesh(pjuPoolGeo, pjuPoolMat);
        pPool.rotation.x = -Math.PI / 2;
        pPool.position.set(px, -0.115, 29.8);
        pPool.visible = false;
        pjuPools.push(pPool);
        sceneryGroup.add(pole, arm, bulb, pPool);
      }

      // Authentic School Zone Surroundings: Halte Sekolah, Warung Jajanan & ZoSS Warning Signs
      const signYellowMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.05 }),
      );
      const signRimMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
      );
      const zossSignPostGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 8));
      const zossDiamondGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.68, 0.06));
      for (const [sx, sz, rotY] of [
        [-11.5, 23.75, 0],
        [12.5, 31.85, Math.PI],
      ] as const) {
        const post = new THREE.Mesh(zossSignPostGeo, poleMat);
        post.position.set(sx, 1.05, sz);
        const board = new THREE.Mesh(zossDiamondGeo, signYellowMat);
        board.position.set(sx, 2.18, sz);
        board.rotation.set(0, rotY, Math.PI / 4);
        const icon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.32, 0.08)), signRimMat);
        icon.position.set(sx, 2.18, sz);
        icon.rotation.y = rotY;
        sceneryGroup.add(post, board, icon);
      }

      // Halte Sekolah (School Bus & Pickup Shelter on North Sidewalk)
      const halteGroup = new THREE.Group();
      const halteRoofMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.1 }),
      );
      const halteBenchMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x9a6538, roughness: 0.55 }),
      );
      const halteWallMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf4ede0, roughness: 0.55 }),
      );
      const halteBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 1.7, 0.14)), halteWallMat);
      halteBack.position.set(0, 0.85, -0.55);
      const halteRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.14, 1.55)), halteRoofMat);
      halteRoof.position.set(0, 1.98, 0.05);
      halteRoof.rotation.x = 0.08;
      for (const hx of [-1.7, 1.7]) {
        const hPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8)), poleMat);
        hPost.position.set(hx, 1.0, 0.6);
        halteGroup.add(hPost);
      }
      const hBench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.12, 0.55)), halteBenchMat);
      hBench.position.set(0, 0.45, -0.15);
      const halteLamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.07, 0.14)), pjuBulbMat);
      halteLamp.position.set(0, 1.88, 0.15);
      halteGroup.add(halteBack, halteRoof, hBench, halteLamp);
      halteGroup.position.set(-14.5, -0.08, 23.6);
      sceneryGroup.add(halteGroup);

      // Warung / Kios Jajanan & Tenda PKL Depan Sekolah (South Sidewalk)
      const warungConfigs = [
        { x: 11.5, z: 33.4, awningCol: 0xe8634a, wallCol: 0xf4ede0 },
        { x: -16.5, z: 33.5, awningCol: 0x2563eb, wallCol: 0xefe7d6 },
      ];
      for (const wc of warungConfigs) {
        const wg = new THREE.Group();
        const wMat = trackMat(new THREE.MeshStandardMaterial({ color: wc.wallCol, roughness: 0.6 }));
        const aMat = trackMat(new THREE.MeshStandardMaterial({ color: wc.awningCol, roughness: 0.52 }));
        const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 2.1, 2.2)), wMat);
        base.position.set(0, 1.05, 0);
        base.castShadow = true;
        const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.9, 0.12, 1.4)), aMat);
        awning.position.set(0, 2.0, -1.45);
        awning.rotation.x = 0.25;
        const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.82, 0.65)), halteBenchMat);
        counter.position.set(0, 0.41, -1.35);
        const wLamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.24)), pjuBulbMat);
        wLamp.position.set(0, 1.82, -1.35);
        wg.add(base, awning, counter, wLamp);
        wg.position.set(wc.x, -0.15, wc.z);
        sceneryGroup.add(wg);
      }

      // Daytime Waiting Students / Parents near Halte & Warung
      const pedGroup = new THREE.Group();
      const pedPalette = [0xe8634a, 0x2563eb, 0x16a34a, 0xf59e0b];
      for (const [px, pz, pCol] of [
        [-13.8, 23.95, pedPalette[0]],
        [-15.1, 23.95, pedPalette[1]],
        [10.8, 32.0, pedPalette[2]],
        [12.1, 32.0, pedPalette[3]],
      ] as const) {
        const pg = new THREE.Group();
        const shirtM = trackMat(new THREE.MeshStandardMaterial({ color: pCol, roughness: 0.48 }));
        const legM = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }));
        const headM = trackMat(new THREE.MeshStandardMaterial({ color: 0xf6c95b, roughness: 0.4 }));
        const legs = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.52, 0.22)), legM);
        legs.position.set(0, 0.26, 0);
        const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.52, 0.24)), shirtM);
        torso.position.set(0, 0.78, 0);
        const head = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.28, 10)), headM);
        head.position.set(0, 1.18, 0);
        pg.add(legs, torso, head);
        pg.position.set(px, -0.08, pz);
        pedGroup.add(pg);
      }
      sceneryGroup.add(pedGroup);

      // Passing Vehicles on Jalan Raya Utama (School Bus, Cars, Angkot & Motorcycles with glowing night lights + forward beams)
      const carHeadMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfffce8,
          emissive: 0xffe89e,
          emissiveIntensity: 0,
          roughness: 0.18,
          toneMapped: false,
        }),
      );
      const carTailMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xff2e24,
          emissiveIntensity: 0,
          roughness: 0.25,
          toneMapped: false,
        }),
      );
      const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2229, roughness: 0.85 }));
      const carGlassMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x89b4d8, roughness: 0.22, metalness: 0.25 }),
      );
      const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 12));
      const motoWheelGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10));
      const beamPlaneGeo = trackGeo(new THREE.PlaneGeometry(5.8, 2.3));
      const motoBeamGeo = trackGeo(new THREE.PlaneGeometry(4.2, 1.35));
      const roadVehicles: { group: THREE.Group; speed: number; dir: 1 | -1 }[] = [];
      const vehicleBeams: THREE.Mesh[] = [];
      const vehicleSpecs: {
        x: number;
        laneZ: number;
        dir: 1 | -1;
        speed: number;
        color: number;
        kind: 'bus' | 'car' | 'moto';
      }[] = [
        { x: -72, laneZ: 29.4, dir: 1, speed: 6.4, color: 0xf59e0b, kind: 'bus' },
        { x: -18, laneZ: 29.4, dir: 1, speed: 8.2, color: 0x2563eb, kind: 'car' },
        { x: 46, laneZ: 29.4, dir: 1, speed: 7.4, color: 0x10b981, kind: 'car' },
        { x: -45, laneZ: 28.6, dir: 1, speed: 10.6, color: 0xe11d48, kind: 'moto' },
        { x: 18, laneZ: 28.6, dir: 1, speed: 11.2, color: 0x0f172a, kind: 'moto' },
        { x: 64, laneZ: 25.8, dir: -1, speed: 8.6, color: 0xdc2626, kind: 'car' },
        { x: 8, laneZ: 25.8, dir: -1, speed: 7.1, color: 0xf8fafc, kind: 'car' },
        { x: -58, laneZ: 25.8, dir: -1, speed: 7.9, color: 0x0ea5e9, kind: 'car' },
        { x: 35, laneZ: 26.6, dir: -1, speed: 10.9, color: 0x1d4ed8, kind: 'moto' },
        { x: -28, laneZ: 26.6, dir: -1, speed: 10.2, color: 0x16a34a, kind: 'moto' },
      ];
      for (const vs of vehicleSpecs) {
        const vg = new THREE.Group();
        const bodyMat = trackMat(
          new THREE.MeshStandardMaterial({ color: vs.color, roughness: 0.4, metalness: 0.08 }),
        );
        if (vs.kind === 'moto') {
          for (const wx of [-0.46, 0.46]) {
            const mw = new THREE.Mesh(motoWheelGeo, tireMat);
            mw.rotation.x = Math.PI / 2;
            mw.position.set(wx, 0.22, 0);
            vg.add(mw);
          }
          const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 0.34, 0.28)), bodyMat);
          frame.position.set(0, 0.42, 0);
          const riderShirt = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.32, 0.48, 0.36)),
            trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })),
          );
          riderShirt.position.set(-0.08, 0.84, 0);
          const helmet = new THREE.Mesh(
            trackGeo(new THREE.SphereGeometry(0.18, 10, 8)),
            trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })),
          );
          helmet.position.set(-0.04, 1.2, 0);
          const mHead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.14, 0.14)), carHeadMat);
          mHead.position.set(0.54, 0.58, 0);
          const mTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.1, 0.14)), carTailMat);
          mTail.position.set(-0.55, 0.52, 0);
          const mBeam = new THREE.Mesh(motoBeamGeo, carBeamMat);
          mBeam.rotation.x = -Math.PI / 2;
          mBeam.position.set(2.6, 0.03, 0);
          mBeam.visible = false;
          vehicleBeams.push(mBeam);
          vg.add(frame, riderShirt, helmet, mHead, mTail, mBeam);
        } else {
          const isBus = vs.kind === 'bus';
          const len = isBus ? 4.4 : 2.75;
          const bodyH = isBus ? 1.15 : 0.62;
          const bodyW = isBus ? 1.52 : 1.34;
          const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, bodyH, bodyW)), bodyMat);
          chassis.position.set(0, bodyH / 2 + 0.24, 0);
          chassis.castShadow = true;
          vg.add(chassis);

          if (!isBus) {
            const cabin = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(len * 0.56, 0.52, bodyW * 0.88)),
              carGlassMat,
            );
            cabin.position.set(-0.08, bodyH + 0.48, 0);
            vg.add(cabin);
          } else {
            const busWin = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(len * 0.86, 0.42, bodyW + 0.03)),
              carGlassMat,
            );
            busWin.position.set(0, bodyH * 0.72 + 0.24, 0);
            vg.add(busWin);
          }

          const wxOff = len * 0.31;
          const wzOff = bodyW * 0.48;
          for (const [wx, wz] of [
            [-wxOff, -wzOff],
            [-wxOff, wzOff],
            [wxOff, -wzOff],
            [wxOff, wzOff],
          ]) {
            const wMesh = new THREE.Mesh(wheelGeo, tireMat);
            wMesh.rotation.x = Math.PI / 2;
            wMesh.position.set(wx, 0.28, wz);
            vg.add(wMesh);
          }

          // Front headlights (+X local) & Rear taillights (-X local) + Forward Asphalt Light Beam
          const hlGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.18, 0.24));
          for (const lz of [-bodyW * 0.33, bodyW * 0.33]) {
            const hl = new THREE.Mesh(hlGeo, carHeadMat);
            hl.position.set(len / 2 + 0.03, 0.52, lz);
            const tl = new THREE.Mesh(hlGeo, carTailMat);
            tl.position.set(-len / 2 - 0.03, 0.52, lz);
            vg.add(hl, tl);
          }
          const beam = new THREE.Mesh(beamPlaneGeo, carBeamMat);
          beam.rotation.x = -Math.PI / 2;
          beam.position.set(len / 2 + 2.85, 0.035, 0);
          beam.visible = false;
          vehicleBeams.push(beam);
          vg.add(beam);
        }

        vg.position.set(vs.x, -0.13, vs.laneZ);
        vg.rotation.y = vs.dir === 1 ? 0 : Math.PI;
        sceneryGroup.add(vg);
        roadVehicles.push({ group: vg, speed: vs.speed, dir: vs.dir });
      }

      // 2) Kecamatan Horizon Background: Terraced Rice Fields (Petak Sawah), Countryside Hamlets (Dusun),
      //    Hilltop Relay Beacon, 360-Degree Layered Foothills, Volcanic Peaks & Forest Groves
      const dikeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7b6a4a, roughness: 0.9 }));
      const paddyMats = [
        trackMat(new THREE.MeshStandardMaterial({ color: 0x62a845, roughness: 0.86 })),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x84b946, roughness: 0.84 })),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xc2b64a, roughness: 0.82 })),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x4fa2bd, roughness: 0.3, metalness: 0.16 })),
      ];
      const paddyCoords: Array<[number, number, number, number, number]> = [
        [-42, -56, 16, 12, 0.06],
        [-14, -64, 18, 14, -0.09],
        [18, -62, 17, 13, 0.08],
        [44, -56, 16, 12, -0.07],
        [-86, -24, 18, 14, 0.05],
        [-88, 2, 17, 13, -0.06],
        [-84, 52, 18, 14, 0.1],
        [86, -22, 18, 14, -0.05],
        [88, 4, 17, 13, 0.07],
        [84, 52, 18, 14, -0.08],
        [-42, 62, 16, 13, 0.04],
        [-14, 66, 18, 14, -0.06],
        [16, 65, 17, 13, 0.05],
        [42, 62, 16, 13, -0.08],
        [-44, -88, 18, 14, 0.09],
        [42, -88, 18, 14, -0.08],
        [-88, -64, 17, 13, 0.07],
        [88, -62, 17, 13, -0.07],
      ];
      paddyCoords.forEach(([px, pz, pw, pd, rot], idx) => {
        const pg = new THREE.Group();
        pg.position.set(px, -0.17, pz);
        pg.rotation.y = rot;
        const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(pw, 0.14, pd)), dikeMat);
        const fill1 = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(pw * 0.45, 0.16, pd * 0.86)),
          paddyMats[idx % paddyMats.length],
        );
        fill1.position.set(-pw * 0.24, 0.01, 0);
        const fill2 = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(pw * 0.45, 0.16, pd * 0.86)),
          paddyMats[(idx + 1) % paddyMats.length],
        );
        fill2.position.set(pw * 0.24, 0.01, 0);
        pg.add(frame, fill1, fill2);
        sceneryGroup.add(pg);
      });

      // Distant Dusun Hamlet Clusters with Night Windows
      const hutWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf2e9d8, roughness: 0.72 }));
      const dusunPadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa89f8d, roughness: 0.86 }));
      const dusunWinMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x38546e,
          emissive: 0xffc864,
          emissiveIntensity: 0,
          roughness: 0.25,
        }),
      );
      const hutRoofMats = [
        trackMat(new THREE.MeshStandardMaterial({ color: 0xc25438, roughness: 0.54 })),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x9b4b2f, roughness: 0.56 })),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x3b6e9c, roughness: 0.52 })),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x2f7d4b, roughness: 0.52 })),
      ];
      const hamletSpots: Array<[number, number, number]> = [
        [-48, -44, 0.18],
        [48, -44, -0.35],
        [-82, 12, 0.14],
        [82, -8, -0.22],
        [-36, 82, 0.22],
        [38, 82, -0.18],
        [-18, -86, 0.1],
        [24, -88, -0.24],
      ];
      const hutPadGeo = trackGeo(new THREE.BoxGeometry(9.5, 0.1, 8.5));
      const hutBodyGeo = trackGeo(new THREE.BoxGeometry(2.4, 1.3, 2.0));
      const hutRoofGeo = trackGeo(new THREE.ConeGeometry(1.85, 0.95, 4));
      const hutWinGeo = trackGeo(new THREE.BoxGeometry(0.7, 0.42, 2.08));
      hamletSpots.forEach(([hx, hz, rot], hi) => {
        const hg = new THREE.Group();
        hg.position.set(hx, -0.18, hz);
        hg.rotation.y = rot;
        const pad = new THREE.Mesh(hutPadGeo, dusunPadMat);
        hg.add(pad);
        for (let k = 0; k < 4; k++) {
          const ox = k % 2 === 0 ? -2.2 : 2.2;
          const oz = k < 2 ? -2.0 : 2.0;
          const body = new THREE.Mesh(hutBodyGeo, hutWallMat);
          body.position.set(ox, 0.68, oz);
          const roof = new THREE.Mesh(hutRoofGeo, hutRoofMats[(hi + k) % hutRoofMats.length]);
          roof.rotation.y = Math.PI / 4;
          roof.position.set(ox, 1.75, oz);
          const hWin = new THREE.Mesh(hutWinGeo, dusunWinMat);
          hWin.position.set(ox, 0.72, oz);
          hg.add(body, roof, hWin);
        }
        sceneryGroup.add(hg);
      });

      // Hilltop Relay Tower with Blinking Red Aviation Beacon
      const relayBeaconMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff3b30,
          emissive: 0xff2a1f,
          emissiveIntensity: 1.5,
          toneMapped: false,
        }),
      );
      const relayGroup = new THREE.Group();
      relayGroup.position.set(-78, 0, -68);
      const relayMound = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(11, 4.5, 7)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7b3e, roughness: 0.88 })),
      );
      relayMound.position.y = 2.0;
      const relayMast = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.18, 0.55, 11.5, 6)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.45, metalness: 0.4 })),
      );
      relayMast.position.y = 9.2;
      const relayBeacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 10, 8)), relayBeaconMat);
      relayBeacon.position.y = 15.1;
      relayGroup.add(relayMound, relayMast, relayBeacon);
      sceneryGroup.add(relayGroup);

      // 360-Degree Layered Rolling Foothills & Tall Atmospheric Mountain Peaks (matching Kecamatan)
      const foothillBaseHex = [0x3f7f43, 0x36723c, 0x4b8c4a];
      const mountainBaseHex = [0x436f6c, 0x4d7b7f, 0x5b8994];
      const foothillMats = foothillBaseHex.map((hex) =>
        trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88 })),
      );
      const mountainMats = mountainBaseHex.map((hex) =>
        trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9 })),
      );
      const summitMistMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9ebf4, roughness: 0.85 }));

      // Inner Foothill Ring (r = 90..118, leaves clear passes along E-W highway & N-S crossroads)
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + 0.14;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const xApprox = cos * 100;
        const zApprox = sin * 100;
        if (Math.abs(zApprox - 27.6) < 12 || Math.abs(Math.abs(xApprox) - 64) < 12) continue;

        const dist = 92 + ((i * 19) % 24);
        const radius = 14 + ((i * 7) % 10);
        const height = 5.5 + ((i * 11) % 6);
        const hill = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(radius, height, 7)),
          foothillMats[i % foothillMats.length],
        );
        hill.position.set(cos * dist, height * 0.45 - 0.3, sin * dist);
        hill.rotation.y = i * 0.6;
        sceneryGroup.add(hill);
      }

      // Outer Tall Mountain & Volcanic Ridge Ring (r = 128..178)
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + 0.08;
        const dist = 128 + ((i * 23) % 36);
        const radius = 24 + ((i * 13) % 16);
        const height = 16 + ((i * 17) % 15);
        const peak = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(radius, height, 7)),
          mountainMats[i % mountainMats.length],
        );
        peak.position.set(Math.cos(ang) * dist, height * 0.45 - 0.4, Math.sin(ang) * dist);
        peak.rotation.y = i * 0.9;
        sceneryGroup.add(peak);

        if (height >= 24) {
          const mistCap = new THREE.Mesh(
            trackGeo(new THREE.ConeGeometry(radius * 0.32, height * 0.3, 7)),
            summitMistMat,
          );
          mistCap.position.set(
            peak.position.x,
            peak.position.y + height * 0.35 + 0.05,
            peak.position.z,
          );
          mistCap.rotation.y = peak.rotation.y;
          sceneryGroup.add(mistCap);
        }
      }

      // 3) Outer Neighborhood Houses with Porch, Doors, Stone Skirting & Fence (strictly outside campus plate)
      const cottageWallPalettes = [0xf6f0e4, 0xe8efe5, 0xf7e7dc, 0xe6eef6];
      const cottageBaseMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x8b7e6d, roughness: 0.78 }),
      );
      const cottageDoorMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6e472b, roughness: 0.6 }),
      );
      const cottageRoofMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xb9583c, roughness: 0.65 }),
      );
      const cottageRoofBlueMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x456b8c, roughness: 0.65 }),
      );
      const cottageWinMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          emissive: 0xffc66a,
          emissiveIntensity: 0,
          roughness: 0.3,
        }),
      );
      const cottageSpecs = [
        { x: -46, z: 14, rot: 0.15, blue: false, pal: 0 },
        { x: -48, z: -8, rot: -0.2, blue: true, pal: 1 },
        { x: 46, z: 12, rot: -0.15, blue: true, pal: 2 },
        { x: 48, z: -12, rot: 0.22, blue: false, pal: 3 },
        { x: -34, z: -33, rot: 0.08, blue: false, pal: 1 },
        { x: 28, z: -34, rot: -0.1, blue: true, pal: 0 },
        { x: -42, z: 42, rot: 0.05, blue: true, pal: 2 },
        { x: 24, z: 44, rot: -0.08, blue: false, pal: 3 },
      ];
      const houseBaseGeo = trackGeo(new THREE.BoxGeometry(4.5, 0.45, 3.7));
      const houseBodyGeo = trackGeo(new THREE.BoxGeometry(4.4, 2.15, 3.6));
      const houseRoofGeo = trackGeo(new THREE.ConeGeometry(3.45, 1.85, 4));
      const houseWinGeo = trackGeo(new THREE.BoxGeometry(0.82, 0.72, 0.1));
      const houseDoorGeo = trackGeo(new THREE.BoxGeometry(0.76, 1.5, 0.1));
      const porchRoofGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.1, 1.05));
      for (const cs of cottageSpecs) {
        const hg = new THREE.Group();
        const wallMat = trackMat(
          new THREE.MeshStandardMaterial({ color: cottageWallPalettes[cs.pal], roughness: 0.62 }),
        );
        const plinth = new THREE.Mesh(houseBaseGeo, cottageBaseMat);
        plinth.position.set(0, 0.225, 0);
        const body = new THREE.Mesh(houseBodyGeo, wallMat);
        body.position.set(0, 1.52, 0);
        body.castShadow = true;
        const roof = new THREE.Mesh(houseRoofGeo, cs.blue ? cottageRoofBlueMat : cottageRoofMat);
        roof.position.set(0, 3.48, 0);
        roof.rotation.y = Math.PI / 4;
        const porch = new THREE.Mesh(porchRoofGeo, cs.blue ? cottageRoofBlueMat : cottageRoofMat);
        porch.position.set(0, 1.98, 2.25);
        porch.rotation.x = 0.15;
        const door = new THREE.Mesh(houseDoorGeo, cottageDoorMat);
        door.position.set(0, 0.96, 1.82);
        const winL = new THREE.Mesh(houseWinGeo, cottageWinMat);
        winL.position.set(-1.3, 1.48, 1.82);
        const winR = new THREE.Mesh(houseWinGeo, cottageWinMat);
        winR.position.set(1.3, 1.48, 1.82);
        hg.add(plinth, body, roof, porch, door, winL, winR);
        hg.position.set(cs.x, -0.22, cs.z);
        hg.rotation.y = cs.rot;
        sceneryGroup.add(hg);
      }

      // Instanced Countryside Forest Groves Across Outer Valley & Foothills (matching Kecamatan 4-tone foliage)
      const outerTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 1.15, 6));
      const outerCrownGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 0));
      const outerTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.9 }));
      const outerCrownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }));
      const outerTreeCoords: [number, number, number][] = [];
      for (let tx = -78; tx <= 78; tx += 11) {
        if (Math.abs(tx) > 8 && Math.abs(Math.abs(tx) - 64) > 5) {
          outerTreeCoords.push([tx, 34.4, 1.0 + (Math.abs(tx) % 3) * 0.14]);
        }
        if (Math.abs(tx) > 36 && Math.abs(Math.abs(tx) - 64) > 5) {
          outerTreeCoords.push([tx, 22.3, 0.95 + (Math.abs(tx) % 2) * 0.18]);
        }
      }
      for (let i = 0; i < 250; i++) {
        const ang = i * 2.3999632;
        const rad = 52 + ((i * 29) % 58);
        const tx = Math.cos(ang) * rad;
        const tz = Math.sin(ang) * rad;
        if (tx > -39 && tx < 37 && tz > -26 && tz < 35) continue;
        if (tz > 20.5 && tz < 35.5) continue;
        if (Math.abs(Math.abs(tx) - 64) < 5.2) continue;
        outerTreeCoords.push([tx, tz, 0.95 + ((i * 7) % 38) / 100]);
        if (outerTreeCoords.length >= 210) break;
      }
      const trunkInst = new THREE.InstancedMesh(outerTrunkGeo, outerTrunkMat, outerTreeCoords.length);
      const crownInst = new THREE.InstancedMesh(outerCrownGeo, outerCrownMat, outerTreeCoords.length);
      const treePalette = [
        new THREE.Color(0x2d7a3c),
        new THREE.Color(0x3a8f49),
        new THREE.Color(0x256934),
        new THREE.Color(0x4b9b4b),
      ];
      outerTreeCoords.forEach(([tx, tz, sc], idx) => {
        dummyObj.position.set(tx, 0.4 * sc - 0.18, tz);
        dummyObj.rotation.set(0, idx * 0.9, 0);
        dummyObj.scale.set(sc, sc, sc);
        dummyObj.updateMatrix();
        trunkInst.setMatrixAt(idx, dummyObj.matrix);

        dummyObj.position.set(tx, 1.45 * sc - 0.18, tz);
        dummyObj.scale.set(sc * 1.15, sc * 1.35, sc * 1.15);
        dummyObj.updateMatrix();
        crownInst.setMatrixAt(idx, dummyObj.matrix);
        crownInst.setColorAt(idx, treePalette[idx % treePalette.length]);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      sceneryGroup.add(trunkInst, crownInst);

      // 4) Drifting Valley Mist Bands ("Kabut") around hills & back horizon during pagi & senja
      const mistCanvas = document.createElement('canvas');
      mistCanvas.width = 256;
      mistCanvas.height = 128;
      const mistCtx = mistCanvas.getContext('2d')!;
      const mistGrad = mistCtx.createRadialGradient(128, 64, 10, 128, 64, 122);
      mistGrad.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
      mistGrad.addColorStop(0.55, 'rgba(240, 248, 255, 0.25)');
      mistGrad.addColorStop(1, 'rgba(240, 248, 255, 0)');
      mistCtx.fillStyle = mistGrad;
      mistCtx.fillRect(0, 0, 256, 128);
      const mistTex = new THREE.CanvasTexture(mistCanvas);
      mistTex.colorSpace = THREE.SRGBColorSpace;
      const mistMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: mistTex,
          color: 0xfff3e8,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const mistPlaneGeo = trackGeo(new THREE.PlaneGeometry(58, 12));
      const mistLayers: { mesh: THREE.Mesh; baseX: number; speed: number; phase: number }[] = [];
      for (const [mx, my, mz, ms, sp, ph, ry] of [
        [-42, 3.2, -42, 1.1, 0.45, 0.2, 0.18],
        [8, 4.1, -50, 1.3, -0.35, 1.6, 0],
        [46, 3.4, -40, 1.05, 0.38, 2.8, -0.18],
        [-54, 2.5, 6, 0.95, 0.3, 4.1, 0.52],
        [54, 2.6, 4, 0.95, -0.32, 5.2, -0.52],
      ] as const) {
        const mm = new THREE.Mesh(mistPlaneGeo, mistMat);
        mm.position.set(mx, my, mz);
        mm.rotation.y = ry;
        mm.scale.setScalar(ms);
        sceneryGroup.add(mm);
        mistLayers.push({ mesh: mm, baseX: mx, speed: sp, phase: ph });
      }

      // Reusable LEGO edge & plastic-brick material cache
      const edgeMat = new THREE.LineBasicMaterial({
        color: 0x24201c,
        transparent: true,
        opacity: 0.22,
      });

      const matCache = new Map<string, THREE.MeshStandardMaterial>();
      const getMat = (colorHex: string | number, roughness = 0.46, metalness = 0.04) => {
        const key = `${colorHex}_${roughness}_${metalness}`;
        let m = matCache.get(key);
        if (!m) {
          m = new THREE.MeshStandardMaterial({
            color: new THREE.Color(colorHex),
            roughness,
            metalness,
          });
          matCache.set(key, m);
        }
        return m;
      };

      // Cache procedural LEGO face & torso CanvasTextures
      const legoTexCache = new Map<string, THREE.CanvasTexture>();
      const configureCanvasTex = (tex: THREE.CanvasTexture) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = 1;
        tex.needsUpdate = true;
        return tex;
      };

      function getLegoFaceTexture(female: boolean, glasses: boolean): THREE.CanvasTexture {
        const key = `face_v3_${female ? 'f' : 'm'}_${glasses ? 'g' : 'n'}`;
        const existing = legoTexCache.get(key);
        if (existing) return existing;

        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, 512, 512);

        // Arched LEGO eyebrows
        ctx.strokeStyle = '#24150c';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(146, 158);
        ctx.quadraticCurveTo(186, 134, 226, 154);
        ctx.moveTo(286, 154);
        ctx.quadraticCurveTo(326, 134, 366, 158);
        ctx.stroke();

        // Glossy LEGO eyes with crisp white catchlights & subtle female lashes
        for (const [idx, ex] of ([186, 326] as const).entries()) {
          ctx.fillStyle = '#141418';
          ctx.beginPath();
          ctx.ellipse(ex, 226, 24, 26, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex - 7, 217, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ex + 6, 235, 3.6, 0, Math.PI * 2);
          ctx.fill();

          if (female) {
            const side = idx === 0 ? -1 : 1;
            ctx.strokeStyle = '#141418';
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(ex + side * 20, 212);
            ctx.lineTo(ex + side * 34, 198);
            ctx.moveTo(ex + side * 22, 224);
            ctx.lineTo(ex + side * 35, 216);
            ctx.stroke();
          }
        }

        // Crisp rounded glasses frames + nose bridge + side temples
        if (glasses) {
          ctx.strokeStyle = female ? '#4b2d1b' : '#1b1d22';
          ctx.lineWidth = 12;
          drawRoundedRect(ctx, 132, 178, 108, 90, 24);
          ctx.stroke();
          drawRoundedRect(ctx, 272, 178, 108, 90, 24);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(240, 216);
          ctx.quadraticCurveTo(256, 206, 272, 216);
          ctx.moveTo(84, 212);
          ctx.lineTo(132, 214);
          ctx.moveTo(380, 214);
          ctx.lineTo(428, 212);
          ctx.stroke();
        }

        // Cheerful open LEGO smile + upper teeth + tongue / female lip trim
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.moveTo(192, 304);
        ctx.quadraticCurveTo(256, 314, 320, 304);
        ctx.quadraticCurveTo(300, 366, 256, 366);
        ctx.quadraticCurveTo(212, 366, 192, 304);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(203, 307);
        ctx.quadraticCurveTo(256, 315, 309, 307);
        ctx.lineTo(301, 325);
        ctx.quadraticCurveTo(256, 330, 211, 325);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#d94848';
        ctx.beginPath();
        ctx.ellipse(256, 347, 30, 13, 0, 0, Math.PI * 2);
        ctx.fill();

        if (female) {
          ctx.strokeStyle = '#b93b39';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(188, 304);
          ctx.quadraticCurveTo(256, 315, 324, 304);
          ctx.stroke();
        }

        const tex = configureCanvasTex(new THREE.CanvasTexture(c));
        legoTexCache.set(key, tex);
        return tex;
      }

      function getSoccerBallTexture(): THREE.CanvasTexture {
        const key = 'soccer_ball_v2';
        const existing = legoTexCache.get(key);
        if (existing) return existing;

        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 128;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, 256, 128);
        ctx.fillStyle = '#18181b';
        const spots = [
          [32, 32],
          [96, 26],
          [160, 32],
          [224, 26],
          [64, 82],
          [128, 76],
          [192, 82],
          [16, 108],
          [240, 108],
        ];
        for (const [sx, sy] of spots) {
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
            const px = sx + Math.cos(a) * 14;
            const py = sy + Math.sin(a) * 14;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
        const tex = configureCanvasTex(new THREE.CanvasTexture(c));
        legoTexCache.set(key, tex);
        return tex;
      }

      function getLegoTorsoTexture(uniform: LegoUniformType, female: boolean): THREE.CanvasTexture {
        const key = `torso_v3_${uniform}_${female ? 'f' : 'm'}`;
        const existing = legoTexCache.get(key);
        if (existing) return existing;

        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        // Transparent background so the molded LEGO torso brick shows its exact material color without any flat plate box!
        ctx.clearRect(0, 0, 512, 512);

        if (uniform === 'khaki' || uniform === 'kepsek') {
          // Inner yellow neck V
          ctx.fillStyle = '#f6cf1a';
          ctx.beginPath();
          ctx.moveTo(208, 0);
          ctx.lineTo(256, 56);
          ctx.lineTo(304, 0);
          ctx.closePath();
          ctx.fill();

          // Collar lapels
          ctx.strokeStyle = '#4e3c24';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(164, 0);
          ctx.lineTo(220, 74);
          ctx.lineTo(256, 56);
          ctx.lineTo(292, 74);
          ctx.lineTo(348, 0);
          ctx.stroke();

          // Center button placket & buttons
          ctx.strokeStyle = '#5e492e';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(256, 56);
          ctx.lineTo(256, 444);
          ctx.stroke();
          ctx.fillStyle = '#755c3c';
          for (const by of [110, 185, 260, 335, 405]) {
            ctx.beginPath();
            ctx.arc(256, by, 7, 0, Math.PI * 2);
            ctx.fill();
          }

          // Twin chest pockets with pointed buttoned flaps
          for (const px of [68, 326]) {
            ctx.fillStyle = '#b19160';
            ctx.fillRect(px, 165, 118, 126);
            ctx.strokeStyle = '#4e3c24';
            ctx.lineWidth = 6;
            ctx.strokeRect(px, 165, 118, 126);
            ctx.fillStyle = '#c4a678';
            ctx.beginPath();
            ctx.moveTo(px, 165);
            ctx.lineTo(px + 118, 165);
            ctx.lineTo(px + 118, 198);
            ctx.lineTo(px + 59, 214);
            ctx.lineTo(px, 198);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#5e492e';
            ctx.beginPath();
            ctx.arc(px + 59, 194, 6, 0, Math.PI * 2);
            ctx.fill();
          }

          // Brass nameplate & Gold Pemda/KORPRI emblem
          ctx.fillStyle = '#d9aa38';
          drawRoundedRect(ctx, 82, 118, 92, 24, 6);
          ctx.fill();
          ctx.strokeStyle = '#6e4e16';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = '#e4b33b';
          ctx.beginPath();
          ctx.arc(386, 128, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#8b6515';
          ctx.lineWidth = 4;
          ctx.stroke();

          if (uniform === 'kepsek') {
            ctx.fillStyle = '#e5a922';
            ctx.beginPath();
            ctx.arc(352, 238, 15, 0, Math.PI * 2);
            ctx.fill();
          }

          // Dark brown leather belt + gold buckle
          ctx.fillStyle = '#382214';
          ctx.fillRect(0, 444, 512, 68);
          ctx.fillStyle = '#d9aa38';
          ctx.fillRect(212, 448, 88, 60);
          ctx.fillStyle = '#382214';
          ctx.fillRect(228, 462, 56, 32);
        } else if (uniform === 'korpri') {
          // Traditional geometric light-blue batik tessellation
          ctx.strokeStyle = '#3b6db8';
          ctx.lineWidth = 4;
          for (let y = 38; y < 440; y += 64) {
            for (let x = 36; x < 490; x += 72) {
              const ox = x + ((Math.floor(y / 64) % 2) * 36);
              ctx.beginPath();
              ctx.moveTo(ox, y - 22);
              ctx.lineTo(ox + 22, y);
              ctx.lineTo(ox, y + 22);
              ctx.lineTo(ox - 22, y);
              ctx.closePath();
              ctx.stroke();
              ctx.fillStyle = '#4f86d4';
              ctx.beginPath();
              ctx.arc(ox, y, 7, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Scattered gold KORPRI emblems
          for (const [gx, gy] of [
            [110, 128],
            [402, 128],
            [168, 250],
            [344, 250],
            [110, 368],
            [402, 368],
          ]) {
            ctx.fillStyle = '#e2b23b';
            ctx.beginPath();
            ctx.arc(gx, gy, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#1f478a';
            ctx.beginPath();
            ctx.arc(gx, gy, 6, 0, Math.PI * 2);
            ctx.fill();
          }

          // Open V-collar showing yellow skin + lapels
          ctx.fillStyle = '#f6cf1a';
          ctx.beginPath();
          ctx.moveTo(214, 0);
          ctx.lineTo(256, 66);
          ctx.lineTo(298, 0);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#142f5e';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(176, 0);
          ctx.lineTo(256, 86);
          ctx.lineTo(336, 0);
          ctx.moveTo(256, 86);
          ctx.lineTo(256, 456);
          ctx.stroke();

          // Gold batik hem border
          ctx.fillStyle = '#cfa03c';
          ctx.fillRect(0, 456, 512, 56);
          ctx.fillStyle = '#18376c';
          for (let x = 16; x < 512; x += 36) {
            ctx.beginPath();
            ctx.arc(x, 484, 9, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (uniform === 'pgri') {
          // Crisp black batik flame-leaf pattern over off-white brick
          ctx.strokeStyle = '#1e2026';
          ctx.fillStyle = '#1e2026';
          for (let y = 52; y < 480; y += 78) {
            for (let x = 44; x < 486; x += 84) {
              const ox = x + ((Math.floor(y / 78) % 2) * 34);
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(ox, y - 28);
              ctx.quadraticCurveTo(ox + 26, y - 4, ox, y + 28);
              ctx.quadraticCurveTo(ox - 26, y - 4, ox, y - 28);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(ox, y, 8, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          ctx.fillStyle = '#f6cf1a';
          ctx.beginPath();
          ctx.moveTo(220, 0);
          ctx.lineTo(256, 52);
          ctx.lineTo(292, 0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#1e2026';
          ctx.fillRect(246, 52, 20, 460);
          ctx.fillStyle = '#f6f5f0';
          for (const by of [110, 195, 280, 365, 445]) {
            ctx.beginPath();
            ctx.arc(256, by, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (uniform === 'pjok') {
          if (female) {
            ctx.strokeStyle = '#d4a23c';
            ctx.lineWidth = 4;
            for (let y = 260; y < 440; y += 38) {
              ctx.beginPath();
              ctx.arc(62, y, 16, 0, Math.PI * 1.4);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(450, y, 16, Math.PI * 0.6, Math.PI * 2);
              ctx.stroke();
            }
          }

          // White & Crimson Red V-Chevron stripes
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(0, 62);
          ctx.lineTo(256, 224);
          ctx.lineTo(512, 62);
          ctx.lineTo(512, 146);
          ctx.lineTo(256, 304);
          ctx.lineTo(0, 146);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#cc3232';
          ctx.beginPath();
          ctx.moveTo(0, 118);
          ctx.lineTo(256, 276);
          ctx.lineTo(512, 118);
          ctx.lineTo(512, 162);
          ctx.lineTo(256, 320);
          ctx.lineTo(0, 162);
          ctx.closePath();
          ctx.fill();

          // Collar white trim
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(182, 0);
          ctx.lineTo(256, 76);
          ctx.lineTo(330, 0);
          ctx.stroke();

          // Center zipper
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(248, 66, 16, 400);

          // Hanging silver whistle lanyard
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(206, 0);
          ctx.lineTo(256, 218);
          ctx.lineTo(306, 0);
          ctx.stroke();
          ctx.fillStyle = '#d1d5db';
          drawRoundedRect(ctx, 236, 212, 40, 54, 10);
          ctx.fill();
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 4;
          ctx.stroke();

          // White nameplate + Blue Tut Wuri Handayani crest
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(72, 110, 82, 24);
          ctx.fillStyle = '#3887d6';
          ctx.beginPath();
          ctx.arc(394, 126, 30, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(394, 126, 10, 0, Math.PI * 2);
          ctx.fill();

          // Tracksuit waistband stripe
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 462, 512, 18);
          ctx.fillStyle = '#cc3232';
          ctx.fillRect(0, 480, 512, 32);
        } else if (uniform === 'penjaga') {
          // Dark emerald work polo / seragam penjaga sekolah with collar, utility belt & leaf badge
          ctx.fillStyle = '#f6cf1a';
          ctx.beginPath();
          ctx.moveTo(208, 0);
          ctx.lineTo(256, 62);
          ctx.lineTo(304, 0);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#1b4737';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(164, 0);
          ctx.lineTo(222, 82);
          ctx.lineTo(256, 62);
          ctx.lineTo(290, 82);
          ctx.lineTo(348, 0);
          ctx.stroke();

          ctx.fillStyle = '#235947';
          ctx.fillRect(236, 62, 40, 128);
          ctx.fillStyle = '#e5e7eb';
          for (const by of [98, 134, 168]) {
            ctx.beginPath();
            ctx.arc(256, by, 7, 0, Math.PI * 2);
            ctx.fill();
          }

          // Reflective safety/work stripe accents on chest
          ctx.fillStyle = '#c8e6c9';
          ctx.fillRect(0, 290, 512, 22);
          ctx.fillStyle = '#81c784';
          ctx.fillRect(0, 312, 512, 10);

          // Chest pocket + nameplate
          ctx.fillStyle = '#225845';
          ctx.fillRect(326, 152, 112, 108);
          ctx.strokeStyle = '#153b2e';
          ctx.lineWidth = 5;
          ctx.strokeRect(326, 152, 112, 108);
          ctx.fillStyle = '#f5b731';
          ctx.beginPath();
          ctx.arc(124, 178, 28, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1b4737';
          ctx.beginPath();
          ctx.ellipse(124, 178, 11, 18, 0.35, 0, Math.PI * 2);
          ctx.fill();

          // Utility leather belt & tool pouch
          ctx.fillStyle = '#3b2618';
          ctx.fillRect(0, 444, 512, 68);
          ctx.fillStyle = '#d9aa38';
          ctx.fillRect(216, 448, 80, 58);
          ctx.fillStyle = '#5c3c24';
          drawRoundedRect(ctx, 56, 424, 92, 74, 10);
          ctx.fill();
        } else {
          // SD Merah-Putih Student Shirt details over crisp white brick
          ctx.fillStyle = '#c42924';
          ctx.fillRect(14, 0, 48, 220);
          ctx.fillRect(450, 0, 48, 220);

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(166, 0);
          ctx.lineTo(212, 74);
          ctx.lineTo(256, 54);
          ctx.lineTo(300, 74);
          ctx.lineTo(346, 0);
          ctx.stroke();

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(256, 54);
          ctx.lineTo(256, 444);
          ctx.stroke();

          ctx.fillStyle = '#c42924';
          if (female) {
            ctx.beginPath();
            ctx.moveTo(256, 56);
            ctx.lineTo(212, 136);
            ctx.lineTo(246, 122);
            ctx.lineTo(256, 56);
            ctx.lineTo(266, 122);
            ctx.lineTo(300, 136);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.arc(256, 56, 16, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo(234, 48);
            ctx.lineTo(278, 48);
            ctx.lineTo(286, 286);
            ctx.lineTo(256, 326);
            ctx.lineTo(226, 286);
            ctx.closePath();
            ctx.fill();
          }

          // Merah-Putih flag + SD pocket emblem on left chest
          ctx.fillStyle = '#d93226';
          ctx.fillRect(342, 112, 74, 22);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(342, 134, 74, 22);
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 3;
          ctx.strokeRect(342, 112, 74, 44);

          ctx.fillStyle = '#b91c1c';
          drawRoundedRect(ctx, 342, 182, 74, 82, 14);
          ctx.fill();
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 34px sans-serif';
          ctx.fillText('SD', 355, 236);

          // Black belt + gold rectangular buckle at bottom waist only
          ctx.fillStyle = '#18181b';
          ctx.fillRect(0, 448, 512, 64);
          ctx.fillStyle = '#e0b038';
          ctx.fillRect(212, 452, 88, 56);
        }

        const tex = configureCanvasTex(new THREE.CanvasTexture(c));
        legoTexCache.set(key, tex);
        return tex;
      }

      // Dynamic materials for transparent roofs, glowing windows, and garden lamps
      const roofMaterials: THREE.MeshStandardMaterial[] = [];
      const roofMeshes: THREE.Mesh[] = [];
      const roofEdgeLines: THREE.LineBasicMaterial[] = [];

      const makeRoofMat = (colorHex: string | number, roughness = 0.45) => {
        const m = new THREE.MeshStandardMaterial({
          color: new THREE.Color(colorHex),
          roughness,
          metalness: 0.04,
          transparent: true,
          opacity: 1,
        });
        roofMaterials.push(m);
        return m;
      };

      const windowMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#a9ced9'),
        roughness: 0.16,
        metalness: 0.1,
        emissive: new THREE.Color(0xffcb70),
        emissiveIntensity: 0,
      });

      const lampBulbMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#f7f3e8'),
        roughness: 0.2,
        emissive: new THREE.Color('#ffd36e'),
        emissiveIntensity: 0,
        toneMapped: false,
      });

      const lampHaloMat = new THREE.MeshBasicMaterial({
        color: 0xffd67a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const lampConeMat = new THREE.MeshBasicMaterial({
        color: 0xffcf70,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const glowCanvas = document.createElement('canvas');
      glowCanvas.width = 128;
      glowCanvas.height = 128;
      const gCtx = glowCanvas.getContext('2d')!;
      const radGrad = gCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
      radGrad.addColorStop(0, 'rgba(255, 224, 138, 0.92)');
      radGrad.addColorStop(0.45, 'rgba(255, 198, 92, 0.42)');
      radGrad.addColorStop(1, 'rgba(255, 185, 70, 0)');
      gCtx.fillStyle = radGrad;
      gCtx.fillRect(0, 0, 128, 128);
      const glowTex = configureCanvasTex(new THREE.CanvasTexture(glowCanvas));

      const signMaterials: THREE.MeshStandardMaterial[] = [];

      const lampGroundPoolMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const boxGeoCache = new Map<string, THREE.BoxGeometry>();
      const edgesGeoCache = new Map<string, THREE.EdgesGeometry>();
      const paverGeoCache = new Map<string, THREE.BoxGeometry>();

      const walkwayPaverTex = (() => {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        // Mortar joint base
        ctx.fillStyle = '#978d7b';
        ctx.fillRect(0, 0, 512, 512);

        const cols = 8;
        const rows = 16;
        const tileW = 512 / cols;
        const tileH = 512 / rows;
        const shades = ['#d5cbb7', '#cbc0aa', '#d1c7b2', '#c3b8a2', '#d8ceba'];

        for (let r = 0; r < rows; r++) {
          const offset = r % 2 === 1 ? tileW * 0.5 : 0;
          for (let col = -1; col <= cols; col++) {
            const x = col * tileW + offset;
            const y = r * tileH;
            const seed = Math.abs((r * 31 + col * 17) % shades.length);
            ctx.fillStyle = shades[seed];
            ctx.fillRect(x + 2, y + 2, tileW - 4, tileH - 4);
            // Subtle top-left bevel highlight
            ctx.fillStyle = 'rgba(255, 252, 244, 0.28)';
            ctx.fillRect(x + 2, y + 2, tileW - 4, 2);
            ctx.fillRect(x + 2, y + 2, 2, tileH - 4);
            // Subtle bottom-right shadow bevel
            ctx.fillStyle = 'rgba(72, 62, 48, 0.16)';
            ctx.fillRect(x + 2, y + tileH - 4, tileW - 4, 2);
          }
        }
        // Fine mineral speckle grain
        ctx.fillStyle = 'rgba(92, 82, 66, 0.08)';
        for (let i = 0; i < 420; i++) {
          const sx = ((i * 73) % 508) + 2;
          const sy = ((i * 139) % 508) + 2;
          ctx.fillRect(sx, sy, 2, 2);
        }

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        tex.needsUpdate = true;
        return tex;
      })();

      const walkwayPaverMat = new THREE.MeshStandardMaterial({
        map: walkwayPaverTex,
        roughness: 0.78,
        metalness: 0.02,
      });

      const getPaverBoxGeo = (w: number, h: number, d: number) => {
        const key = `paver_${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}`;
        let geo = paverGeoCache.get(key);
        if (!geo) {
          geo = new THREE.BoxGeometry(w, h, d);
          const pos = geo.attributes.position;
          const norm = geo.attributes.normal;
          const uv = geo.attributes.uv;
          const repX = Math.max(1, w / 1.35);
          const repZ = Math.max(1, d / 1.35);
          for (let i = 0; i < pos.count; i++) {
            const ny = norm.getY(i);
            if (Math.abs(ny) > 0.5) {
              uv.setXY(
                i,
                (pos.getX(i) / Math.max(0.1, w) + 0.5) * repX,
                (pos.getZ(i) / Math.max(0.1, d) + 0.5) * repZ,
              );
            }
          }
          uv.needsUpdate = true;
          paverGeoCache.set(key, geo);
        }
        return geo;
      };

      const getBoxGeo = (w: number, h: number, d: number) => {
        const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
        let geo = boxGeoCache.get(key);
        if (!geo) {
          geo = new THREE.BoxGeometry(w, h, d);
          boxGeoCache.set(key, geo);
        }
        return geo;
      };
      const getBoxEdgesGeo = (w: number, h: number, d: number) => {
        const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
        let eg = edgesGeoCache.get(key);
        if (!eg) {
          eg = new THREE.EdgesGeometry(getBoxGeo(w, h, d), 24);
          edgesGeoCache.set(key, eg);
        }
        return eg;
      };

      const addBox = (
        parent: THREE.Object3D,
        w: number,
        h: number,
        d: number,
        color: string | number,
        x: number,
        y: number,
        z: number,
        withEdges = true,
        roughness = 0.48,
      ) => {
        const geo = getBoxGeo(w, h, d);
        const mesh = new THREE.Mesh(geo, getMat(color, roughness));
        mesh.position.set(x, y + h / 2, z);
        mesh.castShadow = h > 0.18 && Math.max(w, d) >= 0.18;
        mesh.receiveShadow = true;
        if (withEdges && Math.max(w, h, d) >= 0.5) {
          mesh.add(new THREE.LineSegments(getBoxEdgesGeo(w, h, d), edgeMat));
        }
        parent.add(mesh);
        return mesh;
      };

      const studGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.075, 10);
      function addLegoStudLine(
        parent: THREE.Object3D,
        count: number,
        startX: number,
        stepX: number,
        y: number,
        startZ: number,
        stepZ: number,
        colorHex: string | number,
        isRoof = false,
      ) {
        const mat = isRoof ? makeRoofMat(colorHex, 0.42) : getMat(colorHex, 0.42);
        for (let i = 0; i < count; i++) {
          const s = new THREE.Mesh(studGeo, mat);
          s.position.set(startX + i * stepX, y + 0.037, startZ + i * stepZ);
          parent.add(s);
          if (isRoof) roofMeshes.push(s);
        }
      }

      const addPitchedRoof = (
        parent: THREE.Group,
        w: number,
        d: number,
        baseY: number,
        roofHex: string,
        ridgeHex: string,
        peakHeight = 1.25,
      ) => {
        const overhang = 0.5;
        const rw = w + overhang;
        const rd = d + overhang;
        const shape = new THREE.Shape();
        shape.moveTo(-rw / 2, 0);
        shape.lineTo(rw / 2, 0);
        shape.lineTo(0, peakHeight);
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: rd,
          bevelEnabled: false,
        });
        geo.translate(0, 0, -rd / 2);

        const rMat = makeRoofMat(roofHex, 0.46);
        const rEdgeMat = new THREE.LineBasicMaterial({
          color: 0x262320,
          transparent: true,
          opacity: 0.25,
        });
        roofEdgeLines.push(rEdgeMat);

        const mesh = new THREE.Mesh(geo, rMat);
        mesh.position.set(0, baseY, 0);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 24), rEdgeMat));
        parent.add(mesh);
        roofMeshes.push(mesh);

        // Cream eave fascia boards along lower left & right edges + front/back gable trim
        const fasciaMat = makeRoofMat('#f3ede0', 0.45);
        for (const side of [-1, 1]) {
          const eaveFascia = new THREE.Mesh(getBoxGeo(0.08, 0.1, rd + 0.04), fasciaMat);
          eaveFascia.position.set(side * (rw / 2 - 0.02), baseY + 0.02, 0);
          parent.add(eaveFascia);
          roofMeshes.push(eaveFascia);
        }

        // Stepped ceramic tile battens / ribs along both slopes for rich roof texture
        const slopeLen = Math.hypot(rw / 2, peakHeight);
        const slopeAngle = Math.atan2(peakHeight, rw / 2);
        const battenMat = makeRoofMat(ridgeHex, 0.48);
        for (const side of [-1, 1]) {
          // Gable bargeboard strips on front & back faces
          for (const gz of [-rd / 2 - 0.015, rd / 2 + 0.015]) {
            const barge = new THREE.Mesh(getBoxGeo(slopeLen + 0.06, 0.09, 0.06), fasciaMat);
            barge.position.set(side * (rw / 4), baseY + peakHeight * 0.5 + 0.02, gz);
            barge.rotation.z = -side * slopeAngle;
            parent.add(barge);
            roofMeshes.push(barge);
          }
          // 3 horizontal roof tile course ribs per slope
          for (const frac of [0.24, 0.52, 0.78]) {
            const rx = side * (rw / 2) * (1 - frac);
            const ry = baseY + peakHeight * frac + 0.025;
            const rib = new THREE.Mesh(getBoxGeo(0.11, 0.055, rd + 0.02), battenMat);
            rib.position.set(rx, ry, 0);
            rib.rotation.z = -side * slopeAngle;
            parent.add(rib);
            roofMeshes.push(rib);
          }
        }

        const ridgeMat = makeRoofMat(ridgeHex, 0.45);
        const ridge = new THREE.Mesh(
          getBoxGeo(0.3, 0.17, rd + 0.1),
          ridgeMat,
        );
        ridge.position.set(0, baseY + peakHeight, 0);
        parent.add(ridge);
        roofMeshes.push(ridge);

        // LEGO studs along the roof ridge!
        const studCount = Math.max(3, Math.floor(rd / 0.55));
        addLegoStudLine(
          parent,
          studCount,
          0,
          0,
          baseY + peakHeight + 0.085,
          -rd / 2 + 0.35,
          (rd - 0.7) / Math.max(1, studCount - 1),
          ridgeHex,
          true,
        );
      };

      // Recessed multi-pane framed school window (preserves night-glow windowMat)
      function buildFramedWindow(
        parent: THREE.Group,
        winW: number,
        winH: number,
        wallT: number,
        cx: number,
        cy: number,
        cz: number,
        orient: 'z' | 'x' = 'z',
        frameColor = '#4e3b2c',
        sillColor = '#d6cebe',
      ) {
        const wg = new THREE.Group();
        wg.position.set(cx, cy, cz);
        if (orient === 'x') {
          wg.rotation.y = Math.PI / 2;
        }

        // Recessed luminous glass pane (shares windowMat for evening/night lighting)
        const glass = new THREE.Mesh(getBoxGeo(winW, winH, wallT + 0.02), windowMat);
        wg.add(glass);

        // Outer timber/slate perimeter casing
        const frameT = 0.065;
        const frameD = wallT + 0.07;
        addBox(wg, frameT, winH + frameT, frameD, frameColor, -winW / 2 - frameT * 0.35, -(winH + frameT) / 2, 0, false, 0.45);
        addBox(wg, frameT, winH + frameT, frameD, frameColor, winW / 2 + frameT * 0.35, -(winH + frameT) / 2, 0, false, 0.45);
        addBox(wg, winW + frameT * 1.7, frameT, frameD, frameColor, 0, winH / 2 - frameT * 0.15, 0, false, 0.45);
        addBox(wg, winW + frameT * 1.7, frameT, frameD, frameColor, 0, -winH / 2 - frameT * 0.85, 0, false, 0.45);

        // Projecting stone window sill & upper lintel trim
        addBox(wg, winW + 0.22, 0.075, wallT + 0.2, sillColor, 0, -winH / 2 - 0.11, 0.02, false, 0.52);
        addBox(wg, winW + 0.18, 0.07, wallT + 0.15, '#f6f1e6', 0, winH / 2 + 0.03, 0.015, false, 0.48);

        // Interior muntin crossbars (1 horizontal transom + 1 or 2 vertical mullions)
        const muntinD = wallT + 0.05;
        addBox(wg, winW, 0.036, muntinD, frameColor, 0, 0.08, 0, false, 0.45);
        const vBars = winW >= 1.15 ? [-winW / 6, winW / 6] : [0];
        for (const vx of vBars) {
          addBox(wg, 0.036, winH, muntinD, frameColor, vx, -winH / 2, 0, false, 0.45);
        }

        parent.add(wg);
      }

      // Real LEGO Door Frame + Hinged Open Door Leaf + Brass Handle
      function addSchoolDoor(
        parent: THREE.Group,
        doorW: number,
        doorH: number,
        wallZ: number,
        isDouble = false,
      ) {
        // Door frame (kusen)
        addBox(parent, 0.12, doorH, 0.24, '#5a3a22', -doorW / 2, 0.14, wallZ, true, 0.48);
        addBox(parent, 0.12, doorH, 0.24, '#5a3a22', doorW / 2, 0.14, wallZ, true, 0.48);
        addBox(parent, doorW + 0.14, 0.16, 0.24, '#5a3a22', 0, 0.14 + doorH, wallZ, true, 0.48);

        if (isDouble) {
          const leafW = doorW * 0.46;
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set(side * (doorW / 2 - 0.06), 0.14, wallZ - 0.04);
            pivot.rotation.y = side * 1.18; // Swung inward cleanly
            const dir = -side;
            addBox(pivot, leafW, doorH - 0.04, 0.09, '#915c34', dir * (leafW / 2), 0, 0, true, 0.45);
            addBox(pivot, leafW * 0.58, 0.65, 0.11, '#a9ced9', dir * (leafW / 2), 0.98, 0, false, 0.2);
            addBox(pivot, 0.09, 0.18, 0.14, '#e3b23c', dir * (leafW - 0.14), 0.85, 0, false, 0.3);
            parent.add(pivot);
          }
        } else {
          const leafW = doorW - 0.12;
          const pivot = new THREE.Group();
          pivot.position.set(-doorW / 2 + 0.06, 0.14, wallZ - 0.04);
          pivot.rotation.y = 1.2; // Hinged open inward ~70 deg
          addBox(pivot, leafW, doorH - 0.04, 0.09, '#915c34', leafW / 2, 0, 0, true, 0.45);
          addBox(pivot, leafW * 0.56, 0.6, 0.11, '#a9ced9', leafW / 2, 0.98, 0, false, 0.2);
          addBox(pivot, 0.08, 0.18, 0.14, '#e3b23c', leafW - 0.14, 0.84, 0, false, 0.3);
          parent.add(pivot);
        }
      }

      function buildCutawayWalls(
        g: THREE.Group,
        w: number,
        d: number,
        h: number,
        floorColor = '#dfd7c5',
        wallColor = '#e3dac7',
        doorW = 1.45,
        isDoubleDoor = false,
        options?: { skipSideWindows?: boolean; hasCanopy?: boolean },
      ) {
        const hasCanopy = options?.hasCanopy ?? true;
        const skipSideWindows = options?.skipSideWindows ?? false;

        // Stepped stone foundation plinth skirt + interior floor slab
        addBox(g, w + 0.18, 0.14, d + 0.18, '#8d8578', 0, 0, 0, true, 0.68);
        addBox(g, w, 0.14, d, floorColor, 0, 0.01, 0, false, 0.52);

        const wt = 0.18;
        const dadoH = 0.54;
        const upperH = Math.max(0.8, h - dadoH);
        const dadoCol = '#a68b72';
        const trimCol = '#3b6452';
        const pilasterCol = '#faf6ee';
        const corniceCol = '#f3ede0';

        // Two-tone stacked walls (warm sandstone dado lower + clean ivory upper + emerald trim band)
        // Back wall
        addBox(g, w, dadoH, wt, dadoCol, 0, 0.14, -d / 2 + wt / 2, true, 0.62);
        addBox(g, w, upperH, wt, wallColor, 0, 0.14 + dadoH, -d / 2 + wt / 2, true, 0.48);
        addBox(g, w + 0.04, 0.08, 0.06, trimCol, 0, 0.14 + dadoH - 0.04, -d / 2 - 0.015, false, 0.45);
        addBox(g, w + 0.12, 0.1, wt + 0.08, corniceCol, 0, 0.14 + h - 0.1, -d / 2 + wt / 2, false, 0.48);

        // Left & Right walls
        addBox(g, wt, dadoH, d, dadoCol, -w / 2 + wt / 2, 0.14, 0, true, 0.62);
        addBox(g, wt, upperH, d, wallColor, -w / 2 + wt / 2, 0.14 + dadoH, 0, true, 0.48);
        addBox(g, 0.06, 0.08, d + 0.04, trimCol, -w / 2 - 0.015, 0.14 + dadoH - 0.04, 0, false, 0.45);
        addBox(g, wt + 0.08, 0.1, d + 0.12, corniceCol, -w / 2 + wt / 2, 0.14 + h - 0.1, 0, false, 0.48);

        addBox(g, wt, dadoH, d, dadoCol, w / 2 - wt / 2, 0.14, 0, true, 0.62);
        addBox(g, wt, upperH, d, wallColor, w / 2 - wt / 2, 0.14 + dadoH, 0, true, 0.48);
        addBox(g, 0.06, 0.08, d + 0.04, trimCol, w / 2 + 0.015, 0.14 + dadoH - 0.04, 0, false, 0.45);
        addBox(g, wt + 0.08, 0.1, d + 0.12, corniceCol, w / 2 - wt / 2, 0.14 + h - 0.1, 0, false, 0.48);

        // Front wall split around real doorway + header beam above door
        const sideW = Math.max(0.5, (w - doorW) / 2);
        const frontZ = d / 2 - wt / 2;
        for (const sx of [-w / 2 + sideW / 2, w / 2 - sideW / 2]) {
          addBox(g, sideW, dadoH, wt, dadoCol, sx, 0.14, frontZ, true, 0.62);
          addBox(g, sideW, upperH, wt, wallColor, sx, 0.14 + dadoH, frontZ, true, 0.48);
          addBox(g, sideW + 0.02, 0.08, 0.06, trimCol, sx, 0.14 + dadoH - 0.04, frontZ + wt / 2 + 0.015, false, 0.45);
        }
        addBox(g, w + 0.12, 0.1, wt + 0.08, corniceCol, 0, 0.14 + h - 0.1, frontZ, false, 0.48);

        // Architectural Corner Pilasters + mid-wall pilasters on wider back facades
        for (const [cx, cz] of [
          [-w / 2 + 0.12, -d / 2 + 0.12],
          [w / 2 - 0.12, -d / 2 + 0.12],
          [-w / 2 + 0.12, d / 2 - 0.12],
          [w / 2 - 0.12, d / 2 - 0.12],
        ]) {
          addBox(g, 0.25, h + 0.02, 0.25, pilasterCol, cx, 0.14, cz, false, 0.46);
        }
        if (w >= 6.4) {
          addBox(g, 0.22, h, 0.22, pilasterCol, 0, 0.14, -d / 2 + 0.1, false, 0.46);
        }

        // Front entrance columns flanking doorway + welcoming porch step
        for (const side of [-1, 1]) {
          addBox(g, 0.18, h - 0.02, 0.26, pilasterCol, side * (doorW / 2 + 0.12), 0.14, frontZ + 0.04, false, 0.46);
        }
        addBox(g, doorW + 0.88, 0.12, 0.46, '#cfc5b2', 0, 0.01, d / 2 + 0.22, true, 0.58);

        const doorH = Math.min(1.92, h - 0.28);
        const headerH = Math.max(0.22, h - doorH);
        addBox(g, doorW, headerH, wt, wallColor, 0, 0.14 + doorH, frontZ, true, 0.48);
        addBox(g, doorW + 0.28, 0.09, 0.28, trimCol, 0, 0.14 + doorH - 0.02, frontZ + 0.05, false, 0.45);

        if (hasCanopy) {
          const canopyY = 0.14 + doorH + 0.03;
          const canopy = addBox(
            g,
            doorW + 0.72,
            0.09,
            0.56,
            '#d9cbb2',
            0,
            canopyY,
            d / 2 + 0.24,
            true,
            0.46,
          );
          canopy.rotation.x = 0.09;
          addBox(
            g,
            doorW + 0.76,
            0.045,
            0.1,
            trimCol,
            0,
            canopyY + 0.03,
            d / 2 + 0.49,
            false,
            0.44,
          );
          for (const bx of [-(doorW / 2 + 0.22), doorW / 2 + 0.22]) {
            addBox(g, 0.08, 0.18, 0.36, trimCol, bx, canopyY - 0.15, d / 2 + 0.14, false, 0.45);
          }
        }

        // Actual LEGO Door assembly
        addSchoolDoor(g, doorW, doorH, frontZ, isDoubleDoor);

        // Framed multi-pane front windows
        if (sideW >= 0.9) {
          const winW = Math.min(1.38, Math.max(0.54, sideW * 0.56));
          for (const wx of [-w / 2 + sideW / 2, w / 2 - sideW / 2]) {
            buildFramedWindow(g, winW, 0.78, wt, wx, 1.38, frontZ, 'z');
          }
        }

        // Framed multi-pane side windows so buildings look detailed from all orbit angles
        if (!skipSideWindows && d >= 4.0) {
          const sideOffsets = d >= 5.6 ? [-d * 0.22, d * 0.22] : [0];
          const sideWinW = d >= 5.6 ? Math.min(1.22, d * 0.22) : Math.min(1.35, d * 0.34);
          for (const wz of sideOffsets) {
            buildFramedWindow(g, sideWinW, 0.78, wt, -w / 2 + wt / 2, 1.38, wz, 'x');
            buildFramedWindow(g, sideWinW, 0.78, wt, w / 2 - wt / 2, 1.38, wz, 'x');
          }
        }

        // LEGO wall top studs (left & right rim)
        const studCount = Math.max(3, Math.floor(d / 0.85));
        addLegoStudLine(
          g,
          studCount,
          -w / 2 + wt / 2,
          0,
          0.14 + h,
          -d / 2 + 0.4,
          (d - 0.8) / Math.max(1, studCount - 1),
          wallColor,
        );
        addLegoStudLine(
          g,
          studCount,
          w / 2 - wt / 2,
          0,
          0.14 + h,
          -d / 2 + 0.4,
          (d - 0.8) / Math.max(1, studCount - 1),
          wallColor,
        );
      }

      function buildLegoBicycle(parent: THREE.Group, x: number, z: number, colorHex: string) {
        const bg = new THREE.Group();
        bg.position.set(x, 0.12, z);
        // Wheels
        for (const wz of [-0.42, 0.42]) {
          const wheel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12),
            getMat('#1f2228', 0.6),
          );
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(0, 0.24, wz);
          wheel.castShadow = true;
          bg.add(wheel);
          const hub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10),
            getMat('#cbd5e1', 0.35, 0.6),
          );
          hub.rotation.z = Math.PI / 2;
          hub.position.set(0, 0.24, wz);
          bg.add(hub);
        }
        // Frame + seat + handlebars
        addBox(bg, 0.08, 0.1, 0.72, colorHex, 0, 0.34, 0, true, 0.38);
        addBox(bg, 0.08, 0.42, 0.08, colorHex, 0, 0.28, -0.22, false, 0.38);
        addBox(bg, 0.22, 0.07, 0.16, '#1f2228', 0, 0.68, -0.22, false); // seat
        addBox(bg, 0.08, 0.46, 0.08, '#cbd5e1', 0, 0.28, 0.36, false, 0.35);
        addBox(bg, 0.46, 0.06, 0.06, '#1f2228', 0, 0.72, 0.36, false); // handlebar
        parent.add(bg);
      }

      function buildTreeProp(g: THREE.Group, scale = 1) {
        const t = new THREE.Group();
        t.scale.setScalar(scale);
        addBox(t, 0.4, 1.45, 0.4, '#6e4a31', 0, 0, 0, true, 0.55);
        addBox(t, 1.65, 1.1, 1.65, '#3e8038', 0, 1.35, 0, true, 0.45);
        addBox(t, 1.25, 0.85, 1.25, '#519646', 0.14, 2.2, -0.12, true, 0.45);
        addBox(t, 0.85, 0.62, 0.85, '#66ad58', -0.16, 2.75, 0.12, true, 0.45);
        // LEGO studs on tree crown
        addLegoStudLine(t, 2, -0.34, 0.36, 3.37, -0.02, 0.24, '#66ad58');
        g.add(t);
      }

      const campusRoot = new THREE.Group();
      const actorsRoot = new THREE.Group();
      const sportsBallsRoot = new THREE.Group();
      scene.add(campusRoot, actorsRoot, sportsBallsRoot);

      const selectionBoxMat = new THREE.LineBasicMaterial({
        color: 0xe8634a,
        linewidth: 2,
      });
      const selectionHighlight = new THREE.Group();
      selectionHighlight.visible = false;
      const selPad = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          color: 0xe8634a,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        }),
      );
      selPad.rotation.x = -Math.PI / 2;
      selPad.position.y = 0.05;
      const selOutline = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.18, 1)),
        selectionBoxMat,
      );
      selOutline.position.y = 0.1;
      selectionHighlight.add(selPad, selOutline);
      scene.add(selectionHighlight);

      const campusGroupMap = new Map<string, THREE.Group>();
      const buildingColliders: BuildingCollider[] = [];
      const teacherClickables: THREE.Object3D[] = [];
      const monitorClickables: THREE.Object3D[] = [];
      const dragTargets: THREE.Object3D[] = [];
      const monitors: MonitorRuntime[] = [];
      let teacherRuntimes: TeacherRuntime[] = [];
      let studentRuntimes: StudentRuntime[] = [];
      let fishRuntimes: FishRuntime[] = [];
      const flagPivots: THREE.Group[] = [];
      const fountainAnims: Array<{
        jets: THREE.Mesh[];
        ripples: THREE.Mesh[];
        drops: Array<{ mesh: THREE.Mesh; angle: number; phase: number; radius: number; speed: number }>;
        baseY: number;
      }> = [];
      const culvertAnims: Array<{
        strips: Array<{ mesh: THREE.Mesh; laneOffset: number; speed: number; phase: number }>;
        halfSpan: number;
      }> = [];
      const waterGlowMats: THREE.MeshStandardMaterial[] = [];
      const decorTempMats: THREE.Material[] = [];
      const decorTempGeos: THREE.BufferGeometry[] = [];

      const soccerBalls: { mesh: THREE.Mesh; fieldId: string; phase: number }[] = [];
      const basketBalls: { mesh: THREE.Mesh; courtId: string; phase: number }[] = [];
      const volleyBalls: { mesh: THREE.Mesh; courtId: string; phase: number }[] = [];

      let taskBoardCanvas: HTMLCanvasElement | null = null;
      let taskBoardCtx: CanvasRenderingContext2D | null = null;
      let taskBoardTex: THREE.CanvasTexture | null = null;
      let lastTaskBoardSig = '';

      const gateSigns: {
        canvas: HTMLCanvasElement;
        ctx: CanvasRenderingContext2D;
        tex: THREE.CanvasTexture;
        draw: (
          name: string,
          dinasUrl?: string,
          sekolahUrl?: string,
          tutWuriUrl?: string,
        ) => void;
      }[] = [];
      const signLogoCache = new Map<string, HTMLImageElement>();
      const loadingLogoUrls = new Set<string>();

      function drawDinasFallbackEmblem(
        ctx: CanvasRenderingContext2D,
        cx: number,
        cy: number,
        r: number,
      ) {
        ctx.save();
        // Shield silhouette
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.62, cy - r * 0.56);
        ctx.lineTo(cx + r * 0.62, cy - r * 0.56);
        ctx.lineTo(cx + r * 0.62, cy + r * 0.08);
        ctx.quadraticCurveTo(cx + r * 0.52, cy + r * 0.56, cx, cy + r * 0.74);
        ctx.quadraticCurveTo(cx - r * 0.52, cy + r * 0.56, cx - r * 0.62, cy + r * 0.08);
        ctx.closePath();
        ctx.fillStyle = '#1f6f43';
        ctx.fill();
        ctx.lineWidth = Math.max(3, r * 0.06);
        ctx.strokeStyle = '#e5b842';
        ctx.stroke();

        // Inner blue sky & monument motif
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.04, r * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = '#e6f3fa';
        ctx.fill();

        // Golden star
        ctx.fillStyle = '#f2b824';
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.28, r * 0.1, 0, Math.PI * 2);
        ctx.fill();

        // Stylized obelisk / monument
        ctx.fillStyle = '#245b86';
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 0.18);
        ctx.lineTo(cx + r * 0.12, cy + r * 0.24);
        ctx.lineTo(cx - r * 0.12, cy + r * 0.24);
        ctx.closePath();
        ctx.fill();

        // Gold laurel / ribbon arc at bottom
        ctx.fillStyle = '#f2b824';
        ctx.fillRect(cx - r * 0.42, cy + r * 0.3, r * 0.84, r * 0.14);
        ctx.fillStyle = '#1f3b2c';
        ctx.font = `700 ${Math.round(r * 0.2)}px Archivo, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('DINAS', cx, cy + r * 0.37);
        ctx.restore();
      }

      function drawSekolahFallbackEmblem(
        ctx: CanvasRenderingContext2D,
        cx: number,
        cy: number,
        r: number,
      ) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = '#1d75b8';
        ctx.fill();
        ctx.lineWidth = Math.max(3, r * 0.06);
        ctx.strokeStyle = '#e5b842';
        ctx.stroke();

        // Open book
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(cx, cy + r * 0.08);
        ctx.quadraticCurveTo(cx - r * 0.25, cy + r * 0.02, cx - r * 0.42, cy + r * 0.14);
        ctx.lineTo(cx - r * 0.42, cy + r * 0.42);
        ctx.quadraticCurveTo(cx - r * 0.22, cy + r * 0.32, cx, cy + r * 0.38);
        ctx.quadraticCurveTo(cx + r * 0.22, cy + r * 0.32, cx + r * 0.42, cy + r * 0.42);
        ctx.lineTo(cx + r * 0.42, cy + r * 0.14);
        ctx.quadraticCurveTo(cx + r * 0.25, cy + r * 0.02, cx, cy + r * 0.08);
        ctx.closePath();
        ctx.fill();

        // Torch / flame
        ctx.fillStyle = '#f5b924';
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 0.48);
        ctx.quadraticCurveTo(cx + r * 0.18, cy - r * 0.22, cx + r * 0.09, cy + r * 0.04);
        ctx.lineTo(cx - r * 0.09, cy + r * 0.04);
        ctx.quadraticCurveTo(cx - r * 0.18, cy - r * 0.22, cx, cy - r * 0.48);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(r * 0.19)}px Archivo, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SEKOLAH', cx, cy - r * 0.56);
        ctx.restore();
      }

      function drawTutWuriEmblem(
        ctx: CanvasRenderingContext2D,
        cx: number,
        cy: number,
        r: number,
      ) {
        ctx.save();
        // Bright sky-blue circular medallion
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#1ca0e8';
        ctx.fill();
        ctx.lineWidth = Math.max(4, r * 0.045);
        ctx.strokeStyle = '#17314a';
        ctx.stroke();

        // Inner thin ring
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.91, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(2, r * 0.015);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.stroke();

        // Curved "TUT WURI HANDAYANI" arc text at top
        const arcText = 'TUT WURI HANDAYANI';
        const textR = r * 0.72;
        ctx.fillStyle = '#10273d';
        ctx.font = `800 ${Math.round(r * 0.155)}px Archivo, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const totalSpan = Math.PI * 0.88;
        for (let i = 0; i < arcText.length; i++) {
          const angle = -Math.PI / 2 - totalSpan / 2 + (totalSpan * (i + 0.5)) / arcText.length;
          ctx.save();
          ctx.translate(cx + Math.cos(angle) * textR, cy + Math.sin(angle) * textR);
          ctx.rotate(angle + Math.PI / 2);
          ctx.fillText(arcText[i], 0, 0);
          ctx.restore();
        }

        // Stylized symmetrical white wings
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(cx, cy + r * 0.08);
          ctx.scale(side, 1);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#17314a';
          ctx.lineWidth = Math.max(2, r * 0.02);
          ctx.beginPath();
          ctx.moveTo(r * 0.08, r * 0.24);
          ctx.quadraticCurveTo(r * 0.44, r * 0.28, r * 0.64, -r * 0.08);
          ctx.quadraticCurveTo(r * 0.48, -r * 0.14, r * 0.36, -r * 0.02);
          ctx.quadraticCurveTo(r * 0.46, -r * 0.26, r * 0.26, -r * 0.36);
          ctx.quadraticCurveTo(r * 0.16, -r * 0.12, r * 0.08, r * 0.06);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Open white book at bottom center
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#17314a';
        ctx.lineWidth = Math.max(2, r * 0.02);
        ctx.beginPath();
        ctx.moveTo(cx, cy + r * 0.28);
        ctx.quadraticCurveTo(cx - r * 0.24, cy + r * 0.2, cx - r * 0.44, cy + r * 0.32);
        ctx.lineTo(cx - r * 0.44, cy + r * 0.54);
        ctx.quadraticCurveTo(cx - r * 0.22, cy + r * 0.44, cx, cy + r * 0.52);
        ctx.quadraticCurveTo(cx + r * 0.22, cy + r * 0.44, cx + r * 0.44, cy + r * 0.54);
        ctx.lineTo(cx + r * 0.44, cy + r * 0.32);
        ctx.quadraticCurveTo(cx + r * 0.24, cy + r * 0.2, cx, cy + r * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Central golden flame / torch
        ctx.fillStyle = '#f5a614';
        ctx.strokeStyle = '#17314a';
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 0.42);
        ctx.quadraticCurveTo(cx + r * 0.2, cy - r * 0.06, cx + r * 0.1, cy + r * 0.22);
        ctx.lineTo(cx - r * 0.1, cy + r * 0.22);
        ctx.quadraticCurveTo(cx - r * 0.2, cy - r * 0.06, cx, cy - r * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff3a6';
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 0.24);
        ctx.quadraticCurveTo(cx + r * 0.08, cy, cx, cy + r * 0.16);
        ctx.quadraticCurveTo(cx - r * 0.08, cy, cx, cy - r * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      function drawTutWuriCrownCanvas(ctx: CanvasRenderingContext2D, tutWuriUrl?: string) {
        ctx.clearRect(0, 0, 512, 512);
        if (tutWuriUrl) {
          const cached = signLogoCache.get(tutWuriUrl);
          if (cached && cached.complete && cached.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(256, 256, 240, 0, Math.PI * 2);
            ctx.fillStyle = '#fffdf8';
            ctx.fill();
            ctx.lineWidth = 10;
            ctx.strokeStyle = '#17314a';
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(256, 256, 232, 0, Math.PI * 2);
            ctx.clip();
            const avail = 442;
            const aspect = cached.naturalWidth / Math.max(1, cached.naturalHeight);
            const drawW = aspect >= 1 ? avail : avail * aspect;
            const drawH = aspect >= 1 ? avail / aspect : avail;
            ctx.drawImage(cached, 256 - drawW / 2, 256 - drawH / 2, drawW, drawH);
            ctx.restore();
            return;
          }
          if (!loadingLogoUrls.has(tutWuriUrl)) {
            loadingLogoUrls.add(tutWuriUrl);
            const img = new Image();
            if (/^https?:\/\//i.test(tutWuriUrl)) {
              img.crossOrigin = 'anonymous';
            }
            const finalize = () => {
              loadingLogoUrls.delete(tutWuriUrl);
              if (img.naturalWidth > 0) {
                signLogoCache.set(tutWuriUrl, img);
                updateSchoolSign(
                  propsRef.current.schoolName,
                  propsRef.current.logoDinasUrl,
                  propsRef.current.logoSekolahUrl,
                  propsRef.current.logoTutWuriUrl,
                );
              }
            };
            img.onload = finalize;
            img.onerror = () => {
              loadingLogoUrls.delete(tutWuriUrl);
            };
            img.src = tutWuriUrl;
            if (img.complete && img.naturalWidth > 0) {
              finalize();
              return;
            }
          }
        }
        drawTutWuriEmblem(ctx, 256, 256, 240);
      }

      function drawUploadedOrFallbackLogo(
        ctx: CanvasRenderingContext2D,
        url: string | undefined,
        cx: number,
        cy: number,
        radius: number,
        fallbackKind: 'dinas' | 'sekolah',
      ) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#fffdf8';
        ctx.fill();
        ctx.lineWidth = Math.max(4, radius * 0.055);
        ctx.strokeStyle = '#cfa349';
        ctx.stroke();

        if (url) {
          const cached = signLogoCache.get(url);
          if (cached && cached.complete && cached.naturalWidth > 0) {
            ctx.beginPath();
            ctx.arc(cx, cy, radius - 5, 0, Math.PI * 2);
            ctx.clip();
            const avail = (radius - 9) * 2;
            const aspect = cached.naturalWidth / Math.max(1, cached.naturalHeight);
            const drawW = aspect >= 1 ? avail : avail * aspect;
            const drawH = aspect >= 1 ? avail / aspect : avail;
            ctx.drawImage(cached, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
            ctx.restore();
            return;
          }
          if (!loadingLogoUrls.has(url)) {
            loadingLogoUrls.add(url);
            const img = new Image();
            if (/^https?:\/\//i.test(url)) {
              img.crossOrigin = 'anonymous';
            }
            const finalize = () => {
              loadingLogoUrls.delete(url);
              if (img.naturalWidth > 0) {
                signLogoCache.set(url, img);
                updateSchoolSign(
                  propsRef.current.schoolName,
                  propsRef.current.logoDinasUrl,
                  propsRef.current.logoSekolahUrl,
                  propsRef.current.logoTutWuriUrl,
                );
              }
            };
            img.onload = finalize;
            img.onerror = () => {
              loadingLogoUrls.delete(url);
            };
            img.src = url;
            if (img.complete && img.naturalWidth > 0) {
              finalize();
              return;
            }
          }
        }

        if (fallbackKind === 'dinas') {
          drawDinasFallbackEmblem(ctx, cx, cy, radius * 0.88);
        } else {
          drawSekolahFallbackEmblem(ctx, cx, cy, radius * 0.88);
        }
        ctx.restore();
      }

      function drawGateHeaderCanvas(ctx: CanvasRenderingContext2D, name: string) {
        const W = 1024;
        const H = 224;
        ctx.fillStyle = '#4c2621';
        ctx.fillRect(0, 0, W, H);

        // Cream & gold outer ornamental border
        ctx.strokeStyle = '#dfd1b6';
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, W - 20, H - 20);
        ctx.strokeStyle = '#c89b3c';
        ctx.lineWidth = 3;
        ctx.strokeRect(22, 22, W - 44, H - 44);

        // Cream stone corner scroll accents (left & right)
        ctx.fillStyle = '#dfd1b6';
        for (const sx of [38, W - 98]) {
          ctx.fillRect(sx, 36, 60, H - 72);
          ctx.fillStyle = '#9c8b70';
          ctx.fillRect(sx + 10, 48, 40, H - 96);
          ctx.fillStyle = '#dfd1b6';
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Line 1: SELAMAT DATANG DI
        ctx.fillStyle = 'rgba(20, 8, 6, 0.55)';
        ctx.font = '700 32px Archivo, sans-serif';
        ctx.fillText('SELAMAT DATANG DI', W / 2 + 2, 68);
        ctx.fillStyle = '#f6ebd4';
        ctx.fillText('SELAMAT DATANG DI', W / 2, 66);

        // Line 2: School Name in bold gold
        const displayName = (name || 'SD NEGERI NUSANTARA 01').toUpperCase().slice(0, 38);
        let fontSize = 68;
        ctx.font = `800 ${fontSize}px Archivo, sans-serif`;
        while (fontSize > 30 && ctx.measureText(displayName).width > 740) {
          fontSize -= 2;
          ctx.font = `800 ${fontSize}px Archivo, sans-serif`;
        }
        ctx.fillStyle = 'rgba(18, 8, 5, 0.72)';
        ctx.fillText(displayName, W / 2 + 3, 149);
        ctx.fillStyle = '#f0bf4d';
        ctx.fillText(displayName, W / 2, 146);
      }

      function drawGatePillarPlaque(
        ctx: CanvasRenderingContext2D,
        side: 'left' | 'right',
        schoolName: string,
        dinasUrl?: string,
        sekolahUrl?: string,
      ) {
        const W = 512;
        const H = 768;
        ctx.fillStyle = '#f4ecdc';
        ctx.fillRect(0, 0, W, H);

        // Carved stone inner border
        ctx.strokeStyle = '#c8b89b';
        ctx.lineWidth = 14;
        ctx.strokeRect(18, 18, W - 36, H - 36);
        ctx.strokeStyle = '#dfd2bc';
        ctx.lineWidth = 4;
        ctx.strokeRect(36, 36, W - 72, H - 72);

        const effUrl = side === 'left' ? dinasUrl : sekolahUrl;
        drawUploadedOrFallbackLogo(ctx, effUrl, W / 2, 286, 152, side === 'left' ? 'dinas' : 'sekolah');

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#4a3d2f';
        if (side === 'left') {
          ctx.font = '800 50px Archivo, sans-serif';
          ctx.fillText('DINAS', W / 2, 542);
          ctx.font = '700 44px Archivo, sans-serif';
          ctx.fillText('PENDIDIKAN', W / 2, 608);
        } else {
          ctx.font = '800 50px Archivo, sans-serif';
          ctx.fillText('LOGO', W / 2, 542);
          const clean = (schoolName || 'SEKOLAH').toUpperCase().trim();
          const words = clean.split(/\s+/);
          const shortLabel =
            words.length >= 2 ? words.slice(-2).join(' ').slice(0, 14) : clean.slice(0, 14);
          let sz = 44;
          ctx.font = `700 ${sz}px Archivo, sans-serif`;
          while (sz > 26 && ctx.measureText(shortLabel).width > 400) {
            sz -= 2;
            ctx.font = `700 ${sz}px Archivo, sans-serif`;
          }
          ctx.fillText(shortLabel || 'SEKOLAH', W / 2, 608);
        }
      }

      function drawPapanNamaCanvas(
        ctx: CanvasRenderingContext2D,
        name: string,
        dinasUrl?: string,
        sekolahUrl?: string,
      ) {
        const W = 1280;
        const H = 340;
        ctx.fillStyle = '#275438';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#efe7d4';
        ctx.lineWidth = 10;
        ctx.strokeRect(12, 12, W - 24, H - 24);
        ctx.strokeStyle = '#d4ab48';
        ctx.lineWidth = 3;
        ctx.strokeRect(24, 24, W - 48, H - 48);

        // Left: Dinas logo, Right: Sekolah logo — safely inset away from pillars
        drawUploadedOrFallbackLogo(ctx, dinasUrl, 154, H / 2, 90, 'dinas');
        drawUploadedOrFallbackLogo(ctx, sekolahUrl, W - 154, H / 2, 90, 'sekolah');

        const displayName = (name || 'SD NEGERI NUSANTARA 01').toUpperCase().slice(0, 38);
        let fontSize = 58;
        ctx.font = `800 ${fontSize}px Archivo, sans-serif`;
        while (fontSize > 28 && ctx.measureText(displayName).width > 710) {
          fontSize -= 2;
          ctx.font = `800 ${fontSize}px Archivo, sans-serif`;
        }
        ctx.fillStyle = '#fffcf5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(displayName, W / 2, 132);

        ctx.fillStyle = '#d4ab48';
        ctx.fillRect(W / 2 - 220, 186, 440, 4);

        ctx.fillStyle = '#e2eedf';
        ctx.font = '600 28px "IBM Plex Mono", monospace';
        ctx.fillText('CERDAS · BERKARAKTER · MANDIRI', W / 2, 236);
      }

      function updateSchoolSign(
        name: string,
        dinasUrl?: string,
        sekolahUrl?: string,
        tutWuriUrl?: string,
      ) {
        for (const gs of gateSigns) {
          gs.draw(name, dinasUrl, sekolahUrl, tutWuriUrl);
          gs.tex.needsUpdate = true;
        }
      }

      function buildCampusItemMesh(item: CampusItem): THREE.Group {
        const g = new THREE.Group();
        g.position.set(item.x, 0, item.z);
        g.rotation.y = ((item.rotation || 0) * Math.PI) / 180;
        g.userData.campusItemId = item.id;

        const w = item.width;
        const d = item.depth;

        if (item.kind === 'kelas') {
          const wallH = 2.35;
          buildCutawayWalls(g, w, d, wallH);
          addBox(g, w * 0.56, 1.0, 0.08, '#2d573d', -0.2, 0.92, -d / 2 + 0.22, true, 0.5);
          addBox(g, w * 0.58, 0.07, 0.12, '#8b6343', -0.2, 0.86, -d / 2 + 0.23, false);
          for (const sx of [-1.25, 0.35]) {
            for (const sz of [0.15, 1.25]) {
              addBox(g, 0.92, 0.06, 0.52, '#c89b6a', sx, 0.58, sz, true, 0.48);
              addBox(g, 0.05, 0.58, 0.05, '#4c463e', sx - 0.38, 0, sz - 0.2, false);
              addBox(g, 0.05, 0.58, 0.05, '#4c463e', sx + 0.38, 0, sz - 0.2, false);
              addBox(g, 0.05, 0.58, 0.05, '#4c463e', sx - 0.38, 0, sz + 0.2, false);
              addBox(g, 0.05, 0.58, 0.05, '#4c463e', sx + 0.38, 0, sz + 0.2, false);
              addBox(g, 0.42, 0.38, 0.38, '#a67b50', sx, 0.14, sz + 0.44, true, 0.5);
            }
          }
          addPitchedRoof(g, w, d, wallH + 0.14, '#c75232', '#94351c', 1.15);
        } else if (item.kind === 'ruang_guru') {
          const wallH = 2.45;
          buildCutawayWalls(g, w, d, wallH, '#e7dfd0', '#e3dac7', 1.65);
          buildFramedWindow(g, 1.28, 0.88, 0.18, -w / 2 + 1.2, 1.54, -d / 2 + 0.09, 'z');
          buildFramedWindow(g, 1.28, 0.88, 0.18, w / 2 - 1.2, 1.54, -d / 2 + 0.09, 'z');

          const guruCeilingBulb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.24), lampBulbMat);
          guruCeilingBulb.position.set(0, wallH - 0.12, 0);
          g.add(guruCeilingBulb);

          addBox(g, 2.6, 1.18, 0.09, '#232836', 0, 1.0, -d / 2 + 0.22, true, 0.5);
          taskBoardCanvas = document.createElement('canvas');
          taskBoardCanvas.width = 768;
          taskBoardCanvas.height = 384;
          taskBoardCtx = taskBoardCanvas.getContext('2d');
          taskBoardTex = configureCanvasTex(new THREE.CanvasTexture(taskBoardCanvas));
          lastTaskBoardSig = '';
          const boardFace = new THREE.Mesh(
            new THREE.PlaneGeometry(2.42, 1.04),
            new THREE.MeshStandardMaterial({ map: taskBoardTex, roughness: 0.52 }),
          );
          boardFace.position.set(0, 1.59, -d / 2 + 0.28);
          g.add(boardFace);
          addPitchedRoof(g, w, d, wallH + 0.14, '#b8492e', '#822e19', 1.3);
        } else if (item.kind === 'ruang_kepsek') {
          const wallH = 2.45;
          buildCutawayWalls(g, w, d, wallH, '#ede3d1', '#e3dac7');
          const kepsekCeilingBulb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.22), lampBulbMat);
          kepsekCeilingBulb.position.set(0, wallH - 0.12, 0);
          g.add(kepsekCeilingBulb);
          addBox(g, w * 0.72, 0.03, d * 0.65, '#9e382e', 0, 0.14, 0, false, 0.6);
          addBox(g, 1.5, 1.6, 0.42, '#7c5130', -1.5, 0.14, -d / 2 + 0.48, true, 0.48);
          addBox(g, 1.45, 0.42, 0.62, '#3d5875', 1.35, 0.14, 1.25, true, 0.5);
          addBox(g, 0.9, 0.34, 0.52, '#a67b50', 1.35, 0.14, 0.45, true, 0.5);
          addBox(g, 0.1, 1.9, 0.1, '#d8c18a', w / 2 - 0.55, 0.14, -d / 2 + 0.55, false);
          addBox(g, 0.55, 0.22, 0.04, '#d93829', w / 2 - 0.8, 1.78, -d / 2 + 0.55, false);
          addBox(g, 0.55, 0.22, 0.04, '#ffffff', w / 2 - 0.8, 1.56, -d / 2 + 0.55, false);
          addPitchedRoof(g, w, d, wallH + 0.14, '#9c3e26', '#6e2514', 1.32);
        } else if (item.kind === 'ruang_tu') {
          const wallH = 2.4;
          buildCutawayWalls(g, w, d, wallH, '#e5e0d4', '#ece5d6', 1.5);
          const tuBulb = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.22), lampBulbMat);
          tuBulb.position.set(0, wallH - 0.12, 0);
          g.add(tuBulb);
          // Filing cabinets along back wall
          for (const fx of [-1.85, -0.75, 0.75, 1.85]) {
            addBox(g, 0.9, 1.72, 0.45, '#597082', fx, 0.14, -d / 2 + 0.46, true, 0.45);
            addBox(g, 0.72, 0.04, 0.04, '#cbd5e1', fx, 1.15, -d / 2 + 0.7, false);
            addBox(g, 0.72, 0.04, 0.04, '#cbd5e1', fx, 0.75, -d / 2 + 0.7, false);
          }
          // Administrative service counter + computer monitor
          addBox(g, 2.4, 0.82, 0.65, '#8c5d38', 0, 0.14, 0.45, true, 0.48);
          addBox(g, 2.48, 0.08, 0.72, '#d6b489', 0, 0.96, 0.45, true, 0.42);
          addBox(g, 0.55, 0.38, 0.06, '#1f2937', -0.55, 1.08, 0.42, false);
          addBox(g, 0.48, 0.26, 0.36, '#cbd5e1', 0.65, 1.0, 0.45, false); // printer
          addPitchedRoof(g, w, d, wallH + 0.14, '#2e6f65', '#1d4c45', 1.22);
        } else if (item.kind === 'lab') {
          const wallH = 2.45;
          buildCutawayWalls(g, w, d, wallH, '#dde5ec', '#e5ecf2', 1.6);
          const labBulb = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.24), lampBulbMat);
          labBulb.position.set(0, wallH - 0.12, 0);
          g.add(labBulb);
          // Interactive smartboard / projector screen on back wall
          addBox(g, 2.7, 1.15, 0.08, '#1e293b', 0, 1.0, -d / 2 + 0.22, true, 0.45);
          addBox(g, 2.5, 0.96, 0.04, '#38bdf8', 0, 1.1, -d / 2 + 0.27, false, 0.25);
          // 2 rows of computer workstations + science table
          for (const rz of [-0.65, 0.65]) {
            addBox(g, w * 0.72, 0.08, 0.62, '#c8d2dc', 0, 0.72, rz, true, 0.42);
            for (const mx of [-1.6, -0.55, 0.55, 1.6]) {
              addBox(g, 0.08, 0.58, 0.08, '#475569', mx, 0.14, rz, false);
              addBox(g, 0.44, 0.32, 0.05, '#0f172a', mx, 0.86, rz - 0.14, false);
              addBox(g, 0.38, 0.24, 0.02, '#60a5fa', mx, 0.9, rz - 0.11, false);
            }
          }
          // Science beaker accents on front-right demo bench
          addBox(g, 0.12, 0.24, 0.12, '#34d399', 1.9, 0.78, -0.65, false, 0.2);
          addBox(g, 0.12, 0.2, 0.12, '#f59e0b', 2.1, 0.78, -0.65, false, 0.2);
          addPitchedRoof(g, w, d, wallH + 0.14, '#2d598a', '#1b3a5e', 1.28);
        } else if (item.kind === 'pos_satpam') {
          const wallH = 2.15;
          buildCutawayWalls(g, w, d, wallH, '#dce2e8', '#e6ebf0', 1.05, false, { hasCanopy: false });
          // Guard desk + CCTV monitor
          addBox(g, 1.4, 0.72, 0.55, '#64748b', 0, 0.14, -d / 2 + 0.55, true, 0.45);
          addBox(g, 0.52, 0.34, 0.05, '#0f172a', 0, 0.92, -d / 2 + 0.48, false);
          // Guard post banner plaque
          addBox(g, 1.35, 0.32, 0.08, '#1e3a5f', 0, wallH - 0.04, d / 2 + 0.04, false);
          // Portal barrier post & striped boom arm on left side
          addBox(g, 0.24, 0.95, 0.24, '#f59e0b', -w / 2 - 0.35, 0, d / 2 - 0.2, true, 0.4);
          addBox(g, 1.9, 0.1, 0.08, '#dc2626', -w / 2 - 1.2, 0.85, d / 2 - 0.2, true, 0.35);
          addBox(g, 0.5, 0.11, 0.09, '#ffffff', -w / 2 - 0.85, 0.85, d / 2 - 0.2, false);
          addBox(g, 0.5, 0.11, 0.09, '#ffffff', -w / 2 - 1.65, 0.85, d / 2 - 0.2, false);
          addPitchedRoof(g, w, d, wallH + 0.14, '#2d6346', '#1c422e', 0.92);
        } else if (item.kind === 'perpustakaan') {
          const wallH = 2.4;
          buildCutawayWalls(g, w, d, wallH);
          for (let i = 0; i < 4; i++) {
            const bx = -w * 0.33 + i * (w * 0.22);
            addBox(g, 1.05, 1.75, 0.45, '#8c5d38', bx, 0.14, -d / 2 + 0.52, true, 0.5);
            addBox(g, 0.88, 0.26, 0.3, '#c85a48', bx, 1.35, -d / 2 + 0.56, false);
            addBox(g, 0.88, 0.26, 0.3, '#446d91', bx, 0.95, -d / 2 + 0.56, false);
            addBox(g, 0.88, 0.26, 0.3, '#4f8556', bx, 0.55, -d / 2 + 0.56, false);
          }
          addBox(g, 2.2, 0.07, 0.95, '#c89b6a', 0, 0.72, 0.8, true, 0.48);
          addBox(g, 0.12, 0.58, 0.12, '#5c4b3b', -0.85, 0.14, 0.8, false);
          addBox(g, 0.12, 0.58, 0.12, '#5c4b3b', 0.85, 0.14, 0.8, false);
          addPitchedRoof(g, w, d, wallH + 0.14, '#c75232', '#94351c', 1.2);
        } else if (item.kind === 'uks') {
          const wallH = 2.3;
          buildCutawayWalls(g, w, d, wallH, '#edeae2', '#f0ece3', 1.45, false, {
            skipSideWindows: true,
            hasCanopy: false,
          });
          addBox(g, 1.05, 0.46, 1.85, '#f8fafc', -1.0, 0.14, -0.5, true, 0.45);
          addBox(g, 0.98, 0.1, 0.5, '#d9483b', -1.0, 0.6, -1.1, false);
          addBox(g, 0.85, 1.5, 0.5, '#e8eef2', 1.25, 0.14, -1.2, true, 0.45);

          // Interior back wall plaque + red cross (visible during cutaway)
          addBox(g, 0.78, 0.78, 0.04, '#ffffff', 0, 1.18, -d / 2 + 0.2, false, 0.35);
          addBox(g, 0.56, 0.18, 0.05, '#dc2626', 0, 1.48, -d / 2 + 0.23, false, 0.35);
          addBox(g, 0.18, 0.56, 0.05, '#dc2626', 0, 1.29, -d / 2 + 0.23, false, 0.35);

          // Exterior left & right wall white plaques + bold red cross
          addBox(g, 0.06, 0.82, 0.82, '#ffffff', -w / 2 - 0.02, 1.02, 0, true, 0.35);
          addBox(g, 0.07, 0.18, 0.58, '#dc2626', -w / 2 - 0.04, 1.34, 0, false, 0.35);
          addBox(g, 0.07, 0.58, 0.18, '#dc2626', -w / 2 - 0.04, 1.14, 0, false, 0.35);

          addBox(g, 0.06, 0.82, 0.82, '#ffffff', w / 2 + 0.02, 1.02, 0, true, 0.35);
          addBox(g, 0.07, 0.18, 0.58, '#dc2626', w / 2 + 0.04, 1.34, 0, false, 0.35);
          addBox(g, 0.07, 0.58, 0.18, '#dc2626', w / 2 + 0.04, 1.14, 0, false, 0.35);

          // Front wall UKS badge directly above doorway (stays visible even when roof is cutaway)
          addBox(g, 0.62, 0.38, 0.06, '#ffffff', 0, 2.06, d / 2 + 0.03, false, 0.35);
          addBox(g, 0.28, 0.09, 0.07, '#dc2626', 0, 2.205, d / 2 + 0.05, false, 0.35);
          addBox(g, 0.09, 0.28, 0.07, '#dc2626', 0, 2.11, d / 2 + 0.05, false, 0.35);

          // Front gable UKS signboard positioned cleanly in front of roof overhang (d/2 + 0.22)
          addBox(g, 1.24, 0.76, 0.12, '#ffffff', 0, wallH + 0.22, d / 2 + 0.26, true, 0.35);
          addBox(g, 0.54, 0.17, 0.08, '#dc2626', 0, wallH + 0.515, d / 2 + 0.33, false, 0.35);
          addBox(g, 0.17, 0.54, 0.08, '#dc2626', 0, wallH + 0.33, d / 2 + 0.33, false, 0.35);

          addPitchedRoof(g, w, d, wallH + 0.14, '#c75a42', '#9e3e29', 1.05);
        } else if (item.kind === 'musholla') {
          const wallH = 2.35;
          buildCutawayWalls(g, w, d, wallH, '#e7e1d4', '#ece5d6');
          addBox(g, 1.35, 0.04, 2.6, '#2f7a44', -0.9, 0.15, 0.2, true, 0.6);
          addBox(g, 1.35, 0.04, 2.6, '#2f7a44', 0.9, 0.15, 0.2, true, 0.6);
          addBox(g, 1.6, 0.9, 0.55, '#8c5d38', 0, 0.14, -d / 2 + 0.55, true, 0.5);

          const kBaseMat = makeRoofMat('#f3efe5', 0.45);
          const kRoofRim = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.35, 0.24, d + 0.35),
            kBaseMat,
          );
          kRoofRim.position.set(0, wallH + 0.26, 0);
          kRoofRim.castShadow = true;
          g.add(kRoofRim);
          roofMeshes.push(kRoofRim);

          const drumMat = makeRoofMat('#e5decb', 0.45);
          const drum = new THREE.Mesh(
            new THREE.CylinderGeometry(1.45, 1.58, 0.48, 12),
            drumMat,
          );
          drum.position.set(0, wallH + 0.62, 0);
          drum.castShadow = true;
          g.add(drum);
          roofMeshes.push(drum);

          const domeMat = makeRoofMat('#2f7d4b', 0.38);
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(1.38, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
            domeMat,
          );
          dome.position.set(0, wallH + 0.78, 0);
          dome.castShadow = true;
          g.add(dome);
          roofMeshes.push(dome);

          const goldMat = makeRoofMat('#e3b242', 0.25);
          const spire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.04, 0.09, 0.65, 10),
            goldMat,
          );
          spire.position.set(0, wallH + 2.38, 0);
          const ornament = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), goldMat);
          ornament.position.set(0, wallH + 2.72, 0);
          g.add(spire, ornament);
          roofMeshes.push(spire, ornament);
        } else if (item.kind === 'toilet') {
          const wallH = 2.25;
          buildCutawayWalls(g, w, d, wallH, '#dce5ea', '#e3dac7', 1.25, false, { hasCanopy: false });
          addBox(g, 0.12, 1.85, 2.0, '#b9c4ca', 0, 0.14, -d / 2 + 1.15, true, 0.5);
          addBox(g, 0.55, 0.48, 0.6, '#ffffff', -1.0, 0.14, -d / 2 + 0.6, true, 0.35);
          addBox(g, 0.55, 0.48, 0.6, '#ffffff', 1.0, 0.14, -d / 2 + 0.6, true, 0.35);
          addPitchedRoof(g, w, d, wallH + 0.14, '#5e7688', '#3c4e5c', 0.95);
        } else if (item.kind === 'kantin') {
          addBox(g, w, 0.12, d, '#d8d0be', 0, 0, 0, true, 0.55);
          // Back counter & tiled rear wall shelf
          addBox(g, w * 0.86, 0.95, 1.35, '#7c4d2e', 0, 0.12, -1.1, true, 0.48);
          addBox(g, w * 0.88, 0.12, 1.48, '#a66b43', 0, 1.04, -1.1, true, 0.45);
          addBox(g, w * 0.84, 0.85, 0.14, '#f2ead8', 0, 1.12, -1.72, false, 0.55);
          // Colorful "KANTIN SEHAT · JAJANAN" signboard on top back rail
          const kantinSignCanvas = document.createElement('canvas');
          kantinSignCanvas.width = 512;
          kantinSignCanvas.height = 96;
          const ksCtx = kantinSignCanvas.getContext('2d')!;
          ksCtx.fillStyle = '#9f231f';
          ksCtx.fillRect(0, 0, 512, 96);
          ksCtx.strokeStyle = '#f5c451';
          ksCtx.lineWidth = 6;
          ksCtx.strokeRect(6, 6, 500, 84);
          ksCtx.fillStyle = '#fff8e1';
          ksCtx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
          ksCtx.textAlign = 'center';
          ksCtx.textBaseline = 'middle';
          ksCtx.fillText('KANTIN SEHAT · ANEKA JAJANAN', 256, 48);
          const kantinSignTex = configureCanvasTex(new THREE.CanvasTexture(kantinSignCanvas));
          const kantinSignMat = new THREE.MeshStandardMaterial({
            map: kantinSignTex,
            emissive: 0xffe4b5,
            emissiveMap: kantinSignTex,
            emissiveIntensity: 0,
            roughness: 0.45,
          });
          signMaterials.push(kantinSignMat);
          const kantinSignBoard = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.72, 0.52), kantinSignMat);
          kantinSignBoard.position.set(0, 2.7, -0.15);
          g.add(kantinSignBoard);

          // Support posts & awning
          addBox(g, 0.14, 1.35, 0.14, '#5a3b28', -w * 0.4, 1.0, -1.65, false);
          addBox(g, 0.14, 1.35, 0.14, '#5a3b28', w * 0.4, 1.0, -1.65, false);
          addBox(g, 0.14, 1.35, 0.14, '#5a3b28', -w * 0.4, 1.0, -0.5, false);
          addBox(g, 0.14, 1.35, 0.14, '#5a3b28', w * 0.4, 1.0, -0.5, false);
          const awning = addBox(g, w * 0.96, 0.18, 2.25, '#c93a2b', 0, 2.35, -0.95, true, 0.42);
          awning.rotation.x = 0.16;
          // Cream-and-red striped valance fringe
          const stripeCount = Math.max(6, Math.floor(w * 1.4));
          const stripeW = (w * 0.94) / stripeCount;
          for (let si = 0; si < stripeCount; si++) {
            addBox(
              g,
              stripeW - 0.02,
              0.2,
              0.08,
              si % 2 === 0 ? '#f8f1e2' : '#b82e24',
              -w * 0.47 + stripeW * (si + 0.5),
              2.06,
              0.12,
              false,
              0.5,
            );
          }

          // Warm under-awning kantin lamp strip that lights up at night
          const kantinBulb = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.1, 0.14), lampBulbMat);
          kantinBulb.position.set(0, 2.2, -0.65);
          g.add(kantinBulb);

          // Hanging colorful snack sachets ("rentengan jajanan") below awning edge
          const sachetCols = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#facc15'];
          for (let rx = 0; rx < 6; rx++) {
            const sx = -w * 0.34 + rx * (w * 0.135);
            for (let ry = 0; ry < 3; ry++) {
              addBox(
                g,
                0.18,
                0.19,
                0.05,
                sachetCols[(rx + ry) % sachetCols.length],
                sx,
                1.82 - ry * 0.21,
                -0.46,
                false,
                0.38,
              );
            }
          }

          // 1) Glass-front snack display case ("Etalase Gorengan & Kue Basah")
          const etaW = 1.65;
          const etaX = -w * 0.22;
          const etaZ = -0.88;
          addBox(g, etaW, 0.06, 0.68, '#d4d9df', etaX, 1.16, etaZ, false, 0.35);
          addBox(g, etaW, 0.05, 0.68, '#d4d9df', etaX, 1.66, etaZ, false, 0.35);
          const etalaseGlassMat = new THREE.MeshStandardMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.32,
            roughness: 0.08,
            metalness: 0.1,
          });
          const etalaseGlass = new THREE.Mesh(new THREE.BoxGeometry(etaW - 0.04, 0.46, 0.62), etalaseGlassMat);
          etalaseGlass.position.set(etaX, 1.41, etaZ);
          g.add(etalaseGlass);
          // Colorful trays of snacks inside etalase (gorengan, risoles, kue lapis, lemper, donat)
          const snackSpecs: Array<[number, number, string, 'box' | 'cyl']> = [
            [-0.5, 1.24, '#d98a36', 'box'], // gorengan / bakwan
            [-0.25, 1.24, '#c77c2e', 'box'], // risoles
            [0.0, 1.24, '#ec4899', 'box'], // kue lapis merah
            [0.25, 1.24, '#4ade80', 'box'], // kue lapis / klepon hijau
            [0.5, 1.24, '#f59e0b', 'cyl'], // pastel / donat kuning
            [-0.45, 1.46, '#f4efe2', 'cyl'], // lemper / lontong
            [-0.15, 1.46, '#7c4324', 'cyl'], // donat cokelat
            [0.18, 1.46, '#f97316', 'box'], // sosis / tahu isi
            [0.48, 1.46, '#eab308', 'cyl'], // bolu kukus
          ];
          for (const [ox, sy, col, shape] of snackSpecs) {
            // Silver tray base
            addBox(g, 0.24, 0.02, 0.44, '#e5e7eb', etaX + ox, sy - 0.015, etaZ, false, 0.35);
            if (shape === 'box') {
              for (const oz of [-0.12, 0.02, 0.14]) {
                addBox(g, 0.14, 0.075, 0.11, col, etaX + ox, sy, etaZ + oz, false, 0.55);
              }
            } else {
              for (const oz of [-0.12, 0.02, 0.14]) {
                const treat = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.065, 0.065, 0.065, 10),
                  getMat(col, 0.5),
                );
                treat.position.set(etaX + ox, sy + 0.03, etaZ + oz);
                g.add(treat);
              }
            }
          }

          // 2) Steaming Stainless Bakso / Mie Ayam Pot + Stacked Bowls
          const potX = 0.25;
          const potZ = -0.95;
          const potMat = getMat('#cbd5e1', 0.24, 0.78);
          const baksoPot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.29, 0.36, 16), potMat);
          baksoPot.position.set(potX, 1.34, potZ);
          baksoPot.castShadow = true;
          const potBroth = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.28, 0.04, 14),
            getMat('#c48a42', 0.25),
          );
          potBroth.position.set(potX, 1.5, potZ);
          const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 16), potMat);
          potLid.position.set(potX + 0.16, 1.58, potZ - 0.1);
          potLid.rotation.z = -0.35;
          g.add(baksoPot, potBroth, potLid);
          // Bakso meatballs floating
          for (const [bx, bz] of [[-0.08, 0.04], [0.06, -0.06], [0.09, 0.08], [-0.04, -0.09]]) {
            const ball = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), getMat('#9a846c', 0.55));
            ball.position.set(potX + bx, 1.53, potZ + bz);
            g.add(ball);
          }
          // Stack of ceramic bowls beside pot
          for (let bi = 0; bi < 4; bi++) {
            const bowl = new THREE.Mesh(
              new THREE.CylinderGeometry(0.12, 0.075, 0.085, 10),
              getMat(bi % 2 === 0 ? '#ffffff' : '#dbeafe', 0.32),
            );
            bowl.position.set(potX + 0.48, 1.2 + bi * 0.055, potZ);
            g.add(bowl);
          }

          // 3) Drink Dispenser Jars (Es Teh, Es Jeruk, Es Sirup Melon) & Toples Kerupuk
          const drinks: Array<[number, string, string]> = [
            [w * 0.21, '#b45309', '#92400e'], // Es Teh Manis
            [w * 0.3, '#f97316', '#ea580c'], // Es Jeruk
            [w * 0.39, '#ef4444', '#be123c'], // Es Sirup Stroberi
          ];
          for (const [dx, liquidCol, lidCol] of drinks) {
            const jar = new THREE.Mesh(
              new THREE.CylinderGeometry(0.13, 0.13, 0.36, 12),
              new THREE.MeshStandardMaterial({ color: liquidCol, roughness: 0.16, metalness: 0.08 }),
            );
            jar.position.set(dx, 1.34, -0.92);
            const lid = new THREE.Mesh(
              new THREE.CylinderGeometry(0.135, 0.135, 0.055, 12),
              getMat(lidCol, 0.4),
            );
            lid.position.set(dx, 1.55, -0.92);
            g.add(jar, lid);
          }
          // Kerupuk jars ("toples kerupuk") & Teh Kotak packs on rear shelf
          for (const [jx, jc, jcol] of [
            [-w * 0.32, '#f5f0e1', '#d97706'],
            [-w * 0.18, '#fef3c7', '#ef4444'],
            [-w * 0.04, '#ecfccb', '#22c55e'],
            [w * 0.12, '#e0f2fe', '#0284c7'],
          ] as const) {
            const toples = new THREE.Mesh(
              new THREE.CylinderGeometry(0.14, 0.14, 0.28, 12),
              getMat(jc, 0.35),
            );
            toples.position.set(jx, 1.3, -1.48);
            const cap = new THREE.Mesh(
              new THREE.CylinderGeometry(0.145, 0.145, 0.05, 12),
              getMat(jcol, 0.4),
            );
            cap.position.set(jx, 1.46, -1.48);
            g.add(toples, cap);
          }
          // Mini stack of Teh Kotak / Juice boxes
          for (let ti = 0; ti < 4; ti++) {
            addBox(
              g,
              0.085,
              0.18,
              0.12,
              ti < 2 ? '#16a34a' : '#eab308',
              w * 0.24 + ti * 0.1,
              1.16,
              -1.45,
              false,
              0.42,
            );
          }

          // 4) Dining Tables & Benches stocked with plates, bakso bowls & drink cups
          for (const [tIdx, tx] of ([-1.45, 1.45] as const).entries()) {
            addBox(g, 1.2, 0.07, 0.75, '#b88656', tx, 0.68, 1.2, true, 0.45);
            addBox(g, 0.12, 0.56, 0.12, '#4a3c30', tx - 0.45, 0.12, 1.2, false);
            addBox(g, 0.12, 0.56, 0.12, '#4a3c30', tx + 0.45, 0.12, 1.2, false);
            addBox(g, 1.15, 0.35, 0.28, '#4e774a', tx, 0.12, 0.65, true, 0.48);
            addBox(g, 1.15, 0.35, 0.28, '#4e774a', tx, 0.12, 1.75, true, 0.48);

            // Snack plates & iced drink cups on each table
            const plate = new THREE.Mesh(
              new THREE.CylinderGeometry(0.14, 0.11, 0.03, 12),
              getMat('#f8fafc', 0.35),
            );
            plate.position.set(tx - 0.28, 0.77, 1.18);
            g.add(plate);
            addBox(g, 0.11, 0.055, 0.09, tIdx === 0 ? '#d98a36' : '#ec4899', tx - 0.31, 0.785, 1.14, false, 0.5);
            addBox(g, 0.1, 0.05, 0.09, tIdx === 0 ? '#f59e0b' : '#4ade80', tx - 0.2, 0.785, 1.22, false, 0.5);

            const bowl = new THREE.Mesh(
              new THREE.CylinderGeometry(0.12, 0.075, 0.09, 10),
              getMat('#ffffff', 0.32),
            );
            bowl.position.set(tx + 0.24, 0.8, 1.2);
            const broth = new THREE.Mesh(
              new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10),
              getMat(tIdx === 0 ? '#c48a42' : '#d97706', 0.3),
            );
            broth.position.set(tx + 0.24, 0.84, 1.2);
            g.add(bowl, broth);

            for (const [cx, cc] of [[-0.02, '#f97316'], [0.46, '#ef4444']] as const) {
              const cup = new THREE.Mesh(
                new THREE.CylinderGeometry(0.055, 0.042, 0.14, 10),
                getMat(cc, 0.25),
              );
              cup.position.set(tx + cx, 0.82, 1.0 + (cx > 0 ? 0.36 : 0));
              const straw = new THREE.Mesh(
                new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6),
                getMat('#ffffff', 0.4),
              );
              straw.position.set(tx + cx + 0.015, 0.91, 1.0 + (cx > 0 ? 0.36 : 0));
              straw.rotation.z = -0.25;
              g.add(cup, straw);
            }
          }
        } else if (item.kind === 'aula') {
          const wallH = 2.75;
          buildCutawayWalls(g, w, d, wallH, '#dcd4c2', '#e3dac7', 2.4, true);
          addBox(g, w - 0.8, 0.45, 2.35, '#8c5d38', 0, 0.14, -d / 2 + 1.4, true, 0.48);
          addBox(g, 4.6, 1.35, 0.12, '#3a6291', 0, 1.05, -d / 2 + 0.25, true, 0.45);
          addBox(g, 0.45, 2.4, 0.45, '#b83c32', -w / 2 + 0.75, 0.14, -d / 2 + 0.55, true, 0.45);
          addBox(g, 0.45, 2.4, 0.45, '#b83c32', w / 2 - 0.75, 0.14, -d / 2 + 0.55, true, 0.45);
          for (const rz of [0.35, 1.35, 2.35]) {
            for (const cx of [-2.8, -1.8, -0.8, 0.8, 1.8, 2.8]) {
              addBox(g, 0.44, 0.38, 0.42, '#5a82b5', cx, 0.14, rz, true, 0.45);
            }
          }
          addPitchedRoof(g, w, d, wallH + 0.14, '#b8492e', '#822e19', 1.65);
        } else if (item.kind === 'parkir_sepeda') {
          // LEGO Bike Parking Shelter + Racks + 5 LEGO Bicycles
          addBox(g, w, 0.12, d, '#cfc6b3', 0, 0, 0, true, 0.55);
          // Canopy steel posts
          for (const [px, pz] of [
            [-w / 2 + 0.3, -d / 2 + 0.3],
            [w / 2 - 0.3, -d / 2 + 0.3],
            [-w / 2 + 0.3, d / 2 - 0.3],
            [w / 2 - 0.3, d / 2 - 0.3],
          ]) {
            addBox(g, 0.16, 2.15, 0.16, '#363d48', px, 0.12, pz, true, 0.45);
          }
          // Canopy roof (joins roofMaterials for cutaway too!)
          const canopyMat = makeRoofMat('#3b6e9c', 0.4);
          const canopy = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.16, d + 0.3), canopyMat);
          canopy.position.set(0, 2.32, 0);
          canopy.castShadow = true;
          g.add(canopy);
          roofMeshes.push(canopy);
          addLegoStudLine(g, 8, -w / 2 + 0.5, (w - 1) / 7, 2.4, -d / 2 + 0.4, 0, '#3b6e9c', true);

          // Metal bike rack bar
          addBox(g, w - 0.8, 0.14, 0.24, '#5a6370', 0, 0.12, -0.75, true, 0.4);
          const bikeColors = ['#e04f3d', '#3474b8', '#469e52', '#e8aa2c', '#8b54a8'];
          bikeColors.forEach((col, bi) => {
            buildLegoBicycle(g, -2.2 + bi * 1.1, 0.05, col);
          });
        } else if (item.kind === 'gerbang') {
          // Indonesian Nusantara Brick-and-Cream Gapura School Gate
          const towerW = Math.min(1.56, Math.max(1.12, w * 0.165));
          const towerD = Math.min(1.52, Math.max(1.08, d * 0.62));
          const towerX = Math.max(1.6, w / 2 - towerW / 2 - 0.36);
          const gapW = Math.max(2.4, (towerX - towerW / 2) * 2);

          const buildTower = (tx: number, side: 'left' | 'right') => {
            // Carved stone plinth & darker relief bands
            addBox(g, towerW + 0.34, 0.44, towerD + 0.28, '#d8cdbb', tx, 0, 0, true, 0.55);
            addBox(g, towerW + 0.38, 0.14, towerD + 0.32, '#9c907f', tx, 0.16, 0, false, 0.58);
            // Terracotta brick shaft
            addBox(g, towerW, 2.7, towerD, '#a84a31', tx, 0.44, 0, true, 0.54);
            // Cream stone corner pilasters
            for (const cxOff of [-towerW / 2 + 0.06, towerW / 2 - 0.06]) {
              for (const czOff of [-towerD / 2 + 0.06, towerD / 2 - 0.06]) {
                addBox(g, 0.2, 2.7, 0.2, '#efe5d2', tx + cxOff, 0.44, czOff, true, 0.5);
              }
            }
            // Top cornice moulding
            addBox(g, towerW + 0.28, 0.22, towerD + 0.26, '#efe5d2', tx, 3.14, 0, true, 0.5);
            // Two-tiered pitched terracotta roof (solid, not cutaway)
            addBox(g, towerW + 0.72, 0.12, towerD + 0.72, '#8f331c', tx, 3.36, 0, true, 0.46);
            const roofGeo1 = new THREE.CylinderGeometry(towerW * 0.46, towerW * 0.92, 0.66, 4);
            const roofMesh1 = new THREE.Mesh(roofGeo1, getMat('#c45132', 0.48));
            roofMesh1.rotation.y = Math.PI / 4;
            roofMesh1.scale.set(1, 1, towerD / towerW);
            roofMesh1.position.set(tx, 3.81, 0);
            roofMesh1.castShadow = true;
            roofMesh1.receiveShadow = true;
            g.add(roofMesh1);

            // Corner roof antefix ornaments
            for (const ax of [-(towerW + 0.6) / 2, (towerW + 0.6) / 2]) {
              for (const az of [-(towerD + 0.6) / 2, (towerD + 0.6) / 2]) {
                addBox(g, 0.16, 0.22, 0.16, '#8b7b69', tx + ax, 3.48, az, false, 0.52);
              }
            }

            // Upper lantern neck + upper pitched roof tier + mustaka finial
            addBox(g, towerW * 0.66, 0.24, towerD * 0.66, '#efe5d2', tx, 4.08, 0, true, 0.5);
            const roofGeo2 = new THREE.CylinderGeometry(0.08, towerW * 0.56, 0.6, 4);
            const roofMesh2 = new THREE.Mesh(roofGeo2, getMat('#c45132', 0.48));
            roofMesh2.rotation.y = Math.PI / 4;
            roofMesh2.scale.set(1, 1, towerD / towerW);
            roofMesh2.position.set(tx, 4.62, 0);
            roofMesh2.castShadow = true;
            g.add(roofMesh2);

            const finial = new THREE.Mesh(
              new THREE.CylinderGeometry(0.05, 0.11, 0.28, 8),
              getMat('#8f7e6a', 0.42),
            );
            finial.position.set(tx, 5.04, 0);
            g.add(finial);

            // Flanking planter bed & shrubs at tower base
            const outerSide = side === 'left' ? -1 : 1;
            const planterX = tx + outerSide * (towerW / 2 + 0.34);
            addBox(g, 0.55, 0.24, towerD + 0.3, '#8b7e6d', planterX, 0, 0, true, 0.55);
            addBox(g, 0.42, 0.24, towerD * 0.8, '#3f7d3a', planterX, 0.24, 0, false, 0.5);
            for (const fz of [-0.35, 0.05, 0.42]) {
              addBox(g, 0.16, 0.16, 0.16, fz > 0 ? '#e85d44' : '#f2c14e', planterX, 0.46, fz, false, 0.4);
            }

            // Cream stone plaque housing on front & back of tower
            const plaqueZ = towerD / 2 + 0.04;
            addBox(g, 1.08, 1.62, 0.06, '#efe5d2', tx, 0.98, plaqueZ, false, 0.5);
            addBox(g, 1.08, 1.62, 0.06, '#efe5d2', tx, 0.98, -plaqueZ, false, 0.5);

            const pCanvas = document.createElement('canvas');
            pCanvas.width = 512;
            pCanvas.height = 768;
            const pCtx = pCanvas.getContext('2d')!;
            const drawPlaque = (sName: string, dinasUrl?: string, sekolahUrl?: string) =>
              drawGatePillarPlaque(pCtx, side, sName, dinasUrl, sekolahUrl);
            drawPlaque(
              propsRef.current.schoolName,
              propsRef.current.logoDinasUrl,
              propsRef.current.logoSekolahUrl,
            );
            const pTex = configureCanvasTex(new THREE.CanvasTexture(pCanvas));
            gateSigns.push({ canvas: pCanvas, ctx: pCtx, tex: pTex, draw: drawPlaque });
            const pMat = new THREE.MeshStandardMaterial({
              map: pTex,
              roughness: 0.48,
              emissiveMap: pTex,
              emissive: new THREE.Color(0xffe6b3),
              emissiveIntensity: 0,
            });
            signMaterials.push(pMat);
            const pFront = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.48), pMat);
            pFront.position.set(tx, 1.79, plaqueZ + 0.036);
            pFront.renderOrder = 1;
            const pBack = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.48), pMat);
            pBack.position.set(tx, 1.79, -(plaqueZ + 0.036));
            pBack.rotation.y = Math.PI;
            pBack.renderOrder = 1;
            g.add(pFront, pBack);
          };

          buildTower(-towerX, 'left');
          buildTower(towerX, 'right');

          // Center overhead lintel beam + carved corner brackets
          addBox(g, gapW + 0.42, 0.98, 0.64, '#e8decb', 0, 2.66, 0, true, 0.5);
          addBox(g, gapW + 0.54, 0.14, 0.74, '#d7cab3', 0, 3.62, 0, true, 0.5);
          addBox(g, 0.66, 0.5, 0.64, '#ded1bc', -gapW / 2 + 0.28, 2.18, 0, true, 0.5);
          addBox(g, 0.66, 0.5, 0.64, '#ded1bc', gapW / 2 - 0.28, 2.18, 0, true, 0.5);

          // Center signboard: SELAMAT DATANG DI + School Name
          const headerCanvas = document.createElement('canvas');
          headerCanvas.width = 1024;
          headerCanvas.height = 224;
          const headerCtx = headerCanvas.getContext('2d')!;
          const drawHeader = (sName: string) => drawGateHeaderCanvas(headerCtx, sName);
          drawHeader(propsRef.current.schoolName);
          const headerTex = configureCanvasTex(new THREE.CanvasTexture(headerCanvas));
          gateSigns.push({ canvas: headerCanvas, ctx: headerCtx, tex: headerTex, draw: drawHeader });
          const headerMat = new THREE.MeshStandardMaterial({
            map: headerTex,
            roughness: 0.46,
            emissiveMap: headerTex,
            emissive: new THREE.Color(0xffe6b3),
            emissiveIntensity: 0,
          });
          signMaterials.push(headerMat);
          const hFront = new THREE.Mesh(new THREE.PlaneGeometry(gapW - 0.14, 0.78), headerMat);
          hFront.position.set(0, 3.15, 0.332);
          hFront.renderOrder = 1;
          const hBack = new THREE.Mesh(new THREE.PlaneGeometry(gapW - 0.14, 0.78), headerMat);
          hBack.position.set(0, 3.15, -0.332);
          hBack.rotation.y = Math.PI;
          hBack.renderOrder = 1;
          g.add(hFront, hBack);

          // Center top carved crown + Tut Wuri Handayani sky-blue roundel
          addBox(g, 2.48, 0.56, 0.34, '#ded1bc', 0, 3.74, 0, true, 0.5);
          addBox(g, 1.78, 0.54, 0.36, '#e8decb', 0, 4.24, 0, true, 0.5);
          addBox(g, 1.02, 0.4, 0.34, '#ded1bc', 0, 4.74, 0, true, 0.5);
          const crestHousing = new THREE.Mesh(
            new THREE.CylinderGeometry(0.74, 0.74, 0.4, 24),
            getMat('#efe5d2', 0.45),
          );
          crestHousing.rotation.x = Math.PI / 2;
          crestHousing.position.set(0, 4.44, 0);
          crestHousing.castShadow = true;
          g.add(crestHousing);

          const twCanvas = document.createElement('canvas');
          twCanvas.width = 512;
          twCanvas.height = 512;
          const twCtx = twCanvas.getContext('2d')!;
          const drawCrown = (_sName: string, _dUrl?: string, _kUrl?: string, twUrl?: string) =>
            drawTutWuriCrownCanvas(twCtx, twUrl);
          drawCrown(
            propsRef.current.schoolName,
            propsRef.current.logoDinasUrl,
            propsRef.current.logoSekolahUrl,
            propsRef.current.logoTutWuriUrl,
          );
          const twTex = configureCanvasTex(new THREE.CanvasTexture(twCanvas));
          gateSigns.push({ canvas: twCanvas, ctx: twCtx, tex: twTex, draw: drawCrown });
          const twMat = new THREE.MeshStandardMaterial({
            map: twTex,
            transparent: true,
            alphaTest: 0.35,
            roughness: 0.4,
            emissiveMap: twTex,
            emissive: new THREE.Color(0xcceeff),
            emissiveIntensity: 0,
          });
          signMaterials.push(twMat);
          const twFront = new THREE.Mesh(new THREE.CircleGeometry(0.67, 28), twMat);
          twFront.position.set(0, 4.44, 0.212);
          twFront.renderOrder = 2;
          const twBack = new THREE.Mesh(new THREE.CircleGeometry(0.67, 28), twMat);
          twBack.position.set(0, 4.44, -0.212);
          twBack.rotation.y = Math.PI;
          twBack.renderOrder = 2;
          g.add(twFront, twBack);

          // Open wrought-iron decorative gate wings flanking the driveway
          for (const side of [-1, 1]) {
            const wing = new THREE.Group();
            wing.position.set(side * (gapW / 2 - 0.08), 0, 0);
            wing.rotation.y = side * -0.45;
            const wingLen = 0.82;
            const dir = -side;
            addBox(wing, 0.08, 1.75, 0.08, '#1e232b', dir * 0.04, 0, 0, false, 0.4);
            addBox(wing, wingLen, 0.07, 0.06, '#1e232b', (dir * wingLen) / 2, 0.22, 0, false, 0.4);
            addBox(wing, wingLen, 0.07, 0.06, '#1e232b', (dir * wingLen) / 2, 1.48, 0, false, 0.4);
            for (let pi = 1; pi <= 4; pi++) {
              const px = dir * (pi * (wingLen / 4.4));
              addBox(wing, 0.045, 1.56, 0.045, '#252b35', px, 0.12, 0, false, 0.4);
            }
            g.add(wing);
          }

          // Small LED accent lamps flanking the left & right sides of the crown logo
          for (const lx of [-1.06, 1.06]) {
            addBox(g, 0.18, 0.06, 0.18, '#232830', lx, 4.3, 0, false, 0.45);
            const ledBulb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), lampBulbMat);
            ledBulb.position.set(lx, 4.44, 0);
            g.add(ledBulb);
            addBox(g, 0.18, 0.04, 0.18, '#232830', lx, 4.52, 0, false, 0.45);

            const ledHalo = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lampHaloMat);
            ledHalo.position.set(lx, 4.44, 0);
            g.add(ledHalo);
          }
        } else if (item.kind === 'gudang') {
          const wallH = 2.2;
          buildCutawayWalls(g, w, d, wallH, '#d8d2c5', '#dcd6c8', 1.35, false, { hasCanopy: false });
          // Storage shelves & crates inside Gudang
          addBox(g, 1.35, 1.45, 0.55, '#8c5d38', -w / 2 + 0.95, 0.14, -d / 2 + 0.58, true, 0.5);
          addBox(g, 0.65, 0.52, 0.55, '#c48f45', w / 2 - 0.75, 0.14, -d / 2 + 0.65, true, 0.5);
          addBox(g, 0.58, 0.48, 0.5, '#b37b36', w / 2 - 0.75, 0.66, -d / 2 + 0.65, true, 0.5);
          addPitchedRoof(g, w, d, wallH + 0.14, '#66707d', '#49525e', 0.95);
        } else if (item.kind === 'bedeng_bunga') {
          addBox(g, w, 0.28, d, '#9c4b37', 0, 0, 0, true, 0.55);
          addBox(g, Math.max(0.4, w - 0.22), 0.08, Math.max(0.3, d - 0.22), '#4a3525', 0, 0.24, 0, false, 0.65);
          const flowerCols = ['#e85d44', '#f2c14e', '#e879a8', '#60a5fa', '#fffcf5'];
          const count = Math.max(3, Math.floor(w / 0.48));
          for (let i = 0; i < count; i++) {
            const fx = -w / 2 + 0.35 + ((w - 0.7) * i) / Math.max(1, count - 1);
            addBox(g, 0.16, 0.24, 0.16, '#488a3e', fx, 0.28, 0, false, 0.5);
            addBox(g, 0.22, 0.18, 0.22, flowerCols[i % flowerCols.length], fx, 0.48, 0, false, 0.4);
          }
        } else if (item.kind === 'pagar') {
          // Two-tone terracotta brick base + cream mortar cap + emerald/gold patterned fence rails
          addBox(g, w, 0.34, Math.max(0.3, d), '#a45b44', 0, 0, 0, true, 0.62);
          addBox(g, w + 0.04, 0.08, Math.max(0.34, d + 0.04), '#ece5d6', 0, 0.34, 0, false, 0.52);
          const postCount = Math.max(2, Math.floor(w / 1.5) + 1);
          for (let i = 0; i < postCount; i++) {
            const px = -w / 2 + 0.2 + ((w - 0.4) * i) / Math.max(1, postCount - 1);
            addBox(g, 0.28, 0.88, Math.max(0.32, d), '#f5f0e6', px, 0.38, 0, true, 0.48);
            addBox(g, 0.34, 0.08, Math.max(0.38, d + 0.06), '#3c4652', px, 1.26, 0, false, 0.48);
            addLegoStudLine(g, 1, px, 0, 1.34, 0, 0, '#d9a441');
          }
          addBox(g, w - 0.2, 0.08, 0.1, '#2f5b46', 0, 0.62, 0, false, 0.45);
          addBox(g, w - 0.2, 0.08, 0.1, '#2f5b46', 0, 1.04, 0, false, 0.45);
          addBox(g, w - 0.2, 0.05, 0.12, '#d4a259', 0, 0.83, 0, false, 0.4);
          const barCount = Math.max(4, Math.floor(w / 0.35));
          for (let bi = 1; bi < barCount; bi++) {
            const bx = -w / 2 + (w * bi) / barCount;
            addBox(g, 0.05, 0.52, 0.05, '#2f5b46', bx, 0.58, 0, false, 0.45);
          }
        } else if (item.kind === 'papan_nama') {
          // Wider & taller school nameplate with outer pillars strictly outside the board
          const boardW = Math.max(2.2, w - 0.94);
          const boardH = 1.36;
          const boardY = 0.56;
          const pillarX = w / 2 - 0.24;

          addBox(g, w + 0.24, 0.26, d + 0.16, '#cfc6b3', 0, 0, 0, true, 0.55);
          addBox(g, 0.38, 1.76, 0.3, '#ebe4d4', -pillarX, 0.26, 0, true, 0.5);
          addBox(g, 0.38, 1.76, 0.3, '#ebe4d4', pillarX, 0.26, 0, true, 0.5);
          addBox(g, w + 0.08, 0.16, 0.38, '#dfd6c3', 0, 1.96, 0, true, 0.5);
          addLegoStudLine(
            g,
            Math.max(4, Math.floor(w * 1.4)),
            -w / 2 + 0.35,
            (w - 0.7) / Math.max(3, Math.floor(w * 1.4) - 1),
            2.12,
            0,
            0,
            '#275438',
          );

          addBox(g, boardW, boardH, 0.24, '#275438', 0, boardY, 0, true, 0.48);
          const canvas = document.createElement('canvas');
          canvas.width = 1280;
          canvas.height = 340;
          const ctx = canvas.getContext('2d')!;
          const drawBoard = (sName: string, dinasUrl?: string, sekolahUrl?: string) =>
            drawPapanNamaCanvas(ctx, sName, dinasUrl, sekolahUrl);
          drawBoard(
            propsRef.current.schoolName,
            propsRef.current.logoDinasUrl,
            propsRef.current.logoSekolahUrl,
          );
          const tex = configureCanvasTex(new THREE.CanvasTexture(canvas));
          gateSigns.push({ canvas, ctx, tex, draw: drawBoard });
          const signMat = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.46,
            emissiveMap: tex,
            emissive: new THREE.Color(0xffe6b3),
            emissiveIntensity: 0,
          });
          signMaterials.push(signMat);
          const signCenterY = boardY + boardH / 2;
          const signFront = new THREE.Mesh(
            new THREE.PlaneGeometry(boardW - 0.08, boardH - 0.08),
            signMat,
          );
          signFront.position.set(0, signCenterY, 0.132);
          signFront.renderOrder = 1;
          const signBack = new THREE.Mesh(
            new THREE.PlaneGeometry(boardW - 0.08, boardH - 0.08),
            signMat,
          );
          signBack.position.set(0, signCenterY, -0.132);
          signBack.rotation.y = Math.PI;
          signBack.renderOrder = 1;
          g.add(signFront, signBack);

          // Pair of pillar cap lanterns on top of left & right stone columns
          for (const px of [-pillarX, pillarX]) {
            addBox(g, 0.34, 0.06, 0.34, '#232830', px, 2.12, 0, true, 0.45);
            const capBulb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), lampBulbMat);
            capBulb.position.set(px, 2.25, 0);
            g.add(capBulb);
            addBox(g, 0.32, 0.07, 0.32, '#232830', px, 2.38, 0, true, 0.45);

            const capHalo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lampHaloMat);
            capHalo.position.set(px, 2.25, 0);
            g.add(capHalo);
          }

          // Warm ground glow pool around the nameplate base
          const signPool = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.max(4.4, boardW + 1.4), 3.4),
            lampGroundPoolMat,
          );
          signPool.rotation.x = -Math.PI / 2;
          signPool.position.set(0, 0.055, 0);
          signPool.renderOrder = 2;
          g.add(signPool);
        } else if (item.kind === 'tong_sampah') {
          const binBody = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.2, 0.64, 12),
            getMat('#2b6b43', 0.42, 0.05),
          );
          binBody.position.set(0, 0.32, 0);
          binBody.castShadow = true;
          g.add(binBody);
          const binLid = new THREE.Mesh(
            new THREE.CylinderGeometry(0.26, 0.26, 0.1, 12),
            getMat('#1e4a2f', 0.38, 0.05),
          );
          binLid.position.set(0, 0.67, 0);
          binLid.castShadow = true;
          g.add(binLid);
          addBox(g, 0.14, 0.08, 0.14, '#facc15', 0, 0.72, 0, false);
        } else if (item.kind === 'tiang_bendera') {
          addBox(g, 0.9, 0.26, 0.9, '#e7dfd0', 0, 0, 0, true, 0.5);
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.07, 5.2, 10),
            getMat('#dce1e8', 0.35, 0.75),
          );
          pole.position.set(0, 2.75, 0);
          pole.castShadow = true;
          g.add(pole);
          const fp = new THREE.Group();
          fp.position.set(0.05, 4.9, 0);
          addBox(fp, 1.15, 0.34, 0.04, '#d93829', 0.58, 0.17, 0, false);
          addBox(fp, 1.15, 0.34, 0.04, '#ffffff', 0.58, -0.17, 0, false);
          g.add(fp);
          flagPivots.push(fp);
        } else if (item.kind === 'lapangan_upacara') {
          addBox(g, w, 0.08, d, '#b9ae98', 0, 0, 0, true, 0.58);
          addBox(g, w - 1.1, 0.02, 0.12, '#ffffff', 0, 0.075, -d / 2 + 0.65, false);
          addBox(g, w - 1.1, 0.02, 0.12, '#ffffff', 0, 0.075, d / 2 - 0.65, false);
          addBox(g, 0.12, 0.02, d - 1.3, '#ffffff', -w / 2 + 0.55, 0.075, 0, false);
          addBox(g, 0.12, 0.02, d - 1.3, '#ffffff', w / 2 - 0.55, 0.075, 0, false);
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(1.15, 1.28, 32),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.095;
          g.add(ring);

          // LEGO Mimbar / Podium Pembina Upacara facing East (+X)
          addBox(g, 0.72, 0.14, 1.15, '#e7dfd0', -w / 2 + 0.95, 0.08, 0, true, 0.5);
          addBox(g, 0.44, 0.78, 0.76, '#7a4b2a', -w / 2 + 1.12, 0.22, 0, true, 0.45);
          addBox(g, 0.5, 0.08, 0.84, '#5c361c', -w / 2 + 1.12, 1.0, 0, true, 0.42);

          const fx = -w / 2 - 1.1;
          addBox(g, 0.9, 0.24, 0.9, '#e7dfd0', fx, 0, 0, true, 0.5);
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.07, 5.2, 10),
            getMat('#dce1e8', 0.35, 0.75),
          );
          pole.position.set(fx, 2.75, 0);
          pole.castShadow = true;
          g.add(pole);
          const fp = new THREE.Group();
          fp.position.set(fx + 0.05, 4.9, 0);
          addBox(fp, 1.15, 0.34, 0.04, '#d93829', 0.58, 0.17, 0, false);
          addBox(fp, 1.15, 0.34, 0.04, '#ffffff', 0.58, -0.17, 0, false);
          g.add(fp);
          flagPivots.push(fp);
        } else if (item.kind === 'lapangan_bola') {
          const stripeCount = 8;
          const sw = w / stripeCount;
          for (let i = 0; i < stripeCount; i++) {
            const sx = -w / 2 + sw / 2 + i * sw;
            addBox(
              g,
              sw,
              0.06,
              d,
              i % 2 === 0 ? '#4d9641' : '#58a34b',
              sx,
              0,
              0,
              false,
              0.6,
            );
          }
          addBox(g, w - 0.6, 0.02, 0.12, '#ffffff', 0, 0.06, -d / 2 + 0.4, false);
          addBox(g, w - 0.6, 0.02, 0.12, '#ffffff', 0, 0.06, d / 2 - 0.4, false);
          addBox(g, 0.12, 0.02, d - 0.8, '#ffffff', -w / 2 + 0.3, 0.06, 0, false);
          addBox(g, 0.12, 0.02, d - 0.8, '#ffffff', w / 2 - 0.3, 0.06, 0, false);
          addBox(g, 0.12, 0.02, d - 0.8, '#ffffff', 0, 0.06, 0, false);
          const cRing = new THREE.Mesh(
            new THREE.RingGeometry(1.4, 1.54, 32),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }),
          );
          cRing.rotation.x = -Math.PI / 2;
          cRing.position.y = 0.082;
          g.add(cRing);

          for (const side of [-1, 1]) {
            const gx = side * (w / 2 - 0.25);
            addBox(g, 0.1, 1.45, 0.1, '#ffffff', gx, 0.06, -1.6, true, 0.4);
            addBox(g, 0.1, 1.45, 0.1, '#ffffff', gx, 0.06, 1.6, true, 0.4);
            addBox(g, 0.1, 0.1, 3.3, '#ffffff', gx, 1.45, 0, true, 0.4);
          }
        } else if (item.kind === 'lapangan_basket') {
          addBox(g, w, 0.07, d, '#b56a2c', 0, 0, 0, true, 0.55);
          addBox(g, 2.2, 0.02, 2.8, '#3665ad', -w / 2 + 1.4, 0.065, 0, false, 0.55);
          addBox(g, 2.2, 0.02, 2.8, '#3665ad', w / 2 - 1.4, 0.065, 0, false, 0.55);
          addBox(g, w - 0.6, 0.02, 0.1, '#ffffff', 0, 0.075, -d / 2 + 0.35, false);
          addBox(g, w - 0.6, 0.02, 0.1, '#ffffff', 0, 0.075, d / 2 - 0.35, false);
          addBox(g, 0.1, 0.02, d - 0.7, '#ffffff', 0, 0.075, 0, false);
          const bRing = new THREE.Mesh(
            new THREE.RingGeometry(0.95, 1.07, 28),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }),
          );
          bRing.rotation.x = -Math.PI / 2;
          bRing.position.y = 0.095;
          g.add(bRing);
          for (const side of [-1, 1]) {
            const hx = side * (w / 2 - 0.3);
            addBox(g, 0.14, 2.35, 0.14, '#242830', hx, 0.07, 0, true, 0.5);
            addBox(g, 0.1, 0.7, 0.95, '#ffffff', hx - side * 0.25, 1.9, 0, true, 0.4);
            addBox(g, 0.32, 0.06, 0.32, '#e8634a', hx - side * 0.48, 2.0, 0, false);
          }
        } else if (item.kind === 'lapangan_voli') {
          addBox(g, w, 0.07, d, '#cbb68c', 0, 0, 0, true, 0.58);
          addBox(g, w - 0.6, 0.02, 0.1, '#ffffff', 0, 0.065, -d / 2 + 0.35, false);
          addBox(g, w - 0.6, 0.02, 0.1, '#ffffff', 0, 0.065, d / 2 - 0.35, false);
          addBox(g, 0.1, 0.02, d - 0.7, '#ffffff', -w / 2 + 0.3, 0.065, 0, false);
          addBox(g, 0.1, 0.02, d - 0.7, '#ffffff', w / 2 - 0.3, 0.065, 0, false);
          addBox(g, 0.12, 2.05, 0.12, '#1f2228', 0, 0.07, -d / 2 + 0.15, true, 0.5);
          addBox(g, 0.12, 2.05, 0.12, '#1f2228', 0, 0.07, d / 2 - 0.15, true, 0.5);
          const netMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, 0.78, d - 0.4),
            new THREE.MeshStandardMaterial({
              color: 0xffffff,
              roughness: 0.6,
              transparent: true,
              opacity: 0.58,
            }),
          );
          netMesh.position.set(0, 1.65, 0);
          g.add(netMesh);
        } else if (item.kind === 'kolam_ikan') {
          addBox(g, w, 0.36, d, '#8e8a80', 0, 0, 0, true, 0.55);
          addBox(g, w - 0.55, 0.28, d - 0.55, '#5ea4c7', 0, 0.1, 0, false, 0.22);
          for (const [lx, lz] of [
            [-1.3, -0.7],
            [1.1, 0.65],
            [-0.2, 0.85],
          ]) {
            const pad = new THREE.Mesh(
              new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14),
              getMat('#4d9448', 0.48),
            );
            pad.position.set(lx, 0.39, lz);
            g.add(pad);
          }
        } else if (item.kind === 'taman') {
          addBox(g, w, 0.08, d, '#629443', 0, 0, 0, true, 0.55);
          addBox(g, 1.2, 0.85, 1.1, '#437338', -0.9, 0.08, -0.7, true, 0.48);
          addBox(g, 0.9, 0.65, 0.9, '#518744', 0.8, 0.08, -0.8, true, 0.48);
          addBox(g, 0.65, 0.42, 0.55, '#8b877d', -0.8, 0.08, 0.8, true, 0.55);
          addBox(g, 0.24, 0.24, 0.24, '#e85d44', 0.9, 0.72, -0.75, false);
          addBox(g, 0.22, 0.22, 0.22, '#f2c14e', -0.6, 0.92, -0.55, false);
          addBox(g, 1.4, 0.1, 0.55, '#9c683d', 0.5, 0.42, 0.9, true, 0.48);
          addBox(g, 0.12, 0.42, 0.5, '#4c463e', -0.05, 0.08, 0.9, false);
          addBox(g, 0.12, 0.42, 0.5, '#4c463e', 1.05, 0.08, 0.9, false);
        } else if (item.kind === 'pohon') {
          buildTreeProp(g, 1.0);
        } else if (item.kind === 'lampu_taman') {
          addBox(g, 0.34, 0.22, 0.34, '#363b45', 0, 0, 0, true, 0.48);
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.055, 0.075, 2.05, 8),
            getMat('#2a2f38', 0.45, 0.5),
          );
          post.position.set(0, 1.22, 0);
          post.castShadow = true;
          g.add(post);

          const lanternBulb = new THREE.Mesh(
            new THREE.BoxGeometry(0.3, 0.36, 0.3),
            lampBulbMat,
          );
          lanternBulb.position.set(0, 2.38, 0);
          g.add(lanternBulb);

          const haloSphere = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), lampHaloMat);
          haloSphere.position.set(0, 2.38, 0);
          g.add(haloSphere);

          const lightCone = new THREE.Mesh(
            new THREE.ConeGeometry(2.05, 2.4, 16, 1, true),
            lampConeMat,
          );
          lightCone.position.set(0, 1.24, 0);
          g.add(lightCone);

          addBox(g, 0.42, 0.1, 0.42, '#232830', 0, 2.58, 0, true, 0.45);

          const groundPool = new THREE.Mesh(
            new THREE.PlaneGeometry(5.8, 5.8),
            lampGroundPoolMat,
          );
          groundPool.rotation.x = -Math.PI / 2;
          groundPool.position.set(0, 0.135, 0);
          groundPool.renderOrder = 2;
          g.add(groundPool);
        } else if (item.kind === 'bangku') {
          addBox(g, w, 0.1, d * 0.65, '#96613b', 0, 0.4, 0, true, 0.48);
          addBox(g, w, 0.36, 0.1, '#96613b', 0, 0.5, -d * 0.28, true, 0.48);
          addBox(g, 0.12, 0.4, d * 0.6, '#4a453e', -w * 0.38, 0, 0, false);
          addBox(g, 0.12, 0.4, d * 0.6, '#4a453e', w * 0.38, 0, 0, false);
        } else if (item.kind === 'jalan') {
          // Multi-part interlocking stone paver walkway with raised perimeter curbs
          addBox(g, w + 0.14, 0.036, d + 0.14, '#8d8476', 0, 0, 0, false, 0.72);
          const paverMesh = new THREE.Mesh(
            getPaverBoxGeo(Math.max(0.4, w - 0.14), 0.034, Math.max(0.4, d - 0.14)),
            walkwayPaverMat,
          );
          paverMesh.position.set(0, 0.036 + 0.017, 0);
          paverMesh.receiveShadow = true;
          g.add(paverMesh);

          const isHorizontal = w >= d;
          if (isHorizontal) {
            for (const cz of [-(d / 2 - 0.055), d / 2 - 0.055]) {
              addBox(g, w + 0.04, 0.072, 0.13, '#afa491', 0, 0, cz, true, 0.62);
            }
            const stepCount = Math.max(2, Math.floor(w / 1.9));
            for (let si = 0; si < stepCount; si++) {
              const sx = -w / 2 + 0.95 + ((w - 1.9) * si) / Math.max(1, stepCount - 1);
              addBox(g, 0.62, 0.012, Math.min(0.68, d * 0.36), '#b8ad99', sx, 0.068, 0, false, 0.68);
            }
          } else {
            for (const cx of [-(w / 2 - 0.055), w / 2 - 0.055]) {
              addBox(g, 0.13, 0.072, d + 0.04, '#afa491', cx, 0, 0, true, 0.62);
            }
            const stepCount = Math.max(2, Math.floor(d / 1.9));
            for (let si = 0; si < stepCount; si++) {
              const sz = -d / 2 + 0.95 + ((d - 1.9) * si) / Math.max(1, stepCount - 1);
              addBox(g, Math.min(0.68, w * 0.36), 0.012, 0.62, '#b8ad99', 0, 0.068, sz, false, 0.68);
            }
          }
        } else if (item.kind === 'gorong_gorong') {
          // Gorong-Gorong & Saluran Air Jernih (concrete culvert channel + clear water + iron grilles + stone bridge slab)
          const chLen = Math.max(4.0, w);
          const chDep = Math.max(1.2, d);
          const wallThick = 0.22;
          const innerW = chDep - wallThick * 2;
          const bedY = 0.04;
          const waterY = 0.19;

          // Concrete bed & side banks
          addBox(g, chLen, bedY, chDep + 0.18, '#7a756c', 0, 0, 0, true, 0.78);
          addBox(g, chLen, 0.34, wallThick, '#9f998e', 0, 0, -(chDep / 2 - wallThick / 2), true, 0.72);
          addBox(g, chLen, 0.34, wallThick, '#9f998e', 0, 0, chDep / 2 - wallThick / 2, true, 0.72);
          // Beveled coping top rim
          addBox(g, chLen + 0.06, 0.07, wallThick + 0.08, '#bcb6aa', 0, 0.34, -(chDep / 2 - wallThick / 2), true, 0.62);
          addBox(g, chLen + 0.06, 0.07, wallThick + 0.08, '#bcb6aa', 0, 0.34, chDep / 2 - wallThick / 2, true, 0.62);

          // Riverbed sandy base & colorful river pebbles visible through crystal-clear water
          addBox(g, chLen - 0.6, 0.05, innerW, '#4c7a82', 0, bedY, 0, false, 0.85);
          const pebbleColors = ['#8c877c', '#6e6b64', '#a89f8d', '#5c7178', '#b5ac9a'];
          const pebbleCount = Math.max(14, Math.floor(chLen * 3.2));
          for (let pi = 0; pi < pebbleCount; pi++) {
            const px = -chLen / 2 + 0.95 + ((pi * 1.73 + (pi % 3) * 0.21) % Math.max(0.8, chLen - 1.9));
            const pz = (((pi * 0.61) % 1) - 0.5) * (innerW - 0.25);
            const pr = 0.07 + (pi % 4) * 0.025;
            const pebGeo = new THREE.DodecahedronGeometry(pr, 0);
            decorTempGeos.push(pebGeo);
            const peb = new THREE.Mesh(pebGeo, getMat(pebbleColors[pi % pebbleColors.length], 0.78));
            peb.scale.set(1.2, 0.55, 0.9);
            peb.position.set(px, bedY + 0.055, pz);
            g.add(peb);
          }

          // Crystal-clear flowing water surface (semi-transparent PBR + soft sky sheen)
          const clearWaterMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color('#1db5e8'),
            emissive: new THREE.Color('#1286ba'),
            emissiveIntensity: 0.14,
            roughness: 0.08,
            metalness: 0.14,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
          });
          waterGlowMats.push(clearWaterMat);
          decorTempMats.push(clearWaterMat);
          const waterPlaneGeo = new THREE.BoxGeometry(chLen - 0.68, 0.04, innerW - 0.02);
          decorTempGeos.push(waterPlaneGeo);
          const waterMesh = new THREE.Mesh(waterPlaneGeo, clearWaterMat);
          waterMesh.position.set(0, waterY, 0);
          waterMesh.renderOrder = 1;
          g.add(waterMesh);

          // Animated flowing surface shimmer strips
          const stripMat = new THREE.MeshBasicMaterial({
            color: 0xdff8ff,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
          });
          decorTempMats.push(stripMat);
          const strips: Array<{ mesh: THREE.Mesh; laneOffset: number; speed: number; phase: number }> = [];
          const stripCount = Math.max(8, Math.floor(chLen * 1.4));
          for (let si = 0; si < stripCount; si++) {
            const sLen = 0.42 + (si % 3) * 0.24;
            const sGeo = new THREE.BoxGeometry(sLen, 0.012, 0.055);
            decorTempGeos.push(sGeo);
            const sMesh = new THREE.Mesh(sGeo, stripMat);
            const laneOffset = (((si % 5) / 4) - 0.5) * (innerW - 0.22);
            sMesh.position.set(0, waterY + 0.026, laneOffset);
            sMesh.renderOrder = 2;
            g.add(sMesh);
            strips.push({
              mesh: sMesh,
              laneOffset,
              speed: 0.55 + (si % 4) * 0.14,
              phase: si / stripCount,
            });
          }
          culvertAnims.push({ strips, halfSpan: chLen / 2 - 0.85 });

          // Arched culvert headwalls (gorong-gorong) + dark tunnel opening + steel safety grilles at both ends
          const grilleMat = getMat('#333b45', 0.38, 0.72);
          for (const side of [-1, 1] as const) {
            const hx = side * (chLen / 2 - 0.32);
            addBox(g, 0.64, 0.72, chDep + 0.24, '#8d877c', hx, 0, 0, true, 0.72);
            addBox(g, 0.72, 0.1, chDep + 0.32, '#b8b1a4', hx, 0.72, 0, true, 0.62);
            // Inner culvert pipe arch & dark bore facing the channel
            const boreGeo = new THREE.CylinderGeometry(innerW * 0.36, innerW * 0.36, 0.14, 16, 1, false, 0, Math.PI);
            decorTempGeos.push(boreGeo);
            const boreMesh = new THREE.Mesh(boreGeo, getMat('#162129', 0.9));
            boreMesh.rotation.z = Math.PI / 2;
            boreMesh.rotation.x = Math.PI / 2;
            boreMesh.position.set(hx - side * 0.31, 0.12, 0);
            g.add(boreMesh);

            // Concrete arch collar ring
            const ringGeo = new THREE.TorusGeometry(innerW * 0.39, 0.075, 8, 18, Math.PI);
            decorTempGeos.push(ringGeo);
            const ringMesh = new THREE.Mesh(ringGeo, getMat('#c2bbb0', 0.6));
            ringMesh.rotation.y = Math.PI / 2;
            ringMesh.position.set(hx - side * 0.32, 0.16, 0);
            ringMesh.castShadow = true;
            g.add(ringMesh);

            // Iron safety bars across tunnel mouth
            for (const bz of [-0.28, -0.1, 0.1, 0.28]) {
              const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.48, 6), grilleMat);
              bar.position.set(hx - side * 0.33, 0.32, bz * Math.min(1, innerW / 1.1));
              g.add(bar);
            }
          }

          // Small stone pedestrian crossing slab in the center
          const bridgeW = Math.min(1.55, chLen * 0.24);
          addBox(g, bridgeW, 0.09, chDep + 0.18, '#c7bfb0', 0, 0.36, 0, true, 0.58);
          addBox(g, bridgeW - 0.16, 0.03, chDep + 0.06, '#a99f8d', 0, 0.45, 0, false, 0.66);
          for (const side of [-1, 1] as const) {
            for (const zSign of [-1, 1] as const) {
              addBox(g, 0.1, 0.26, 0.1, '#6f6a61', side * (bridgeW / 2 - 0.08), 0.45, zSign * (chDep / 2), true, 0.6);
            }
            addBox(g, 0.06, 0.06, chDep + 0.04, '#8a613c', side * (bridgeW / 2 - 0.08), 0.68, 0, true, 0.5);
          }

          // Decorative grass tufts & tiny flowers along channel outer banks
          for (let gi = 0; gi < Math.max(4, Math.floor(chLen / 1.8)); gi++) {
            const gx = -chLen / 2 + 1.05 + gi * ((chLen - 2.1) / Math.max(1, Math.floor(chLen / 1.8) - 1));
            if (Math.abs(gx) < bridgeW * 0.72) continue;
            const gz = (gi % 2 === 0 ? -1 : 1) * (chDep / 2 + 0.12);
            addBox(g, 0.28, 0.16, 0.22, '#4d8b46', gx, 0.04, gz, true, 0.62);
            if (gi % 3 === 0) {
              addBox(g, 0.12, 0.1, 0.12, gi % 6 === 0 ? '#f472b6' : '#facc15', gx, 0.2, gz, false, 0.5);
            }
          }
        } else if (item.kind === 'air_mancur') {
          // Air Mancur Taman (octagonal stone basin + clear glowing water + LatheGeometry tiers + animated water jets & ripples)
          const rad = Math.min(w, d) * 0.48;
          const basinH = 0.44;

          // Octagonal paved plaza skirt
          const plazaGeo = new THREE.CylinderGeometry(rad * 1.12, rad * 1.16, 0.06, 8);
          decorTempGeos.push(plazaGeo);
          const plaza = new THREE.Mesh(plazaGeo, getMat('#b8b0a2', 0.72));
          plaza.position.set(0, 0.03, 0);
          plaza.receiveShadow = true;
          g.add(plaza);

          // Hollow octagonal stone basin wall (outer wall -> raised coping rim -> inner wall -> recessed floor)
          const outerR = rad;
          const innerR = rad * 0.84;
          const basinProfile = [
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(outerR * 1.03, 0.0),
            new THREE.Vector2(outerR, basinH),
            new THREE.Vector2(outerR * 1.02, basinH + 0.09),
            new THREE.Vector2(innerR * 0.99, basinH + 0.09),
            new THREE.Vector2(innerR, basinH + 0.01),
            new THREE.Vector2(innerR * 0.96, 0.14),
            new THREE.Vector2(0.0, 0.14),
          ];
          const basinWallGeo = new THREE.LatheGeometry(basinProfile, 8);
          decorTempGeos.push(basinWallGeo);
          const basinWall = new THREE.Mesh(basinWallGeo, getMat('#dbd5c9', 0.48));
          basinWall.position.set(0, 0.05, 0);
          basinWall.castShadow = true;
          basinWall.receiveShadow = true;
          g.add(basinWall);

          // Decorative bright outer rim molding matching the 8-sided basin
          const rimGeo = new THREE.TorusGeometry(rad * 0.94, 0.085, 8, 8);
          decorTempGeos.push(rimGeo);
          const rim = new THREE.Mesh(rimGeo, getMat('#efeae0', 0.38));
          rim.rotation.x = Math.PI / 2;
          rim.rotation.z = Math.PI / 8;
          rim.position.set(0, basinH + 0.12, 0);
          rim.castShadow = true;
          g.add(rim);

          // Deep turquoise tiled basin floor (clearly visible inside the hollow basin)
          const poolBaseGeo = new THREE.CylinderGeometry(innerR * 0.96, innerR * 0.95, 0.04, 8);
          decorTempGeos.push(poolBaseGeo);
          const poolBase = new THREE.Mesh(poolBaseGeo, getMat('#0e7fa3', 0.42));
          poolBase.rotation.y = Math.PI / 8;
          poolBase.position.set(0, 0.22, 0);
          poolBase.receiveShadow = true;
          g.add(poolBase);

          // Crystal-clear shimmering blue water surface filling the basin right below the rim
          const fWaterMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color('#1dbef0'),
            emissive: new THREE.Color('#1194cc'),
            emissiveIntensity: 0.22,
            roughness: 0.06,
            metalness: 0.16,
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
          });
          waterGlowMats.push(fWaterMat);
          decorTempMats.push(fWaterMat);
          const poolWaterGeo = new THREE.CylinderGeometry(innerR * 0.98, innerR * 0.98, 0.06, 8);
          decorTempGeos.push(poolWaterGeo);
          const poolWater = new THREE.Mesh(poolWaterGeo, fWaterMat);
          poolWater.rotation.y = Math.PI / 8;
          poolWater.position.set(0, basinH + 0.02, 0);
          poolWater.renderOrder = 1;
          g.add(poolWater);

          // Matching blue water pools inside both upper marble pedestal bowls
          const lowerBowlWaterGeo = new THREE.CylinderGeometry(0.66, 0.62, 0.04, 16);
          decorTempGeos.push(lowerBowlWaterGeo);
          const lowerBowlWater = new THREE.Mesh(lowerBowlWaterGeo, fWaterMat);
          lowerBowlWater.position.set(0, basinH + 0.72, 0);
          lowerBowlWater.renderOrder = 1;
          g.add(lowerBowlWater);

          const upperBowlWaterGeo = new THREE.CylinderGeometry(0.39, 0.36, 0.04, 14);
          decorTempGeos.push(upperBowlWaterGeo);
          const upperBowlWater = new THREE.Mesh(upperBowlWaterGeo, fWaterMat);
          upperBowlWater.position.set(0, basinH + 1.18, 0);
          upperBowlWater.renderOrder = 1;
          g.add(upperBowlWater);

          // Sculpted 2-tier LatheGeometry marble pedestal
          const tierProfile = [
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(0.36, 0.0),
            new THREE.Vector2(0.3, 0.16),
            new THREE.Vector2(0.18, 0.34),
            new THREE.Vector2(0.22, 0.62),
            new THREE.Vector2(0.68, 0.72),
            new THREE.Vector2(0.76, 0.84),
            new THREE.Vector2(0.68, 0.86),
            new THREE.Vector2(0.2, 0.76),
            new THREE.Vector2(0.15, 1.12),
            new THREE.Vector2(0.42, 1.2),
            new THREE.Vector2(0.48, 1.29),
            new THREE.Vector2(0.4, 1.31),
            new THREE.Vector2(0.12, 1.22),
            new THREE.Vector2(0.07, 1.48),
            new THREE.Vector2(0.0, 1.48),
          ];
          const latheGeo = new THREE.LatheGeometry(tierProfile, 16);
          decorTempGeos.push(latheGeo);
          const pedestal = new THREE.Mesh(latheGeo, getMat('#ede8de', 0.38, 0.05));
          pedestal.position.set(0, basinH - 0.12, 0);
          pedestal.castShadow = true;
          pedestal.receiveShadow = true;
          g.add(pedestal);

          // Brass nozzle finial
          const nozzle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.035, 0.07, 0.18, 10),
            getMat('#d4a742', 0.22, 0.85),
          );
          nozzle.position.set(0, basinH + 1.42, 0);
          g.add(nozzle);

          // Animated top plume + 4 arcing side water jets + falling droplets + ripples
          const jetMat = new THREE.MeshBasicMaterial({
            color: 0xe6fbff,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
          });
          decorTempMats.push(jetMat);
          const jets: THREE.Mesh[] = [];
          const topPlumeGeo = new THREE.CylinderGeometry(0.03, 0.12, 0.72, 10);
          decorTempGeos.push(topPlumeGeo);
          const topPlume = new THREE.Mesh(topPlumeGeo, jetMat);
          topPlume.position.set(0, basinH + 1.84, 0);
          g.add(topPlume);
          jets.push(topPlume);

          const drops: Array<{ mesh: THREE.Mesh; angle: number; phase: number; radius: number; speed: number }> = [];
          const dropGeo = new THREE.SphereGeometry(0.055, 6, 5);
          decorTempGeos.push(dropGeo);
          for (let di = 0; di < 16; di++) {
            const dMesh = new THREE.Mesh(dropGeo, jetMat);
            dMesh.position.set(0, basinH + 1.6, 0);
            g.add(dMesh);
            drops.push({
              mesh: dMesh,
              angle: (di / 16) * Math.PI * 2,
              phase: (di % 4) * 0.25 + (di / 16) * 0.18,
              radius: di % 2 === 0 ? rad * 0.62 : rad * 0.34,
              speed: di % 2 === 0 ? 1.15 : 1.45,
            });
          }

          const rippleMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.52,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          decorTempMats.push(rippleMat);
          const ripples: THREE.Mesh[] = [];
          for (let ri = 0; ri < 3; ri++) {
            const rGeo = new THREE.RingGeometry(0.28, 0.36, 20);
            decorTempGeos.push(rGeo);
            const rMesh = new THREE.Mesh(rGeo, rippleMat);
            rMesh.rotation.x = -Math.PI / 2;
            rMesh.position.set(0, basinH + 0.06, 0);
            rMesh.renderOrder = 2;
            g.add(rMesh);
            ripples.push(rMesh);
          }

          fountainAnims.push({ jets, ripples, drops, baseY: basinH + 0.04 });

          // Corner terracotta flower pots around basin skirt
          for (let ci = 0; ci < 4; ci++) {
            const ang = (ci / 4) * Math.PI * 2 + Math.PI / 4;
            const px = Math.cos(ang) * (rad * 1.15);
            const pz = Math.sin(ang) * (rad * 1.15);
            const pot = new THREE.Mesh(
              new THREE.CylinderGeometry(0.18, 0.13, 0.24, 8),
              getMat('#b96742', 0.62),
            );
            pot.position.set(px, 0.14, pz);
            pot.castShadow = true;
            g.add(pot);
            addBox(g, 0.24, 0.18, 0.24, '#3e8442', px, 0.24, pz, true, 0.55);
            addBox(g, 0.14, 0.12, 0.14, ci % 2 === 0 ? '#f43f5e' : '#facc15', px, 0.4, pz, false);
          }
        } else if (item.kind === 'jembatan_kayu') {
          // Jembatan Kayu Lengkung (arched timber planks + stone steps + safety rails + corner lanterns)
          const bLen = Math.max(2.4, w);
          const bDep = Math.max(1.4, d);
          const plankCount = Math.max(10, Math.floor(bLen * 3.8));

          // Stone abutments at both ends
          for (const side of [-1, 1] as const) {
            addBox(g, 0.42, 0.26, bDep + 0.16, '#968f83', side * (bLen / 2 - 0.18), 0, 0, true, 0.72);
          }

          // Arched side stringer beams
          for (const sideZ of [-1, 1] as const) {
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(-bLen / 2 + 0.1, 0.2, sideZ * (bDep / 2 - 0.12)),
              new THREE.Vector3(-bLen * 0.24, 0.56, sideZ * (bDep / 2 - 0.12)),
              new THREE.Vector3(0, 0.72, sideZ * (bDep / 2 - 0.12)),
              new THREE.Vector3(bLen * 0.24, 0.56, sideZ * (bDep / 2 - 0.12)),
              new THREE.Vector3(bLen / 2 - 0.1, 0.2, sideZ * (bDep / 2 - 0.12)),
            ]);
            const beamGeo = new THREE.TubeGeometry(curve, 18, 0.085, 6, false);
            decorTempGeos.push(beamGeo);
            const beam = new THREE.Mesh(beamGeo, getMat('#5f3c24', 0.62));
            beam.castShadow = true;
            g.add(beam);

            // Upper handrail curved smoothly above deck
            const railCurve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(-bLen / 2 + 0.16, 0.96, sideZ * (bDep / 2 - 0.09)),
              new THREE.Vector3(-bLen * 0.24, 1.32, sideZ * (bDep / 2 - 0.09)),
              new THREE.Vector3(0, 1.48, sideZ * (bDep / 2 - 0.09)),
              new THREE.Vector3(bLen * 0.24, 1.32, sideZ * (bDep / 2 - 0.09)),
              new THREE.Vector3(bLen / 2 - 0.16, 0.96, sideZ * (bDep / 2 - 0.09)),
            ]);
            const railGeo = new THREE.TubeGeometry(railCurve, 18, 0.055, 6, false);
            decorTempGeos.push(railGeo);
            const rail = new THREE.Mesh(railGeo, getMat('#7b4e2f', 0.56));
            rail.castShadow = true;
            g.add(rail);

            // Vertical handrail posts + corner lantern caps
            for (const f of [-0.46, -0.23, 0, 0.23, 0.46]) {
              const px = f * bLen;
              const archY = 0.24 + Math.cos(f * Math.PI) * 0.48;
              addBox(g, 0.11, 0.78, 0.11, '#5a3822', px, archY, sideZ * (bDep / 2 - 0.09), true, 0.6);
              if (Math.abs(f) > 0.4) {
                const capBulb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), lampBulbMat);
                capBulb.position.set(px, archY + 0.86, sideZ * (bDep / 2 - 0.09));
                g.add(capBulb);
                addBox(g, 0.22, 0.06, 0.22, '#2d3138', px, archY + 0.94, sideZ * (bDep / 2 - 0.09), false, 0.45);
              }
            }
          }

          // Individual timber planks following the arch
          for (let pi = 0; pi < plankCount; pi++) {
            const t = pi / (plankCount - 1) - 0.5;
            const px = t * (bLen - 0.36);
            const archY = 0.24 + Math.cos(t * Math.PI) * 0.48;
            const slope = -Math.sin(t * Math.PI) * 0.48 * Math.PI / bLen;
            const plank = new THREE.Mesh(
              new THREE.BoxGeometry((bLen / plankCount) * 0.84, 0.075, bDep - 0.16),
              getMat(pi % 2 === 0 ? '#9c683d' : '#8a5934', 0.68),
            );
            plank.position.set(px, archY + 0.04, 0);
            plank.rotation.z = Math.atan(slope);
            plank.castShadow = true;
            plank.receiveShadow = true;
            g.add(plank);
          }
        } else if (item.kind === 'gazebo') {
          // Gazebo / Saung Baca (stone plinth + wooden pillars + joglo shingle roof + benches + reading table + hanging lantern)
          const gw = Math.max(3.0, w);
          const gd = Math.max(3.0, d);
          const floorH = 0.32;

          // Raised stone plinth with timber floor deck & entry step
          addBox(g, gw, floorH, gd, '#9d9588', 0, 0, 0, true, 0.72);
          addBox(g, gw - 0.24, 0.08, gd - 0.24, '#8f5d38', 0, floorH, 0, true, 0.62);
          addBox(g, 1.5, 0.16, 0.44, '#b5ada0', 0, 0, gd / 2 + 0.18, true, 0.68);

          // 4 main carved pillars with decorative stone bases & corner braces
          const colX = gw / 2 - 0.42;
          const colZ = gd / 2 - 0.42;
          const colH = 2.45;
          for (const sx of [-1, 1] as const) {
            for (const sz of [-1, 1] as const) {
              addBox(g, 0.34, 0.24, 0.34, '#c7bfb2', sx * colX, floorH + 0.06, sz * colZ, true, 0.62);
              addBox(g, 0.22, colH, 0.22, '#623c24', sx * colX, floorH + 0.28, sz * colZ, true, 0.56);
              // Railing skirt on left/right/back edges
              if (sz === -1) {
                addBox(g, 0.1, 0.58, 0.1, '#6c4429', sx * colX, floorH + 0.28, 0, false, 0.56);
              }
            }
          }
          // Back & side wooden benches inside
          addBox(g, gw - 1.0, 0.11, 0.52, '#a36b3e', 0, floorH + 0.46, -colZ + 0.28, true, 0.55);
          addBox(g, 0.52, 0.11, gd - 1.3, '#a36b3e', -colX + 0.28, floorH + 0.46, -0.1, true, 0.55);
          addBox(g, 0.52, 0.11, gd - 1.3, '#a36b3e', colX - 0.28, floorH + 0.46, -0.1, true, 0.55);
          // Backrest rail
          addBox(g, gw - 0.84, 0.1, 0.09, '#623c24', 0, floorH + 0.86, -colZ, true, 0.56);
          addBox(g, 0.09, 0.1, gd - 0.84, '#623c24', -colX, floorH + 0.86, 0, true, 0.56);
          addBox(g, 0.09, 0.1, gd - 0.84, '#623c24', colX, floorH + 0.86, 0, true, 0.56);

          // Low wooden reading table with colorful open books
          addBox(g, 1.35, 0.1, 0.9, '#7a4a2a', 0, floorH + 0.58, 0.15, true, 0.52);
          addBox(g, 0.1, 0.52, 0.1, '#52301b', -0.5, floorH + 0.08, -0.18, false);
          addBox(g, 0.1, 0.52, 0.1, '#52301b', 0.5, floorH + 0.08, -0.18, false);
          addBox(g, 0.1, 0.52, 0.1, '#52301b', -0.5, floorH + 0.08, 0.48, false);
          addBox(g, 0.1, 0.52, 0.1, '#52301b', 0.5, floorH + 0.08, 0.48, false);
          addBox(g, 0.34, 0.06, 0.26, '#e04f3e', -0.26, floorH + 0.68, 0.12, false, 0.5);
          addBox(g, 0.3, 0.06, 0.24, '#2f72ba', 0.22, floorH + 0.68, 0.22, false, 0.5);
          addBox(g, 0.14, 0.12, 0.14, '#f8f3e8', 0.34, floorH + 0.68, -0.1, false, 0.3);

          // Roof beam frame + tiered joglo terracotta roof
          const eavesY = floorH + colH + 0.2;
          addBox(g, gw + 0.18, 0.16, gd + 0.18, '#54331d', 0, eavesY - 0.06, 0, true, 0.58);
          const lowerRoofGeo = new THREE.ConeGeometry(Math.max(gw, gd) * 0.78, 1.05, 4);
          decorTempGeos.push(lowerRoofGeo);
          const lowerRoof = new THREE.Mesh(lowerRoofGeo, getMat('#b65336', 0.66));
          lowerRoof.rotation.y = Math.PI / 4;
          lowerRoof.position.set(0, eavesY + 0.55, 0);
          lowerRoof.castShadow = true;
          lowerRoof.receiveShadow = true;
          g.add(lowerRoof);

          const upperRoofGeo = new THREE.ConeGeometry(Math.max(gw, gd) * 0.38, 0.92, 4);
          decorTempGeos.push(upperRoofGeo);
          const upperRoof = new THREE.Mesh(upperRoofGeo, getMat('#9a3f28', 0.62));
          upperRoof.rotation.y = Math.PI / 4;
          upperRoof.position.set(0, eavesY + 1.24, 0);
          upperRoof.castShadow = true;
          g.add(upperRoof);

          // Decorative brass roof finial
          const finial = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 8), getMat('#d4a742', 0.25, 0.85));
          finial.position.set(0, eavesY + 1.82, 0);
          g.add(finial);

          // Hanging warm lantern inside ceiling
          const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), getMat('#2c3038', 0.5));
          cord.position.set(0, eavesY - 0.18, 0);
          g.add(cord);
          const gzBulb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), lampBulbMat);
          gzBulb.position.set(0, eavesY - 0.44, 0);
          g.add(gzBulb);
          const gzHalo = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), lampHaloMat);
          gzHalo.position.set(0, eavesY - 0.44, 0);
          g.add(gzHalo);
        } else if (item.kind === 'pergola') {
          // Pergola Tanaman Rambat (stone-base white pillars + timber slats + vines & bougainvillea blossoms + garden benches)
          const pw = Math.max(3.0, w);
          const pd = Math.max(1.8, d);
          const colH = 2.35;

          // Subtle paver base
          addBox(g, pw, 0.05, pd, '#cdc5b6', 0, 0, 0, false, 0.78);

          for (const sx of [-1, 1] as const) {
            for (const sz of [-1, 1] as const) {
              const px = sx * (pw / 2 - 0.28);
              const pz = sz * (pd / 2 - 0.22);
              addBox(g, 0.34, 0.32, 0.34, '#aca497', px, 0.04, pz, true, 0.68);
              addBox(g, 0.2, colH, 0.2, '#f1ece2', px, 0.36, pz, true, 0.52);
            }
          }

          // Main longitudinal beams & transverse slats
          for (const sz of [-1, 1] as const) {
            addBox(g, pw + 0.32, 0.16, 0.16, '#6e4527', 0, colH + 0.26, sz * (pd / 2 - 0.22), true, 0.56);
          }
          const slatCount = Math.max(6, Math.floor(pw * 1.9));
          for (let si = 0; si < slatCount; si++) {
            const sx = -pw / 2 + 0.15 + (si / (slatCount - 1)) * (pw - 0.3);
            addBox(g, 0.1, 0.12, pd + 0.34, '#845534', sx, colH + 0.42, 0, true, 0.58);
          }

          // Lush climbing vines & bougainvillea flower clusters across rafters
          const blossomPalette = ['#e11d74', '#ec4899', '#a855f7', '#f43f5e'];
          for (let vi = 0; vi < Math.max(10, Math.floor(pw * 3)); vi++) {
            const vx = -pw / 2 + 0.35 + ((vi * 1.37) % Math.max(0.8, pw - 0.7));
            const vz = (((vi * 0.53) % 1) - 0.5) * (pd - 0.1);
            const green = vi % 2 === 0 ? '#3e7c3a' : '#539947';
            const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + (vi % 3) * 0.06, 0), getMat(green, 0.68));
            leaf.scale.set(1.2, 0.62, 1.0);
            leaf.position.set(vx, colH + 0.54, vz);
            leaf.castShadow = true;
            g.add(leaf);
            if (vi % 2 === 0) {
              const fl = new THREE.Mesh(
                new THREE.SphereGeometry(0.13, 7, 6),
                getMat(blossomPalette[vi % blossomPalette.length], 0.52),
              );
              fl.position.set(vx + 0.12, colH + 0.66, vz + 0.08);
              g.add(fl);
            }
            if (vi % 5 === 0) {
              // Hanging vine tendril
              addBox(g, 0.12, 0.56, 0.12, '#4d8d41', vx, colH - 0.06, vz > 0 ? pd / 2 - 0.12 : -(pd / 2 - 0.12), false, 0.65);
            }
          }

          // Two wooden benches tucked neatly beneath the shade
          for (const bx of [-pw * 0.24, pw * 0.24]) {
            addBox(g, 1.32, 0.09, 0.44, '#9a653a', bx, 0.42, 0, true, 0.55);
            addBox(g, 0.1, 0.4, 0.36, '#48423c', bx - 0.52, 0.05, 0, false);
            addBox(g, 0.1, 0.4, 0.36, '#48423c', bx + 0.52, 0.05, 0, false);
          }
        } else if (item.kind === 'monumen') {
          // Tugu / Monumen Prestasi (stepped marble plinth + brass open book & globe + circular flower bed)
          const rad = Math.min(w, d) * 0.48;
          const bedGeo = new THREE.CylinderGeometry(rad, rad * 1.04, 0.2, 6);
          decorTempGeos.push(bedGeo);
          const bed = new THREE.Mesh(bedGeo, getMat('#4b8543', 0.68));
          bed.position.set(0, 0.1, 0);
          bed.receiveShadow = true;
          g.add(bed);

          // Curb stones around flower bed
          const mCurbGeo = new THREE.TorusGeometry(rad * 0.96, 0.09, 6, 6);
          decorTempGeos.push(mCurbGeo);
          const mCurb = new THREE.Mesh(mCurbGeo, getMat('#d2ccc0', 0.55));
          mCurb.rotation.x = Math.PI / 2;
          mCurb.position.set(0, 0.19, 0);
          g.add(mCurb);

          // Marigolds ringing the monument base
          for (let mi = 0; mi < 12; mi++) {
            const ang = (mi / 12) * Math.PI * 2;
            const mx = Math.cos(ang) * (rad * 0.72);
            const mz = Math.sin(ang) * (rad * 0.72);
            addBox(g, 0.16, 0.14, 0.16, mi % 2 === 0 ? '#f59e0b' : '#f43f5e', mx, 0.2, mz, false, 0.5);
          }

          // Stepped marble plinth & brass plaque
          addBox(g, 1.32, 0.24, 1.32, '#e2ddd2', 0, 0.18, 0, true, 0.45);
          addBox(g, 0.94, 1.05, 0.94, '#ede8df', 0, 0.42, 0, true, 0.36);
          const plaqueMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.68, 0.44, 0.06),
            getMat('#d4a742', 0.28, 0.78),
          );
          plaqueMesh.position.set(0, 0.94, 0.48);
          g.add(plaqueMesh);
          addBox(g, 1.06, 0.12, 1.06, '#cfcac0', 0, 1.46, 0, true, 0.38);

          // Brass sculpture: sculpted pedestal ring + globe + crowning star
          const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.22, 12), getMat('#c89c3b', 0.26, 0.85));
          sBase.position.set(0, 1.68, 0);
          sBase.castShadow = true;
          g.add(sBase);

          // Open book wings
          const bookMat = getMat('#fffcf5', 0.4);
          const leftPage = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.32), bookMat);
          leftPage.position.set(-0.2, 1.84, 0);
          leftPage.rotation.z = 0.28;
          g.add(leftPage);
          const rightPage = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.32), bookMat);
          rightPage.position.set(0.2, 1.84, 0);
          rightPage.rotation.z = -0.28;
          g.add(rightPage);

          // Globe floating on brass cradle
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), getMat('#2c7fb8', 0.25, 0.35));
          globe.position.set(0, 2.26, 0);
          globe.castShadow = true;
          g.add(globe);
          const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 6, 20), getMat('#d4a742', 0.22, 0.88));
          orbit.rotation.x = 0.55;
          orbit.rotation.y = 0.4;
          orbit.position.set(0, 2.26, 0);
          g.add(orbit);
          const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), getMat('#facc15', 0.18, 0.9));
          star.position.set(0, 2.74, 0);
          g.add(star);
        }

        const hitHeight =
          item.kind === 'gerbang'
            ? 5.2
            : item.kind === 'gazebo'
              ? 4.6
              : item.kind === 'monumen' || item.kind === 'pergola'
                ? 3.1
                : item.kind === 'pohon'
                  ? 3.3
                  : item.kind === 'tiang_bendera'
                    ? 4.8
                    : item.kind === 'lampu_taman' || item.kind === 'parkir_sepeda'
                      ? 2.6
                      : item.kind === 'air_mancur'
                        ? 2.4
                        : item.kind === 'jembatan_kayu'
                          ? 1.7
                          : item.kind === 'papan_nama'
                            ? 2.2
                            : item.kind === 'pagar'
                              ? 1.7
                              : item.kind === 'bedeng_bunga' || item.kind === 'tong_sampah' || item.kind === 'gorong_gorong'
                                ? 0.9
                                : item.kind === 'jalan' ||
                                    item.kind === 'lapangan_bola' ||
                                    item.kind === 'lapangan_basket' ||
                                    item.kind === 'lapangan_voli' ||
                                    item.kind === 'lapangan_upacara' ||
                                    item.kind === 'kolam_ikan' ||
                                    item.kind === 'taman'
                                  ? 0.55
                                  : 3.4;
        const hitBox = new THREE.Mesh(
          new THREE.BoxGeometry(w, hitHeight, d),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hitBox.position.set(0, hitHeight / 2, 0);
        hitBox.userData.campusItemId = item.id;
        g.add(hitBox);
        dragTargets.push(hitBox);

        return g;
      }

      // Shared Molded LEGO Minifigure Geometries (Zero-GC reuse across all teachers & students)
      const legoHeadLatheGeo = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.098, 0.0),
          new THREE.Vector2(0.098, 0.042),
          new THREE.Vector2(0.142, 0.048),
          new THREE.Vector2(0.184, 0.075),
          new THREE.Vector2(0.196, 0.115),
          new THREE.Vector2(0.196, 0.315),
          new THREE.Vector2(0.184, 0.355),
          new THREE.Vector2(0.145, 0.382),
          new THREE.Vector2(0.102, 0.388),
          new THREE.Vector2(0.102, 0.452),
          new THREE.Vector2(0.094, 0.46),
          new THREE.Vector2(0.068, 0.46),
          new THREE.Vector2(0.068, 0.432),
          new THREE.Vector2(0.0, 0.432),
        ],
        24,
      );

      const legoFaceCylGeo = new THREE.CylinderGeometry(
        0.2025,
        0.2025,
        0.228,
        32,
        1,
        true,
        -Math.PI * 0.42,
        Math.PI * 0.84,
      );

      const legoTorsoShape = new THREE.Shape();
      legoTorsoShape.moveTo(-0.22, 0);
      legoTorsoShape.lineTo(0.22, 0);
      legoTorsoShape.lineTo(0.172, 0.44);
      legoTorsoShape.lineTo(0.145, 0.465);
      legoTorsoShape.lineTo(-0.145, 0.465);
      legoTorsoShape.lineTo(-0.172, 0.44);
      legoTorsoShape.closePath();

      const legoTorsoGeo = new THREE.ExtrudeGeometry(legoTorsoShape, {
        depth: 0.2,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      legoTorsoGeo.translate(0, 0, -0.1);

      const legoTorsoPlateShape = new THREE.Shape();
      legoTorsoPlateShape.moveTo(-0.194, 0.012);
      legoTorsoPlateShape.lineTo(0.194, 0.012);
      legoTorsoPlateShape.lineTo(0.15, 0.424);
      legoTorsoPlateShape.lineTo(-0.15, 0.424);
      legoTorsoPlateShape.closePath();

      const legoTorsoPlateGeo = new THREE.ShapeGeometry(legoTorsoPlateShape);
      {
        const pos = legoTorsoPlateGeo.attributes.position;
        const uv = legoTorsoPlateGeo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          uv.setXY(i, (px + 0.194) / 0.388, (py - 0.012) / 0.412);
        }
        uv.needsUpdate = true;
      }

      const makeSkirtGeo = (height: number, bottomHalfW: number) => {
        const s = new THREE.Shape();
        s.moveTo(-bottomHalfW, -height);
        s.lineTo(bottomHalfW, -height);
        s.lineTo(0.205, 0);
        s.lineTo(-0.205, 0);
        s.closePath();
        const geo = new THREE.ExtrudeGeometry(s, {
          depth: 0.21,
          bevelEnabled: true,
          bevelThickness: 0.012,
          bevelSize: 0.012,
          bevelSegments: 2,
        });
        geo.translate(0, 0, -0.105);
        return geo;
      };
      const legoLongSkirtGeo = makeSkirtGeo(0.41, 0.248);
      const legoShortSkirtGeo = makeSkirtGeo(0.32, 0.244);

      const legoClawGeo = new THREE.TorusGeometry(0.064, 0.025, 10, 16, Math.PI * 1.45);
      const legoClawCapGeo = new THREE.SphereGeometry(0.025, 8, 8);

      const legoShoeHeelGeo = new THREE.BoxGeometry(0.18, 0.09, 0.16);
      const legoShoeToeGeo = new THREE.CylinderGeometry(0.088, 0.09, 0.09, 10);
      const legoPleatGeo = new THREE.BoxGeometry(0.014, 0.29, 0.015);
      const legoKneeCylGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.06, 8);
      const legoSockCylGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.08, 8);
      const legoAnkleGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.08, 8);
      const legoShortSegGeo = new THREE.BoxGeometry(0.18, 0.21, 0.2);
      const legoShortKneeGeo = new THREE.BoxGeometry(0.155, 0.1, 0.17);
      const legoShortSockGeo = new THREE.BoxGeometry(0.16, 0.12, 0.175);
      const legoFullLegGeo = new THREE.BoxGeometry(0.18, 0.42, 0.2);
      const legoStripeGeo = new THREE.BoxGeometry(0.02, 0.4, 0.045);
      const legoHipGeo = new THREE.BoxGeometry(0.42, 0.095, 0.22);

      // Authentic LEGO Minifigure Builder (Teachers, Kepsek, PJOK, and SD Merah-Putih Students!)
      function buildLegoMinifigure(opts: {
        uniform: LegoUniformType;
        hairColor: string;
        hijab: boolean;
        female: boolean;
        glasses: boolean;
        scale: number;
        rightProp?: 'book' | 'pen' | 'pencil' | 'stopwatch' | 'soccer' | 'broom' | 'none';
        leftProp?: 'handbag_black' | 'handbag_red' | 'clipboard' | 'watering_can' | 'none';
        backpackColor?: string;
      }) {
        const group = new THREE.Group();
        group.scale.setScalar(opts.scale);

        const hips = new THREE.Group();
        group.add(hips);

        const yellowMat = getMat('#f6cf1a', 0.30, 0.04); // Classic glossy LEGO yellow skin
        const hairMat = getMat(opts.hairColor, 0.42, 0.03);

        const legsColor =
          opts.uniform === 'khaki' || opts.uniform === 'kepsek'
            ? '#bfa171'
            : opts.uniform === 'korpri'
              ? '#18253d'
              : opts.uniform === 'pgri'
                ? '#1a1c22'
                : opts.uniform === 'pjok'
                  ? '#1b355a'
                  : opts.uniform === 'penjaga'
                    ? '#2f3742'
                    : '#b82420'; // SD Merah-Putih skirt/shorts

        const isSkirt =
          opts.female &&
          (opts.uniform === 'korpri' || opts.uniform === 'pgri' || opts.uniform === 'sd_girl');
        const isShortSkirt = isSkirt && opts.uniform === 'sd_girl' && !opts.hijab;
        const isShorts = opts.uniform === 'sd_boy';

        const legsMat = getMat(legsColor, 0.36, 0.04);
        const shoeMat = getMat(
          opts.uniform === 'khaki' || opts.uniform === 'kepsek' || opts.uniform === 'penjaga'
            ? '#4a2e1b'
            : '#18191f',
          0.32,
          0.06,
        );
        const sockMat = getMat('#f8fafc', 0.42, 0.02);

        const addRoundedShoe = (parent: THREE.Object3D, yPos: number) => {
          const heel = new THREE.Mesh(legoShoeHeelGeo, shoeMat);
          heel.position.set(0, yPos, 0.0);
          const toe = new THREE.Mesh(legoShoeToeGeo, shoeMat);
          toe.position.set(0, yPos, 0.075);
          parent.add(heel, toe);
        };

        const makeLeg = (offsetX: number, isLeft: boolean) => {
          const legPivot = new THREE.Group();
          legPivot.position.set(offsetX, 0.52, 0);

          if (isSkirt) {
            if (isLeft) {
              // Single solid flared A-line LEGO skirt piece (pivots cleanly when sitting!)
              const skirtMesh = new THREE.Mesh(
                isShortSkirt ? legoShortSkirtGeo : legoLongSkirtGeo,
                legsMat,
              );
              skirtMesh.position.set(-offsetX, 0, 0);
              skirtMesh.castShadow = true;
              legPivot.add(skirtMesh);

              if (isShortSkirt) {
                // Pleat shadow lines for SD pleated skirt
                const pleatMat = getMat('#901a17', 0.45);
                for (const px of [-0.14, -0.05, 0.05, 0.14]) {
                  const pleat = new THREE.Mesh(legoPleatGeo, pleatMat);
                  pleat.position.set(px - offsetX, -0.17, 0.118);
                  legPivot.add(pleat);
                }
              }
            }
            // Ankles/socks + rounded LEGO shoes underneath skirt
            if (isShortSkirt) {
              const knee = new THREE.Mesh(legoKneeCylGeo, yellowMat);
              knee.position.set(0, -0.34, 0);
              const sock = new THREE.Mesh(legoSockCylGeo, sockMat);
              sock.position.set(0, -0.4, 0);
              legPivot.add(knee, sock);
            } else {
              const ankle = new THREE.Mesh(legoAnkleGeo, yellowMat);
              ankle.position.set(0, -0.41, 0);
              legPivot.add(ankle);
            }
            addRoundedShoe(legPivot, -0.475);
          } else if (isShorts) {
            // Red SD shorts + bare yellow knee + white sock + black rounded shoe
            const shortSeg = new THREE.Mesh(legoShortSegGeo, legsMat);
            shortSeg.position.set(0, -0.105, 0);
            shortSeg.castShadow = true;
            const knee = new THREE.Mesh(legoShortKneeGeo, yellowMat);
            knee.position.set(0, -0.26, 0);
            const sock = new THREE.Mesh(legoShortSockGeo, sockMat);
            sock.position.set(0, -0.37, 0);
            legPivot.add(shortSeg, knee, sock);
            addRoundedShoe(legPivot, -0.475);
          } else {
            const leg = new THREE.Mesh(legoFullLegGeo, legsMat);
            leg.position.set(0, -0.21, 0);
            leg.castShadow = true;
            legPivot.add(leg);
            if (opts.uniform === 'pjok') {
              // Red vertical tracksuit stripe on outer leg
              const stripe = new THREE.Mesh(legoStripeGeo, getMat('#cc3232', 0.4));
              stripe.position.set(isLeft ? -0.088 : 0.088, -0.21, 0);
              legPivot.add(stripe);
            }
            addRoundedShoe(legPivot, -0.475);
          }

          hips.add(legPivot);
          return legPivot;
        };
        const leftLeg = makeLeg(-0.105, true);
        const rightLeg = makeLeg(0.105, false);

        // LEGO Hip T-brick
        const hipBrick = new THREE.Mesh(legoHipGeo, legsMat);
        hipBrick.position.set(0, 0.545, 0);
        hips.add(hipBrick);

        // Molded Trapezoid LEGO Torso + Uniform Graphic Plate
        const torsoBaseColor =
          opts.uniform === 'khaki' || opts.uniform === 'kepsek'
            ? '#bfa171'
            : opts.uniform === 'korpri'
              ? '#1f478a'
              : opts.uniform === 'pgri'
                ? '#f6f5f0'
                : opts.uniform === 'pjok'
                  ? '#1b355a'
                  : opts.uniform === 'penjaga'
                    ? '#2c6e58'
                    : '#f8fafc';
        const torsoBaseMat = getMat(torsoBaseColor, 0.34, 0.04);

        const torso = new THREE.Mesh(legoTorsoGeo, torsoBaseMat);
        torso.position.set(0, 0.585, 0);
        torso.castShadow = true;
        hips.add(torso);

        const torsoTex = getLegoTorsoTexture(opts.uniform, opts.female);
        const torsoPlateMat = new THREE.MeshStandardMaterial({
          map: torsoTex,
          transparent: true,
          depthWrite: false,
          roughness: 0.34,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const torsoPlate = new THREE.Mesh(legoTorsoPlateGeo, torsoPlateMat);
        torsoPlate.position.set(0, 0.585, 0.1185);
        torsoPlate.castShadow = false;
        torsoPlate.receiveShadow = false;
        torsoPlate.renderOrder = 2;
        hips.add(torsoPlate);

        // Optional molded red LEGO school backpack for SD students
        if (opts.backpackColor) {
          const bpMat = getMat(opts.backpackColor, 0.38, 0.03);
          const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.14), bpMat);
          packBody.position.set(0, 0.78, -0.17);
          packBody.castShadow = true;
          const packTop = new THREE.Mesh(
            new THREE.CylinderGeometry(0.07, 0.07, 0.34, 12),
            bpMat,
          );
          packTop.rotation.z = Math.PI / 2;
          packTop.position.set(0, 0.96, -0.17);
          const packPocket = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.16, 0.05),
            getMat('#991b1b', 0.4),
          );
          packPocket.position.set(0, 0.71, -0.245);
          hips.add(packBody, packTop, packPocket);
        }

        // Curved Molded LEGO Arms + Thick C-Claw Hands + Handheld Props
        const isSdStudent = opts.uniform === 'sd_boy' || opts.uniform === 'sd_girl';
        const upperArmColor = isSdStudent ? '#f8fafc' : torsoBaseColor;
        const forearmColor = isSdStudent ? '#f6cf1a' : torsoBaseColor;
        const upperArmMat = getMat(upperArmColor, 0.34, 0.04);
        const forearmMat = getMat(forearmColor, 0.32, 0.04);

        const makeArm = (offsetX: number, isRight: boolean) => {
          const armPivot = new THREE.Group();
          armPivot.position.set(offsetX, 0.975, 0);

          // Rounded LEGO shoulder socket
          const shoulder = new THREE.Mesh(
            new THREE.SphereGeometry(0.064, 12, 10),
            upperArmMat,
          );
          armPivot.add(shoulder);

          // Slightly flared outward upper arm
          const upperArm = new THREE.Mesh(
            new THREE.CylinderGeometry(0.056, 0.062, 0.17, 12),
            upperArmMat,
          );
          upperArm.rotation.z = isRight ? 0.18 : -0.18;
          upperArm.position.set(isRight ? 0.018 : -0.018, -0.08, 0);
          upperArm.castShadow = true;
          armPivot.add(upperArm);

          // Elbow joint
          const elbow = new THREE.Mesh(
            new THREE.SphereGeometry(0.06, 10, 10),
            upperArmMat,
          );
          elbow.position.set(isRight ? 0.032 : -0.032, -0.158, 0);
          armPivot.add(elbow);

          // Slightly forward-curved forearm
          const forearm = new THREE.Mesh(
            new THREE.CylinderGeometry(0.058, 0.054, 0.15, 12),
            forearmMat,
          );
          forearm.rotation.x = -0.2;
          forearm.position.set(isRight ? 0.032 : -0.032, -0.225, 0.016);
          forearm.castShadow = true;
          armPivot.add(forearm);

          if (opts.uniform === 'pjok') {
            // Red & white stripe down outer PJOK sleeve
            const sStripe = new THREE.Mesh(
              new THREE.BoxGeometry(0.018, 0.25, 0.04),
              getMat('#cc3232', 0.4),
            );
            sStripe.position.set(isRight ? 0.086 : -0.086, -0.14, 0.005);
            armPivot.add(sStripe);
          }

          // Yellow wrist peg
          const wrist = new THREE.Mesh(
            new THREE.CylinderGeometry(0.036, 0.036, 0.065, 10),
            yellowMat,
          );
          wrist.rotation.x = -0.2;
          wrist.position.set(isRight ? 0.032 : -0.032, -0.31, 0.034);
          armPivot.add(wrist);

          // Iconic thick LEGO C-claw hand with rounded tips
          const handAnchor = new THREE.Group();
          handAnchor.position.set(isRight ? 0.032 : -0.032, -0.375, 0.048);
          handAnchor.rotation.x = -0.2;
          const claw = new THREE.Mesh(legoClawGeo, yellowMat);
          claw.rotation.y = Math.PI / 2;
          claw.rotation.z = -Math.PI * 0.72;
          claw.castShadow = true;
          handAnchor.add(claw);
          for (const tipAngle of [0, Math.PI * 1.45]) {
            const a = tipAngle - Math.PI * 0.72;
            const cap = new THREE.Mesh(legoClawCapGeo, yellowMat);
            cap.position.set(0, Math.sin(a) * 0.064, Math.cos(a) * 0.064);
            handAnchor.add(cap);
          }
          armPivot.add(handAnchor);

          // Right-hand & Left-hand Props matching the 3 reference images!
          if (isRight) {
            if (opts.rightProp === 'pen') {
              const penGroup = new THREE.Group();
              penGroup.rotation.x = Math.PI * 0.35;
              const body = new THREE.Mesh(
                new THREE.CylinderGeometry(0.016, 0.012, 0.26, 8),
                getMat('#22252b', 0.28, 0.4),
              );
              const tip = new THREE.Mesh(
                new THREE.ConeGeometry(0.012, 0.045, 8),
                getMat('#cbd5e1', 0.25, 0.7),
              );
              tip.position.y = -0.15;
              tip.rotation.x = Math.PI;
              penGroup.add(body, tip);
              handAnchor.add(penGroup);
            } else if (opts.rightProp === 'pencil') {
              const pencilGroup = new THREE.Group();
              pencilGroup.rotation.x = Math.PI * 0.34;
              const wood = new THREE.Mesh(
                new THREE.CylinderGeometry(0.022, 0.022, 0.22, 6),
                getMat('#eab308', 0.38),
              );
              const tip = new THREE.Mesh(
                new THREE.ConeGeometry(0.022, 0.055, 6),
                getMat('#f3d299', 0.45),
              );
              tip.position.y = 0.135;
              const lead = new THREE.Mesh(
                new THREE.ConeGeometry(0.008, 0.022, 6),
                getMat('#1e2026', 0.4),
              );
              lead.position.y = 0.165;
              const eraser = new THREE.Mesh(
                new THREE.CylinderGeometry(0.022, 0.022, 0.035, 8),
                getMat('#f472b6', 0.48),
              );
              eraser.position.y = -0.125;
              pencilGroup.add(wood, tip, lead, eraser);
              handAnchor.add(pencilGroup);
            } else if (opts.rightProp === 'book') {
              const book = new THREE.Group();
              book.position.set(0, -0.02, 0.05);
              book.rotation.x = 0.2;
              const cover = new THREE.Mesh(
                new THREE.BoxGeometry(0.075, 0.24, 0.18),
                getMat('#c49b6c', 0.45),
              );
              const pages = new THREE.Mesh(
                new THREE.BoxGeometry(0.058, 0.22, 0.165),
                getMat('#f8f5ee', 0.55),
              );
              pages.position.set(0, 0, 0.008);
              cover.castShadow = true;
              book.add(cover, pages);
              handAnchor.add(book);
            } else if (opts.rightProp === 'stopwatch') {
              const sw = new THREE.Group();
              sw.position.set(0, -0.04, 0.03);
              const watch = new THREE.Mesh(
                new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14),
                getMat('#1f2229', 0.32, 0.2),
              );
              watch.rotation.z = Math.PI / 2;
              const strap = new THREE.Mesh(
                new THREE.TorusGeometry(0.085, 0.012, 6, 14),
                getMat('#1f2229', 0.45),
              );
              strap.rotation.y = Math.PI / 2;
              strap.position.y = -0.095;
              sw.add(watch, strap);
              handAnchor.add(sw);
            } else if (opts.rightProp === 'soccer') {
              const ball = new THREE.Mesh(
                new THREE.SphereGeometry(0.135, 16, 14),
                new THREE.MeshStandardMaterial({
                  map: getSoccerBallTexture(),
                  roughness: 0.4,
                  metalness: 0.04,
                }),
              );
              ball.position.set(0.03, 0.03, 0.07);
              ball.castShadow = true;
              handAnchor.add(ball);
            } else if (opts.rightProp === 'broom') {
              // Sapu ijuk / Indonesian yard broom held by Penjaga Sekolah
              const broomGroup = new THREE.Group();
              broomGroup.position.set(0.02, -0.1, 0.08);
              broomGroup.rotation.x = 0.25;
              const stick = new THREE.Mesh(
                new THREE.CylinderGeometry(0.022, 0.022, 1.05, 8),
                getMat('#b07d44', 0.52),
              );
              stick.position.y = 0.06;
              stick.castShadow = true;
              const collar = new THREE.Mesh(
                new THREE.CylinderGeometry(0.055, 0.036, 0.08, 8),
                getMat('#dc2626', 0.45),
              );
              collar.position.y = -0.44;
              const bristles = new THREE.Mesh(
                new THREE.ConeGeometry(0.14, 0.28, 10),
                getMat('#c49d56', 0.8),
              );
              bristles.position.y = -0.58;
              bristles.scale.set(1.25, 1.0, 0.48);
              bristles.castShadow = true;
              broomGroup.add(stick, collar, bristles);
              handAnchor.add(broomGroup);
            }
          } else {
            if (opts.leftProp === 'handbag_black' || opts.leftProp === 'handbag_red') {
              const bagColor = opts.leftProp === 'handbag_red' ? '#b91c1c' : '#1b1d24';
              const bag = new THREE.Group();
              bag.position.set(-0.02, -0.14, 0.01);
              const body = new THREE.Mesh(
                new THREE.BoxGeometry(0.11, 0.16, 0.21),
                getMat(bagColor, 0.34, 0.06),
              );
              body.castShadow = true;
              const handle = new THREE.Mesh(
                new THREE.TorusGeometry(0.052, 0.014, 8, 14, Math.PI),
                getMat(bagColor, 0.34),
              );
              handle.rotation.y = Math.PI / 2;
              handle.position.y = 0.08;
              const clasp = new THREE.Mesh(
                new THREE.BoxGeometry(0.016, 0.032, 0.038),
                getMat('#e3b23c', 0.25, 0.7),
              );
              clasp.position.set(-0.056, 0.015, 0);
              bag.add(body, handle, clasp);
              handAnchor.add(bag);
            } else if (opts.leftProp === 'clipboard') {
              const cb = new THREE.Group();
              cb.position.set(-0.01, -0.01, 0.06);
              cb.rotation.x = 0.25;
              const board = new THREE.Mesh(
                new THREE.BoxGeometry(0.035, 0.25, 0.19),
                getMat('#b07d50', 0.46),
              );
              const sheet = new THREE.Mesh(
                new THREE.BoxGeometry(0.012, 0.2, 0.155),
                getMat('#f8fafc', 0.55),
              );
              sheet.position.set(-0.016, -0.01, 0);
              const clip = new THREE.Mesh(
                new THREE.BoxGeometry(0.03, 0.038, 0.065),
                getMat('#cbd5e1', 0.25, 0.7),
              );
              clip.position.set(-0.015, 0.11, 0);
              board.castShadow = true;
              cb.add(board, sheet, clip);
              handAnchor.add(cb);
            } else if (opts.leftProp === 'watering_can') {
              // Gembor / watering can for Penjaga Sekolah garden care
              const can = new THREE.Group();
              can.position.set(-0.03, -0.1, 0.08);
              const body = new THREE.Mesh(
                new THREE.CylinderGeometry(0.11, 0.125, 0.2, 10),
                getMat('#16a34a', 0.4),
              );
              body.castShadow = true;
              const spout = new THREE.Mesh(
                new THREE.CylinderGeometry(0.018, 0.032, 0.24, 8),
                getMat('#15803d', 0.42),
              );
              spout.position.set(0, 0.03, 0.17);
              spout.rotation.x = 0.85;
              const rose = new THREE.Mesh(
                new THREE.SphereGeometry(0.036, 8, 8),
                getMat('#facc15', 0.35),
              );
              rose.position.set(0, 0.1, 0.26);
              const handle = new THREE.Mesh(
                new THREE.TorusGeometry(0.09, 0.015, 6, 12, Math.PI),
                getMat('#15803d', 0.42),
              );
              handle.rotation.y = Math.PI / 2;
              handle.position.y = 0.09;
              can.add(body, spout, rose, handle);
              handAnchor.add(can);
            }
          }

          hips.add(armPivot);
          return armPivot;
        };
        const leftArm = makeArm(-0.23, false);
        const rightArm = makeArm(0.23, true);

        // Authentic Lathed LEGO Head + Curved Cylindrical Face Decal + Sculpted Hair / Hijab
        const headGroup = new THREE.Group();
        headGroup.position.set(0, 1.05, 0);
        hips.add(headGroup);

        const headMesh = new THREE.Mesh(legoHeadLatheGeo, yellowMat);
        headMesh.castShadow = true;
        headGroup.add(headMesh);

        const faceTex = getLegoFaceTexture(opts.female, opts.glasses);
        const faceMat = new THREE.MeshStandardMaterial({
          map: faceTex,
          transparent: true,
          roughness: 0.28,
          metalness: 0.02,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const faceCyl = new THREE.Mesh(legoFaceCylGeo, faceMat);
        faceCyl.position.set(0, 0.22, 0);
        faceCyl.castShadow = false;
        faceCyl.receiveShadow = false;
        faceCyl.renderOrder = 3;
        headGroup.add(faceCyl);

        if (opts.hijab) {
          const hijabColor = opts.uniform === 'pgri' ? '#e7dcc1' : '#f7f5f0';
          const hijabMat = getMat(hijabColor, 0.36, 0.03);

          // Top crown dome (ends at y ~ 0.30, cleanly above eyebrows & glasses)
          const hoodTop = new THREE.Mesh(
            new THREE.SphereGeometry(0.234, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.45),
            hijabMat,
          );
          hoodTop.position.set(0, 0.268, -0.012);
          hoodTop.castShadow = true;

          // Back & side hijab wrap (open 130° in front facing +Z so face is completely clear)
          const hoodWrap = new THREE.Mesh(
            new THREE.CylinderGeometry(
              0.228,
              0.236,
              0.27,
              20,
              1,
              false,
              Math.PI * 0.36,
              Math.PI * 1.28,
            ),
            hijabMat,
          );
          hoodWrap.position.set(0, 0.175, -0.012);
          hoodWrap.castShadow = true;

          // Curved forehead hijab arch framing the top of the yellow face
          const browArch = new THREE.Mesh(
            new THREE.TorusGeometry(0.188, 0.034, 10, 20, Math.PI * 0.86),
            hijabMat,
          );
          browArch.rotation.z = Math.PI * 0.07;
          browArch.rotation.x = -0.38;
          browArch.position.set(0, 0.285, 0.055);
          headGroup.add(hoodTop, hoodWrap, browArch);

          // Curved cheek-framing hijab side drapes
          for (const side of [-1, 1]) {
            const cheek = new THREE.Mesh(
              new THREE.CylinderGeometry(0.058, 0.072, 0.26, 12),
              hijabMat,
            );
            cheek.position.set(side * 0.175, 0.165, 0.052);
            cheek.rotation.z = side * -0.08;
            headGroup.add(cheek);
          }

          // Smooth draped shawl collar resting over shoulders
          const shawlRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.172, 0.055, 12, 22),
            hijabMat,
          );
          shawlRing.rotation.x = Math.PI / 2 - 0.14;
          shawlRing.scale.set(1.12, 0.96, 0.85);
          shawlRing.position.set(0, 0.032, 0.008);
          shawlRing.castShadow = true;
          headGroup.add(shawlRing);
        } else if (!opts.female) {
          // Sculpted Male Hair (rounded crown dome + side-swept bangs + back nape + sideburns)
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.214, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.47),
            hairMat,
          );
          dome.position.set(0, 0.268, -0.012);
          dome.castShadow = true;

          const backCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.206, 0.194, 0.19, 16, 1, false, Math.PI * 0.45, Math.PI * 1.1),
            hairMat,
          );
          backCap.position.set(0, 0.195, -0.012);

          const swoop = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 10), hairMat);
          swoop.scale.set(1.36, 0.46, 0.72);
          swoop.position.set(0.018, 0.375, 0.115);
          swoop.rotation.set(-0.22, 0, -0.08);
          swoop.castShadow = true;

          headGroup.add(dome, backCap, swoop);
          for (const side of [-1, 1]) {
            const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.11, 0.065), hairMat);
            sideburn.position.set(side * 0.186, 0.25, 0.035);
            headGroup.add(sideburn);
          }
          if (opts.uniform === 'penjaga') {
            // Distinctive dark-emerald peaked cap for Penjaga Sekolah
            const capMat = getMat('#1f5a44', 0.42);
            const capDome = new THREE.Mesh(
              new THREE.SphereGeometry(0.228, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
              capMat,
            );
            capDome.position.set(0, 0.305, 0);
            capDome.castShadow = true;
            const capBand = new THREE.Mesh(
              new THREE.CylinderGeometry(0.228, 0.228, 0.045, 18),
              getMat('#f5b731', 0.4),
            );
            capBand.position.set(0, 0.312, 0);
            const capVisor = new THREE.Mesh(
              new THREE.CylinderGeometry(0.18, 0.20, 0.03, 14, 1, false, -Math.PI * 0.5, Math.PI),
              getMat('#163f30', 0.42),
            );
            capVisor.position.set(0, 0.305, 0.175);
            capVisor.rotation.x = 0.08;
            capVisor.scale.set(1.05, 1.0, 0.85);
            headGroup.add(capDome, capBand, capVisor);
          }
        } else if (opts.uniform === 'pjok') {
          // Sculpted Female PJOK Hair with high back bun (matching Image 1 left)
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.215, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.47),
            hairMat,
          );
          dome.position.set(0, 0.268, -0.015);
          dome.castShadow = true;

          const backCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.208, 0.196, 0.21, 16, 1, false, Math.PI * 0.45, Math.PI * 1.1),
            hairMat,
          );
          backCap.position.set(0, 0.195, -0.015);

          const bun = new THREE.Mesh(new THREE.SphereGeometry(0.108, 14, 12), hairMat);
          bun.position.set(0, 0.425, -0.145);
          bun.castShadow = true;

          headGroup.add(dome, backCap, bun);
          for (const side of [-1, 1]) {
            const bang = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8), hairMat);
            bang.scale.set(1.05, 0.44, 0.65);
            bang.position.set(side * 0.09, 0.368, 0.128);
            bang.rotation.z = side * -0.25;
            headGroup.add(bang);
          }
        } else {
          // Sculpted Female Wavy Bob (KORPRI) / Smooth Bob with Red Clips (SD Girl)
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.218, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.47),
            hairMat,
          );
          dome.position.set(0, 0.268, -0.016);
          dome.castShadow = true;

          const backCurtain = new THREE.Mesh(new THREE.SphereGeometry(0.222, 18, 14), hairMat);
          backCurtain.scale.set(1.05, 1.04, 0.72);
          backCurtain.position.set(0, 0.185, -0.1);
          backCurtain.castShadow = true;

          headGroup.add(dome, backCurtain);

          for (const side of [-1, 1]) {
            const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), hairMat);
            sideLock.scale.set(0.78, 1.65, 0.92);
            sideLock.position.set(side * 0.194, 0.165, 0.004);
            sideLock.rotation.z = side * 0.1;
            sideLock.castShadow = true;

            const bang = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 8), hairMat);
            bang.scale.set(1.02, 0.44, 0.65);
            bang.position.set(side * 0.088, 0.368, 0.13);
            bang.rotation.z = side * -0.22;
            headGroup.add(sideLock, bang);

            if (opts.uniform === 'sd_girl') {
              // Red hair clips (jepit merah) matching Image 3 left
              const clip = new THREE.Mesh(
                new THREE.CapsuleGeometry(0.016, 0.048, 4, 8),
                getMat('#d92d20', 0.32),
              );
              clip.rotation.z = side * 0.72;
              clip.position.set(side * 0.145, 0.348, 0.175);
              headGroup.add(clip);
            }
          }
        }

        return { group, hips, headGroup, leftArm, rightArm, leftLeg, rightLeg };
      }

      function buildDeskInsideBuilding(parent: THREE.Group, teacher: TeacherProfile) {
        const x = teacher.deskX;
        const z = teacher.deskZ;
        const f = teacher.deskFacing;

        addBox(parent, 1.38, 0.07, 0.75, '#d9b482', x, 0.74, z, true, 0.48);
        addBox(parent, 0.06, 0.62, 0.06, '#4a453e', x - 0.6, 0.12, z - 0.28, false);
        addBox(parent, 0.06, 0.62, 0.06, '#4a453e', x + 0.6, 0.12, z - 0.28, false);
        addBox(parent, 0.06, 0.62, 0.06, '#4a453e', x - 0.6, 0.12, z + 0.28, false);
        addBox(parent, 0.06, 0.62, 0.06, '#4a453e', x + 0.6, 0.12, z + 0.28, false);

        const chairZ = z + f * 0.72;
        addBox(parent, 0.46, 0.07, 0.44, teacher.outfitColor, x, 0.45, chairZ, true, 0.48);
        addBox(parent, 0.06, 0.32, 0.06, '#4a453e', x, 0.13, chairZ, false);
        addBox(parent, 0.44, 0.4, 0.07, teacher.outfitColor, x, 0.52, chairZ + f * 0.19, true, 0.48);

        const monZ = z - f * 0.16;
        addBox(parent, 0.16, 0.04, 0.12, '#36322d', x, 0.81, monZ, false);
        addBox(parent, 0.06, 0.14, 0.06, '#36322d', x, 0.85, monZ, false);
        addBox(parent, 0.78, 0.46, 0.05, '#2a2622', x, 0.96, monZ, true, 0.4);

        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d')!;
        const texture = configureCanvasTex(new THREE.CanvasTexture(canvas));

        const screenMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.7, 0.39),
          new THREE.MeshBasicMaterial({ map: texture }),
        );
        screenMesh.position.set(x, 1.19, monZ + f * 0.028);
        screenMesh.rotation.y = f > 0 ? 0 : Math.PI;
        screenMesh.userData.monitorTeacherId = teacher.id;
        parent.add(screenMesh);
        monitorClickables.push(screenMesh);

        monitors.push({
          teacherId: teacher.id,
          canvas,
          ctx,
          texture,
          mesh: screenMesh,
          lastSignature: '',
        });
      }

      function buildFish(colorHex: string) {
        const fg = new THREE.Group();
        addBox(fg, 0.24, 0.1, 0.1, colorHex, 0, 0, 0, false);
        addBox(fg, 0.1, 0.12, 0.04, '#ffffff', -0.14, 0, 0, false);
        return fg;
      }

      function spawnStudentsAndSports(items: CampusItem[], targetCount: number) {
        studentRuntimes = [];
        fishRuntimes = [];
        soccerBalls.length = 0;
        basketBalls.length = 0;
        volleyBalls.length = 0;
        sportsBallsRoot.clear();

        const maxStudents = Math.max(0, Math.min(60, Math.round(targetCount)));

        const addStudent = (cfg: {
          uniform: 'sd_girl' | 'sd_boy';
          hairColor: string;
          hijab: boolean;
          female: boolean;
          glasses: boolean;
          scale: number;
          rightProp: 'book' | 'pencil' | 'none';
          leftProp: 'handbag_red' | 'none';
          backpackColor?: string;
          activity: StudentRuntime['activity'];
          itemId: string;
          localX: number;
          localZ: number;
          angle: number;
          seed: number;
        }) => {
          if (studentRuntimes.length >= maxStudents) return;
          const s = buildLegoMinifigure({
            uniform: cfg.uniform,
            hairColor: cfg.hairColor,
            hijab: cfg.hijab,
            female: cfg.female,
            glasses: cfg.glasses,
            scale: cfg.scale,
            rightProp: cfg.rightProp,
            leftProp: cfg.leftProp,
            backpackColor: cfg.backpackColor,
          });
          const anchorItem = campusItemMap.get(cfg.itemId);
          const initWorld = anchorItem
            ? localToWorld(anchorItem, cfg.localX, cfg.localZ)
            : { wx: cfg.localX, wz: cfg.localZ, rad: 0 };
          s.group.position.set(
            initWorld.wx,
            anchorItem?.kind === 'kelas' ? 0.14 : 0.08,
            initWorld.wz,
          );
          s.group.rotation.y = cfg.angle + initWorld.rad;
          actorsRoot.add(s.group);
          studentRuntimes.push({
            ...s,
            activity: cfg.activity,
            itemId: cfg.itemId,
            localX: cfg.localX,
            localZ: cfg.localZ,
            angle: cfg.angle,
            seed: cfg.seed,
            wx: initWorld.wx,
            wz: initWorld.wz,
            curAngle: cfg.angle + initWorld.rad,
          });
        };

        // 1. Sports balls + initial soccer/basket/volley players
        items
          .filter((c) => c.kind === 'lapangan_bola')
          .forEach((field, fIdx) => {
            if (fIdx > 1) return;
            const ball = new THREE.Mesh(
              new THREE.SphereGeometry(0.22, 12, 12),
              getMat('#ffffff', 0.45, 0.05),
            );
            ball.castShadow = true;
            sportsBallsRoot.add(ball);
            soccerBalls.push({ mesh: ball, fieldId: field.id, phase: fIdx * 1.4 });

            for (let i = 0; i < 4; i++) {
              const isGirl = i % 2 === 1;
              addStudent({
                uniform: isGirl ? 'sd_girl' : 'sd_boy',
                hairColor: '#2d1c12',
                hijab: i === 3,
                female: isGirl,
                glasses: i === 0,
                scale: 0.72,
                rightProp: 'none',
                leftProp: 'none',
                activity: 'soccer',
                itemId: field.id,
                localX: (i - 1.5) * 2.1,
                localZ: i % 2 === 0 ? -1.4 : 1.4,
                angle: 0,
                seed: i * 1.7 + fIdx * 3.1,
              });
            }
          });

        items
          .filter((c) => c.kind === 'lapangan_basket')
          .forEach((court, cIdx) => {
            if (cIdx > 1) return;
            const bBall = new THREE.Mesh(
              new THREE.SphereGeometry(0.21, 12, 12),
              getMat('#e06824', 0.5, 0.02),
            );
            bBall.castShadow = true;
            sportsBallsRoot.add(bBall);
            basketBalls.push({ mesh: bBall, courtId: court.id, phase: cIdx * 2 });

            for (let i = 0; i < 2; i++) {
              const isGirl = i === 1;
              addStudent({
                uniform: isGirl ? 'sd_girl' : 'sd_boy',
                hairColor: '#2d1c12',
                hijab: isGirl,
                female: isGirl,
                glasses: false,
                scale: 0.72,
                rightProp: 'none',
                leftProp: 'none',
                activity: 'basket',
                itemId: court.id,
                localX: i === 0 ? -1.8 : 1.8,
                localZ: 0.4,
                angle: 0,
                seed: 10 + i * 2.4,
              });
            }
          });

        items
          .filter((c) => c.kind === 'lapangan_voli')
          .forEach((court, cIdx) => {
            if (cIdx > 0) return;
            const vBall = new THREE.Mesh(
              new THREE.SphereGeometry(0.2, 12, 12),
              getMat('#f5d742', 0.45, 0.02),
            );
            vBall.castShadow = true;
            sportsBallsRoot.add(vBall);
            volleyBalls.push({ mesh: vBall, courtId: court.id, phase: 0.5 });

            for (let i = 0; i < 2; i++) {
              const isGirl = i === 0;
              addStudent({
                uniform: isGirl ? 'sd_girl' : 'sd_boy',
                hairColor: '#2d1c12',
                hijab: false,
                female: isGirl,
                glasses: isGirl,
                scale: 0.72,
                rightProp: 'none',
                leftProp: 'none',
                activity: 'volley',
                itemId: court.id,
                localX: i === 0 ? -1.8 : 1.8,
                localZ: i === 0 ? -0.5 : 0.5,
                angle: i === 0 ? Math.PI / 2 : -Math.PI / 2,
                seed: 20 + i * 1.9,
              });
            }
          });

        // 2. Kantin & Upacara playing students
        const kantin = items.find((c) => c.kind === 'kantin');
        if (kantin) {
          for (let i = 0; i < 2; i++) {
            const isGirl = i === 0;
            addStudent({
              uniform: isGirl ? 'sd_girl' : 'sd_boy',
              hairColor: '#362216',
              hijab: isGirl,
              female: isGirl,
              glasses: true,
              scale: 0.72,
              rightProp: isGirl ? 'book' : 'pencil',
              leftProp: isGirl ? 'handbag_red' : 'none',
              backpackColor: '#b82924',
              activity: 'play',
              itemId: kantin.id,
              localX: i === 0 ? -1.1 : 1.1,
              localZ: 2.35,
              angle: Math.PI,
              seed: 30 + i * 2.2,
            });
          }
        }

        const upacara = items.find((c) => c.kind === 'lapangan_upacara');
        if (upacara) {
          for (let i = 0; i < 2; i++) {
            const isGirl = i === 1;
            addStudent({
              uniform: isGirl ? 'sd_girl' : 'sd_boy',
              hairColor: '#2d1c12',
              hijab: false,
              female: isGirl,
              glasses: i === 0,
              scale: 0.72,
              rightProp: isGirl ? 'book' : 'pencil',
              leftProp: isGirl ? 'handbag_red' : 'none',
              backpackColor: '#b82924',
              activity: 'play',
              itemId: upacara.id,
              localX: i === 0 ? -2.2 : 2.0,
              localZ: i === 0 ? 1.0 : -0.8,
              angle: 0,
              seed: 40 + i * 3.1,
            });
          }
        }

        // 3. Seated SD students inside Classrooms
        items
          .filter((c) => c.kind === 'kelas')
          .slice(0, 6)
          .forEach((kelas, kIdx) => {
            const positions: [number, number][] = [
              [-1.25, 0.55],
              [0.35, 1.65],
              [-1.25, 1.65],
              [0.35, 0.55],
            ];
            positions.slice(0, 2).forEach(([lx, lz], pIdx) => {
              const isGirl = (kIdx + pIdx) % 2 === 1;
              addStudent({
                uniform: isGirl ? 'sd_girl' : 'sd_boy',
                hairColor: '#2d1c12',
                hijab: isGirl && kIdx % 2 === 0,
                female: isGirl,
                glasses: pIdx === 0,
                scale: 0.7,
                rightProp: isGirl ? 'book' : 'pencil',
                leftProp: isGirl ? 'handbag_red' : 'none',
                backpackColor: '#b82924',
                activity: 'study',
                itemId: kelas.id,
                localX: lx,
                localZ: lz,
                angle: Math.PI,
                seed: 50 + kIdx * 4 + pIdx,
              });
            });
          });

        // 4. Fill remaining seats + extra yard/sports students if studentCount > 24 (up to 60!)
        if (studentRuntimes.length < maxStudents) {
          const extraAnchors = items.filter((c) =>
            ['lapangan_upacara', 'lapangan_bola', 'lapangan_basket', 'lapangan_voli', 'taman', 'parkir_sepeda', 'kantin'].includes(c.kind),
          );
          let idx = 0;
          while (studentRuntimes.length < maxStudents && extraAnchors.length > 0 && idx < 80) {
            const anchor = extraAnchors[idx % extraAnchors.length];
            const isGirl = idx % 2 === 0;
            const act: StudentRuntime['activity'] =
              anchor.kind === 'lapangan_bola'
                ? 'soccer'
                : anchor.kind === 'lapangan_basket'
                  ? 'basket'
                  : 'play';
            const ring = Math.floor(idx / extraAnchors.length);
            addStudent({
              uniform: isGirl ? 'sd_girl' : 'sd_boy',
              hairColor: idx % 3 === 0 ? '#3b2416' : '#26180f',
              hijab: isGirl && idx % 3 === 0,
              female: isGirl,
              glasses: idx % 5 === 0,
              scale: 0.71,
              rightProp: act === 'play' ? (isGirl ? 'book' : 'pencil') : 'none',
              leftProp: act === 'play' && isGirl ? 'handbag_red' : 'none',
              backpackColor: '#b82924',
              activity: act,
              itemId: anchor.id,
              localX: ((idx % 5) - 2) * 1.15,
              localZ: ((ring % 3) - 1) * 0.95 + (anchor.kind === 'kantin' ? 2.2 : 0),
              angle: (idx * 0.9) % (Math.PI * 2),
              seed: 100 + idx * 1.37,
            });
            idx++;
          }
        }

        // Koi fish swimming inside Kolam Ikan
        items
          .filter((c) => c.kind === 'kolam_ikan')
          .forEach((pond) => {
            const fishColors = ['#f06430', '#f5c23b', '#ffffff', '#e84838'];
            fishColors.forEach((col, i) => {
              const f = buildFish(col);
              f.position.y = 0.34;
              sportsBallsRoot.add(f);
              fishRuntimes.push({
                mesh: f,
                pondId: pond.id,
                radiusX: 0.7 + (i % 2) * 0.6,
                radiusZ: 0.5 + (i % 2) * 0.35,
                speed: 0.75 + i * 0.18,
                phase: i * 1.55,
              });
            });
          });
      }

      function rebuildColliders(items: CampusItem[]) {
        buildingColliders.length = 0;
        for (const item of items) {
          if (!WALLED_KINDS.has(item.kind)) continue;
          const doorOut = localToWorld(item, 0, item.depth / 2 + 0.95);
          const doorIn = localToWorld(item, 0, item.depth / 2 - 0.65);
          buildingColliders.push({
            id: item.id,
            item,
            halfW: item.width / 2,
            halfD: item.depth / 2,
            doorOutX: doorOut.wx,
            doorOutZ: doorOut.wz,
            doorInX: doorIn.wx,
            doorInZ: doorIn.wz,
          });
        }
      }

      function findContainingBuilding(x: number, z: number): BuildingCollider | null {
        for (const col of buildingColliders) {
          const loc = worldToLocal(col.item, x, z);
          if (Math.abs(loc.lx) <= col.halfW + 0.05 && Math.abs(loc.lz) <= col.halfD + 0.05) {
            return col;
          }
        }
        return null;
      }

      // Prevent ANY character from walking through solid walls; allow doorway corridor!
      function clampAgainstWalls(
        prevX: number,
        prevZ: number,
        nextX: number,
        nextZ: number,
      ): { x: number; z: number } {
        let rx = nextX;
        let rz = nextZ;
        const margin = 0.32;

        for (const col of buildingColliders) {
          const prevLoc = worldToLocal(col.item, prevX, prevZ);
          const nextLoc = worldToLocal(col.item, rx, rz);
          const wasInside =
            Math.abs(prevLoc.lx) < col.halfW && Math.abs(prevLoc.lz) < col.halfD;

          const inDoorChannel =
            (Math.abs(nextLoc.lx) < 0.72 && nextLoc.lz > col.halfD - 0.85) ||
            (Math.abs(prevLoc.lx) < 0.72 && prevLoc.lz > col.halfD - 0.85 && Math.abs(nextLoc.lx) < 0.72);

          if (wasInside) {
            // Inside building: keep inside walls unless exiting front doorway channel
            if (inDoorChannel) continue;
            const maxX = col.halfW - margin;
            const minZ = -col.halfD + margin;
            const maxZ = col.halfD - margin;
            const clampedX = Math.max(-maxX, Math.min(maxX, nextLoc.lx));
            const clampedZ = Math.max(minZ, Math.min(maxZ, nextLoc.lz));
            if (clampedX !== nextLoc.lx || clampedZ !== nextLoc.lz) {
              const wp = localToWorld(col.item, clampedX, clampedZ);
              rx = wp.wx;
              rz = wp.wz;
            }
          } else {
            // Outside building: block clipping into exterior walls unless entering front doorway
            if (inDoorChannel) continue;
            const outW = col.halfW + margin;
            const outD = col.halfD + margin;
            if (Math.abs(nextLoc.lx) < outW && Math.abs(nextLoc.lz) < outD) {
              // Push out along the nearest wall face
              const dLeft = Math.abs(nextLoc.lx + outW);
              const dRight = Math.abs(outW - nextLoc.lx);
              const dBack = Math.abs(nextLoc.lz + outD);
              const dFront = Math.abs(outD - nextLoc.lz);
              const minDist = Math.min(dLeft, dRight, dBack, dFront);
              let pushX = nextLoc.lx;
              let pushZ = nextLoc.lz;
              if (minDist === dLeft) pushX = -outW;
              else if (minDist === dRight) pushX = outW;
              else if (minDist === dBack) pushZ = -outD;
              else pushZ = outD;

              const wp = localToWorld(col.item, pushX, pushZ);
              rx = wp.wx;
              rz = wp.wz;
            }
          }
        }
        return { x: rx, z: rz };
      }

      const campusItemMap = new Map<string, CampusItem>();

      function rebuildCampus(items: CampusItem[], nextTeachers: TeacherProfile[]) {
        campusRoot.clear();
        actorsRoot.clear();
        campusGroupMap.clear();
        campusItemMap.clear();
        teacherClickables.length = 0;
        monitorClickables.length = 0;
        dragTargets.length = 0;
        monitors.length = 0;
        flagPivots.length = 0;
        fountainAnims.length = 0;
        culvertAnims.length = 0;
        waterGlowMats.length = 0;
        decorTempMats.forEach((m) => m.dispose());
        decorTempMats.length = 0;
        decorTempGeos.forEach((geo) => geo.dispose());
        decorTempGeos.length = 0;
        gateSigns.forEach((gs) => gs.tex.dispose());
        gateSigns.length = 0;
        signMaterials.forEach((m) => m.dispose());
        signMaterials.length = 0;
        roofMaterials.forEach((m) => m.dispose());
        roofMaterials.length = 0;
        roofEdgeLines.forEach((m) => m.dispose());
        roofEdgeLines.length = 0;
        roofMeshes.length = 0;
        teacherRuntimes = [];
        taskBoardCanvas = null;
        taskBoardCtx = null;
        taskBoardTex = null;

        for (const item of items) {
          campusItemMap.set(item.id, item);
        }

        rebuildColliders(items);

        const ordered = [
          ...items.filter((i) => i.kind === 'jalan'),
          ...items.filter((i) => i.kind !== 'jalan'),
        ];

        for (const item of ordered) {
          const group = buildCampusItemMesh(item);
          campusRoot.add(group);
          campusGroupMap.set(item.id, group);
        }

        for (const teacher of nextTeachers) {
          const uniform = resolveUniformStyle(
            teacher,
            propsRef.current.uniformTeacher,
            propsRef.current.uniformPjok,
          );
          const isPenjaga = uniform === 'penjaga';
          const bGroup =
            campusGroupMap.get(teacher.buildingId) ||
            campusGroupMap.get('b-ruang-guru') ||
            Array.from(campusGroupMap.values())[0];
          if (bGroup && !isPenjaga) {
            buildDeskInsideBuilding(bGroup, teacher);
          }

          const worldDesk = getTeacherDeskWorldTransform(teacher, items);
          const rightProp: 'book' | 'pen' | 'pencil' | 'stopwatch' | 'soccer' | 'broom' | 'none' =
            isPenjaga
              ? 'broom'
              : uniform === 'pjok'
                ? teacher.hijab
                  ? 'soccer'
                  : teacher.gender === 'male'
                    ? 'stopwatch'
                    : 'none'
                : uniform === 'kepsek' || uniform === 'khaki'
                  ? 'pen'
                  : 'book';
          const leftProp: 'handbag_black' | 'handbag_red' | 'clipboard' | 'watering_can' | 'none' =
            isPenjaga
              ? 'watering_can'
              : uniform === 'pjok'
                ? teacher.gender === 'female' && !teacher.hijab
                  ? 'clipboard'
                  : 'none'
                : teacher.gender === 'female'
                  ? 'handbag_black'
                  : 'none';

          const human = buildLegoMinifigure({
            uniform,
            hairColor: teacher.hairColor,
            hijab: teacher.hijab,
            female: teacher.gender === 'female',
            glasses: teacher.hasGlasses ?? true,
            scale: 0.94,
            rightProp,
            leftProp,
          });
          human.group.position.set(worldDesk.seatX, 0.14, worldDesk.seatZ);
          human.group.rotation.y = worldDesk.seatAngle;
          human.group.userData.teacherId = teacher.id;

          const hitBox = new THREE.Mesh(
            new THREE.BoxGeometry(0.75, 1.65, 0.75),
            new THREE.MeshBasicMaterial({ visible: false }),
          );
          hitBox.position.set(0, 0.82, 0);
          hitBox.userData.teacherId = teacher.id;
          human.group.add(hitBox);
          teacherClickables.push(hitBox);

          actorsRoot.add(human.group);
          teacherRuntimes.push({
            profile: teacher,
            ...human,
            x: worldDesk.seatX,
            z: worldDesk.seatZ,
            angle: worldDesk.seatAngle,
            targetX: worldDesk.seatX,
            targetZ: worldDesk.seatZ,
            targetAngle: worldDesk.seatAngle,
            targetBuildingId: teacher.buildingId,
            waypoints: [],
            lastRouteKey: '',
            state: 'sit',
            walkSeed: Math.random() * 100,
            nextWanderAt: 3 + Math.random() * 6,
            sayText: '',
            sayVariant: 'active',
            sayUntil: 0,
            lastStatus: '',
          });
        }

        spawnStudentsAndSports(items, propsRef.current.studentCount);

        // Position pooled night PointLights dynamically at entrance gate, nameplate, garden lamps & key rooms
        const gateAndSignAnchors = items.filter(
          (i) => i.kind === 'gerbang' || i.kind === 'papan_nama',
        );
        const lampAnchors = items.filter((i) => i.kind === 'lampu_taman');
        const roomAnchors = items.filter((i) =>
          [
            'ruang_guru',
            'ruang_kepsek',
            'ruang_tu',
            'lab',
            'pos_satpam',
            'kantin',
            'perpustakaan',
            'musholla',
            'uks',
            'aula',
            'kelas',
          ].includes(i.kind),
        );
        const fallbackAnchors: { x: number; y: number; z: number; role: 'lamp' | 'room' }[] = [
          { x: 0, y: 3.2, z: 12.5, role: 'lamp' },
          { x: -20, y: 3.2, z: -7.8, role: 'lamp' },
          { x: 0, y: 2.3, z: 1.8, role: 'room' },
          { x: 16, y: 3.2, z: -2.5, role: 'lamp' },
          { x: -16, y: 3.2, z: 4.5, role: 'lamp' },
          { x: 14, y: 3.2, z: 10.5, role: 'lamp' },
          { x: -8, y: 2.3, z: -11.0, role: 'room' },
          { x: 8, y: 2.3, z: -11.0, role: 'room' },
        ];
        const combinedAnchors: { x: number; y: number; z: number; role: 'lamp' | 'room' }[] = [
          ...gateAndSignAnchors.map((gItem) => ({
            x: gItem.x,
            y: gItem.kind === 'gerbang' ? 4.4 : 2.35,
            z: gItem.z,
            role: 'lamp' as const,
          })),
          ...lampAnchors.slice(0, 10).map((l) => ({ x: l.x, y: 2.85, z: l.z, role: 'lamp' as const })),
          ...roomAnchors.map((r) => ({
            x: r.x,
            y: r.kind === 'kantin' ? 2.25 : 2.3,
            z: r.z,
            role: 'room' as const,
          })),
        ];

        campusNightLights.forEach((pl, idx) => {
          const anchor = combinedAnchors[idx] || fallbackAnchors[idx % fallbackAnchors.length];
          pl.position.set(anchor.x, anchor.y, anchor.z);
          campusNightLightRoles[idx] = anchor.role;
          if (anchor.role === 'lamp') {
            pl.color.setHex(0xffb854);
            pl.distance = 19;
            pl.decay = 1.65;
          } else {
            pl.color.setHex(0xffd088);
            pl.distance = 13.5;
            pl.decay = 1.6;
          }
        });

        // Anchor fireflies around greenery & pond
        const natureItems = items.filter((i) =>
          ['taman', 'kolam_ikan', 'pohon', 'bedeng_bunga'].includes(i.kind),
        );
        fireflyOrigins.forEach((ff, idx) => {
          if (natureItems.length > 0) {
            const host = natureItems[idx % natureItems.length];
            ff.x = host.x + (Math.random() - 0.5) * Math.max(2.6, host.width * 0.9);
            ff.z = host.z + (Math.random() - 0.5) * Math.max(2.6, host.depth * 0.9);
          }
        });
        lastAtmosphereHour = -999;

        updateSelectionHighlight(
          propsRef.current.selectedCampusItemId,
          propsRef.current.layoutMode,
        );
      }

      function updateSelectionHighlight(selectedId: string | null, isLayout: boolean) {
        if (!isLayout || !selectedId) {
          selectionHighlight.visible = false;
          return;
        }
        const item = propsRef.current.campusItems.find((c) => c.id === selectedId);
        if (!item) {
          selectionHighlight.visible = false;
          return;
        }
        selectionHighlight.visible = true;
        selectionHighlight.position.set(item.x, 0.04, item.z);
        selectionHighlight.rotation.y = ((item.rotation || 0) * Math.PI) / 180;
        selectionHighlight.scale.set(item.width + 0.5, 1, item.depth + 0.5);
      }

      function updateMonitorsAndBoard() {
        const currentTasks = propsRef.current.tasks;
        for (const mon of monitors) {
          const activeTask = currentTasks.find(
            (t) => t.teacherId === mon.teacherId && t.status === 'active',
          );
          const reviewTask = currentTasks.find(
            (t) => t.teacherId === mon.teacherId && t.status === 'review',
          );
          const teacher = propsRef.current.teachers.find((t) => t.id === mon.teacherId);
          const status = activeTask ? 'MENYUSUN' : reviewTask ? 'REVIEW' : 'SIAP';
          const title = activeTask?.title || reviewTask?.title || teacher?.subject || 'Kurikulum Merdeka';
          const sig = `${status}|${title}|${activeTask?.activeStepLabel || ''}`;
          if (sig === mon.lastSignature) continue;
          mon.lastSignature = sig;

          const { ctx } = mon;
          ctx.fillStyle = status === 'MENYUSUN' ? '#1f2433' : status === 'REVIEW' ? '#243c30' : '#f7f3eb';
          ctx.fillRect(0, 0, 512, 256);

          ctx.fillStyle = status === 'MENYUSUN' ? '#e8634a' : status === 'REVIEW' ? '#3fae6a' : '#385747';
          drawRoundedRect(ctx, 24, 24, 210, 44, 10);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.font = '700 24px "IBM Plex Mono", monospace';
          ctx.fillText(status, 42, 54);

          ctx.fillStyle = status === 'SIAP' ? '#1e2230' : '#ffffff';
          ctx.font = '700 28px Archivo, sans-serif';
          ctx.fillText(title.slice(0, 26), 24, 122);
          if (title.length > 26) ctx.fillText(title.slice(26, 52), 24, 158);

          ctx.fillStyle = status === 'SIAP' ? '#5c554b' : '#cbd5e1';
          ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
          const sub =
            activeTask?.activeStepLabel ||
            (reviewTask ? 'Klik untuk lihat hasil modul' : 'Klik monitor untuk beri tugas');
          ctx.fillText(sub.slice(0, 38), 24, 212);

          mon.texture.needsUpdate = true;
        }

        if (taskBoardCanvas && taskBoardCtx && taskBoardTex) {
          const openTasks = currentTasks.slice(0, 5);
          const sig = openTasks.map((t) => `${t.id}:${t.status}:${t.title}`).join('|');
          if (sig !== lastTaskBoardSig) {
            lastTaskBoardSig = sig;
            const ctx = taskBoardCtx;
            ctx.fillStyle = '#fffcf5';
            ctx.fillRect(0, 0, 768, 384);
            ctx.fillStyle = '#1f2433';
            ctx.fillRect(0, 0, 768, 66);
            ctx.fillStyle = '#ffffff';
            ctx.font = '700 26px Archivo, sans-serif';
            ctx.fillText('PAPAN TUGAS & PERANGKAT AJAR SEKOLAH', 26, 44);

            if (openTasks.length === 0) {
              ctx.fillStyle = '#5c554b';
              ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
              ctx.fillText('Belum ada tugas. Klik "+ Buat Perangkat Ajar".', 26, 130);
            } else {
              openTasks.forEach((t, idx) => {
                const y = 94 + idx * 54;
                const teacher = propsRef.current.teachers.find((g) => g.id === t.teacherId);
                const badgeBg =
                  t.status === 'active'
                    ? '#e8634a'
                    : t.status === 'review'
                      ? '#385747'
                      : t.status === 'done'
                        ? '#2f4a6b'
                        : '#827c71';
                ctx.fillStyle = badgeBg;
                drawRoundedRect(ctx, 24, y, 72, 38, 8);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = '700 20px "IBM Plex Mono", monospace';
                ctx.fillText(teacher?.initials || 'GR', 42, y + 26);

                ctx.fillStyle = '#1e2230';
                ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
                ctx.fillText(t.title.slice(0, 40), 112, y + 26);
              });
            }
            taskBoardTex.needsUpdate = true;
          }
        }
      }

      let lastAtmosphereHour = -999;
      let visualHour = ((propsRef.current.clockHour % 24) + 24) % 24;
      let curNightFactor = 0;
      function applyDayNightAtmosphere(hour: number) {
        if (lastAtmosphereHour >= 0) {
          let hDiff = hour - lastAtmosphereHour;
          if (hDiff > 12) hDiff -= 24;
          if (hDiff < -12) hDiff += 24;
          if (Math.abs(hDiff) < 0.001) return;
        }
        lastAtmosphereHour = hour;
        const h = ((hour % 24) + 24) % 24;
        const nightFactor = computeNightFactor(h);
        curNightFactor = nightFactor;

        // 1. Sky Horizon & Zenith Gradients across Pagi / Siang / Sore / Malam (exact match with KecamatanDiorama3D)
        if (h < 5.0 || h >= 19.6) {
          _skyColor.copy(COL_NIGHT);
          _zenithColor.copy(ZENITH_NIGHT);
        } else if (h < 6.5) {
          const t = (h - 5.0) / 1.5;
          _skyColor.copy(COL_NIGHT).lerp(COL_DAWN, t);
          _zenithColor.copy(ZENITH_NIGHT).lerp(ZENITH_DAWN, t);
        } else if (h < 8.5) {
          const t = (h - 6.5) / 2.0;
          _skyColor.copy(COL_DAWN).lerp(COL_MORNING, t);
          _zenithColor.copy(ZENITH_DAWN).lerp(ZENITH_MORNING, t);
        } else if (h < 11.0) {
          const t = (h - 8.5) / 2.5;
          _skyColor.copy(COL_MORNING).lerp(COL_NOON, t);
          _zenithColor.copy(ZENITH_MORNING).lerp(ZENITH_NOON, t);
        } else if (h < 15.5) {
          _skyColor.copy(COL_NOON);
          _zenithColor.copy(ZENITH_NOON);
        } else if (h < 17.6) {
          const t = (h - 15.5) / 2.1;
          _skyColor.copy(COL_NOON).lerp(COL_SUNSET, t);
          _zenithColor.copy(ZENITH_NOON).lerp(ZENITH_SUNSET, t);
        } else if (h < 18.6) {
          const t = (h - 17.6) / 1.0;
          _skyColor.copy(COL_SUNSET).lerp(COL_DUSK, t);
          _zenithColor.copy(ZENITH_SUNSET).lerp(ZENITH_DUSK, t);
        } else {
          const t = (h - 18.6) / 1.0;
          _skyColor.copy(COL_DUSK).lerp(COL_NIGHT, t);
          _zenithColor.copy(ZENITH_DUSK).lerp(ZENITH_NIGHT, t);
        }

        // 2. Solar / Lunar Arc Position & Glow (exact match with KecamatanDiorama3D)
        const isDayArc = h >= 5.2 && h <= 18.8;
        if (isDayArc) {
          const dayT = (h - 5.2) / 13.6;
          const arcAngle = dayT * Math.PI;
          const dirX = Math.cos(arcAngle) * 56;
          const dirY = Math.max(11, Math.sin(arcAngle) * 58);
          const dirZ = -34 + dayT * 52;
          sun.position.set(dirX, dirY, dirZ);

          _sunSkyDir.set(Math.cos(arcAngle) * 140, Math.sin(arcAngle) * 125 - 4, -82 + dayT * 95);
          sunMesh.position.copy(_sunSkyDir);
          sunMesh.visible = true;
          sunMesh.scale.setScalar(1);
          _sunSkyDir.normalize();

          if (h < 9.5) {
            _sunColor.copy(SUN_MORNING).lerp(SUN_NOON, Math.max(0, (h - 6.0) / 3.5));
            _sunGlowColor.copy(SUN_MORNING);
          } else if (h < 15.5) {
            _sunColor.copy(SUN_NOON);
            _sunGlowColor.copy(SUN_MORNING);
          } else {
            const sunsetT = Math.min(1, (h - 15.5) / 2.2);
            _sunColor.copy(SUN_NOON).lerp(SUN_SUNSET, sunsetT);
            _sunGlowColor.copy(SUN_SUNSET);
          }
          const horizonPeak = Math.max(
            h < 8.5 ? Math.max(0, 1 - Math.abs(h - 6.4) / 1.8) : 0,
            h > 15.2 ? Math.max(0, 1 - Math.abs(h - 17.3) / 1.8) : 0,
          );
          skyDomeMat.uniforms.uSunGlowStrength.value = 0.28 + horizonPeak * 0.68;
          sunHaloMat.color.copy(_sunColor);
          sunHaloMat.opacity = (0.52 + horizonPeak * 0.35) * (1 - nightFactor * 0.65);
          sun.color.copy(_sunColor).lerp(SUN_MOON, nightFactor * 0.7);
          sun.intensity = THREE.MathUtils.lerp(1.18, 0.38, nightFactor) - horizonPeak * 0.12;
        } else {
          sun.position.set(-40, 48, -42);
          sunMesh.visible = false;
          skyDomeMat.uniforms.uSunGlowStrength.value = 0.0;
          sunHaloMat.opacity = 0.0;
          sun.color.copy(SUN_MOON);
          sun.intensity = 0.38;
        }

        // Moon & Starfield
        const moonVisible = h >= 17.2 || h <= 7.0;
        moonMesh.visible = moonVisible;
        if (moonMesh.visible) {
          const mProg = h >= 17.2 ? (h - 17.2) / 13.8 : (h + 6.8) / 13.8;
          const mArc = Math.max(0.12, Math.min(Math.PI - 0.12, mProg * Math.PI));
          moonMesh.position.set(-Math.cos(mArc) * 118, 24 + Math.sin(mArc) * 74, -98);
          moonHaloMat.opacity = nightFactor * 0.85;
        } else {
          moonHaloMat.opacity = 0;
        }

        const starOpacity = Math.max(0, (nightFactor - 0.14) / 0.86);
        starMat.opacity = starOpacity * 0.92;

        // 3. Sky Dome, Background, Fog & Environmental Balance (exact match with KecamatanDiorama3D)
        skyDomeMat.uniforms.uTopColor.value.copy(_zenithColor);
        skyDomeMat.uniforms.uHorizonColor.value.copy(_skyColor);
        skyDomeMat.uniforms.uSunDir.value.copy(_sunSkyDir);
        skyDomeMat.uniforms.uSunGlowColor.value.copy(_sunGlowColor);

        (scene.background as THREE.Color).copy(_skyColor);
        sceneFog.color.copy(_skyColor);
        const morningMist = h >= 5.5 && h <= 8.5 ? Math.max(0, 1 - Math.abs(h - 7.0) / 1.5) : 0;
        sceneFog.near = 112 - morningMist * 18 - nightFactor * 16;
        sceneFog.far = 250 - morningMist * 24 - nightFactor * 30;

        _hemiSkyColor.copy(HEMI_DAY_SKY).lerp(HEMI_NIGHT_SKY, nightFactor);
        _hemiGroundColor.copy(HEMI_DAY_GROUND).lerp(HEMI_NIGHT_GROUND, nightFactor);
        hemi.color.copy(_hemiSkyColor);
        hemi.groundColor.copy(_hemiGroundColor);
        hemi.intensity = THREE.MathUtils.lerp(0.48, 0.26, nightFactor);

        _fillColor.copy(FILL_DAY_COLOR).lerp(FILL_NIGHT_COLOR, nightFactor);
        fill.color.copy(_fillColor);
        fill.intensity = THREE.MathUtils.lerp(0.28, 0.22, nightFactor);

        scene.environmentIntensity = THREE.MathUtils.lerp(0.42, 0.14, nightFactor);
        renderer.toneMappingExposure = THREE.MathUtils.lerp(0.9, 0.8, nightFactor);

        // 4. Clouds, Valley Grass, Campus Grass & Distant Mountain Silhouettes
        const sunsetFactor = h >= 15.6 && h <= 18.4 ? Math.max(0, 1 - Math.abs(h - 17.2) / 1.4) : 0;
        const morningFactor = h >= 5.6 && h <= 8.8 ? Math.max(0, 1 - Math.abs(h - 7.2) / 1.6) : 0;

        _cloudColor.copy(CLOUD_DAY);
        if (morningFactor > 0) _cloudColor.lerp(CLOUD_DAWN, morningFactor * 0.72);
        if (sunsetFactor > 0) _cloudColor.lerp(CLOUD_SUNSET, sunsetFactor * 0.88);
        if (nightFactor > 0) _cloudColor.lerp(CLOUD_NIGHT, nightFactor * 0.92);
        cloudMat.color.copy(_cloudColor);
        cloudMat.emissive.copy(_sunColor);
        cloudMat.emissiveIntensity = 0.08 * (1 - nightFactor);
        cloudMat.opacity = THREE.MathUtils.lerp(0.84, 0.42, nightFactor);

        _valleyTint.copy(VALLEY_GRASS_NOON);
        if (morningFactor > 0) _valleyTint.lerp(VALLEY_GRASS_MORNING, morningFactor * 0.65);
        if (sunsetFactor > 0) _valleyTint.lerp(VALLEY_GRASS_SUNSET, sunsetFactor * 0.72);
        if (nightFactor > 0) _valleyTint.lerp(VALLEY_GRASS_NIGHT, nightFactor * 0.86);
        outerGroundMat.color.copy(_valleyTint);

        _grassColor.copy(GRASS_NOON);
        if (morningFactor > 0) _grassColor.lerp(GRASS_MORNING, morningFactor * 0.65);
        if (sunsetFactor > 0) _grassColor.lerp(GRASS_SUNSET, sunsetFactor * 0.72);
        if (nightFactor > 0) _grassColor.lerp(SCHOOL_GRASS_NIGHT, nightFactor * 0.86);
        grassBaseMat.color.copy(_grassColor);

        _atmosTint.setHex(0x16243d);
        foothillMats.forEach((fm, idx) => {
          _baseHillCol.setHex(foothillBaseHex[idx % foothillBaseHex.length]);
          if (sunsetFactor > 0) _baseHillCol.lerp(COL_SUNSET, sunsetFactor * 0.25);
          fm.color.copy(_baseHillCol).lerp(_atmosTint, nightFactor * 0.72);
        });
        _atmosTint.setHex(0x101c33);
        mountainMats.forEach((mm, idx) => {
          _baseHillCol.setHex(mountainBaseHex[idx % mountainBaseHex.length]);
          if (sunsetFactor > 0) _baseHillCol.lerp(COL_SUNSET, sunsetFactor * 0.34);
          mm.color.copy(_baseHillCol).lerp(_atmosTint, nightFactor * 0.76);
        });

        // Subtle morning/dusk valley haze without washing out distant hills
        const mistVisibility = Math.min(0.45, morningMist * 0.36 + sunsetFactor * 0.22 + nightFactor * 0.14);
        mistMat.color.copy(_skyColor).lerp(COL_WHITE, 0.55 * (1 - nightFactor));
        mistMat.opacity = mistVisibility * 0.48;
        for (const ml of mistLayers) {
          ml.mesh.visible = mistVisibility > 0.04;
        }

        const dayFactor = 1 - nightFactor;
        birdGroup.visible = dayFactor > 0.15;
        birdMat.opacity = Math.max(0, (dayFactor - 0.15) / 0.85) * 0.72;

        // Golden sun-motes shimmer softly in morning & afternoon golden hour
        const morningGolden = h >= 5.75 && h <= 9.25 ? Math.sin(((h - 5.75) / 3.5) * Math.PI) : 0;
        const afternoonGolden = h >= 15.25 && h <= 18.15 ? Math.sin(((h - 15.25) / 2.9) * Math.PI) : 0;
        const goldenMoteStrength = Math.max(morningGolden, afternoonGolden);
        sunDustPoints.visible = goldenMoteStrength > 0.05;
        sunDustMat.opacity = goldenMoteStrength * 0.55;

        fireflyPoints.visible = nightFactor > 0.25;
        fireflyMat.opacity = Math.max(0, (nightFactor - 0.25) / 0.75) * 0.9;

        // 5. Night & Dusk Illumination (using smoothstep identical to KecamatanDiorama3D)
        const lampIntensity = THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.76);
        const roadLightOn = lampIntensity > 0.02;
        pjuBulbMat.emissiveIntensity = 0.22 + lampIntensity * 3.1;
        pjuPoolMat.opacity = lampIntensity * 0.76;
        for (const pp of pjuPools) {
          pp.visible = roadLightOn;
        }
        carHeadMat.emissiveIntensity = 0.32 + lampIntensity * 3.1;
        carTailMat.emissiveIntensity = 0.32 + lampIntensity * 2.5;
        carBeamMat.opacity = lampIntensity * 0.76;
        const showBeams = lampIntensity > 0.03;
        for (const vb of vehicleBeams) {
          vb.visible = showBeams;
        }
        cottageWinMat.emissiveIntensity = lampIntensity * 1.9;
        dusunWinMat.emissiveIntensity = lampIntensity * 1.9;
        pedGroup.visible = 1 - nightFactor > 0.22;

        lampBulbMat.emissiveIntensity = 0.22 + lampIntensity * 4.2;
        lampHaloMat.opacity = lampIntensity * 0.62;
        lampConeMat.opacity = lampIntensity * 0.28;
        lampGroundPoolMat.opacity = lampIntensity * 0.95;
        windowMat.emissive.setHex(0xffc35c);
        windowMat.emissiveIntensity = lampIntensity * 2.1;

        const signGlow = lampIntensity * 1.05;
        for (const sm of signMaterials) {
          sm.emissiveIntensity = signGlow;
        }
        const waterGlow = 0.08 + lampIntensity * 0.52;
        for (const wm of waterGlowMats) {
          wm.emissiveIntensity = waterGlow;
        }

        const pointLampPower = lampIntensity * 15.5;
        const roomPower = lampIntensity * 9.5;
        for (let i = 0; i < campusNightLights.length; i++) {
          campusNightLights[i].intensity =
            campusNightLightRoles[i] === 'lamp' ? pointLampPower : roomPower;
        }
      }

      let transCam: THREE.Vector3 | null = null;
      let transTarget: THREE.Vector3 | null = null;
      let currentRoofOpacity = 1;

      let tourActive = false;
      let tourStops: Array<{ label: string; cam: THREE.Vector3; target: THREE.Vector3 }> = [];
      let tourIndex = 0;
      let tourTimer = 0;

      const requestSoftTransition = (camPos: THREE.Vector3, targetPos: THREE.Vector3) => {
        transCam = camPos;
        transTarget = targetPos;
      };

      const setOverviewCamera = () => {
        requestSoftTransition(new THREE.Vector3(-1, 35, 43), new THREE.Vector3(-1, 0, -1));
      };

      const focusPoint = (x: number, z: number, dist = 14) => {
        requestSoftTransition(
          new THREE.Vector3(x, dist * 0.84, z + dist * 1.12),
          new THREE.Vector3(x, 0.9, z),
        );
      };

      const emitTourState = () => {
        propsRef.current.onTourStateChange?.({
          active: tourActive,
          label: tourActive ? tourStops[tourIndex]?.label || 'Tur Sekolah 3D' : '',
          index: tourIndex,
          total: tourStops.length,
        });
      };

      const buildTourStops = () => {
        const items = propsRef.current.campusItems;
        const preferredKinds: Array<{ kind: CampusItem['kind']; labelPrefix: string; dist: number; angle: number }> = [
          { kind: 'gerbang', labelPrefix: 'Gerbang Utama & Papan Sekolah', dist: 14, angle: 0.2 },
          { kind: 'lapangan_upacara', labelPrefix: 'Lapangan Upacara & Tiang Bendera', dist: 15, angle: 0.45 },
          { kind: 'ruang_kepsek', labelPrefix: 'Ruang Kepala Sekolah', dist: 12.5, angle: -0.35 },
          { kind: 'ruang_guru', labelPrefix: 'Ruang Guru & Administrasi', dist: 14, angle: 0.35 },
          { kind: 'perpustakaan', labelPrefix: 'Perpustakaan Sekolah', dist: 13, angle: 0.4 },
          { kind: 'kelas', labelPrefix: 'Ruang Kelas Belajar', dist: 13.5, angle: -0.3 },
          { kind: 'lab', labelPrefix: 'Laboratorium IPA & Komputer', dist: 13.5, angle: 0.35 },
          { kind: 'musholla', labelPrefix: 'Musholla Sekolah', dist: 12.5, angle: -0.4 },
          { kind: 'kantin', labelPrefix: 'Kantin & Taman Siswa', dist: 12.5, angle: 0.3 },
          { kind: 'lapangan_bola', labelPrefix: 'Lapangan Olahraga & Basket', dist: 17, angle: -0.45 },
        ];
        const stops: Array<{ label: string; cam: THREE.Vector3; target: THREE.Vector3 }> = [];
        const usedIds = new Set<string>();
        for (const pref of preferredKinds) {
          const item = items.find((it) => it.kind === pref.kind && !usedIds.has(it.id));
          if (!item) continue;
          usedIds.add(item.id);
          const span = Math.max(pref.dist, Math.max(item.width, item.depth) * 1.55);
          const camX = item.x + Math.sin(pref.angle) * span * 0.78;
          const camZ = item.z + Math.cos(pref.angle) * span * 1.05;
          const camY = Math.max(7.2, span * 0.66);
          stops.push({
            label: `${pref.labelPrefix} (${item.label})`,
            cam: new THREE.Vector3(camX, camY, camZ),
            target: new THREE.Vector3(item.x, 1.2, item.z),
          });
        }
        stops.push({
          label: `Panorama Kampus ${propsRef.current.schoolName}`,
          cam: new THREE.Vector3(-1, 35, 43),
          target: new THREE.Vector3(-1, 0, -1),
        });
        return stops;
      };

      const goToTourStop = (idx: number) => {
        if (tourStops.length === 0) return;
        tourIndex = ((idx % tourStops.length) + tourStops.length) % tourStops.length;
        tourTimer = 0;
        const stop = tourStops[tourIndex];
        requestSoftTransition(stop.cam.clone(), stop.target.clone());
        emitTourState();
      };

      const startCampusTour = () => {
        tourStops = buildTourStops();
        if (tourStops.length === 0) return;
        tourActive = true;
        goToTourStop(0);
      };

      const stopCampusTour = () => {
        if (!tourActive) return;
        tourActive = false;
        transCam = null;
        transTarget = null;
        emitTourState();
      };

      const nextTourStop = () => {
        if (!tourActive) {
          startCampusTour();
          return;
        }
        goToTourStop(tourIndex + 1);
      };

      const cancelTransition = () => {
        transCam = null;
        transTarget = null;
        if (tourActive) {
          tourActive = false;
          emitTourState();
        }
      };
      controls.addEventListener('start', cancelTransition);

      rebuildCampus(propsRef.current.campusItems, propsRef.current.teachers);
      setOverviewCamera();
      if (transCam && transTarget) {
        camera.position.copy(transCam);
        controls.target.copy(transTarget);
        controls.update();
        transCam = null;
        transTarget = null;
      }

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      sceneApiRef.current = {
        camera,
        controls,
        setOverviewCamera,
        focusPoint,
        rebuildCampus,
        updateSchoolSign,
        updateSelectionHighlight,
        requestSoftTransition,
        startCampusTour,
        stopCampusTour,
        nextTourStop,
      };

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };
      let draggingItemId: string | null = null;
      let dragOffset = { x: 0, z: 0 };
      let activeDragPos = { x: 0, z: 0 };

      const setPointerFromEvent = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
        if (!propsRef.current.layoutMode) return;

        setPointerFromEvent(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(dragTargets, false);
        if (hits.length > 0) {
          const itemId = hits[0].object.userData.campusItemId as string | undefined;
          const item = propsRef.current.campusItems.find((c) => c.id === itemId);
          if (item && raycaster.ray.intersectPlane(_dragPlane, _dragHit)) {
            draggingItemId = item.id;
            dragOffset = { x: item.x - _dragHit.x, z: item.z - _dragHit.z };
            activeDragPos = { x: item.x, z: item.z };
            controls.enabled = false;
            propsRef.current.onSelectCampusItem(item.id);
            renderer.domElement.style.cursor = 'grabbing';
          }
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!draggingItemId) {
          if (propsRef.current.layoutMode) {
            setPointerFromEvent(e);
            raycaster.setFromCamera(pointer, camera);
            const hits = raycaster.intersectObjects(dragTargets, false);
            renderer.domElement.style.cursor = hits.length > 0 ? 'grab' : 'default';
          } else {
            renderer.domElement.style.cursor = 'grab';
          }
          return;
        }

        setPointerFromEvent(e);
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.ray.intersectPlane(_dragPlane, _dragHit)) {
          const rawX = _dragHit.x + dragOffset.x;
          const rawZ = _dragHit.z + dragOffset.z;
          const snappedX = Math.max(-30, Math.min(28, Math.round(rawX * 2) / 2));
          const snappedZ = Math.max(-20, Math.min(20, Math.round(rawZ * 2) / 2));
          activeDragPos = { x: snappedX, z: snappedZ };

          const grp = campusGroupMap.get(draggingItemId);
          if (grp) {
            grp.position.set(snappedX, 0, snappedZ);
          }
          selectionHighlight.position.set(snappedX, 0.04, snappedZ);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (draggingItemId) {
          const finishedId = draggingItemId;
          draggingItemId = null;
          controls.enabled = true;
          renderer.domElement.style.cursor = 'grab';
          propsRef.current.onMoveCampusItem(finishedId, activeDragPos.x, activeDragPos.z);
          return;
        }

        const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (dist > 6) return;

        setPointerFromEvent(e);
        raycaster.setFromCamera(pointer, camera);

        if (propsRef.current.layoutMode) {
          const hits = raycaster.intersectObjects(dragTargets, false);
          if (hits.length > 0) {
            propsRef.current.onSelectCampusItem(hits[0].object.userData.campusItemId);
          } else {
            propsRef.current.onSelectCampusItem(null);
          }
          return;
        }

        if (propsRef.current.teachersVisible) {
          const tHits = raycaster.intersectObjects(teacherClickables, false);
          if (tHits.length > 0) {
            propsRef.current.onSelectTeacher(tHits[0].object.userData.teacherId);
            return;
          }
        }

        const mHits = raycaster.intersectObjects(monitorClickables, false);
        if (mHits.length > 0) {
          const monTeacherId = mHits[0].object.userData.monitorTeacherId as string;
          const existingTask = propsRef.current.tasks.find(
            (t) =>
              t.teacherId === monTeacherId &&
              (t.status === 'active' || t.status === 'review'),
          );
          if (existingTask) {
            propsRef.current.onOpenTask(existingTask.id);
          } else {
            propsRef.current.onOpenTeacherTaskModal(monTeacherId);
          }
          return;
        }

        propsRef.current.onSelectTeacher(null);
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);

      const onResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', onResize);

      let frameId = 0;
      let simClock = 0;
      let prevTime = performance.now();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      let lastSimCommand: SimulationCommand | null = null;
      let prevRoofOpacity = -1;
      const labelStateCache = new Map<
        string,
        {
          opacity: string;
          sx: number;
          sy: number;
          hidden?: boolean;
          sayText?: string;
          sayVariant?: string;
          nameEl?: HTMLElement | null;
          sayEl?: HTMLElement | null;
        }
      >();

      function pickClearRowGapX(fromX: number, toX: number): number {
        const candidates = [-23.5, -14.5, -5.8, 4.8, 12.6, 23.0];
        const midRowCols = buildingColliders.filter(
          (c) => c.item.z > -11.0 && c.item.z < -4.8,
        );
        let bestX = 12.6;
        let bestCost = Infinity;
        for (const gx of candidates) {
          const blocked = midRowCols.some((c) => Math.abs(gx - c.item.x) < c.halfW + 0.65);
          if (blocked) continue;
          const cost = Math.abs(gx - fromX) + Math.abs(toX - gx);
          if (cost < bestCost) {
            bestCost = cost;
            bestX = gx;
          }
        }
        return bestX;
      }

      // Compute doorway-aware pathfinding waypoints whenever destination changes
      function planDoorwayRoute(
        rt: TeacherRuntime,
        destX: number,
        destZ: number,
        destBuildingId: string | null,
      ) {
        const key = `${destX.toFixed(2)},${destZ.toFixed(2)},${destBuildingId || 'out'}`;
        if (key === rt.lastRouteKey) return;
        rt.lastRouteKey = key;
        rt.targetX = destX;
        rt.targetZ = destZ;
        rt.targetBuildingId = destBuildingId;

        const queue: { x: number; z: number }[] = [];
        const currentCol = findContainingBuilding(rt.x, rt.z);
        const destCol = destBuildingId
          ? buildingColliders.find((c) => c.id === destBuildingId) || null
          : null;

        let curX = rt.x;
        let curZ = rt.z;

        if (currentCol && (!destCol || currentCol.id !== destCol.id)) {
          // Step out through current building's front doorway first!
          queue.push({ x: currentCol.doorInX, z: currentCol.doorInZ });
          queue.push({ x: currentCol.doorOutX, z: currentCol.doorOutZ });
          curX = currentCol.doorOutX;
          curZ = currentCol.doorOutZ;
        }

        const entryX = destCol && (!currentCol || currentCol.id !== destCol.id) ? destCol.doorOutX : destX;
        const entryZ = destCol && (!currentCol || currentCol.id !== destCol.id) ? destCol.doorOutZ : destZ;

        // If crossing between the back classroom row (z < -10.8) and main/south campus (z > -10.5), use a clear gap corridor
        if (curZ < -10.8 && entryZ > -10.5) {
          const gapX = pickClearRowGapX(curX, entryX);
          queue.push({ x: curX, z: -11.4 });
          queue.push({ x: gapX, z: -11.4 });
          queue.push({ x: gapX, z: -4.2 });
          queue.push({ x: entryX, z: -4.2 });
        } else if (curZ > -10.5 && entryZ < -10.8) {
          const gapX = pickClearRowGapX(curX, entryX);
          queue.push({ x: curX, z: -4.2 });
          queue.push({ x: gapX, z: -4.2 });
          queue.push({ x: gapX, z: -11.4 });
          queue.push({ x: entryX, z: -11.4 });
        } else if (
          (destCol && (!currentCol || currentCol.id !== destCol.id)) ||
          (currentCol && (!destCol || currentCol.id !== destCol.id) && Math.abs(curX - entryX) > 2.5)
        ) {
          const laneZ = curZ < -10.8 ? -11.4 : -4.2;
          queue.push({ x: curX, z: laneZ });
          queue.push({ x: entryX, z: laneZ });
        }

        if (destCol && (!currentCol || currentCol.id !== destCol.id)) {
          queue.push({ x: destCol.doorOutX, z: destCol.doorOutZ });
          queue.push({ x: destCol.doorInX, z: destCol.doorInZ });
        }

        queue.push({ x: destX, z: destZ });
        rt.waypoints = queue;
      }

      const tick = () => {
        const now = performance.now();
        const delta = Math.min((now - prevTime) / 1000, 0.08);
        prevTime = now;

        const {
          campusItems: curItems,
          selectedTeacherId: selId,
          cameraMode: camMode,
          paused: isPaused,
          simCommand: cmd,
          tasks: curTasks,
          transparentRoofs: wantTransparentRoof,
          hideLabels: isLabelsHidden,
          clockHour: curClockHour,
          studentsVisible: showStudents,
          teachersVisible: showTeachers,
        } = propsRef.current;

        // Smooth 24-hour wrap-around damping toward active time-of-day target (matching KecamatanDiorama3D)
        let hourDiff = curClockHour - visualHour;
        if (hourDiff > 12) hourDiff -= 24;
        if (hourDiff < -12) hourDiff += 24;
        if (Math.abs(hourDiff) > 0.002) {
          visualHour = (((visualHour + hourDiff * (1 - Math.exp(-delta * 4.5))) % 24) + 24) % 24;
        } else {
          visualHour = ((curClockHour % 24) + 24) % 24;
        }
        applyDayNightAtmosphere(visualHour);

        const targetRoofOpacity = wantTransparentRoof ? 0.14 : 1.0;
        currentRoofOpacity = THREE.MathUtils.damp(currentRoofOpacity, targetRoofOpacity, 7, delta);
        if (Math.abs(currentRoofOpacity - prevRoofOpacity) > 0.002) {
          prevRoofOpacity = currentRoofOpacity;
          const isCutaway = currentRoofOpacity < 0.7;
          for (const rMat of roofMaterials) {
            rMat.opacity = currentRoofOpacity;
            rMat.depthWrite = currentRoofOpacity > 0.85;
          }
          for (const rEdge of roofEdgeLines) {
            rEdge.opacity = currentRoofOpacity * 0.26;
          }
          for (const rMesh of roofMeshes) {
            rMesh.castShadow = !isCutaway;
            rMesh.visible = currentRoofOpacity > 0.04;
          }
        }

        if (!isPaused) {
          simClock += delta;
          for (const fp of flagPivots) {
            fp.rotation.y = Math.sin(simClock * 3.1) * 0.24;
          }
          // Animate fountain plumes, arcing droplet sprays & expanding water ripples
          for (const fa of fountainAnims) {
            for (const jet of fa.jets) {
              const pulse = 1 + Math.sin(simClock * 7.5) * 0.14;
              jet.scale.set(1 + Math.cos(simClock * 6.0) * 0.08, pulse, 1 + Math.cos(simClock * 6.0) * 0.08);
            }
            for (const d of fa.drops) {
              const u = (simClock * d.speed + d.phase) % 1;
              const dist = u * d.radius;
              const arcY = fa.baseY + 1.48 + Math.sin(u * Math.PI) * 0.65 - u * 1.46;
              d.mesh.position.set(Math.cos(d.angle) * dist, Math.max(fa.baseY, arcY), Math.sin(d.angle) * dist);
              const ds = 0.7 + (1 - u) * 0.45;
              d.mesh.scale.setScalar(ds);
            }
            fa.ripples.forEach((rip, idx) => {
              const u = (simClock * 0.65 + idx / fa.ripples.length) % 1;
              const s = 0.65 + u * 3.1;
              rip.scale.set(s, s, 1);
            });
          }
          // Animate crystal-clear culvert water surface flow strips
          for (const ca of culvertAnims) {
            for (const st of ca.strips) {
              const u = (simClock * st.speed * 0.22 + st.phase) % 1;
              st.mesh.position.x = -ca.halfSpan + u * (ca.halfSpan * 2);
              st.mesh.position.z = st.laneOffset + Math.sin(simClock * 2.4 + st.phase * 12) * 0.025;
            }
          }
        }

        updateMonitorsAndBoard();

        const cmdChanged = cmd !== lastSimCommand;
        if (cmdChanged) {
          lastSimCommand = cmd;
          for (const rt of teacherRuntimes) {
            rt.lastRouteKey = '';
            rt.nextWanderAt = 0;
          }
        }

        const ruangGuruItem = curItems.find((c) => c.kind === 'ruang_guru');
        const kantinItem = curItems.find((c) => c.kind === 'kantin');
        const upacaraItem = curItems.find((c) => c.kind === 'lapangan_upacara');
        const foundKepsekIdx = teacherRuntimes.findIndex(
          (r) =>
            r.profile.accountRole === 'kepsek' ||
            r.profile.uniformStyle === 'kepsek' ||
            /kepala\s*sekolah/i.test(r.profile.role),
        );
        const kepsekIdx = foundKepsekIdx >= 0 ? foundKepsekIdx : 0;

        // Animate Teachers with Doorway Routing & Wall Collision
        teacherRuntimes.forEach((rt, idx) => {
          rt.group.visible = showTeachers;
          if (!showTeachers) return;
          const deskWorld = getTeacherDeskWorldTransform(rt.profile, curItems);

          const isPenjagaRt =
            rt.profile.uniformStyle === 'penjaga' ||
            /penjaga|kebersihan|tukang\s*kebun|pesuruh|caraka/i.test(rt.profile.role || '');

          const activeTask = isPenjagaRt
            ? undefined
            : curTasks.find((t) => t.teacherId === rt.profile.id && t.status === 'active');
          const reviewTask = isPenjagaRt
            ? undefined
            : curTasks.find((t) => t.teacherId === rt.profile.id && t.status === 'review');
          const doneTask = isPenjagaRt
            ? undefined
            : curTasks.find((t) => t.teacherId === rt.profile.id && t.status === 'done');

          const statusKey = activeTask ? 'active' : reviewTask ? 'review' : doneTask ? 'done' : 'idle';
          if (!isPenjagaRt) {
            if (statusKey !== rt.lastStatus) {
              if (statusKey === 'active') {
                rt.sayText = activeTask?.activeStepLabel || 'Siap, kerjakan!';
                rt.sayVariant = 'drafting';
                rt.sayUntil = simClock + 999;
              } else if (statusKey === 'review') {
                rt.sayText = 'Siap direview!';
                rt.sayVariant = 'review';
                rt.sayUntil = simClock + 7;
              } else if (statusKey === 'done' && rt.lastStatus === 'review') {
                rt.sayText = 'Selesai!';
                rt.sayVariant = 'done';
                rt.sayUntil = simClock + 4;
              }
              rt.lastStatus = statusKey;
            } else if (activeTask && activeTask.activeStepLabel) {
              rt.sayText = activeTask.activeStepLabel;
              rt.sayVariant = 'drafting';
              rt.sayUntil = simClock + 999;
            }
          }

          if (draggingItemId === rt.profile.buildingId) {
            rt.x = deskWorld.seatX;
            rt.z = deskWorld.seatZ;
            rt.waypoints = [];
            rt.lastRouteKey = '';
          } else if (isPenjagaRt && cmd !== 'break' && cmd !== 'meeting') {
            if (!isPaused && simClock >= rt.nextWanderAt) {
              rt.nextWanderAt = simClock + 8.5 + Math.random() * 5.5;
              const gardenTargets = curItems.filter((c) =>
                ['taman', 'bedeng_bunga', 'pohon', 'kolam_ikan', 'air_mancur', 'pergola', 'monumen'].includes(c.kind),
              );
              const sweepTargets = curItems.filter((c) =>
                ['lapangan_upacara', 'gerbang', 'parkir_sepeda', 'kantin', 'jalan', 'gorong_gorong', 'gazebo'].includes(c.kind),
              );
              const patrolTargets = curItems.filter((c) =>
                ['pos_satpam', 'gerbang', 'lapangan_bola', 'kelas', 'perpustakaan', 'musholla', 'air_mancur', 'gorong_gorong', 'gazebo'].includes(c.kind),
              );
              const roll = Math.random();
              if (roll < 0.36 && sweepTargets.length > 0) {
                const target = sweepTargets[Math.floor(Math.random() * sweepTargets.length)];
                const pt = localToWorld(
                  target,
                  (Math.random() - 0.5) * Math.min(2.6, target.width * 0.55),
                  target.kind === 'gerbang' ? -1.4 : target.depth * 0.45 + 0.65,
                );
                planDoorwayRoute(rt, pt.wx, pt.wz, null);
                rt.targetAngle = Math.atan2(target.x - pt.wx, target.z - pt.wz);
                rt.caretakerTask = 'sweep';
                rt.sayText =
                  target.kind === 'gerbang'
                    ? 'Menyapu area gerbang...'
                    : target.kind === 'kantin'
                      ? 'Membersihkan area kantin...'
                      : 'Menyapu halaman sekolah...';
                rt.sayVariant = 'active';
                rt.sayUntil = simClock + 7.5;
              } else if (roll < 0.72 && gardenTargets.length > 0) {
                const target = gardenTargets[Math.floor(Math.random() * gardenTargets.length)];
                const isPlant = roll >= 0.54 && target.kind !== 'kolam_ikan';
                const pt = localToWorld(
                  target,
                  (Math.random() - 0.5) * Math.min(1.6, target.width * 0.4),
                  target.depth * 0.5 + 0.72,
                );
                planDoorwayRoute(rt, pt.wx, pt.wz, null);
                rt.targetAngle = Math.atan2(target.x - pt.wx, target.z - pt.wz);
                rt.caretakerTask = isPlant ? 'plant' : 'water';
                rt.sayText =
                  target.kind === 'kolam_ikan'
                    ? 'Cek kebersihan kolam ikan...'
                    : target.kind === 'air_mancur'
                      ? 'Cek kejernihan air mancur...'
                      : target.kind === 'gorong_gorong'
                        ? 'Cek aliran gorong-gorong...'
                        : target.kind === 'gazebo'
                          ? 'Merapikan saung literasi...'
                          : isPlant
                            ? 'Menanam bunga & bibit pohon...'
                            : 'Menyiram & cek taman...';
                rt.sayVariant = 'review';
                rt.sayUntil = simClock + 7.5;
              } else if (patrolTargets.length > 0) {
                const target = patrolTargets[Math.floor(Math.random() * patrolTargets.length)];
                const pt = localToWorld(
                  target,
                  (Math.random() - 0.5) * Math.min(2.0, target.width * 0.45),
                  target.depth * 0.5 + 1.05,
                );
                planDoorwayRoute(rt, pt.wx, pt.wz, null);
                rt.targetAngle = Math.atan2(target.x - pt.wx, target.z - pt.wz);
                rt.caretakerTask = 'patrol';
                rt.sayText =
                  target.kind === 'pos_satpam'
                    ? 'Cek pos & keamanan sekolah'
                    : target.kind === 'kelas'
                      ? 'Keliling cek ruang kelas...'
                      : 'Patroli keliling sekolah...';
                rt.sayVariant = 'done';
                rt.sayUntil = simClock + 6.5;
              }
            }
          } else if (activeTask || cmd === 'work') {
            planDoorwayRoute(rt, deskWorld.seatX, deskWorld.seatZ, rt.profile.buildingId);
            rt.targetAngle = deskWorld.seatAngle;
          } else if (cmd === 'meeting' && upacaraItem) {
            if (idx === kepsekIdx) {
              // Kepala Sekolah acts as Pembina Upacara at the Mimbar facing East (+X) toward the rows
              const pt = localToWorld(upacaraItem, -upacaraItem.width / 2 + 1.85, 0);
              planDoorwayRoute(rt, pt.wx, pt.wz, null);
              rt.targetAngle = Math.PI / 2 + pt.rad;
            } else {
              // Other teachers stand in a neat Barisan Guru along the north side facing Pembina & Flagpole
              const nonKepsekOrder = idx < kepsekIdx ? idx : idx - 1;
              const col = nonKepsekOrder % 6;
              const row = Math.floor(nonKepsekOrder / 6);
              const pt = localToWorld(
                upacaraItem,
                -2.6 + col * 1.35,
                -upacaraItem.depth / 2 + 0.85 + row * 0.9,
              );
              planDoorwayRoute(rt, pt.wx, pt.wz, null);
              rt.targetAngle = -Math.PI * 0.25 + pt.rad;
            }
          } else if (cmd === 'break' && kantinItem) {
            const pt = localToWorld(kantinItem, -1.5 + (idx % 4) * 1.0, 2.8 + Math.floor(idx / 4) * 0.9);
            planDoorwayRoute(rt, pt.wx, pt.wz, null);
            rt.targetAngle = Math.PI;
          } else if (cmd === 'routine' && !isPaused && simClock >= rt.nextWanderAt) {
            rt.nextWanderAt = simClock + 7 + Math.random() * 6;
            const curH = ((propsRef.current.clockHour % 24) + 24) % 24;
            const curDay = propsRef.current.activeDay || 'Senin';
            const nowMinutes = Math.floor(curH * 60);
            const toMin = (hhmm: string) => {
              const [hh, mm] = hhmm.split(':').map(Number);
              return Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : -1;
            };
            const activeRosterList = (propsRef.current.weeklyRoster || []).filter((slot) => {
              if (slot.day !== curDay) return false;
              const sMin = toMin(slot.startTime);
              const eMin = toMin(slot.endTime);
              return sMin >= 0 && eMin > sMin && nowMinutes >= sMin && nowMinutes < eMin;
            });
            const matchedRoster =
              activeRosterList.find((slot) => slot.teacherId === rt.profile.id) ||
              activeRosterList.find(
                (slot) =>
                  !slot.teacherId &&
                  (slot.activityType === 'upacara' || slot.activityType === 'istirahat'),
              );
            const fallbackSchedules = rt.profile.schedules || [];
            const matchedSchedule =
              fallbackSchedules.find((slot) => {
                if (slot.day && slot.day !== curDay) return false;
                const sMin = toMin(slot.startTime);
                const eMin = toMin(slot.endTime);
                return sMin >= 0 && eMin > sMin && nowMinutes >= sMin && nowMinutes < eMin;
              }) ||
              fallbackSchedules.find((slot) => {
                const sMin = toMin(slot.startTime);
                const eMin = toMin(slot.endTime);
                return sMin >= 0 && eMin > sMin && nowMinutes >= sMin && nowMinutes < eMin;
              });

            const activeBuildingId = matchedRoster?.buildingId || matchedSchedule?.buildingId;
            const activeLabel = matchedRoster
              ? `${matchedRoster.subject} (${matchedRoster.gradeLevel})`
              : matchedSchedule?.activity || '';

            if (matchedRoster?.activityType === 'upacara' && upacaraItem) {
              if (idx === kepsekIdx) {
                const pt = localToWorld(upacaraItem, -upacaraItem.width / 2 + 1.85, 0);
                planDoorwayRoute(rt, pt.wx, pt.wz, null);
                rt.targetAngle = Math.PI / 2 + pt.rad;
              } else {
                const nonKepsekOrder = idx < kepsekIdx ? idx : idx - 1;
                const col = nonKepsekOrder % 6;
                const row = Math.floor(nonKepsekOrder / 6);
                const pt = localToWorld(
                  upacaraItem,
                  -2.6 + col * 1.35,
                  -upacaraItem.depth / 2 + 0.85 + row * 0.9,
                );
                planDoorwayRoute(rt, pt.wx, pt.wz, null);
                rt.targetAngle = -Math.PI * 0.25 + pt.rad;
              }
            } else if (activeBuildingId) {
              const schedTarget = curItems.find((c) => c.id === activeBuildingId);
              if (schedTarget) {
                const isIndoor = WALLED_KINDS.has(schedTarget.kind);
                const pt = localToWorld(
                  schedTarget,
                  ((idx % 3) - 1) * 0.9,
                  isIndoor ? -schedTarget.depth * 0.12 : 0.4,
                );
                planDoorwayRoute(rt, pt.wx, pt.wz, isIndoor ? schedTarget.id : null);
                rt.targetAngle = (isIndoor ? Math.PI : 0) + pt.rad;
                if (statusKey === 'idle' && activeLabel && Math.random() < 0.4) {
                  rt.sayText = activeLabel.slice(0, 26);
                  rt.sayVariant = 'active';
                  rt.sayUntil = simClock + 4.5;
                }
              } else {
                planDoorwayRoute(rt, deskWorld.seatX, deskWorld.seatZ, rt.profile.buildingId);
                rt.targetAngle = deskWorld.seatAngle;
              }
            } else {
              const scheduledBuilding =
                (rt.profile.schedules || [])
                  .map((sl) => curItems.find((c) => c.id === sl.buildingId))
                  .find(Boolean) || null;
              const roll = Math.random();
              if (roll < 0.38) {
                planDoorwayRoute(rt, deskWorld.seatX, deskWorld.seatZ, rt.profile.buildingId);
                rt.targetAngle = deskWorld.seatAngle;
              } else if (roll < 0.62 && scheduledBuilding) {
                const isIndoor = WALLED_KINDS.has(scheduledBuilding.kind);
                const pt = localToWorld(scheduledBuilding, ((idx % 3) - 1) * 0.85, 0);
                planDoorwayRoute(rt, pt.wx, pt.wz, isIndoor ? scheduledBuilding.id : null);
                rt.targetAngle = (isIndoor ? Math.PI : 0) + pt.rad;
              } else if (roll < 0.82 && ruangGuruItem) {
                const pt = localToWorld(
                  ruangGuruItem,
                  -2.2 + ((idx * 1.1) % 4.4),
                  -1.3 + (idx % 2) * 0.45,
                );
                planDoorwayRoute(rt, pt.wx, pt.wz, ruangGuruItem.id);
                rt.targetAngle = Math.PI + pt.rad;
              } else if (upacaraItem) {
                const pt = localToWorld(upacaraItem, -2.5 + (idx % 5) * 1.2, -3.8);
                planDoorwayRoute(rt, pt.wx, pt.wz, null);
                rt.targetAngle = pt.rad;
              } else {
                planDoorwayRoute(rt, deskWorld.seatX - 0.45, deskWorld.seatZ + 0.2, rt.profile.buildingId);
                rt.targetAngle = deskWorld.seatAngle;
              }
            }
          }

          // Advance along doorway waypoint queue
          const activeWp = rt.waypoints[0] || { x: rt.targetX, z: rt.targetZ };
          const dx = activeWp.x - rt.x;
          const dz = activeWp.z - rt.z;
          const dist = Math.hypot(dx, dz);
          const atDesk = Math.hypot(rt.x - deskWorld.seatX, rt.z - deskWorld.seatZ) < 0.25;

          if (!isPaused && dist > 0.12) {
            rt.state = 'walk';
            const speed = Math.min(dist, delta * 3.2);
            const rawNextX = rt.x + (dx / dist) * speed;
            const rawNextZ = rt.z + (dz / dist) * speed;
            const clamped = clampAgainstWalls(rt.x, rt.z, rawNextX, rawNextZ);
            rt.x = clamped.x;
            rt.z = clamped.z;
            const moveAngle = Math.atan2(dx, dz);
            let angleDiff = moveAngle - rt.angle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            rt.angle += angleDiff * Math.min(1, delta * 8);
          } else if (rt.waypoints.length > 1) {
            rt.waypoints.shift();
          } else {
            rt.x = activeWp.x;
            rt.z = activeWp.z;
            let angleDiff = rt.targetAngle - rt.angle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            rt.angle += angleDiff * Math.min(1, delta * 8);
            rt.state = atDesk ? 'sit' : 'stand';
          }

          rt.group.position.set(rt.x, 0.14, rt.z);
          rt.group.rotation.y = rt.angle;

          const tPhase = simClock * 7.5 + rt.walkSeed;
          let targetHipsY = 0;
          let targetLArmX = 0;
          let targetRArmX = 0;
          let targetLLegX = 0;
          let targetRLegX = 0;
          let targetHeadY = 0;

          if (rt.state === 'walk') {
            const swing = Math.sin(tPhase) * 0.55;
            targetLArmX = swing;
            targetRArmX = isPenjagaRt ? -0.25 + swing * 0.25 : -swing;
            targetLLegX = -swing;
            targetRLegX = swing;
            targetHipsY = Math.abs(Math.sin(tPhase)) * 0.04;
          } else if (rt.state === 'sit' && !isPenjagaRt) {
            targetHipsY = -0.2;
            targetLLegX = -1.2;
            targetRLegX = -1.2;
            if (activeTask) {
              targetLArmX = -0.85 + Math.sin(simClock * 16 + rt.walkSeed) * 0.14;
              targetRArmX = -0.85 + Math.cos(simClock * 16 + rt.walkSeed) * 0.14;
              targetHeadY = Math.sin(simClock * 2.5 + rt.walkSeed) * 0.12;
            } else {
              targetLArmX = -0.62 + Math.sin(simClock * 2 + rt.walkSeed) * 0.05;
              targetRArmX = -0.62;
              targetHeadY = Math.sin(simClock * 0.8 + rt.walkSeed) * 0.18;
            }
          } else if (isPenjagaRt) {
            if (rt.caretakerTask === 'sweep') {
              targetRArmX = -0.78 + Math.sin(simClock * 5.2 + rt.walkSeed) * 0.34;
              targetLArmX = -0.58 + Math.sin(simClock * 5.2 + rt.walkSeed) * 0.28;
              targetHeadY = Math.sin(simClock * 2.6 + rt.walkSeed) * 0.22;
              rt.group.rotation.y = rt.angle + Math.sin(simClock * 5.2 + rt.walkSeed) * 0.22;
            } else if (rt.caretakerTask === 'water' || rt.caretakerTask === 'plant') {
              targetHipsY = rt.caretakerTask === 'plant' ? -0.14 + Math.sin(simClock * 3.0) * 0.04 : 0;
              targetLArmX = -0.88 + Math.sin(simClock * 2.8 + rt.walkSeed) * 0.18;
              targetRArmX = -0.35 + Math.cos(simClock * 3.2 + rt.walkSeed) * 0.12;
              targetHeadY = Math.sin(simClock * 1.8 + rt.walkSeed) * 0.16;
            } else {
              targetLArmX = Math.sin(simClock * 1.6 + rt.walkSeed) * 0.06;
              targetRArmX = -0.18;
              targetHeadY = Math.sin(simClock * 1.6 + rt.walkSeed) * 0.55;
            }
          } else {
            targetLArmX = Math.sin(simClock * 1.4 + rt.walkSeed) * 0.04;
            targetRArmX = -Math.sin(simClock * 1.4 + rt.walkSeed) * 0.04;
            targetHeadY = Math.sin(simClock * 1.1 + rt.walkSeed) * 0.2;
          }

          const k = 10;
          rt.hips.position.y = THREE.MathUtils.damp(rt.hips.position.y, targetHipsY, k, delta);
          rt.leftArm.rotation.x = THREE.MathUtils.damp(rt.leftArm.rotation.x, targetLArmX, k, delta);
          rt.rightArm.rotation.x = THREE.MathUtils.damp(rt.rightArm.rotation.x, targetRArmX, k, delta);
          rt.leftLeg.rotation.x = THREE.MathUtils.damp(rt.leftLeg.rotation.x, targetLLegX, k, delta);
          rt.rightLeg.rotation.x = THREE.MathUtils.damp(rt.rightLeg.rotation.x, targetRLegX, k, delta);
          rt.headGroup.rotation.y = THREE.MathUtils.damp(rt.headGroup.rotation.y, targetHeadY, k, delta);
        });

        // Animate Students: hidden automatically outside school work hours
        sportsBallsRoot.visible = showStudents;
        const totalStudents = studentRuntimes.length;
        const rowCount = totalStudents <= 16 ? 4 : 5;
        const colCount = Math.max(1, Math.ceil(totalStudents / rowCount));

        studentRuntimes.forEach((st, sIdx) => {
          const parentItem = campusItemMap.get(st.itemId);
          if (!showStudents || !parentItem) {
            st.group.visible = false;
            return;
          }
          st.group.visible = true;

          if (cmd === 'meeting' && upacaraItem) {
            const colIdx = Math.floor(sIdx / rowCount);
            const rowIdx = sIdx % rowCount;
            const spanX = Math.max(2.2, upacaraItem.width - 4.2);
            const spacingX = colCount > 1 ? Math.min(1.02, spanX / (colCount - 1)) : 0;
            const spanZ = Math.max(2.0, upacaraItem.depth - 2.6);
            const spacingZ = rowCount > 1 ? Math.min(0.95, spanZ / (rowCount - 1)) : 0;

            const lx = -1.6 + colIdx * spacingX;
            const lz = (rowIdx - (rowCount - 1) / 2) * spacingZ + 0.35;
            const tp = localToWorld(upacaraItem, lx, lz);
            const targetAngle = -Math.PI / 2 + tp.rad; // Facing West toward Pembina (Kepsek) & Bendera

            const dx = tp.wx - st.wx;
            const dz = tp.wz - st.wz;
            const dist = Math.hypot(dx, dz);

            if (!isPaused && dist > 0.08) {
              const step = Math.min(dist, delta * 3.8);
              st.wx += (dx / dist) * step;
              st.wz += (dz / dist) * step;
              const moveAngle = Math.atan2(dx, dz);
              let ad = moveAngle - st.curAngle;
              while (ad > Math.PI) ad -= Math.PI * 2;
              while (ad < -Math.PI) ad += Math.PI * 2;
              st.curAngle += ad * Math.min(1, delta * 9);

              const legSwing = Math.sin(simClock * 8 + st.seed) * 0.52;
              st.hips.position.y = Math.abs(Math.sin(simClock * 8 + st.seed)) * 0.04;
              st.leftLeg.rotation.x = legSwing;
              st.rightLeg.rotation.x = -legSwing;
              st.leftArm.rotation.x = -legSwing * 0.75;
              st.rightArm.rotation.x = legSwing * 0.75;
            } else {
              st.wx = tp.wx;
              st.wz = tp.wz;
              let ad = targetAngle - st.curAngle;
              while (ad > Math.PI) ad -= Math.PI * 2;
              while (ad < -Math.PI) ad += Math.PI * 2;
              st.curAngle += ad * Math.min(1, delta * 10);

              // Stand straight at attention (siap gerak)
              st.hips.position.y = THREE.MathUtils.damp(st.hips.position.y, 0, 10, delta);
              st.leftLeg.rotation.x = THREE.MathUtils.damp(st.leftLeg.rotation.x, 0, 10, delta);
              st.rightLeg.rotation.x = THREE.MathUtils.damp(st.rightLeg.rotation.x, 0, 10, delta);
              st.leftArm.rotation.x = THREE.MathUtils.damp(st.leftArm.rotation.x, 0, 10, delta);
              st.rightArm.rotation.x = THREE.MathUtils.damp(st.rightArm.rotation.x, 0, 10, delta);
            }

            st.group.position.set(st.wx, 0.08, st.wz);
            st.group.rotation.y = st.curAngle;
            return;
          }

          let lx = st.localX;
          let lz = st.localZ;
          let localAngle = st.angle;
          let hipY = 0;
          let legSwing = 0;
          let sitMode = false;

          if (st.activity === 'soccer') {
            const t = simClock * 1.55 + st.seed;
            lx = Math.sin(t) * (parentItem.width * 0.28) + Math.cos(t * 0.6) * 1.1;
            lz = Math.cos(t * 1.25) * (parentItem.depth * 0.26);
            localAngle = Math.atan2(Math.cos(t) * 2.2, -Math.sin(t * 1.25) * 2.0);
            legSwing = Math.sin(simClock * 9 + st.seed) * 0.6;
            hipY = Math.abs(Math.sin(simClock * 9 + st.seed)) * 0.05;
          } else if (st.activity === 'basket') {
            const t = simClock * 1.8 + st.seed;
            lx = st.localX + Math.sin(t) * 1.3;
            lz = Math.cos(t * 0.9) * 1.4;
            localAngle = Math.atan2(Math.cos(t), -Math.sin(t * 0.9));
            legSwing = Math.sin(simClock * 8 + st.seed) * 0.5;
            hipY = Math.abs(Math.sin(simClock * 4.5 + st.seed)) * 0.14;
          } else if (st.activity === 'volley') {
            const t = simClock * 2.2 + st.seed;
            lz = st.localZ + Math.sin(t) * 1.2;
            hipY = Math.max(0, Math.sin(t * 1.8)) * 0.26;
            legSwing = Math.sin(t * 3) * 0.2;
          } else if (st.activity === 'play') {
            const t = simClock * 1.2 + st.seed;
            lx = st.localX + Math.sin(t) * 1.1;
            lz = st.localZ + Math.cos(t * 0.85) * 0.65;
            localAngle = Math.atan2(Math.cos(t), -Math.sin(t * 0.85));
            legSwing = Math.sin(simClock * 6.5 + st.seed) * 0.45;
            hipY = Math.abs(Math.sin(simClock * 6.5 + st.seed)) * 0.04;
          } else {
            sitMode = true;
            hipY = -0.2;
          }

          const wp = localToWorld(parentItem, lx, lz);
          const dx = wp.wx - st.wx;
          const dz = wp.wz - st.wz;
          const distToActivity = Math.hypot(dx, dz);

          if (!isPaused && distToActivity > 0.45) {
            const step = Math.min(distToActivity, delta * 4.5);
            st.wx += (dx / distToActivity) * step;
            st.wz += (dz / distToActivity) * step;
            st.curAngle = Math.atan2(dx, dz);
            const walkSwing = Math.sin(simClock * 8 + st.seed) * 0.5;
            st.hips.position.y = Math.abs(Math.sin(simClock * 8 + st.seed)) * 0.04;
            st.leftLeg.rotation.x = walkSwing;
            st.rightLeg.rotation.x = -walkSwing;
            st.leftArm.rotation.x = -walkSwing * 0.75;
            st.rightArm.rotation.x = walkSwing * 0.75;
          } else {
            st.wx = wp.wx;
            st.wz = wp.wz;
            st.curAngle = localAngle + wp.rad;
            if (sitMode) {
              st.hips.position.y = -0.2;
              st.leftLeg.rotation.x = -1.15;
              st.rightLeg.rotation.x = -1.15;
              st.leftArm.rotation.x = -0.55;
              st.rightArm.rotation.x = -0.55 + Math.sin(simClock * 2 + st.seed) * 0.08;
            } else {
              st.hips.position.y = hipY;
              st.leftLeg.rotation.x = legSwing;
              st.rightLeg.rotation.x = -legSwing;
              st.leftArm.rotation.x = -legSwing * 0.8;
              st.rightArm.rotation.x =
                st.activity === 'basket' || st.activity === 'volley'
                  ? -1.1 + Math.sin(simClock * 6 + st.seed) * 0.45
                  : legSwing * 0.8;
            }
          }

          st.group.position.set(st.wx, parentItem.kind === 'kelas' ? 0.14 : 0.08, st.wz);
          st.group.rotation.y = st.curAngle;
        });

        for (const sb of soccerBalls) {
          const field = campusItemMap.get(sb.fieldId);
          if (!field) continue;
          const t = simClock * 1.8 + sb.phase;
          const pt = localToWorld(field, Math.sin(t) * 3.6, Math.cos(t * 1.3) * 2.2);
          sb.mesh.position.set(pt.wx, 0.28 + Math.abs(Math.sin(simClock * 5)) * 0.25, pt.wz);
        }
        for (const bb of basketBalls) {
          const court = campusItemMap.get(bb.courtId);
          if (!court) continue;
          const t = simClock * 2.1 + bb.phase;
          const pt = localToWorld(court, Math.sin(t) * 2.4, Math.cos(t * 0.9) * 1.1);
          bb.mesh.position.set(pt.wx, 0.28 + Math.abs(Math.sin(simClock * 6.5)) * 1.1, pt.wz);
        }
        for (const vb of volleyBalls) {
          const court = campusItemMap.get(vb.courtId);
          if (!court) continue;
          const t = simClock * 2.4 + vb.phase;
          const pt = localToWorld(court, Math.sin(t) * 2.3, Math.cos(t * 0.7) * 0.8);
          vb.mesh.position.set(pt.wx, 1.55 + Math.abs(Math.cos(t)) * 1.15, pt.wz);
        }

        for (const f of fishRuntimes) {
          const pond = campusItemMap.get(f.pondId);
          if (!pond) continue;
          const t = simClock * f.speed + f.phase;
          const lx = Math.cos(t) * f.radiusX;
          const lz = Math.sin(t) * f.radiusZ;
          const pt = localToWorld(pond, lx, lz);
          f.mesh.position.set(pt.wx, 0.34, pt.wz);
          f.mesh.rotation.y = Math.atan2(-Math.sin(t) * f.radiusX, Math.cos(t) * f.radiusZ) + pt.rad;
        }

        if (!isPaused) {
          for (const rv of roadVehicles) {
            rv.group.position.x += delta * rv.speed * rv.dir;
            if (rv.dir === 1 && rv.group.position.x > 118) rv.group.position.x = -118;
            if (rv.dir === -1 && rv.group.position.x < -118) rv.group.position.x = 118;
          }

          for (const ml of mistLayers) {
            if (ml.mesh.visible) {
              ml.mesh.position.x = ml.baseX + Math.sin(simClock * 0.18 + ml.phase) * 7.5;
            }
          }

          for (const cl of cloudClusters) {
            cl.group.position.x += delta * cl.speed;
            if (cl.group.position.x > 95) cl.group.position.x = -95;
            cl.group.position.y = cl.baseY + Math.sin(simClock * 0.35 + cl.phase) * 0.32;
          }

          relayBeaconMat.emissiveIntensity =
            0.3 + (0.45 + curNightFactor * 2.2) * (0.45 + 0.55 * Math.sin(simClock * 3.2));

          if (birdGroup.visible) {
            for (const b of soaringBirds) {
              const bt = simClock * b.speed + b.phase;
              const bx = b.cx + Math.cos(bt) * b.radius;
              const bz = b.cz + Math.sin(bt) * b.radius * 0.75;
              b.group.position.set(bx, b.y + Math.sin(bt * 1.8) * 0.45, bz);
              b.group.rotation.y = Math.atan2(-Math.sin(bt) * b.radius, Math.cos(bt) * b.radius * 0.75);
              const flap = Math.sin(simClock * 7.5 + b.phase) * 0.42;
              b.leftWing.rotation.z = flap;
              b.rightWing.rotation.z = -flap;
            }
          }

          if (sunDustPoints.visible) {
            for (let i = 0; i < SUN_DUST_COUNT; i++) {
              const sd = sunDustOrigins[i];
              const st = simClock * sd.speed + sd.phase;
              sunDustPositions[i * 3] = sd.x + Math.sin(st) * 0.9;
              sunDustPositions[i * 3 + 1] = sd.y + Math.sin(st * 1.4) * 0.32;
              sunDustPositions[i * 3 + 2] = sd.z + Math.cos(st * 0.8) * 0.9;
            }
            sunDustPosAttr.needsUpdate = true;
          }
        }

        if (curNightFactor > 0.15) {
          starTwinkleMat.opacity =
            Math.max(0, (curNightFactor - 0.15) * 1.1) *
            (0.55 + 0.45 * Math.sin(simClock * 2.1));
          if (!isPaused && fireflyPoints.visible) {
            for (let i = 0; i < FIREFLY_COUNT; i++) {
              const ff = fireflyOrigins[i];
              const ft = simClock * ff.speed + ff.phase;
              fireflyPositions[i * 3] = ff.x + Math.sin(ft) * ff.radius;
              fireflyPositions[i * 3 + 1] = ff.y + Math.sin(ft * 1.7) * 0.35;
              fireflyPositions[i * 3 + 2] = ff.z + Math.cos(ft * 0.9) * ff.radius;
            }
            fireflyPosAttr.needsUpdate = true;
          }
        } else {
          starTwinkleMat.opacity = 0;
        }

        for (const rt of teacherRuntimes) {
          rt.headGroup.visible = !(camMode === 'eyes' && rt.profile.id === selId);
        }

        const selectedRt = selId ? teacherRuntimes.find((r) => r.profile.id === selId) : null;
        const targetFov = selectedRt && camMode === 'eyes' ? 58 : 36;
        const targetNear = selectedRt && camMode === 'eyes' ? 0.08 : 0.2;
        if (Math.abs(camera.fov - targetFov) > 0.05 || Math.abs(camera.near - targetNear) > 0.005) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, delta * 8));
          camera.near = targetNear;
          camera.updateProjectionMatrix();
        }

        if (selectedRt && camMode !== 'free') {
          _forwardVec.set(0, 0, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, selectedRt.angle);
          if (camMode === 'eyes') {
            controls.minDistance = 0.5;
            const eyeY = 0.14 + selectedRt.hips.position.y + 1.36;
            const lookY = selectedRt.state === 'sit' ? 1.12 : 1.34;
            _desiredCam.set(
              selectedRt.x + _forwardVec.x * 0.18,
              eyeY,
              selectedRt.z + _forwardVec.z * 0.18,
            );
            _desiredTarget.set(
              selectedRt.x + _forwardVec.x * 4.5,
              lookY,
              selectedRt.z + _forwardVec.z * 4.5,
            );
            camera.position.lerp(_desiredCam, Math.min(1, delta * 9));
            controls.target.lerp(_desiredTarget, Math.min(1, delta * 9));
          } else {
            controls.minDistance = 2.5;
            _desiredCam.set(
              selectedRt.x - _forwardVec.x * 4.2,
              3.0,
              selectedRt.z - _forwardVec.z * 4.2,
            );
            _desiredTarget.set(selectedRt.x, 1.2, selectedRt.z);
            camera.position.lerp(_desiredCam, Math.min(1, delta * 5));
            controls.target.lerp(_desiredTarget, Math.min(1, delta * 5));
          }
        } else {
          controls.minDistance = 6;
          if (tourActive) {
            tourTimer += delta;
            if (tourTimer >= 4.6) {
              goToTourStop(tourIndex + 1);
            }
          }
          if (transCam && transTarget) {
            const camAlpha = Math.min(1, delta * (tourActive ? 2.8 : 6));
            camera.position.lerp(transCam, camAlpha);
            controls.target.lerp(transTarget, camAlpha);
            if (!tourActive && camera.position.distanceTo(transCam) < 0.1) {
              transCam = null;
              transTarget = null;
            }
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const w = renderer.domElement.clientWidth;
        const h = renderer.domElement.clientHeight;

        for (const item of curItems) {
          if (!item.showLabel) continue;
          const el = campusLabelRefs.current[item.id];
          if (!el) continue;

          const cKey = `c:${item.id}`;
          let stCache = labelStateCache.get(cKey);
          if (!stCache) {
            stCache = { opacity: '', sx: -9999, sy: -9999 };
            labelStateCache.set(cKey, stCache);
          }

          if (isLabelsHidden && !propsRef.current.layoutMode) {
            if (stCache.opacity !== '0') {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              stCache.opacity = '0';
            }
            continue;
          }

          const livePos =
            draggingItemId === item.id ? activeDragPos : { x: item.x, z: item.z };
          const labelY =
            item.kind.startsWith('lapangan') || item.kind === 'kolam_ikan' || item.kind === 'gorong_gorong'
              ? 0.9
              : item.kind === 'air_mancur'
                ? 2.8
                : item.kind === 'monumen'
                  ? 3.25
                  : item.kind === 'gazebo'
                    ? 4.75
                    : item.kind === 'parkir_sepeda'
                      ? 2.85
                      : item.kind === 'pos_satpam'
                        ? 3.55
                        : item.kind === 'musholla'
                          ? 5.4
                          : item.kind === 'aula'
                            ? 4.75
                            : 4.15;

          _projVec.set(livePos.x, labelY, livePos.z);
          _projVec.project(camera);
          if (_projVec.z > 1) {
            if (stCache.opacity !== '0') {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              stCache.opacity = '0';
            }
            continue;
          }
          const sx = Math.round((_projVec.x * 0.5 + 0.5) * w * 2) / 2;
          const sy = Math.round((-_projVec.y * 0.5 + 0.5) * h * 2) / 2;
          if (stCache.opacity !== '1') {
            el.style.opacity = '1';
            el.style.pointerEvents = 'auto';
            stCache.opacity = '1';
          }
          if (Math.abs(sx - stCache.sx) > 0.4 || Math.abs(sy - stCache.sy) > 0.4) {
            el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
            stCache.sx = sx;
            stCache.sy = sy;
          }
        }

        for (const rt of teacherRuntimes) {
          const el = teacherLabelRefs.current[rt.profile.id];
          if (!el) continue;

          const tKey = `t:${rt.profile.id}`;
          let stCache = labelStateCache.get(tKey);
          if (!stCache) {
            stCache = {
              opacity: '',
              sx: -9999,
              sy: -9999,
              nameEl: el.querySelector<HTMLElement>('[data-name]'),
              sayEl: el.querySelector<HTMLElement>('[data-say]'),
            };
            labelStateCache.set(tKey, stCache);
          }

          const showSpeech = Boolean(rt.sayText && simClock < rt.sayUntil);
          if (
            !showTeachers ||
            (isLabelsHidden && !showSpeech) ||
            (camMode === 'eyes' && rt.profile.id === selId)
          ) {
            if (stCache.opacity !== '0') {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              stCache.opacity = '0';
            }
            continue;
          }

          _projVec.set(rt.x, 1.85 + rt.hips.position.y, rt.z);
          _projVec.project(camera);
          if (_projVec.z > 1) {
            if (stCache.opacity !== '0') {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              stCache.opacity = '0';
            }
            continue;
          }

          const sx = Math.round((_projVec.x * 0.5 + 0.5) * w * 2) / 2;
          const sy = Math.round((-_projVec.y * 0.5 + 0.5) * h * 2) / 2;
          const nextOp = isLabelsHidden ? '1n' : '1a';
          if (stCache.opacity !== nextOp) {
            el.style.opacity = '1';
            el.style.pointerEvents = isLabelsHidden ? 'none' : 'auto';
            stCache.opacity = nextOp;
          }
          if (Math.abs(sx - stCache.sx) > 0.4 || Math.abs(sy - stCache.sy) > 0.4) {
            el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
            stCache.sx = sx;
            stCache.sy = sy;
          }

          if (stCache.nameEl && stCache.hidden !== isLabelsHidden) {
            stCache.nameEl.hidden = isLabelsHidden;
            stCache.hidden = isLabelsHidden;
          }

          if (stCache.sayEl) {
            const nextSay = showSpeech ? rt.sayText : '';
            if (stCache.sayText !== nextSay || stCache.sayVariant !== rt.sayVariant) {
              if (showSpeech) {
                stCache.sayEl.hidden = false;
                stCache.sayEl.textContent = rt.sayText;
                stCache.sayEl.dataset.variant = rt.sayVariant;
              } else {
                stCache.sayEl.hidden = true;
              }
              stCache.sayText = nextSay;
              stCache.sayVariant = rt.sayVariant;
            }
          }
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      frameId = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('pointerup', onPointerUp);
        controls.removeEventListener('start', cancelTransition);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        controls.dispose();
        matCache.forEach((m) => m.dispose());
        boxGeoCache.forEach((g) => g.dispose());
        edgesGeoCache.forEach((g) => g.dispose());
        paverGeoCache.forEach((g) => g.dispose());
        walkwayPaverTex.dispose();
        walkwayPaverMat.dispose();
        legoTexCache.forEach((t) => t.dispose());
        gateSigns.forEach((gs) => gs.tex.dispose());
        signMaterials.forEach((m) => m.dispose());
        roofMaterials.forEach((m) => m.dispose());
        roofEdgeLines.forEach((m) => m.dispose());
        decorTempMats.forEach((m) => m.dispose());
        decorTempGeos.forEach((geo) => geo.dispose());
        studGeo.dispose();
        legoShoeHeelGeo.dispose();
        legoShoeToeGeo.dispose();
        legoPleatGeo.dispose();
        legoKneeCylGeo.dispose();
        legoSockCylGeo.dispose();
        legoAnkleGeo.dispose();
        legoShortSegGeo.dispose();
        legoShortKneeGeo.dispose();
        legoShortSockGeo.dispose();
        legoFullLegGeo.dispose();
        legoStripeGeo.dispose();
        legoHipGeo.dispose();
        glowTex.dispose();
        windowMat.dispose();
        lampBulbMat.dispose();
        lampHaloMat.dispose();
        lampConeMat.dispose();
        lampGroundPoolMat.dispose();
        moonGeo.dispose();
        moonMat.dispose();
        moonTex.dispose();
        moonHaloTex.dispose();
        moonHaloMat.dispose();
        starGeo.dispose();
        starMat.dispose();
        starTwinkleGeo.dispose();
        starTwinkleMat.dispose();
        fireflyTex.dispose();
        fireflyGeo.dispose();
        fireflyMat.dispose();
        skyDomeGeo.dispose();
        skyDomeMat.dispose();
        sunGeo.dispose();
        sunMat.dispose();
        sunHaloTex.dispose();
        sunHaloMat.dispose();
        cloudPuffGeo.dispose();
        cloudPuffSideGeo.dispose();
        cloudMat.dispose();
        birdWingGeo.dispose();
        birdMat.dispose();
        sunDustGeo.dispose();
        sunDustMat.dispose();
        valleyGroundTex.dispose();
        outerGroundGeo.dispose();
        outerGroundMat.dispose();
        mistTex.dispose();
        beamTex.dispose();
        pjuPoolTex.dispose();
        sceneryGeos.forEach((g) => g.dispose());
        sceneryMats.forEach((m) => m.dispose());
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        sceneApiRef.current = null;
        didMountRebuildRef.current = false;
      };
    }, []);

    useEffect(() => {
      if (!didMountRebuildRef.current) {
        didMountRebuildRef.current = true;
        return;
      }
      sceneApiRef.current?.rebuildCampus(campusItems, teachers);
    }, [campusItems, teachers, studentCount, uniformTeacher, uniformPjok]);

    useEffect(() => {
      sceneApiRef.current?.updateSchoolSign(
        schoolName,
        logoDinasUrl,
        logoSekolahUrl,
        logoTutWuriUrl,
      );
    }, [schoolName, logoDinasUrl, logoSekolahUrl, logoTutWuriUrl]);

    useEffect(() => {
      sceneApiRef.current?.updateSelectionHighlight(selectedCampusItemId, layoutMode);
    }, [selectedCampusItemId, layoutMode, campusItems]);

    return (
      <div className="relative w-full h-full overflow-hidden">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#e3f1f5]/95 p-6">
            <div className="max-w-md rounded-xl border border-[#cfc8b8] bg-white p-6 text-center shadow-sm">
              <p className="font-display text-lg font-bold text-[#1e2230]">
                Mode Kanvas 3D Terbatas
              </p>
              <p className="mt-2 text-sm text-[#5c554b]">{webglError}</p>
            </div>
          </div>
        )}

        <div className="pointer-events-none fixed inset-0 overflow-hidden z-10">
          {campusItems
            .filter((item) => item.showLabel)
            .map((item) => {
              const isSelected = layoutMode && selectedCampusItemId === item.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    campusLabelRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    if (layoutMode) {
                      onSelectCampusItem(item.id);
                    } else {
                      sceneApiRef.current?.focusPoint(
                        item.x,
                        item.z,
                        Math.max(13, Math.max(item.width, item.depth) * 1.95),
                      );
                    }
                  }}
                  className={`absolute left-0 top-0 select-none rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap shadow-sm ${
                    isSelected
                      ? 'border-[#e8634a] bg-[#e8634a] text-white'
                      : 'border-[#c4ccd4] bg-white/95 text-[#232836] hover:bg-[#f4f7f9]'
                  }`}
                  style={{ opacity: 0 }}
                >
                  {item.label}
                </button>
              );
            })}

          {teachers.map((teacher) => {
            const isSelected = selectedTeacherId === teacher.id;
            const activeTask = tasks.find(
              (t) => t.teacherId === teacher.id && t.status === 'active',
            );
            const reviewTask = tasks.find(
              (t) => t.teacherId === teacher.id && t.status === 'review',
            );
            return (
              <button
                key={teacher.id}
                ref={(el) => {
                  teacherLabelRefs.current[teacher.id] = el;
                }}
                type="button"
                onClick={() => onSelectTeacher(teacher.id)}
                className="absolute left-0 top-0 select-none whitespace-nowrap"
                style={{ opacity: 0 }}
              >
                <span
                  data-say
                  hidden
                  className="pointer-events-none absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 rounded-lg bg-[#1f2433] px-2.5 py-1 text-[11px] font-medium text-white shadow-sm whitespace-nowrap data-[variant=drafting]:bg-[#2c5e42] data-[variant=review]:bg-[#385747]"
                />
                <span
                  data-name
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors shadow-sm ${
                    isSelected
                      ? 'border-[#e8634a] bg-[#e8634a] text-white'
                      : activeTask
                        ? 'border-[#e8634a] bg-[#fffcf5] text-[#1e2230]'
                        : reviewTask
                          ? 'border-[#385747] bg-[#fffcf5] text-[#1e2230]'
                          : 'border-[#c5beb0] bg-[#fffcf5]/95 text-[#1e2230] hover:bg-[#f4efe4]'
                  }`}
                >
                  <span>{teacher.initials}</span>
                  <span className="mx-1 opacity-40">·</span>
                  <span>{teacher.name.split(',')[0]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  },
);
