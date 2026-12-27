import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowLeftRight,
  Building2,
  Bus,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Home,
  Layers,
  MapPin,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCw,
  Sun,
  Sunrise,
  Sunset,
  Users,
  X,
} from 'lucide-react';
import {
  CAMPUS_CATALOG,
  CampusItem,
  SchoolInstance,
  SchoolJenjang,
  TeacherProfile,
  TimeOfDayMode,
} from '../types/school';

export type DioramaCameraPreset = 'isometric' | 'roundabout' | 'bus_chase';

export interface KecamatanDiorama3DProps {
  schools: SchoolInstance[];
  activeSchoolId: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  canEditMap?: boolean;
  clockHour?: number;
  timeMode?: TimeOfDayMode;
  onChangeTimeMode?: (mode: TimeOfDayMode) => void;
  onSelectSchool: (schoolId: string) => void;
  onEnterSchool3D: (schoolId: string, buildingId?: string) => void;
  onSwitchToGoogleMaps: (schoolId?: string, targetSlotId?: string) => void;
  onAssignSchoolSlot?: (schoolId: string, slotId: string) => void;
  onSwapSchoolSlots?: (
    schoolAId: string,
    slotAId: string,
    schoolBId: string,
    slotBId: string,
  ) => void;
  onAddSchoolToBlock?: (newSchool: SchoolInstance) => void;
}

// Pre-allocated math helpers outside animation loop (zero GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _dummy = new THREE.Object3D();

const _skyColor = new THREE.Color();
const _zenithColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _sunGlowColor = new THREE.Color();
const _cloudColor = new THREE.Color();
const _grassColor = new THREE.Color();
const _hemiSkyColor = new THREE.Color();
const _hemiGroundColor = new THREE.Color();
const _rimColor = new THREE.Color();
const _atmosTint = new THREE.Color();
const _baseHillCol = new THREE.Color();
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

const GRASS_MORNING = new THREE.Color(0xf5fce8);
const GRASS_NOON = new THREE.Color(0xffffff);
const GRASS_SUNSET = new THREE.Color(0xffe7c9);
const GRASS_NIGHT = new THREE.Color(0x889ec4);

const HEMI_DAY_SKY = new THREE.Color(0xd8ecff);
const HEMI_DAY_GROUND = new THREE.Color(0x2d5a34);
const HEMI_NIGHT_SKY = new THREE.Color(0x182548);
const HEMI_NIGHT_GROUND = new THREE.Color(0x070b18);
const RIM_DAY_COLOR = new THREE.Color(0x93c5fd);
const RIM_NIGHT_COLOR = new THREE.Color(0x385088);
const COL_WHITE = new THREE.Color(0xffffff);

const TIME_PRESET_HOUR: Record<'pagi' | 'siang' | 'sore' | 'malam', number> = {
  pagi: 7.4,
  siang: 12.0,
  sore: 17.35,
  malam: 20.6,
};

function computeNightFactor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 18.2 || h < 5.2) return 1;
  if (h >= 5.2 && h < 6.6) return 1 - (h - 5.2) / 1.4;
  if (h >= 16.5 && h < 18.2) return (h - 16.5) / 1.7;
  return 0;
}

function getPeriodFromHour(hour: number): 'pagi' | 'siang' | 'sore' | 'malam' {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 11) return 'pagi';
  if (h >= 11 && h < 15.5) return 'siang';
  if (h >= 15.5 && h < 18.5) return 'sore';
  return 'malam';
}

function createRadialGlowTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.45, midRgba);
    grad.addColorStop(1, outerRgba);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeadlightConeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // y=0 (top of canvas) = bumper origin (narrow bright); y=128 (bottom) = far ahead (+Z after -PI/2 X rot)
    const grad = ctx.createLinearGradient(32, 0, 32, 128);
    grad.addColorStop(0, 'rgba(255, 246, 198, 0.88)');
    grad.addColorStop(0.45, 'rgba(255, 232, 160, 0.36)');
    grad.addColorStop(1, 'rgba(255, 224, 130, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(42, 0);
    ctx.lineTo(62, 128);
    ctx.lineTo(2, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// District grid geometry constants (calibrated for generous setbacks between blocks & roads)
const ROAD_COORDS = [-28, -14, 0, 14, 28] as const;
const ROAD_WIDTH = 3.3;
const SIDEWALK_WIDTH = 0.5;
const TOTAL_CORRIDOR = ROAD_WIDTH + SIDEWALK_WIDTH * 2; // 4.30 -> half 2.15
const ROUNDABOUT_INNER_R = 2.05;
const ROUNDABOUT_OUTER_R = 4.45; // outer curb 4.90
const BASEPLATE_HALF = 48;

export interface BlockSlot {
  id: string;
  code: string;
  zone: string;
  cx: number;
  cz: number;
  size: number;
  facingAngle: number; // angle so gate faces nearest avenue
}

// Ordered school lots with clean grass setbacks from all avenues, curved bends, and central roundabout
export const DISTRICT_SCHOOL_SLOTS: BlockSlot[] = [
  { id: 'slot-ne-center', code: 'Blok A1', zone: 'Pusat Bunderan Timur Laut', cx: 7.45, cz: -7.45, size: 7.4, facingAngle: 0 },
  { id: 'slot-nw-center', code: 'Blok A2', zone: 'Pusat Bunderan Barat Laut', cx: -7.45, cz: -7.45, size: 7.4, facingAngle: 0 },
  { id: 'slot-se-center', code: 'Blok A3', zone: 'Pusat Bunderan Tenggara', cx: 7.45, cz: 7.45, size: 7.4, facingAngle: Math.PI },
  { id: 'slot-n-1', code: 'Blok A4', zone: 'Simpang Utara Barat', cx: -7, cz: -21, size: 7.8, facingAngle: 0 },
  { id: 'slot-n-2', code: 'Blok B1', zone: 'Simpang Utara Timur', cx: 7, cz: -21, size: 7.8, facingAngle: 0 },
  { id: 'slot-e-1', code: 'Blok B2', zone: 'Koridor Timur Utara', cx: 21, cz: -7, size: 7.8, facingAngle: -Math.PI / 2 },
  { id: 'slot-e-2', code: 'Blok B3', zone: 'Koridor Timur Selatan', cx: 21, cz: 7, size: 7.8, facingAngle: -Math.PI / 2 },
  { id: 'slot-s-1', code: 'Blok B4', zone: 'Simpang Selatan Timur', cx: 7, cz: 21, size: 7.8, facingAngle: Math.PI },
  { id: 'slot-s-2', code: 'Blok C1', zone: 'Simpang Selatan Barat', cx: -7, cz: 21, size: 7.8, facingAngle: Math.PI },
  { id: 'slot-w-1', code: 'Blok C2', zone: 'Dekat Jembatan Kanal', cx: -21, cz: -7, size: 7.8, facingAngle: Math.PI / 2 },
  { id: 'slot-nw-corner', code: 'Blok C3', zone: 'Simpang Barat Laut', cx: -21, cz: -21, size: 7.8, facingAngle: 0 },
  { id: 'slot-sw-corner', code: 'Blok C4', zone: 'Selatan Jembatan Kanal', cx: -35.5, cz: 21, size: 7.8, facingAngle: Math.PI / 2 },
  { id: 'slot-outer-n1', code: 'Blok D1', zone: 'Jalan Raya Utara Barat', cx: -7, cz: -35.5, size: 7.8, facingAngle: 0 },
  { id: 'slot-outer-n2', code: 'Blok D2', zone: 'Jalan Raya Utara Timur', cx: 7, cz: -35.5, size: 7.8, facingAngle: 0 },
  { id: 'slot-outer-w1', code: 'Blok D3', zone: 'Tepi Kanal Barat', cx: -35.5, cz: -7, size: 7.8, facingAngle: Math.PI / 2 },
  { id: 'slot-outer-w2', code: 'Blok D4', zone: 'Jalan Raya Barat Utara', cx: -35.5, cz: -21, size: 7.8, facingAngle: Math.PI / 2 },
  { id: 'slot-outer-e1', code: 'Blok E1', zone: 'Jalan Raya Timur Utara', cx: 35.5, cz: -7, size: 7.8, facingAngle: -Math.PI / 2 },
  { id: 'slot-outer-e2', code: 'Blok E2', zone: 'Jalan Raya Timur Selatan', cx: 35.5, cz: 7, size: 7.8, facingAngle: -Math.PI / 2 },
  { id: 'slot-outer-s1', code: 'Blok E3', zone: 'Jalan Raya Selatan Barat', cx: -7, cz: 35.5, size: 7.8, facingAngle: Math.PI },
  { id: 'slot-outer-s2', code: 'Blok E4', zone: 'Jalan Raya Selatan Timur', cx: 7, cz: 35.5, size: 7.8, facingAngle: Math.PI },
];

const JENJANG_ROOF_HEX: Record<SchoolJenjang, number> = {
  SD: 0xc9302c, // Rich brick red roof
  SMP: 0x1d4ed8, // Deep cobalt blue roof
  SMA: 0x1e6b43, // Deep forest emerald roof
  SMK: 0x6d28d9, // Rich royal violet roof
};

const JENJANG_ROOF_LABEL: Record<SchoolJenjang, string> = {
  SD: 'Atap Merah',
  SMP: 'Atap Biru',
  SMA: 'Atap Hijau',
  SMK: 'Atap Ungu',
};

const JENJANG_BADGE_CLS: Record<SchoolJenjang, string> = {
  SD: 'bg-[#fdeee9] text-[#9f3320] border-[#f0c7bd]',
  SMP: 'bg-[#eff6ff] text-[#1e40af] border-[#bfdbfe]',
  SMA: 'bg-[#e8f3ec] text-[#224733] border-[#b6d3c1]',
  SMK: 'bg-[#f5f3ff] text-[#5b21b6] border-[#ddd6fe]',
};

interface WaypointPoint {
  x: number;
  z: number;
}

interface VehicleRuntime {
  group: THREE.Group;
  path: THREE.CatmullRomCurve3;
  progress: number;
  speed: number;
  isBus: boolean;
}

interface TrafficLightSignal {
  axis: 'ns' | 'ew';
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

interface SchoolMarkerInfo {
  school: SchoolInstance;
  slot: BlockSlot;
  group: THREE.Group;
  highlightRing: THREE.Mesh;
  flagMesh: THREE.Mesh;
  baseY: number;
}

interface EmptySlotMarkerInfo {
  slot: BlockSlot;
  group: THREE.Group;
  highlightRing: THREE.Mesh;
}

interface ScreenSchoolPin {
  school: SchoolInstance;
  slot: BlockSlot;
  x: number;
  y: number;
  visible: boolean;
}

interface ScreenEmptyPin {
  slot: BlockSlot;
  x: number;
  y: number;
  visible: boolean;
}

function createLegoGrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3b8245';
    ctx.fillRect(0, 0, size, size);

    const step = 32;
    for (let y = step / 2; y < size; y += step) {
      for (let x = step / 2; x < size; x += step) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        ctx.beginPath();
        ctx.arc(x + 1.4, y + 1.8, 8.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#479452';
        ctx.beginPath();
        ctx.arc(x, y, 8.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.beginPath();
        ctx.arc(x - 1.8, y - 1.8, 4.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(34, 34);
  return tex;
}

function createRoofTileTexture(baseColorHex: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const baseCol = new THREE.Color(baseColorHex);
  const darkCol = baseCol.clone().multiplyScalar(0.8);
  const lightCol = baseCol.clone().lerp(new THREE.Color(0xffffff), 0.16);
  if (ctx) {
    ctx.fillStyle = `#${baseCol.getHexString()}`;
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 8;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = `#${darkCol.getHexString()}`;
      ctx.fillRect(0, r * rh + rh - 2.2, size, 2.2);
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(c * cw + offset, r * rh, 1.5, rh);
        ctx.fillStyle = `#${lightCol.getHexString()}`;
        ctx.globalAlpha = 0.22;
        ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 5, rh * 0.35);
        ctx.globalAlpha = 1;
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 2.4);
  return tex;
}

function createSchoolSignTexture(label: string, bgHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = '#fffdf7';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 34, 230);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCompositeTree(scale = 1, kind: 'round' | 'pine' = 'round'): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.88 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: kind === 'pine' ? 0x1e6036 : 0x2b7e3e,
    roughness: 0.72,
  });
  const leafHiMat = new THREE.MeshStandardMaterial({
    color: kind === 'pine' ? 0x287846 : 0x3b964f,
    roughness: 0.68,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.85, 8), trunkMat);
  trunk.position.y = 0.42;
  trunk.castShadow = true;
  g.add(trunk);

  if (kind === 'pine') {
    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.95, 8), leafMat);
    tier1.position.y = 1.1;
    tier1.castShadow = true;
    const tier2 = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.85, 8), leafHiMat);
    tier2.position.y = 1.65;
    tier2.castShadow = true;
    const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 8), leafMat);
    tier3.position.y = 2.15;
    tier3.castShadow = true;
    g.add(tier1, tier2, tier3);
  } else {
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.64, 1), leafMat);
    c1.position.y = 1.25;
    c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 1), leafHiMat);
    c2.position.set(0.22, 1.48, 0.14);
    c2.castShadow = true;
    const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 1), leafHiMat);
    c3.position.set(-0.2, 1.4, -0.14);
    c3.castShadow = true;
    g.add(c1, c2, c3);
  }

  g.scale.setScalar(scale);
  return g;
}

function buildStreetLamp(
  sharedBulbMat?: THREE.MeshStandardMaterial,
  sharedPoolMat?: THREE.MeshBasicMaterial,
): { group: THREE.Group; poolMesh?: THREE.Mesh } {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
  const bulbMat =
    sharedBulbMat ||
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 1.9, 6), metalMat);
  post.position.y = 0.95;
  post.castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.48), metalMat);
  arm.position.set(0, 1.88, 0.2);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.26), bulbMat);
  lamp.position.set(0, 1.83, 0.38);
  g.add(post, arm, lamp);

  let poolMesh: THREE.Mesh | undefined;
  if (sharedPoolMat) {
    poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 4.8), sharedPoolMat);
    poolMesh.rotation.x = -Math.PI / 2;
    poolMesh.position.set(0, 0.145, 0.62);
    poolMesh.visible = false;
    g.add(poolMesh);
  }

  return { group: g, poolMesh };
}

function buildCompositeVehicle(
  colorHex: number,
  isBus: boolean,
  sharedHeadMat?: THREE.MeshStandardMaterial,
  sharedTailMat?: THREE.MeshStandardMaterial,
  sharedBeamMat?: THREE.MeshBasicMaterial,
): { group: THREE.Group; beamMesh?: THREE.Mesh } {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.35,
    metalness: 0.12,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38618c,
    roughness: 0.18,
    metalness: 0.25,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.25,
    metalness: 0.65,
  });
  const headMat =
    sharedHeadMat ||
    new THREE.MeshStandardMaterial({
      color: 0xfff8d6,
      emissive: 0xffe484,
      emissiveIntensity: 0.6,
    });
  const tailMat =
    sharedTailMat ||
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.5,
    });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

  const length = isBus ? 2.25 : 1.45;
  const width = isBus ? 0.96 : 0.82;
  const lowerH = isBus ? 0.55 : 0.34;

  // Lower chassis
  const lower = new THREE.Mesh(new THREE.BoxGeometry(width, lowerH, length), bodyMat);
  lower.position.y = 0.22 + lowerH / 2;
  lower.castShadow = true;
  g.add(lower);

  // Cabin / upper shell
  const cabinLen = isBus ? length * 0.86 : length * 0.56;
  const cabinH = isBus ? 0.42 : 0.28;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, cabinH, cabinLen), bodyMat);
  cabin.position.set(0, 0.22 + lowerH + cabinH / 2, isBus ? -0.05 : -0.08);
  cabin.castShadow = true;
  g.add(cabin);

  // Windshield + side windows band
  const winBand = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.92, cabinH * 0.65, cabinLen * 0.88),
    glassMat,
  );
  winBand.position.copy(cabin.position);
  g.add(winBand);

  if (isBus) {
    // White LEGO roof plate
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.92, 0.08, cabinLen * 0.96),
      trimMat,
    );
    roof.position.set(0, 0.22 + lowerH + cabinH + 0.04, -0.05);
    g.add(roof);
  }

  // Headlights (+Z forward) & taillights (-Z rear)
  for (const sx of [-width * 0.3, width * 0.3]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), headMat);
    hl.position.set(sx, 0.32, length / 2 + 0.01);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), tailMat);
    tl.position.set(sx, 0.32, -length / 2 - 0.01);
    g.add(hl, tl);
  }

  let beamMesh: THREE.Mesh | undefined;
  if (sharedBeamMat) {
    const beamLen = isBus ? 3.2 : 2.5;
    const beamW = isBus ? 1.55 : 1.25;
    beamMesh = new THREE.Mesh(new THREE.PlaneGeometry(beamW, beamLen), sharedBeamMat);
    beamMesh.rotation.x = -Math.PI / 2;
    beamMesh.position.set(0, 0.045, length / 2 + beamLen / 2 - 0.08);
    beamMesh.visible = false;
    g.add(beamMesh);
  }

  // 4 Wheels with metallic hubs
  const wheelZ = isBus ? 0.68 : 0.44;
  const wheelGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.14, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.15, 10);
  hubGeo.rotateZ(Math.PI / 2);

  for (const wz of [-wheelZ, wheelZ]) {
    for (const wx of [-width / 2 - 0.02, width / 2 + 0.02]) {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(wx, 0.19, wz);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, rimMat);
      hub.position.copy(tire.position);
      g.add(tire, hub);
    }
  }

  return { group: g, beamMesh };
}

function buildTrafficLight(): { group: THREE.Group; signal: Omit<TrafficLightSignal, 'axis'> } {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.4,
    metalness: 0.6,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.14, 8), poleMat);
  base.position.y = 0.07;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 2.05, 8), poleMat);
  post.position.y = 1.05;
  post.castShadow = true;
  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.72, 0.28), poleMat);
  headBox.position.y = 2.18;
  headBox.castShadow = true;
  g.add(base, post, headBox);

  const redMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.15,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.15,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 1.4,
  });

  const bulbGeo = new THREE.SphereGeometry(0.085, 8, 8);
  const rBulb = new THREE.Mesh(bulbGeo, redMat);
  rBulb.position.set(0, 2.38, 0.14);
  const yBulb = new THREE.Mesh(bulbGeo, yellowMat);
  yBulb.position.set(0, 2.18, 0.14);
  const gBulb = new THREE.Mesh(bulbGeo, greenMat);
  gBulb.position.set(0, 1.98, 0.14);
  g.add(rBulb, yBulb, gBulb);

  return { group: g, signal: { redMat, yellowMat, greenMat } };
}

function buildArchedBridge(): THREE.Group {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
  const deckAsphaltMat = new THREE.MeshStandardMaterial({ color: 0x454d58, roughness: 0.88 });
  const archSteelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.4,
    metalness: 0.35,
  });

  // Elevated bridge deck spanning Z across canal
  const deck = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 0.85, 0.32, 7.6), concreteMat);
  deck.position.y = 0.28;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  const roadTop = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH - 0.1, 0.06, 7.62), deckAsphaltMat);
  roadTop.position.y = 0.45;
  roadTop.receiveShadow = true;
  g.add(roadTop);

  // Dashed lane lines on bridge
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
  for (let dz = -2.8; dz <= 2.8; dz += 1.4) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.72), dashMat);
    dash.position.set(0, 0.49, dz);
    g.add(dash);
  }

  // Twin parabolic arched ribs on left & right sides
  for (const sx of [-(ROAD_WIDTH / 2 + 0.25), ROAD_WIDTH / 2 + 0.25]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0.35, -3.5),
      new THREE.Vector3(sx, 1.55, -1.8),
      new THREE.Vector3(sx, 2.05, 0),
      new THREE.Vector3(sx, 1.55, 1.8),
      new THREE.Vector3(sx, 0.35, 3.5),
    ]);
    const archMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.13, 8, false),
      archSteelMat,
    );
    archMesh.castShadow = true;
    g.add(archMesh);

    for (const hz of [-2.2, -1.1, 0, 1.1, 2.2]) {
      const t = (hz + 3.5) / 7.0;
      const pt = curve.getPoint(t);
      const h = Math.max(0.2, pt.y - 0.35);
      const hanger = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.038, h, 6),
        archSteelMat,
      );
      hanger.position.set(sx, 0.35 + h / 2, hz);
      g.add(hanger);
    }
  }

  return g;
}

function buildSchoolCompound(
  school: SchoolInstance,
  isActive: boolean,
  slot: BlockSlot,
  sharedGatePoolMat?: THREE.MeshBasicMaterial,
): {
  group: THREE.Group;
  highlightRing: THREE.Mesh;
  flagMesh: THREE.Mesh;
  hitBox: THREE.Mesh;
  nightGlassMat: THREE.MeshStandardMaterial;
  nightLampMat: THREE.MeshStandardMaterial;
  nightSignMats: THREE.MeshStandardMaterial[];
  gatePools: THREE.Mesh[];
} {
  const g = new THREE.Group();
  g.position.set(slot.cx, 0, slot.cz);
  g.rotation.y = slot.facingAngle;

  const lotW = slot.size;
  const lotD = slot.size;
  const s = lotW / 8.6;
  const roofHex = JENJANG_ROOF_HEX[school.jenjang] || JENJANG_ROOF_HEX.SD;
  const accentHex =
    school.jenjang === 'SD'
      ? 0xb92b27
      : school.jenjang === 'SMP'
        ? 0x1e40af
        : school.jenjang === 'SMA'
          ? 0x166534
          : 0x5b21b6;

  const roofTileTex = createRoofTileTexture(roofHex);
  const signLabel =
    school.jenjang === 'SD'
      ? 'SD NEGERI'
      : school.jenjang === 'SMP'
        ? 'SMP NEGERI'
        : school.jenjang === 'SMA'
          ? 'SMA NEGERI'
          : 'SMK NEGERI';
  const signBg =
    school.jenjang === 'SD'
      ? '#9f231f'
      : school.jenjang === 'SMP'
        ? '#1e3a8a'
        : school.jenjang === 'SMA'
          ? '#14532d'
          : '#4c1d95';
  const signTex = createSchoolSignTexture(signLabel, signBg, '#f5c451');

  const yardMat = new THREE.MeshStandardMaterial({
    color: school.jenjang === 'SMA' ? 0x679850 : school.jenjang === 'SMP' ? 0x6d9c55 : 0x72a256,
    roughness: 0.88,
  });
  const paveMat = new THREE.MeshStandardMaterial({ color: 0xbcb4a5, roughness: 0.84 });
  const walkTileMat = new THREE.MeshStandardMaterial({ color: 0xd9d0be, roughness: 0.78 });
  const courtMat = new THREE.MeshStandardMaterial({
    color: school.jenjang === 'SMK' ? 0x475569 : 0x3b6e8c,
    roughness: 0.78,
  });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x7f786d, roughness: 0.78 });
  const dadoMat = new THREE.MeshStandardMaterial({
    color: school.jenjang === 'SD' ? 0xc97b63 : 0xbdb3a1,
    roughness: 0.74,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e3, roughness: 0.66 });
  const pilasterMat = new THREE.MeshStandardMaterial({ color: 0xe7decb, roughness: 0.64 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0xd8ceba, roughness: 0.62 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.45 });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: roofTileTex,
    roughness: 0.52,
  });
  const annexRoofMat = new THREE.MeshStandardMaterial({
    color: school.jenjang === 'SD' ? 0xffffff : accentHex,
    map: school.jenjang === 'SD' ? roofTileTex : undefined,
    roughness: 0.5,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2b5a7d,
    emissive: 0xffc663,
    emissiveIntensity: 0,
    roughness: 0.16,
    metalness: 0.34,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3c434f, roughness: 0.52 });
  const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x784421, roughness: 0.58 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x9aa5b4, roughness: 0.72 });
  const brickPillarMat = new THREE.MeshStandardMaterial({
    color: school.jenjang === 'SD' ? 0xb54834 : 0x788292,
    roughness: 0.66,
  });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x2f7d43, roughness: 0.78 });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    toneMapped: false,
  });
  const gatePools: THREE.Mesh[] = [];
  const nightSignMats: THREE.MeshStandardMaterial[] = [];

  // 1. Yard pad slightly raised over baseplate
  const pad = new THREE.Mesh(new THREE.BoxGeometry(lotW, 0.14, lotD), yardMat);
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  g.add(pad);

  // Highlight border ring tightly hugging lot boundary
  const ringMat = new THREE.MeshStandardMaterial({
    color: isActive ? 0xd97706 : 0x385747,
    roughness: 0.4,
    emissive: isActive ? 0xb45309 : 0x000000,
    emissiveIntensity: isActive ? 0.28 : 0,
    transparent: true,
    opacity: isActive ? 0.92 : 0,
  });
  const ringShape = new THREE.Shape();
  const hw = lotW / 2 + 0.18;
  ringShape.moveTo(-hw, -hw);
  ringShape.lineTo(hw, -hw);
  ringShape.lineTo(hw, hw);
  ringShape.lineTo(-hw, hw);
  ringShape.closePath();
  const hole = new THREE.Path();
  const ihw = lotW / 2 + 0.02;
  hole.moveTo(-ihw, -ihw);
  hole.lineTo(ihw, -ihw);
  hole.lineTo(ihw, ihw);
  hole.lineTo(-ihw, ihw);
  hole.closePath();
  ringShape.holes.push(hole);
  const ringGeo = new THREE.ExtrudeGeometry(ringShape, { depth: 0.07, bevelEnabled: false });
  ringGeo.rotateX(Math.PI / 2);
  const highlightRing = new THREE.Mesh(ringGeo, ringMat);
  highlightRing.position.y = 0.15;
  g.add(highlightRing);

  // Paved courtyard, entry walkway & ceremony/sports court (+Z is front facing road)
  const courtyard = new THREE.Mesh(
    new THREE.BoxGeometry(lotW * 0.62, 0.035, lotD * 0.45),
    paveMat,
  );
  courtyard.position.set(0.35 * s, 0.15, 1.45 * s);
  courtyard.receiveShadow = true;
  g.add(courtyard);

  const gateWalk = new THREE.Mesh(
    new THREE.BoxGeometry(1.55 * s, 0.04, 3.8 * s),
    walkTileMat,
  );
  gateWalk.position.set(0.25 * s, 0.154, 1.95 * s);
  gateWalk.receiveShadow = true;
  g.add(gateWalk);

  const ceremonyPad = new THREE.Mesh(
    new THREE.BoxGeometry(2.15 * s, 0.02, 1.42 * s),
    courtMat,
  );
  ceremonyPad.position.set(1.25 * s, 0.172, 1.72 * s);
  ceremonyPad.receiveShadow = true;
  g.add(ceremonyPad);

  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const courtLine = new THREE.Mesh(new THREE.BoxGeometry(1.85 * s, 0.01, 0.08 * s), lineMat);
  courtLine.position.set(1.25 * s, 0.184, 1.72 * s);
  g.add(courtLine);

  // Low perimeter walls + Brick Pillars + Front Gate Gapura (+Z side)
  const wallH = 0.36;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(lotW - 0.24, wallH, 0.2), fenceMat);
  backWall.position.set(0, 0.14 + wallH / 2, -lotD / 2 + 0.22);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, wallH, lotD - 0.24), fenceMat);
  leftWall.position.set(-lotW / 2 + 0.22, 0.14 + wallH / 2, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, wallH, lotD - 0.24), fenceMat);
  rightWall.position.set(lotW / 2 - 0.22, 0.14 + wallH / 2, 0);
  const frontWallL = new THREE.Mesh(new THREE.BoxGeometry(lotW * 0.36, wallH, 0.2), fenceMat);
  frontWallL.position.set(-lotW * 0.29, 0.14 + wallH / 2, lotD / 2 - 0.22);
  const frontWallR = new THREE.Mesh(new THREE.BoxGeometry(lotW * 0.28, wallH, 0.2), fenceMat);
  frontWallR.position.set(lotW * 0.33, 0.14 + wallH / 2, lotD / 2 - 0.22);
  g.add(backWall, leftWall, rightWall, frontWallL, frontWallR);

  // Front hedge planters with colorful blossoms flanking Gapura
  const flowerMatRed = new THREE.MeshStandardMaterial({ color: 0xe85d44, roughness: 0.65 });
  const flowerMatGold = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.65 });
  for (const [hx, fm] of [
    [-2.05 * s, flowerMatRed],
    [2.45 * s, flowerMatGold],
  ] as const) {
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(1.35 * s, 0.22, 0.36 * s), shrubMat);
    hedge.position.set(hx, 0.25, lotD / 2 - 0.54);
    hedge.castShadow = true;
    const bloom = new THREE.Mesh(new THREE.BoxGeometry(1.0 * s, 0.1, 0.18 * s), fm);
    bloom.position.set(hx, 0.38, lotD / 2 - 0.54);
    g.add(hedge, bloom);
  }

  // Ornamental Front Gapura Gate centered on walkway (x = 0.25 * s)
  const gateX = 0.25 * s;
  const gateZ = lotD / 2 - 0.22;
  for (const gx of [gateX - 1.0 * s, gateX + 1.0 * s]) {
    const pillarBase = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.22, 0.42 * s), plinthMat);
    pillarBase.position.set(gx, 0.25, gateZ);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32 * s, 0.88, 0.32 * s), brickPillarMat);
    pillar.position.set(gx, 0.14 + 0.55, gateZ);
    pillar.castShadow = true;
    const pillarCap = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 0.12, 0.4 * s), corniceMat);
    pillarCap.position.set(gx, 0.14 + 1.02, gateZ);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 10, 8), lampGlowMat);
    lamp.position.set(gx, 0.14 + 1.15, gateZ);
    g.add(pillarBase, pillar, pillarCap, lamp);
    if (sharedGatePoolMat) {
      const gPool = new THREE.Mesh(new THREE.PlaneGeometry(2.6 * s, 2.6 * s), sharedGatePoolMat);
      gPool.rotation.x = -Math.PI / 2;
      gPool.position.set(gx, 0.19, gateZ + 0.35 * s);
      gPool.visible = false;
      gatePools.push(gPool);
      g.add(gPool);
    }
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.45 * s, 0.22, 0.36 * s), roofMat);
  lintel.position.set(gateX, 0.14 + 1.02, gateZ);
  lintel.castShadow = true;
  const gateSignMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughness: 0.42,
  });
  nightSignMats.push(gateSignMat);
  const gateSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.75 * s, 0.24, 0.08),
    gateSignMat,
  );
  gateSign.position.set(gateX, 0.14 + 1.12, gateZ + 0.18 * s);
  g.add(lintel, gateSign);

  // Open wrought-iron gate leaves swung inward
  for (const [gx, rot] of [
    [gateX - 0.72 * s, 0.45],
    [gateX + 0.72 * s, -0.45],
  ] as const) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.68 * s, 0.52, 0.05), frameMat);
    leaf.position.set(gx, 0.44, gateZ - 0.26 * s);
    leaf.rotation.y = rot;
    g.add(leaf);
  }

  // Main School Building scaled cleanly within lot
  const isTwoStory = school.jenjang === 'SMP' || school.jenjang === 'SMA';
  const bW = (school.jenjang === 'SMK' ? 5.2 : 4.95) * s;
  const bH = (isTwoStory ? 2.2 : 1.78) * s;
  const bD = 2.4 * s;
  const bX = 0.45 * s;
  const bZ = -1.65 * s;

  // Stone foundation plinth + Dado wainscot band
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.26, 0.18, bD + 0.26), plinthMat);
  plinth.position.set(bX, 0.14 + 0.09, bZ);
  g.add(plinth);

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(bW, bH, bD), wallMat);
  mainBody.position.set(bX, 0.24 + bH / 2, bZ);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  const dadoBand = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.06, 0.36 * s, bD + 0.06), dadoMat);
  dadoBand.position.set(bX, 0.24 + 0.18 * s, bZ);
  g.add(dadoBand);

  // Vertical architectural wall pilasters across front facade
  for (const pxOff of [-bW * 0.47, -bW * 0.18, bW * 0.18, bW * 0.47]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, bH + 0.02, bD + 0.1), pilasterMat);
    pil.position.set(bX + pxOff, 0.24 + bH / 2, bZ);
    g.add(pil);
  }

  // Floor divider cornice band + top eave trim
  if (isTwoStory) {
    const floorBand = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.18, 0.11, bD + 0.18), corniceMat);
    floorBand.position.set(bX, 0.24 + bH * 0.48, bZ);
    g.add(floorBand);
  }
  const topCornice = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.2, 0.12, bD + 0.2), corniceMat);
  topCornice.position.set(bX, 0.24 + bH - 0.04, bZ);
  g.add(topCornice);

  // Pitched prism roof with overhang, fascia trim, ridge cap & Nusantara finials
  const roofPeak = (school.jenjang === 'SMA' ? 1.24 : 1.12) * s;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-bD / 2 - 0.32 * s, 0);
  roofShape.lineTo(0, roofPeak);
  roofShape.lineTo(bD / 2 + 0.32 * s, 0);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: bW + 0.62 * s,
    bevelEnabled: false,
  });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.center();
  const mainRoof = new THREE.Mesh(roofGeo, roofMat);
  mainRoof.position.set(bX, 0.24 + bH + roofPeak * 0.48, bZ);
  mainRoof.castShadow = true;
  g.add(mainRoof);

  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.66 * s, 0.11, 0.22), corniceMat);
  ridgeCap.position.set(bX, 0.24 + bH + roofPeak * 0.96, bZ);
  g.add(ridgeCap);

  // Ornamental roof ridge finials (mahkota bubungan)
  for (const fx of [bX - bW * 0.48, bX + bW * 0.48]) {
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.34 * s, 4), trimMat);
    finial.rotation.y = Math.PI / 4;
    finial.position.set(fx, 0.24 + bH + roofPeak + 0.14 * s, bZ);
    g.add(finial);
  }

  // SMA clock/bell cupola gable on main roof peak
  if (school.jenjang === 'SMA') {
    const cupola = new THREE.Mesh(new THREE.BoxGeometry(0.76 * s, 0.54 * s, 0.76 * s), wallMat);
    cupola.position.set(bX, 0.24 + bH + roofPeak * 0.95, bZ);
    const cupolaTop = new THREE.Mesh(new THREE.ConeGeometry(0.6 * s, 0.46 * s, 4), trimMat);
    cupolaTop.rotation.y = Math.PI / 4;
    cupolaTop.position.set(bX, 0.24 + bH + roofPeak * 0.95 + 0.48 * s, bZ);
    g.add(cupola, cupolaTop);
  }

  // Front Covered Terrace / Selasar + Entry Steps + Portico Gable
  const verandaZ = bZ + bD / 2 + 0.42 * s;
  const verandaBase = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.96, 0.16, 0.88 * s), plinthMat);
  verandaBase.position.set(bX, 0.14 + 0.08, verandaZ);
  verandaBase.receiveShadow = true;
  const verandaRoof = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.98, 0.12, 0.96 * s), roofMat);
  verandaRoof.position.set(bX, 0.24 + 1.18 * s, verandaZ);
  verandaRoof.castShadow = true;
  g.add(verandaBase, verandaRoof);

  // Veranda pillars along selasar
  for (const vxOff of [-bW * 0.44, -bW * 0.22, bW * 0.22, bW * 0.44]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * s, 0.08 * s, 1.05 * s, 8), pilasterMat);
    col.position.set(bX + vxOff, 0.28 + 0.52 * s, verandaZ + 0.32 * s);
    col.castShadow = true;
    g.add(col);
  }

  // Central Entrance Portico Gable, Stairs & Double Wooden Door
  const porchW = 1.66 * s;
  const porch = new THREE.Mesh(new THREE.BoxGeometry(porchW, 1.32 * s, 1.04 * s), wallMat);
  porch.position.set(bX, 0.24 + 0.66 * s, bZ + bD / 2 + 0.36 * s);
  porch.castShadow = true;

  const porchRoofShape = new THREE.Shape();
  porchRoofShape.moveTo(-porchW / 2 - 0.22 * s, 0);
  porchRoofShape.lineTo(0, 0.68 * s);
  porchRoofShape.lineTo(porchW / 2 + 0.22 * s, 0);
  porchRoofShape.closePath();
  const porchRoofGeo = new THREE.ExtrudeGeometry(porchRoofShape, {
    depth: 1.24 * s,
    bevelEnabled: false,
  });
  porchRoofGeo.center();
  const porchRoof = new THREE.Mesh(porchRoofGeo, roofMat);
  porchRoof.position.set(bX, 0.24 + 1.6 * s, bZ + bD / 2 + 0.42 * s);
  porchRoof.castShadow = true;

  // Entry stairs + Double wooden door + Transom glass + School nameplate on portico fascia
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.38 * s, 0.1, 0.48 * s), walkTileMat);
  step1.position.set(bX, 0.19, verandaZ + 0.5 * s);
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76 * s, 0.96 * s, 0.08), frameMat);
  doorFrame.position.set(bX, 0.24 + 0.48 * s, bZ + bD / 2 + 0.89 * s);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.82 * s, 0.1), doorWoodMat);
  doorPanel.position.set(bX, 0.24 + 0.42 * s, bZ + bD / 2 + 0.9 * s);
  const porticoSignMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughness: 0.4,
  });
  nightSignMats.push(porticoSignMat);
  const porticoSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.26 * s, 0.2 * s, 0.06),
    porticoSignMat,
  );
  porticoSign.position.set(bX, 0.24 + 1.18 * s, bZ + bD / 2 + 0.91 * s);
  // Subtle selasar ceiling lantern above portico entrance
  const porticoLamp = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, 0.06, 0.12), lampGlowMat);
  porticoLamp.position.set(bX, 0.24 + 1.04 * s, bZ + bD / 2 + 0.88 * s);
  g.add(porch, porchRoof, step1, doorFrame, doorPanel, porticoSign, porticoLamp);

  // Multi-pane Front Windows (with mullions, sills & sunshade awnings) + Side/Back Windows
  const rowYs = isTwoStory ? [0.82 * s, 1.68 * s] : [0.98 * s];
  const frontWinZ = bZ + bD / 2;
  for (const wy of rowYs) {
    for (const wxOff of [-1.72 * s, -1.06 * s, 1.06 * s, 1.72 * s]) {
      const wx = bX + wxOff;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.54 * s, 0.5 * s, 0.07), frameMat);
      frame.position.set(wx, wy, frontWinZ + 0.01);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.44 * s, 0.4 * s, 0.09), glassMat);
      win.position.set(wx, wy, frontWinZ + 0.015);
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.04 * s, 0.42 * s, 0.11), pilasterMat);
      mullionV.position.set(wx, wy, frontWinZ + 0.018);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.06, 0.14), corniceMat);
      sill.position.set(wx, wy - 0.26 * s, frontWinZ + 0.04);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.06, 0.22), trimMat);
      awning.position.set(wx, wy + 0.28 * s, frontWinZ + 0.08);
      awning.rotation.x = 0.25;
      g.add(frame, win, mullionV, sill, awning);
    }
    // Rear & Right side windows so 360 orbit shows authentic details
    for (const wxOff of [-1.55 * s, 0, 1.55 * s]) {
      const backWin = new THREE.Mesh(new THREE.BoxGeometry(0.56 * s, 0.4 * s, 0.08), glassMat);
      backWin.position.set(bX + wxOff, wy, bZ - bD / 2 - 0.01);
      g.add(backWin);
    }
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42 * s, 0.68 * s), glassMat);
    sideWin.position.set(bX + bW / 2 + 0.01, wy, bZ);
    g.add(sideWin);
  }

  // Flagpole with Upacara Podium + Merah Putih flag in courtyard beside walkway
  const podiumMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.68 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.65, roughness: 0.28 });
  const podiumBase = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.16, 0.85 * s), podiumMat);
  podiumBase.position.set(-0.78 * s, 0.22, 1.55 * s);
  const podiumTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 8), corniceMat);
  podiumTop.position.set(-0.78 * s, 0.36, 1.55 * s);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 2.38 * s, 6), poleMat);
  pole.position.set(-0.78 * s, 0.36 + 1.18 * s, 1.55 * s);
  const poleFinial = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), trimMat);
  poleFinial.position.set(-0.78 * s, 0.36 + 2.38 * s, 1.55 * s);
  g.add(podiumBase, podiumTop, pole, poleFinial);

  const flagCanvas = document.createElement('canvas');
  flagCanvas.width = 64;
  flagCanvas.height = 40;
  const fctx = flagCanvas.getContext('2d');
  if (fctx) {
    fctx.fillStyle = '#c81e3a';
    fctx.fillRect(0, 0, 64, 20);
    fctx.fillStyle = '#f8fafc';
    fctx.fillRect(0, 20, 64, 20);
  }
  const flagTex = new THREE.CanvasTexture(flagCanvas);
  flagTex.colorSpace = THREE.SRGBColorSpace;
  const flagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.42, 4, 1),
    new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.75 }),
  );
  flagMesh.position.set(-0.78 * s + 0.36, 0.36 + 2.12 * s, 1.55 * s);
  g.add(flagMesh);

  // Left Wing Classroom / Library / Workshop (with REAL pitched gable roof instead of a flat slab!)
  const wW = 1.75 * s;
  const wH = 1.24 * s;
  const wD = 2.3 * s;
  const wX = -2.4 * s;
  const wZ = 0.25 * s;
  const wingPlinth = new THREE.Mesh(new THREE.BoxGeometry(wW + 0.16, 0.14, wD + 0.16), plinthMat);
  wingPlinth.position.set(wX, 0.14 + 0.07, wZ);
  const annex = new THREE.Mesh(new THREE.BoxGeometry(wW, wH, wD), wallMat);
  annex.position.set(wX, 0.22 + wH / 2, wZ);
  annex.castShadow = true;
  annex.receiveShadow = true;
  const wingDado = new THREE.Mesh(new THREE.BoxGeometry(wW + 0.04, 0.3 * s, wD + 0.04), dadoMat);
  wingDado.position.set(wX, 0.22 + 0.15 * s, wZ);
  g.add(wingPlinth, annex, wingDado);

  // Wing windows facing courtyard (+X) and front (+Z)
  for (const wzOff of [-0.55 * s, 0.45 * s]) {
    const wGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36 * s, 0.56 * s), glassMat);
    wGlass.position.set(wX + wW / 2 + 0.01, 0.22 + 0.72 * s, wZ + wzOff);
    g.add(wGlass);
  }
  const wingFrontDoor = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.72 * s, 0.08), doorWoodMat);
  wingFrontDoor.position.set(wX, 0.22 + 0.36 * s, wZ + wD / 2 + 0.01);
  g.add(wingFrontDoor);

  if (school.jenjang === 'SMK') {
    const annexRoof = new THREE.Mesh(new THREE.BoxGeometry(wW + 0.22, 0.22 * s, wD + 0.22), annexRoofMat);
    annexRoof.position.set(wX, 0.22 + wH + 0.11 * s, wZ);
    annexRoof.castShadow = true;
    g.add(annexRoof);
    for (const sz of [-0.6 * s, 0.2 * s, 0.9 * s]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(1.4 * s, 0.18 * s, 0.26 * s), glassMat);
      vent.position.set(wX, 0.22 + wH + 0.28 * s, wZ + sz);
      g.add(vent);
    }
  } else {
    // Authentic pitched gable roof on the left classroom/library wing
    const wPeak = 0.78 * s;
    const wRoofShape = new THREE.Shape();
    wRoofShape.moveTo(-wW / 2 - 0.24 * s, 0);
    wRoofShape.lineTo(0, wPeak);
    wRoofShape.lineTo(wW / 2 + 0.24 * s, 0);
    wRoofShape.closePath();
    const wRoofGeo = new THREE.ExtrudeGeometry(wRoofShape, {
      depth: wD + 0.4 * s,
      bevelEnabled: false,
    });
    wRoofGeo.center();
    const wRoof = new THREE.Mesh(wRoofGeo, annexRoofMat);
    wRoof.position.set(wX, 0.22 + wH + wPeak * 0.48, wZ);
    wRoof.castShadow = true;
    const wRidge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, wD + 0.44 * s), corniceMat);
    wRidge.position.set(wX, 0.22 + wH + wPeak * 0.96, wZ);
    g.add(wRoof, wRidge);
  }

  // Jenjang-specific Courtyard Signature Features
  if (school.jenjang === 'SD') {
    // Composite SD Playground (Slide tower + ladder + chute + Swing set) on right courtyard
    const slideMat = new THREE.MeshStandardMaterial({ color: 0xe67e22, roughness: 0.4 });
    const frameSteel = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const playPad = new THREE.Mesh(
      new THREE.BoxGeometry(1.65 * s, 0.04, 2.0 * s),
      new THREE.MeshStandardMaterial({ color: 0xd9c29c, roughness: 0.85 }),
    );
    playPad.position.set(2.55 * s, 0.16, 0.45 * s);

    // Slide platform + yellow canopy + tilted red/orange chute
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.65 * s, 0.55 * s), frameSteel);
    tower.position.set(2.45 * s, 0.18 + 0.32 * s, -0.05 * s);
    const towerTop = new THREE.Mesh(new THREE.ConeGeometry(0.45 * s, 0.32 * s, 4), canopyMat);
    towerTop.rotation.y = Math.PI / 4;
    towerTop.position.set(2.45 * s, 0.18 + 0.8 * s, -0.05 * s);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.32 * s, 0.08, 0.92 * s), slideMat);
    chute.position.set(2.45 * s, 0.18 + 0.36 * s, 0.52 * s);
    chute.rotation.x = 0.52;
    chute.castShadow = true;

    // A-frame Swing Set beside slide
    const swingCross = new THREE.Mesh(new THREE.BoxGeometry(0.9 * s, 0.08, 0.08), frameSteel);
    swingCross.position.set(2.65 * s, 0.18 + 0.72 * s, 1.15 * s);
    for (const sx of [2.25 * s, 3.05 * s]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.75 * s, 0.07), frameSteel);
      leg.position.set(sx, 0.18 + 0.37 * s, 1.15 * s);
      g.add(leg);
    }
    const swingSeat = new THREE.Mesh(new THREE.BoxGeometry(0.3 * s, 0.06, 0.16 * s), slideMat);
    swingSeat.position.set(2.65 * s, 0.18 + 0.25 * s, 1.15 * s);
    g.add(playPad, tower, towerTop, chute, swingCross, swingSeat);
  } else if (school.jenjang === 'SMA') {
    // Symmetrical right wing pavilion with pitched roof
    const rW = 1.45 * s;
    const rH = 1.15 * s;
    const rD = 1.85 * s;
    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(rW, rH, rD), wallMat);
    rightWing.position.set(2.55 * s, 0.2 + rH / 2, 0.25 * s);
    rightWing.castShadow = true;
    const rRoof = new THREE.Mesh(new THREE.ConeGeometry(1.22 * s, 0.65 * s, 4), roofMat);
    rRoof.rotation.y = Math.PI / 4;
    rRoof.position.set(2.55 * s, 0.2 + rH + 0.32 * s, 0.25 * s);
    g.add(rightWing, rRoof);
  } else {
    // Neat campus garden pergola / bicycle shelter on right side for SMP/SMK
    const shedRoof = new THREE.Mesh(new THREE.BoxGeometry(1.25 * s, 0.1, 1.55 * s), trimMat);
    shedRoof.position.set(2.55 * s, 0.2 + 0.76 * s, 0.45 * s);
    shedRoof.castShadow = true;
    for (const [px, pz] of [
      [2.05 * s, -0.15 * s],
      [3.05 * s, -0.15 * s],
      [2.05 * s, 1.05 * s],
      [3.05 * s, 1.05 * s],
    ]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.74 * s, 0.07), frameMat);
      p.position.set(px, 0.2 + 0.37 * s, pz);
      g.add(p);
    }
    g.add(shedRoof);
  }

  // Corner trees cleanly inside compound walls
  const t1 = buildCompositeTree(0.72 * s, school.jenjang === 'SMA' ? 'pine' : 'round');
  t1.position.set(lotW / 2 - 0.85, 0.14, lotD / 2 - 0.95);
  const t2 = buildCompositeTree(0.68 * s, 'round');
  t2.position.set(-lotW / 2 + 0.85, 0.14, -lotD / 2 + 0.9);
  const t3 = buildCompositeTree(0.64 * s, 'pine');
  t3.position.set(-lotW / 2 + 0.95, 0.14, lotD / 2 - 0.95);
  g.add(t1, t2, t3);

  // Simplified invisible proxy collision box for fast raycasting
  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(lotW, 3.8, lotD),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitBox.position.y = 1.9;
  hitBox.userData.schoolId = school.id;
  g.add(hitBox);

  return {
    group: g,
    highlightRing,
    flagMesh,
    hitBox,
    nightGlassMat: glassMat,
    nightLampMat: lampGlowMat,
    nightSignMats,
    gatePools,
  };
}

function buildEmptySchoolBlock(
  slot: BlockSlot,
  slotIndex = 0,
): { group: THREE.Group; highlightRing: THREE.Mesh; hitBox: THREE.Mesh } {
  const g = new THREE.Group();
  g.position.set(slot.cx, 0, slot.cz);
  g.rotation.y = slot.facingAngle;

  const lotW = slot.size;
  const lotD = slot.size;
  const variant = slotIndex % 4;

  const kavlingMat = new THREE.MeshStandardMaterial({ color: 0xbcb4a2, roughness: 0.88 });
  const lawnColors = [0x5e954d, 0x679d52, 0x548b47, 0x639850];
  const innerLawnMat = new THREE.MeshStandardMaterial({
    color: lawnColors[variant],
    roughness: 0.86,
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xa6b0be, roughness: 0.72 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xd1c8b6, roughness: 0.82 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5a36, roughness: 0.7 });

  // Paved kavling pad + inner lawn
  const pad = new THREE.Mesh(new THREE.BoxGeometry(lotW, 0.11, lotD), kavlingMat);
  pad.position.y = 0.055;
  pad.receiveShadow = true;
  g.add(pad);

  const lawn = new THREE.Mesh(new THREE.BoxGeometry(lotW - 0.75, 0.03, lotD - 0.75), innerLawnMat);
  lawn.position.y = 0.12;
  lawn.receiveShadow = true;
  g.add(lawn);

  // Open front entrance apron (+Z facing road)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.03, 1.15), curbMat);
  apron.position.set(0, 0.135, lotD / 2 - 0.72);
  g.add(apron);

  if (variant === 0) {
    // Kavling Taman Asri: diagonal/cross stone footpath + 2 shade trees + park bench
    const walk1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.025, lotD * 0.76), pathMat);
    walk1.position.y = 0.138;
    const walk2 = new THREE.Mesh(new THREE.BoxGeometry(lotW * 0.72, 0.025, 0.85), pathMat);
    walk2.position.y = 0.138;
    g.add(walk1, walk2);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.42), woodMat);
    bench.position.set(-1.35, 0.24, 1.3);
    bench.castShadow = true;
    g.add(bench);

    const tr1 = buildCompositeTree(0.75, 'round');
    tr1.position.set(-lotW * 0.28, 0.13, -lotD * 0.26);
    const tr2 = buildCompositeTree(0.72, 'pine');
    tr2.position.set(lotW * 0.28, 0.13, -lotD * 0.24);
    g.add(tr1, tr2);
  } else if (variant === 1) {
    // Kavling Lapangan Warga: neighborhood green plaza + colorful corner flowerbeds + flagpole base
    const court = new THREE.Mesh(
      new THREE.BoxGeometry(lotW * 0.48, 0.028, lotD * 0.42),
      new THREE.MeshStandardMaterial({ color: 0x3f7192, roughness: 0.8 }),
    );
    court.position.set(0, 0.138, -0.35);
    g.add(court);

    const flowerMat1 = new THREE.MeshStandardMaterial({ color: 0xe85d44, roughness: 0.65 });
    const flowerMat2 = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.65 });
    for (const [fx, fz, fm] of [
      [-lotW * 0.3, lotD * 0.26, flowerMat1],
      [lotW * 0.3, lotD * 0.26, flowerMat2],
      [-lotW * 0.3, -lotD * 0.3, flowerMat2],
    ] as const) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.65), fm);
      bed.position.set(fx, 0.22, fz);
      g.add(bed);
    }
    const tr = buildCompositeTree(0.78, 'round');
    tr.position.set(lotW * 0.28, 0.13, -lotD * 0.28);
    g.add(tr);
  } else if (variant === 2) {
    // Kavling Siap Bangun: prepared masonry foundation slab + stacked timber/bricks + project sign
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(lotW * 0.56, 0.045, lotD * 0.44),
      new THREE.MeshStandardMaterial({ color: 0xd6d0c2, roughness: 0.78 }),
    );
    slab.position.set(0, 0.145, -0.45);
    slab.receiveShadow = true;
    g.add(slab);

    const brickStack = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.42, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xc25438, roughness: 0.68 }),
    );
    brickStack.position.set(-1.55, 0.34, 1.35);
    brickStack.castShadow = true;
    const timberStack = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.52), woodMat);
    timberStack.position.set(1.55, 0.27, 1.35);
    timberStack.castShadow = true;
    g.add(brickStack, timberStack);
  } else {
    // Kavling Kebun Edukasi: raised garden beds, pergola pavilion & twin pine trees
    const gazeboPad = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.05, 1.85), pathMat);
    gazeboPad.position.set(0, 0.15, -0.35);
    g.add(gazeboPad);
    for (const [px, pz] of [
      [-0.75, -1.1],
      [0.75, -1.1],
      [-0.75, 0.4],
      [0.75, 0.4],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.12), woodMat);
      post.position.set(px, 0.62, pz);
      g.add(post);
    }
    const gazeboRoof = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 0.55, 4),
      new THREE.MeshStandardMaterial({ color: 0xb8492e, roughness: 0.52 }),
    );
    gazeboRoof.rotation.y = Math.PI / 4;
    gazeboRoof.position.set(0, 1.32, -0.35);
    gazeboRoof.castShadow = true;
    g.add(gazeboRoof);

    const tr = buildCompositeTree(0.7, 'pine');
    tr.position.set(-lotW * 0.28, 0.13, -lotD * 0.26);
    g.add(tr);
  }

  // Subtle corner marker bollards (white-emerald stone instead of loud bright yellow cones)
  const bollardMat = new THREE.MeshStandardMaterial({
    color: variant === 2 ? 0xd99426 : 0xe5dfd2,
    roughness: 0.52,
  });
  const cornerDist = lotW / 2 - 0.3;
  const bollardGeo = new THREE.CylinderGeometry(0.1, 0.13, 0.28, 8);
  for (const bx of [-cornerDist, cornerDist]) {
    for (const bz of [-cornerDist, cornerDist]) {
      const b = new THREE.Mesh(bollardGeo, bollardMat);
      b.position.set(bx, 0.11 + 0.14, bz);
      b.castShadow = true;
      g.add(b);
    }
  }

  // Highlight ring tightly hugging lot boundary
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.4,
    emissive: 0x047857,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.0,
  });
  const ringShape = new THREE.Shape();
  const hw = lotW / 2 + 0.18;
  ringShape.moveTo(-hw, -hw);
  ringShape.lineTo(hw, -hw);
  ringShape.lineTo(hw, hw);
  ringShape.lineTo(-hw, hw);
  ringShape.closePath();
  const hole = new THREE.Path();
  const ihw = lotW / 2 + 0.02;
  hole.moveTo(-ihw, -ihw);
  hole.lineTo(ihw, -ihw);
  hole.lineTo(ihw, ihw);
  hole.lineTo(-ihw, ihw);
  hole.closePath();
  ringShape.holes.push(hole);
  const ringGeo = new THREE.ExtrudeGeometry(ringShape, { depth: 0.07, bevelEnabled: false });
  ringGeo.rotateX(Math.PI / 2);
  const highlightRing = new THREE.Mesh(ringGeo, ringMat);
  highlightRing.position.y = 0.14;
  g.add(highlightRing);

  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(lotW, 2.0, lotD),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitBox.position.y = 1.0;
  hitBox.userData.emptySlotId = slot.id;
  g.add(hitBox);

  return { group: g, highlightRing, hitBox };
}

function buildCivicParkBlock(
  cx: number,
  cz: number,
  size: number,
  variant: 'park' | 'civic',
  sharedLampBulbMat?: THREE.MeshStandardMaterial,
  sharedWindowMat?: THREE.MeshStandardMaterial,
  sharedFountainMat?: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const s = size / 8.0;
  const turfMat = new THREE.MeshStandardMaterial({ color: 0x529c4a, roughness: 0.88 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xc2b9a7, roughness: 0.82 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8b5a36, roughness: 0.7 });
  const lampOrbMat =
    sharedLampBulbMat ||
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.2,
      roughness: 0.25,
    });

  const base = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), turfMat);
  base.position.y = 0.06;
  base.receiveShadow = true;
  g.add(base);

  if (variant === 'park') {
    const walkH = new THREE.Mesh(new THREE.BoxGeometry(size * 0.86, 0.03, 0.82 * s), pathMat);
    walkH.position.y = 0.13;
    const walkV = new THREE.Mesh(new THREE.BoxGeometry(0.82 * s, 0.03, size * 0.86), pathMat);
    walkV.position.y = 0.13;
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(1.05 * s, 1.15 * s, 0.05, 16), pathMat);
    plaza.position.y = 0.14;
    g.add(walkH, walkV, plaza);

    // Central park fountain ring + sports corner
    const fountainBasin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65 * s, 0.75 * s, 0.22, 14),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 }),
    );
    fountainBasin.position.y = 0.25;
    const fountainWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52 * s, 0.52 * s, 0.24, 14),
      sharedFountainMat ||
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.2 }),
    );
    fountainWater.position.y = 0.26;
    g.add(fountainBasin, fountainWater);

    // Park garden bollard lanterns along plaza corners
    const parkPostMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
    for (const [lx, lz] of [
      [-1.0 * s, 1.0 * s],
      [1.0 * s, -1.0 * s],
    ]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.88 * s, 6), parkPostMat);
      p.position.set(lx, 0.14 + 0.44 * s, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 8, 8), lampOrbMat);
      bulb.position.set(lx, 0.14 + 0.92 * s, lz);
      g.add(p, bulb);
    }

    const court = new THREE.Mesh(
      new THREE.BoxGeometry(2.7 * s, 0.04, 1.9 * s),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.78 }),
    );
    court.position.set(1.55 * s, 0.14, 1.55 * s);
    g.add(court);

    // Flower beds & park benches
    const fRed = new THREE.MeshStandardMaterial({ color: 0xe85d44, roughness: 0.65 });
    const fGold = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.65 });
    const bed1 = new THREE.Mesh(new THREE.BoxGeometry(1.3 * s, 0.18, 0.55 * s), fRed);
    bed1.position.set(-1.6 * s, 0.2, 0.7 * s);
    const bed2 = new THREE.Mesh(new THREE.BoxGeometry(1.3 * s, 0.18, 0.55 * s), fGold);
    bed2.position.set(1.6 * s, 0.2, -0.7 * s);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.2, 0.36 * s), benchMat);
    bench.position.set(-1.35 * s, 0.22, -0.85 * s);
    g.add(bed1, bed2, bench);

    for (const [tx, tz, k] of [
      [-2.1 * s, -2.1 * s, 'pine'],
      [-2.2 * s, 1.9 * s, 'round'],
      [2.1 * s, -2.0 * s, 'round'],
      [-0.95 * s, -1.65 * s, 'pine'],
    ] as const) {
      const tr = buildCompositeTree(0.84 * s, k);
      tr.position.set(tx, 0.12, tz);
      g.add(tr);
    }
  } else {
    // Balai Kecamatan / Pendopo Joglo Hall
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(size * 0.78, 0.04, size * 0.78), pathMat);
    plaza.position.y = 0.14;
    const hallMat = new THREE.MeshStandardMaterial({ color: 0xf2e6cc, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.48 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.65 });
    const winMat =
      sharedWindowMat ||
      new THREE.MeshStandardMaterial({ color: 0x2b5a7d, roughness: 0.2, metalness: 0.3 });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(3.6 * s, 1.35 * s, 2.35 * s), hallMat);
    hall.position.set(0, 0.16 + 0.675 * s, -0.6 * s);
    hall.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.7 * s, 0.92 * s, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 0.16 + 1.8 * s, -0.6 * s);
    roof.castShadow = true;
    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(1.35 * s, 0.65 * s, 4), roofMat);
    upperRoof.rotation.y = Math.PI / 4;
    upperRoof.position.set(0, 0.16 + 2.38 * s, -0.6 * s);
    // Pendopo hall warm glowing windows + veranda lanterns
    for (const wx of [-1.05 * s, 1.05 * s]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.68 * s, 0.48 * s, 0.08), winMat);
      win.position.set(wx, 0.16 + 0.78 * s, 0.58 * s);
      g.add(win);
    }
    for (const px of [-1.2 * s, 0, 1.2 * s]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.12 * s, 1.25 * s, 8), pillarMat);
      col.position.set(px, 0.16 + 0.62 * s, 0.85 * s);
      col.castShadow = true;
      g.add(col);
      if (px !== 0) {
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.09 * s, 8, 8), lampOrbMat);
        lantern.position.set(px, 0.16 + 1.1 * s, 0.98 * s);
        g.add(lantern);
      }
    }
    const verandaRoof = new THREE.Mesh(new THREE.BoxGeometry(3.2 * s, 0.16 * s, 0.95 * s), roofMat);
    verandaRoof.position.set(0, 0.16 + 1.28 * s, 0.72 * s);
    g.add(plaza, hall, roof, upperRoof, verandaRoof);

    const t1 = buildCompositeTree(0.78 * s, 'round');
    t1.position.set(-2.2 * s, 0.12, 2.0 * s);
    const t2 = buildCompositeTree(0.78 * s, 'pine');
    t2.position.set(2.2 * s, 0.12, 2.0 * s);
    g.add(t1, t2);
  }

  return g;
}

function buildDistrictNeighborhoodBlock(
  cx: number,
  cz: number,
  size: number,
  kind: 'housing_a' | 'housing_b' | 'mosque' | 'market' | 'stadium' | 'clinic' | 'hill' | 'hill_tower' | 'lake',
  sharedWindowMat?: THREE.MeshStandardMaterial,
  sharedFloodMat?: THREE.MeshStandardMaterial,
): { group: THREE.Group; bobbingBoat?: THREE.Group } {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const s = size / 8.0;

  const turfMat = new THREE.MeshStandardMaterial({ color: 0x569b4e, roughness: 0.88 });
  const paveMat = new THREE.MeshStandardMaterial({ color: 0xc2b9a7, roughness: 0.84 });
  const wallCream = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.7 });
  const wallSage = new THREE.MeshStandardMaterial({ color: 0xe3ece4, roughness: 0.7 });
  const wallSand = new THREE.MeshStandardMaterial({ color: 0xede0c8, roughness: 0.72 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55 });
  const winMat =
    sharedWindowMat ||
    new THREE.MeshStandardMaterial({
      color: 0x2b5a7d,
      emissive: 0xffc663,
      emissiveIntensity: 0,
      roughness: 0.2,
    });

  let bobbingBoat: THREE.Group | undefined;

  if (kind === 'housing_a' || kind === 'housing_b') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), turfMat);
    base.position.y = 0.06;
    base.receiveShadow = true;
    const lane = new THREE.Mesh(new THREE.BoxGeometry(size * 0.88, 0.03, 1.05 * s), paveMat);
    lane.position.y = 0.13;
    g.add(base, lane);

    const roofColors =
      kind === 'housing_a'
        ? [0xc85334, 0x3b6e9c, 0xc98a2c, 0x3c7d52]
        : [0x2b6cb0, 0xb8492e, 0x7c3aed, 0xd97706];
    const walls = [wallCream, wallSage, wallSand, wallCream];
    const coords: Array<[number, number, number]> = [
      [-1.85 * s, -1.85 * s, 0],
      [1.85 * s, -1.85 * s, 0],
      [-1.85 * s, 1.85 * s, Math.PI],
      [1.85 * s, 1.85 * s, Math.PI],
    ];

    coords.forEach(([hx, hz, rot], idx) => {
      const hg = new THREE.Group();
      hg.position.set(hx, 0.12, hz);
      hg.rotation.y = rot;
      const hw = 2.4 * s;
      const hh = (idx % 2 === 0 ? 1.05 : 1.25) * s;
      const hd = 1.9 * s;
      const body = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), walls[idx]);
      body.position.y = hh / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      const rMat = new THREE.MeshStandardMaterial({ color: roofColors[idx], roughness: 0.5 });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.78 * s, 0.82 * s, 4), rMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = hh + 0.4 * s;
      roof.castShadow = true;
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.62 * s, 0.08), frameMat);
      door.position.set(0, 0.31 * s, hd / 2 + 0.01);
      // Warm night windows on house front & sides
      for (const wx of [-0.66 * s, 0.66 * s]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.36 * s, 0.34 * s, 0.08), winMat);
        w.position.set(wx, 0.56 * s, hd / 2 + 0.01);
        hg.add(w);
      }
      const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34 * s, 0.44 * s), winMat);
      sideW.position.set(hw / 2 + 0.01, 0.56 * s, 0);
      hg.add(body, roof, door, sideW);
      g.add(hg);
    });

    const t1 = buildCompositeTree(0.7 * s, 'round');
    t1.position.set(0, 0.12, -2.5 * s);
    const t2 = buildCompositeTree(0.66 * s, 'pine');
    t2.position.set(0, 0.12, 2.5 * s);
    g.add(t1, t2);
  } else if (kind === 'mosque') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), turfMat);
    base.position.y = 0.06;
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(size * 0.86, 0.04, size * 0.86), paveMat);
    plaza.position.y = 0.14;
    plaza.receiveShadow = true;
    g.add(base, plaza);

    const domeMat = new THREE.MeshStandardMaterial({ color: 0x1e6b43, roughness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.25, metalness: 0.45 });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(3.8 * s, 1.75 * s, 3.4 * s), wallCream);
    hall.position.set(-0.35 * s, 0.16 + 0.875 * s, -0.2 * s);
    hall.castShadow = true;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.18 * s, 1.28 * s, 0.42 * s, 16), wallSand);
    drum.position.set(-0.35 * s, 0.16 + 1.95 * s, -0.2 * s);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.22 * s, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
      domeMat,
    );
    dome.position.set(-0.35 * s, 0.16 + 2.12 * s, -0.2 * s);
    dome.castShadow = true;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.1 * s, 0.55 * s, 8), goldMat);
    spire.position.set(-0.35 * s, 0.16 + 3.45 * s, -0.2 * s);
    // Illuminated mosque windows & minaret top ring
    for (const wx of [-1.25 * s, -0.35 * s, 0.55 * s]) {
      const mWin = new THREE.Mesh(new THREE.BoxGeometry(0.54 * s, 0.72 * s, 0.08), winMat);
      mWin.position.set(wx, 0.16 + 0.92 * s, 1.52 * s);
      g.add(mWin);
    }
    const minaret = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.42 * s, 3.6 * s, 10), wallCream);
    minaret.position.set(2.35 * s, 0.16 + 1.8 * s, -1.65 * s);
    minaret.castShadow = true;
    const minaretLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * s, 0.38 * s, 0.22 * s, 10), winMat);
    minaretLamp.position.set(2.35 * s, 0.16 + 3.38 * s, -1.65 * s);
    const mCap = new THREE.Mesh(new THREE.SphereGeometry(0.36 * s, 12, 10), domeMat);
    mCap.position.set(2.35 * s, 0.16 + 3.7 * s, -1.65 * s);
    g.add(hall, drum, dome, spire, minaret, minaretLamp, mCap);

    const t1 = buildCompositeTree(0.75 * s, 'round');
    t1.position.set(-2.5 * s, 0.12, 2.3 * s);
    const t2 = buildCompositeTree(0.75 * s, 'round');
    t2.position.set(2.4 * s, 0.12, 2.3 * s);
    g.add(t1, t2);
  } else if (kind === 'market') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), paveMat);
    base.position.y = 0.06;
    base.receiveShadow = true;
    g.add(base);

    const shopColors = [0xef4444, 0x0d9488, 0xf59e0b];
    const bodyColors = [0xfef3c7, 0xe0f2fe, 0xfce7f3];
    [-2.1 * s, 0, 2.1 * s].forEach((sx, idx) => {
      const shop = new THREE.Mesh(
        new THREE.BoxGeometry(1.85 * s, 1.85 * s, 2.4 * s),
        new THREE.MeshStandardMaterial({ color: bodyColors[idx], roughness: 0.7 }),
      );
      shop.position.set(sx, 0.12 + 0.925 * s, -0.9 * s);
      shop.castShadow = true;
      const shopFrontWin = new THREE.Mesh(new THREE.BoxGeometry(1.25 * s, 0.52 * s, 0.08), winMat);
      shopFrontWin.position.set(sx, 0.12 + 1.42 * s, 0.31 * s);
      const shopLowerWin = new THREE.Mesh(new THREE.BoxGeometry(1.15 * s, 0.5 * s, 0.08), winMat);
      shopLowerWin.position.set(sx, 0.12 + 0.58 * s, 0.31 * s);
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(2.0 * s, 0.24 * s, 2.6 * s),
        new THREE.MeshStandardMaterial({ color: shopColors[idx], roughness: 0.5 }),
      );
      roof.position.set(sx, 0.12 + 1.96 * s, -0.9 * s);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.75 * s, 0.12 * s, 0.85 * s),
        new THREE.MeshStandardMaterial({ color: shopColors[(idx + 1) % 3], roughness: 0.5 }),
      );
      awning.position.set(sx, 0.12 + 1.15 * s, 0.65 * s);
      awning.rotation.x = 0.22;
      // Outdoor market stall counter
      const stall = new THREE.Mesh(new THREE.BoxGeometry(1.3 * s, 0.45 * s, 0.65 * s), wallSand);
      stall.position.set(sx, 0.12 + 0.225 * s, 1.95 * s);
      g.add(shop, shopFrontWin, shopLowerWin, roof, awning, stall);
    });
  } else if (kind === 'stadium') {
    const trackMat = new THREE.MeshStandardMaterial({ color: 0xb8492e, roughness: 0.82 });
    const pitchMat = new THREE.MeshStandardMaterial({ color: 0x3b8c42, roughness: 0.86 });
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const standMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
    const floodPoleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.55 });
    const floodHeadMat =
      sharedFloodMat ||
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xfff3c4,
        emissiveIntensity: 0.2,
      });

    const base = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), turfMat);
    base.position.y = 0.06;
    const track = new THREE.Mesh(new THREE.BoxGeometry(size * 0.88, 0.03, size * 0.68), trackMat);
    track.position.set(0, 0.13, 0.55 * s);
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(size * 0.72, 0.04, size * 0.52), pitchMat);
    pitch.position.set(0, 0.145, 0.55 * s);
    pitch.receiveShadow = true;
    // Pitch halfway line + center circle
    const midLine = new THREE.Mesh(new THREE.BoxGeometry(0.09 * s, 0.015, size * 0.5), lineMat);
    midLine.position.set(0, 0.168, 0.55 * s);
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.55 * s, 0.64 * s, 20), lineMat);
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.set(0, 0.17, 0.55 * s);
    g.add(base, track, pitch, midLine, centerRing);

    // Goalposts
    for (const gx of [-size * 0.34, size * 0.34]) {
      const goal = new THREE.Mesh(new THREE.BoxGeometry(0.14 * s, 0.42 * s, 1.15 * s), lineMat);
      goal.position.set(gx, 0.17 + 0.21 * s, 0.55 * s);
      g.add(goal);
    }

    // 4 Corner Stadium Floodlight Towers
    for (const [fx, fz] of [
      [-size * 0.42, -1.85 * s],
      [size * 0.42, -1.85 * s],
      [-size * 0.42, 3.1 * s],
      [size * 0.42, 3.1 * s],
    ]) {
      const fPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.08 * s, 2.35 * s, 6), floodPoleMat);
      fPole.position.set(fx, 0.14 + 1.17 * s, fz);
      const fHead = new THREE.Mesh(new THREE.BoxGeometry(0.48 * s, 0.24 * s, 0.16 * s), floodHeadMat);
      fHead.position.set(fx, 0.14 + 2.35 * s, fz);
      fHead.lookAt(0, 0.2, 0.55 * s);
      g.add(fPole, fHead);
    }

    // Stepped spectator bleachers on North side
    for (let bi = 0; bi < 3; bi++) {
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(size * 0.76, 0.26 * s, 0.58 * s),
        bi === 2 ? new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6 }) : standMat,
      );
      tier.position.set(0, 0.12 + (bi + 0.5) * 0.26 * s, -2.15 * s - bi * 0.48 * s);
      tier.castShadow = true;
      g.add(tier);
    }
  } else if (kind === 'clinic') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), turfMat);
    base.position.y = 0.06;
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(size * 0.82, 0.035, size * 0.82), paveMat);
    plaza.position.y = 0.135;
    g.add(base, plaza);

    const clinicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
    const tealRoof = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.48 });
    const redCross = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4 * s, 1.55 * s, 2.5 * s), clinicMat);
    body.position.set(0, 0.15 + 0.775 * s, -1.0 * s);
    body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.7 * s, 0.28 * s, 2.8 * s), tealRoof);
    roof.position.set(0, 0.15 + 1.68 * s, -1.0 * s);
    roof.castShadow = true;
    // Clinic warm glowing emergency/reception windows
    for (const wx of [-1.45 * s, 1.45 * s]) {
      const cWin = new THREE.Mesh(new THREE.BoxGeometry(0.75 * s, 0.52 * s, 0.08), winMat);
      cWin.position.set(wx, 0.15 + 0.82 * s, 0.26 * s);
      g.add(cWin);
    }
    // Red cross emblem
    const cH = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.2 * s, 0.08), redCross);
    cH.position.set(0, 0.15 + 1.25 * s, 0.28 * s);
    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.2 * s, 0.62 * s, 0.08), redCross);
    cV.position.set(0, 0.15 + 1.25 * s, 0.28 * s);
    // Parked ambulance van
    const amb = new THREE.Mesh(new THREE.BoxGeometry(1.45 * s, 0.72 * s, 0.82 * s), clinicMat);
    amb.position.set(1.6 * s, 0.15 + 0.36 * s, 1.85 * s);
    amb.castShadow = true;
    const ambStripe = new THREE.Mesh(new THREE.BoxGeometry(1.47 * s, 0.14 * s, 0.84 * s), redCross);
    ambStripe.position.set(1.6 * s, 0.15 + 0.38 * s, 1.85 * s);
    g.add(body, roof, cH, cV, amb, ambStripe);

    const tr = buildCompositeTree(0.8 * s, 'round');
    tPosSet(tr, -2.2 * s, 0.12, 1.85 * s);
    g.add(tr);
  } else if (kind === 'hill' || kind === 'hill_tower') {
    const t1 = new THREE.Mesh(
      new THREE.BoxGeometry(size, 0.38, size),
      new THREE.MeshStandardMaterial({ color: 0x4f9446, roughness: 0.88 }),
    );
    t1.position.y = 0.19;
    t1.receiveShadow = true;
    const t2 = new THREE.Mesh(
      new THREE.BoxGeometry(size * 0.74, 0.42, size * 0.74),
      new THREE.MeshStandardMaterial({ color: 0x45873f, roughness: 0.86 }),
    );
    t2.position.set(-0.35 * s, 0.58, -0.3 * s);
    t2.castShadow = true;
    const t3 = new THREE.Mesh(
      new THREE.BoxGeometry(size * 0.46, 0.4, size * 0.46),
      new THREE.MeshStandardMaterial({ color: 0x3b7b37, roughness: 0.84 }),
    );
    t3.position.set(-0.45 * s, 0.98, -0.4 * s);
    t3.castShadow = true;
    g.add(t1, t2, t3);

    for (const [tx, ty, tz, k, sc] of [
      [1.8 * s, 0.38, 1.9 * s, 'round', 0.95],
      [-2.1 * s, 0.38, 1.7 * s, 'pine', 1.05],
      [1.9 * s, 0.38, -2.0 * s, 'pine', 0.9],
      [0.6 * s, 0.79, 1.1 * s, 'round', 0.85],
      [-1.1 * s, 1.18, 0.3 * s, 'pine', 0.95],
    ] as const) {
      const tr = buildCompositeTree(sc * s, k);
      tr.position.set(tx, ty, tz);
      g.add(tr);
    }

    if (kind === 'hill_tower') {
      // Landmark Kecamatan Water Tower atop terraced hill
      const steel = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.5 });
      const tankMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
      for (const [lx, lz] of [
        [-0.45 * s, -0.45 * s],
        [0.45 * s, -0.45 * s],
        [-0.45 * s, 0.45 * s],
        [0.45 * s, 0.45 * s],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.1 * s, 1.85 * s, 6), steel);
        leg.position.set(-0.45 * s + lx, 1.18 + 0.92 * s, -0.4 * s + lz);
        leg.castShadow = true;
        g.add(leg);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.88 * s, 0.82 * s, 1.15 * s, 14), tankMat);
      tank.position.set(-0.45 * s, 1.18 + 2.35 * s, -0.4 * s);
      tank.castShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.96 * s, 0.5 * s, 14), capMat);
      cap.position.set(-0.45 * s, 1.18 + 3.16 * s, -0.4 * s);
      g.add(tank, cap);
    }
  } else if (kind === 'lake') {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(size, 0.14, size), turfMat);
    bank.position.y = 0.07;
    bank.receiveShadow = true;
    const basinStone = new THREE.Mesh(
      new THREE.BoxGeometry(size * 0.78, 0.08, size * 0.74),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.75 }),
    );
    basinStone.position.set(0.2 * s, 0.15, 0.2 * s);
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(size * 0.68, 0.07, size * 0.64),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.18, metalness: 0.22 }),
    );
    water.position.set(0.2 * s, 0.17, 0.2 * s);
    g.add(bank, basinStone, water);

    // Wooden pier/dock extending over water
    const wood = new THREE.MeshStandardMaterial({ color: 0x925e38, roughness: 0.72 });
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.1, 2.2 * s), wood);
    pier.position.set(-1.35 * s, 0.26, -1.2 * s);
    pier.castShadow = true;
    g.add(pier);

    // Cute bobbing boat on pond
    const boat = new THREE.Group();
    boat.position.set(0.85 * s, 0.24, 0.65 * s);
    boat.rotation.y = 0.55;
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(0.62 * s, 0.22 * s, 1.35 * s),
      new THREE.MeshStandardMaterial({ color: 0xe8634a, roughness: 0.45 }),
    );
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.08 * s, 0.88 * s), wallCream);
    deck.position.y = 0.13 * s;
    boat.add(hull, deck);
    g.add(boat);
    bobbingBoat = boat;

    const t1 = buildCompositeTree(0.85 * s, 'round');
    t1.position.set(-2.6 * s, 0.14, 2.1 * s);
    const t2 = buildCompositeTree(0.78 * s, 'pine');
    t2.position.set(-2.5 * s, 0.14, -2.5 * s);
    g.add(t1, t2);
  }

  return { group: g, bobbingBoat };
}

function tPosSet(obj: THREE.Object3D, x: number, y: number, z: number) {
  obj.position.set(x, y, z);
}

function buildBusShelter(sharedBulbMat?: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.55 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8b5a36, roughness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    roughness: 0.2,
    transparent: true,
    opacity: 0.65,
  });

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.08, 0.78),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 }),
  );
  pad.position.y = 0.04;
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.82, 0.06), glassMat);
  backPanel.position.set(0, 0.52, -0.26);
  for (const px of [-0.72, 0.72]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, 0.08), steelMat);
    post.position.set(px, 0.52, -0.26);
    g.add(post);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.1, 0.74), roofMat);
  roof.position.set(0, 1.02, -0.02);
  roof.castShadow = true;
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.14, 0.28), benchMat);
  bench.position.set(0, 0.26, -0.08);
  g.add(pad, backPanel, roof, bench);
  if (sharedBulbMat) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.05, 0.12), sharedBulbMat);
    strip.position.set(0, 0.94, 0.02);
    g.add(strip);
  }
  return g;
}

interface HorizonAssets {
  skyDomeMat: THREE.ShaderMaterial;
  sunMesh: THREE.Mesh;
  sunHaloMat: THREE.SpriteMaterial;
  moonMesh: THREE.Mesh;
  moonHaloMat: THREE.SpriteMaterial;
  starMat: THREE.PointsMaterial;
  starTwinkleMat: THREE.PointsMaterial;
  valleyFloorMat: THREE.MeshStandardMaterial;
  dusunWinMat: THREE.MeshStandardMaterial;
  relayBeaconMat: THREE.MeshStandardMaterial;
  foothillMats: THREE.MeshStandardMaterial[];
  mountainMats: THREE.MeshStandardMaterial[];
  extraTextures: THREE.CanvasTexture[];
}

function buildFarHorizonLandscape(
  scene: THREE.Scene,
  roadGroup: THREE.Group,
  asphaltMat: THREE.MeshStandardMaterial,
  curbMat: THREE.MeshStandardMaterial,
  stripeMat: THREE.MeshStandardMaterial,
): HorizonAssets {
  const horizonGroup = new THREE.Group();
  scene.add(horizonGroup);
  const extraTextures: THREE.CanvasTexture[] = [];

  // 1. Dynamic Atmospheric Gradient Sky Dome (Pagi / Siang / Sore / Malam)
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
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(285, 32, 20), skyDomeMat);
  skyDome.renderOrder = -10;
  horizonGroup.add(skyDome);

  // Visible Sun Disc + Corona
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(5.2, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false, toneMapped: false }),
  );
  sunMesh.position.set(60, 56, -120);
  horizonGroup.add(sunMesh);

  const sunHaloTex = createRadialGlowTexture(
    'rgba(255, 246, 198, 0.92)',
    'rgba(255, 208, 128, 0.42)',
    'rgba(255, 175, 95, 0)',
  );
  extraTextures.push(sunHaloTex);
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

  // Visible Moon + Silver-Blue Halo
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false, toneMapped: false }),
  );
  moonMesh.position.set(-54, 52, -108);
  moonMesh.visible = false;
  horizonGroup.add(moonMesh);

  const moonHaloTex = createRadialGlowTexture(
    'rgba(219, 234, 254, 0.72)',
    'rgba(147, 197, 253, 0.28)',
    'rgba(96, 165, 250, 0)',
  );
  extraTextures.push(moonHaloTex);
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

  // Two-layer Starfield (visible at dusk & night)
  const starPositions = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i++) {
    const theta = ((i * 2.399963) % (Math.PI * 2));
    const phi = ((i * 0.61803) % 1) * Math.PI * 0.44;
    const r = 240;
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
  horizonGroup.add(new THREE.Points(starGeo, starMat));

  const starTwinklePositions = new Float32Array(110 * 3);
  for (let i = 0; i < 110; i++) {
    const theta = ((i * 3.14159 + 0.7) % (Math.PI * 2));
    const phi = ((i * 0.38196) % 1) * Math.PI * 0.41;
    const r = 232;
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
  horizonGroup.add(new THREE.Points(starTwinkleGeo, starTwinkleMat));

  // 2. Continuous Countryside Valley Ground Plane (seamless beyond +-48)
  const gCanvas = document.createElement('canvas');
  gCanvas.width = 256;
  gCanvas.height = 256;
  const gctx = gCanvas.getContext('2d');
  if (gctx) {
    gctx.fillStyle = '#478b46';
    gctx.fillRect(0, 0, 256, 256);
    const patchCols = ['#4d934b', '#3f8141', '#549a4e', '#448745'];
    for (let py = 0; py < 8; py++) {
      for (let px = 0; px < 8; px++) {
        gctx.fillStyle = patchCols[(px * 3 + py * 5) % patchCols.length];
        gctx.fillRect(px * 32 + 1, py * 32 + 1, 30, 30);
      }
    }
  }
  const groundTex = new THREE.CanvasTexture(gCanvas);
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.wrapS = THREE.RepeatWrapping;
  groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(22, 22);
  extraTextures.push(groundTex);

  const valleyFloorMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.92,
    metalness: 0.01,
  });
  const valleyFloor = new THREE.Mesh(
    new THREE.CircleGeometry(265, 64),
    valleyFloorMat,
  );
  valleyFloor.rotation.x = -Math.PI / 2;
  valleyFloor.position.y = -0.18;
  valleyFloor.receiveShadow = true;
  horizonGroup.add(valleyFloor);

  // 3. Extend Main Arterial Highways (x=0 and z=0) & West River beyond +-48 into distant hills
  const addFarRoad = (x1: number, z1: number, x2: number, z2: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const seg = new THREE.Group();
    seg.position.set((x1 + x2) / 2, -0.05, (z1 + z2) / 2);
    seg.rotation.y = Math.atan2(dx, dz);

    const curb = new THREE.Mesh(new THREE.BoxGeometry(TOTAL_CORRIDOR, 0.14, len), curbMat);
    curb.position.y = 0.03;
    const road = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH, 0.05, len + 0.04), asphaltMat);
    road.position.y = 0.11;
    seg.add(curb, road);

    const dashCount = Math.floor(len / 3.2);
    for (let i = 0; i < dashCount; i++) {
      const zOff = -len / 2 + 1.6 + i * 3.2;
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 1.35), stripeMat);
      dash.position.set(0, 0.14, zOff);
      seg.add(dash);
    }
    roadGroup.add(seg);
  };

  addFarRoad(0, -165, 0, -BASEPLATE_HALF);
  addFarRoad(0, BASEPLATE_HALF, 0, 165);
  addFarRoad(-165, 0, -BASEPLATE_HALF, 0);
  addFarRoad(BASEPLATE_HALF, 0, 165, 0);

  // Extend West Canal (-47.4 -> -165) as a countryside river with a distant stone bridge
  const farRiverWater = new THREE.Mesh(
    new THREE.BoxGeometry(118, 0.12, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x0e86c9, roughness: 0.22, metalness: 0.18 }),
  );
  farRiverWater.position.set(-106.4, -0.14, 7.0);
  const farRiverBankN = new THREE.Mesh(
    new THREE.BoxGeometry(118, 0.22, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x8a997a, roughness: 0.85 }),
  );
  farRiverBankN.position.set(-106.4, -0.07, 4.6);
  const farRiverBankS = new THREE.Mesh(
    new THREE.BoxGeometry(118, 0.22, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x8a997a, roughness: 0.85 }),
  );
  farRiverBankS.position.set(-106.4, -0.07, 9.4);
  horizonGroup.add(farRiverWater, farRiverBankN, farRiverBankS);

  // 4. Terraced Rice Fields (Petak Sawah) in outer countryside quadrants (r = 55..104)
  const dikeMat = new THREE.MeshStandardMaterial({ color: 0x7b6a4a, roughness: 0.9 });
  const paddyMats = [
    new THREE.MeshStandardMaterial({ color: 0x62a845, roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: 0x84b946, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0xc2b64a, roughness: 0.82 }), // golden harvest
    new THREE.MeshStandardMaterial({ color: 0x4fa2bd, roughness: 0.3, metalness: 0.16 }), // flooded terrace
  ];
  const paddyCoords: Array<[number, number, number, number, number]> = [
    [-64, -22, 16, 12, 0.08],
    [-66, -42, 18, 14, -0.12],
    [-86, -18, 18, 13, 0.05],
    [-64, 24, 16, 12, -0.06],
    [-84, 32, 19, 14, 0.14],
    [-66, 48, 17, 13, 0.04],
    [64, -24, 17, 12, -0.08],
    [68, -46, 19, 14, 0.1],
    [88, -18, 18, 14, -0.04],
    [65, 22, 16, 13, 0.09],
    [86, 26, 18, 15, -0.1],
    [66, 48, 17, 13, 0.06],
    [-24, -64, 14, 16, 0.05],
    [-44, -68, 16, 15, -0.09],
    [24, -65, 15, 16, -0.04],
    [46, -68, 17, 14, 0.11],
    [-24, 65, 15, 16, -0.06],
    [-44, 68, 16, 15, 0.08],
    [25, 66, 15, 15, 0.05],
    [46, 70, 17, 14, -0.07],
  ];
  paddyCoords.forEach(([px, pz, pw, pd, rot], idx) => {
    const pg = new THREE.Group();
    pg.position.set(px, -0.14, pz);
    pg.rotation.y = rot;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.14, pd), dikeMat);
    const fill1 = new THREE.Mesh(
      new THREE.BoxGeometry(pw * 0.45, 0.16, pd * 0.86),
      paddyMats[idx % paddyMats.length],
    );
    fill1.position.set(-pw * 0.24, 0.01, 0);
    const fill2 = new THREE.Mesh(
      new THREE.BoxGeometry(pw * 0.45, 0.16, pd * 0.86),
      paddyMats[(idx + 1) % paddyMats.length],
    );
    fill2.position.set(pw * 0.24, 0.01, 0);
    pg.add(frame, fill1, fill2);
    horizonGroup.add(pg);
  });

  // 5. Countryside Hamlet Clusters (Dusun) + Distant Relay Landmark with Night Lights
  const hutWallMat = new THREE.MeshStandardMaterial({ color: 0xf2e9d8, roughness: 0.72 });
  const dusunWinMat = new THREE.MeshStandardMaterial({
    color: 0x38546e,
    emissive: 0xffc864,
    emissiveIntensity: 0,
    roughness: 0.25,
  });
  const hutRoofMats = [
    new THREE.MeshStandardMaterial({ color: 0xc25438, roughness: 0.54 }),
    new THREE.MeshStandardMaterial({ color: 0x9b4b2f, roughness: 0.56 }),
    new THREE.MeshStandardMaterial({ color: 0x3b6e9c, roughness: 0.52 }),
    new THREE.MeshStandardMaterial({ color: 0x2f7d4b, roughness: 0.52 }),
  ];
  const hamletSpots: Array<[number, number, number]> = [
    [-62, -60, 0.2],
    [62, -60, -0.4],
    [62, 60, 0.5],
    [-62, 60, -0.2],
    [-88, 22, 0.15],
    [88, -34, -0.3],
    [-36, 86, 0.25],
    [36, -88, -0.2],
  ];
  hamletSpots.forEach(([hx, hz, rot], hi) => {
    const hg = new THREE.Group();
    hg.position.set(hx, -0.15, hz);
    hg.rotation.y = rot;
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 0.1, 8.5),
      new THREE.MeshStandardMaterial({ color: 0xa89f8d, roughness: 0.86 }),
    );
    hg.add(pad);

    for (let k = 0; k < 4; k++) {
      const ox = (k % 2 === 0 ? -2.2 : 2.2);
      const oz = (k < 2 ? -2.0 : 2.0);
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 2.0), hutWallMat);
      body.position.set(ox, 0.68, oz);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(1.85, 0.95, 4),
        hutRoofMats[(hi + k) % hutRoofMats.length],
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.set(ox, 1.75, oz);
      const hWin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 2.08), dusunWinMat);
      hWin.position.set(ox, 0.72, oz);
      hg.add(body, roof, hWin);
    }
    horizonGroup.add(hg);
  });

  // Rural stone bridge spanning the extended western river at x = -78
  const ruralBridge = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.34, 6.4),
    new THREE.MeshStandardMaterial({ color: 0xbcb4a5, roughness: 0.78 }),
  );
  ruralBridge.position.set(-78, -0.02, 7.0);
  horizonGroup.add(ruralBridge);

  // Distant countryside telecom/radio landmark tower seated flush on a dedicated grassy hill mound
  const relayHill = new THREE.Mesh(
    new THREE.CylinderGeometry(3.6, 8.2, 3.6, 7),
    new THREE.MeshStandardMaterial({ color: 0x3f7f43, roughness: 0.88 }),
  );
  relayHill.position.set(76, 1.62, 72);
  const relayPad = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.28, 3.2),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.75 }),
  );
  relayPad.position.set(76, 3.45, 72);
  horizonGroup.add(relayHill, relayPad);

  const relayGroup = new THREE.Group();
  relayGroup.position.set(76, 3.55, 72);
  const relayMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
  const relayWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  for (let segIdx = 0; segIdx < 4; segIdx++) {
    const rBot = 0.85 - segIdx * 0.16;
    const rTop = 0.69 - segIdx * 0.16;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, 2.6, 4),
      segIdx % 2 === 0 ? relayMat : relayWhite,
    );
    seg.position.y = 1.3 + segIdx * 2.6;
    relayGroup.add(seg);
  }
  const relayBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.8,
    toneMapped: false,
  });
  const relayBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), relayBeaconMat);
  relayBeacon.position.y = 10.65;
  relayGroup.add(relayBeacon);
  horizonGroup.add(relayGroup);

  // 6. 360-Degree Layered Rolling Foothills & Atmospheric Mountain Peaks
  const foothillMats = [
    new THREE.MeshStandardMaterial({ color: 0x3f7f43, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x36723c, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x4b8c4a, roughness: 0.86 }),
  ];
  const mountainMats = [
    new THREE.MeshStandardMaterial({ color: 0x436f6c, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: 0x4d7b7f, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: 0x5b8994, roughness: 0.9 }),
  ];
  const summitMistMat = new THREE.MeshStandardMaterial({ color: 0xd9ebf4, roughness: 0.85 });

  // Inner foothill ring (24 hills at r = 82..112)
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + 0.14;
    // Leave gaps right on the 4 main arterial road axes & West river
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    if (Math.abs(cos) < 0.12 || Math.abs(sin) < 0.12) continue;

    const dist = 84 + ((i * 19) % 24);
    const radius = 14 + ((i * 7) % 10);
    const height = 5.5 + ((i * 11) % 6);
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 7),
      foothillMats[i % foothillMats.length],
    );
    hill.position.set(cos * dist, height * 0.45 - 0.3, sin * dist);
    hill.rotation.y = i * 0.6;
    horizonGroup.add(hill);
  }

  // Outer tall mountain & volcanic ridge ring (24 peaks at r = 120..172)
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + 0.08;
    const dist = 124 + ((i * 23) % 36);
    const radius = 24 + ((i * 13) % 16);
    const height = 16 + ((i * 17) % 15);
    const peak = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 7),
      mountainMats[i % mountainMats.length],
    );
    peak.position.set(Math.cos(ang) * dist, height * 0.45 - 0.4, Math.sin(ang) * dist);
    peak.rotation.y = i * 0.9;
    horizonGroup.add(peak);

    if (height >= 24) {
      const mistCap = new THREE.Mesh(
        new THREE.ConeGeometry(radius * 0.32, height * 0.3, 7),
        summitMistMat,
      );
      mistCap.position.set(
        peak.position.x,
        peak.position.y + height * 0.35 + 0.05,
        peak.position.z,
      );
      mistCap.rotation.y = peak.rotation.y;
      horizonGroup.add(mistCap);
    }
  }

  // 7. Instanced Forest Groves Across Outer Valley & Foothills (~210 trees, 2 draw calls)
  const treePositions: Array<[number, number, number]> = [];
  for (let i = 0; i < 260; i++) {
    const ang = i * 2.3999632; // golden angle spiral for natural scatter
    const rad = 54 + ((i * 29) % 58);
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    // Keep clear of extended highways & western river
    if (Math.abs(tx) < 5.5 || Math.abs(tz) < 5.5) continue;
    if (tx < -46 && Math.abs(tz - 7.0) < 5.5) continue;
    treePositions.push([tx, tz, 0.85 + ((i * 7) % 35) / 100]);
    if (treePositions.length >= 210) break;
  }

  if (treePositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.1, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.9 });
    const crownGeo = new THREE.DodecahedronGeometry(0.95, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
    const palette = [
      new THREE.Color(0x2d7a3c),
      new THREE.Color(0x3a8f49),
      new THREE.Color(0x256934),
      new THREE.Color(0x4b9b4b),
    ];

    for (let i = 0; i < treePositions.length; i++) {
      const [tx, tz, sc] = treePositions[i];
      _dummy.position.set(tx, 0.35 * sc - 0.15, tz);
      _dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      trunkInst.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(tx, 1.35 * sc - 0.15, tz);
      _dummy.scale.set(sc * 1.1, sc * 1.35, sc * 1.1);
      _dummy.updateMatrix();
      crownInst.setMatrixAt(i, _dummy.matrix);
      crownInst.setColorAt(i, palette[i % palette.length]);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    horizonGroup.add(trunkInst, crownInst);
  }

  return {
    skyDomeMat,
    sunMesh,
    sunHaloMat,
    moonMesh,
    moonHaloMat,
    starMat,
    starTwinkleMat,
    valleyFloorMat,
    dusunWinMat,
    relayBeaconMat,
    foothillMats,
    mountainMats,
    extraTextures,
  };
}

export function KecamatanDiorama3D({
  schools,
  activeSchoolId,
  campusItems,
  teachers,
  canEditMap = false,
  clockHour,
  timeMode,
  onChangeTimeMode,
  onSelectSchool,
  onEnterSchool3D,
  onSwitchToGoogleMaps,
  onAssignSchoolSlot,
  onSwapSchoolSlots,
  onAddSchoolToBlock,
}: KecamatanDiorama3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [cameraPreset, setCameraPreset] = useState<DioramaCameraPreset>('isometric');
  const [trafficRunning, setTrafficRunning] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [jenjangFilter, setJenjangFilter] = useState<'ALL' | SchoolJenjang>('ALL');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showBlockDirectory, setShowBlockDirectory] = useState(false);
  const [localHour, setLocalHour] = useState(10.5);

  const effectiveHour = clockHour !== undefined ? clockHour : localHour;
  const activePeriod: 'pagi' | 'siang' | 'sore' | 'malam' =
    timeMode === 'pagi' || timeMode === 'siang' || timeMode === 'sore' || timeMode === 'malam'
      ? timeMode
      : getPeriodFromHour(effectiveHour);
  const targetHour =
    clockHour === undefined &&
    (timeMode === 'pagi' || timeMode === 'siang' || timeMode === 'sore' || timeMode === 'malam')
      ? TIME_PRESET_HOUR[timeMode]
      : effectiveHour;

  const [inspectedSchoolId, setInspectedSchoolId] = useState<string | null>(activeSchoolId);
  const [selectedEmptySlotId, setSelectedEmptySlotId] = useState<string | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<
    { type: 'school'; id: string } | { type: 'empty'; slotId: string } | null
  >(null);
  const [movingSchoolId, setMovingSchoolId] = useState<string | null>(null);

  // Empty block creation / assignment form state
  const [blockAssignTab, setBlockAssignTab] = useState<'new' | 'move'>('new');
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolJenjang, setNewSchoolJenjang] = useState<SchoolJenjang>('SD');
  const [newSchoolNpsn, setNewSchoolNpsn] = useState('');

  const [screenPins, setScreenPins] = useState<ScreenSchoolPin[]>([]);
  const [screenEmptyPins, setScreenEmptyPins] = useState<ScreenEmptyPin[]>([]);
  const [contextLost, setContextLost] = useState(false);

  // Synced refs for animation loop (avoids tearing down WebGL on React updates)
  const schoolsRef = useRef(schools);
  schoolsRef.current = schools;
  const activeSchoolIdRef = useRef(activeSchoolId);
  activeSchoolIdRef.current = activeSchoolId;
  const trafficRunningRef = useRef(trafficRunning);
  trafficRunningRef.current = trafficRunning;
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const cameraPresetRef = useRef<DioramaCameraPreset>(cameraPreset);
  cameraPresetRef.current = cameraPreset;
  const inspectedIdRef = useRef(inspectedSchoolId);
  inspectedIdRef.current = inspectedSchoolId;
  const selectedEmptySlotIdRef = useRef(selectedEmptySlotId);
  selectedEmptySlotIdRef.current = selectedEmptySlotId;
  const hoveredTargetRef = useRef(hoveredTarget);
  hoveredTargetRef.current = hoveredTarget;
  const movingSchoolIdRef = useRef(movingSchoolId);
  movingSchoolIdRef.current = movingSchoolId;
  const targetHourRef = useRef(targetHour);
  targetHourRef.current = targetHour;
  const needsAtmosRefreshRef = useRef(true);

  const onSelectSchoolRef = useRef(onSelectSchool);
  onSelectSchoolRef.current = onSelectSchool;
  const onAssignSchoolSlotRef = useRef(onAssignSchoolSlot);
  onAssignSchoolSlotRef.current = onAssignSchoolSlot;
  const onSwapSchoolSlotsRef = useRef(onSwapSchoolSlots);
  onSwapSchoolSlotsRef.current = onSwapSchoolSlots;

  const focusTargetRef = useRef<{ cx: number; cz: number; zoomDist: number } | null>(null);
  const sharedGatePoolMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const schoolNightMatsRef = useRef<{
    glassMats: THREE.MeshStandardMaterial[];
    lampMats: THREE.MeshStandardMaterial[];
    signMats: THREE.MeshStandardMaterial[];
    gatePools: THREE.Mesh[];
  }>({
    glassMats: [],
    lampMats: [],
    signMats: [],
    gatePools: [],
  });

  const handleSelectTimePeriod = (mode: 'pagi' | 'siang' | 'sore' | 'malam') => {
    onChangeTimeMode?.(mode);
    setLocalHour(TIME_PRESET_HOUR[mode]);
    needsAtmosRefreshRef.current = true;
  };

  // Canonical block allocation across ALL schools so filtered views preserve exact block positions
  const slotAllocation = useMemo(() => {
    const slotById: Record<string, BlockSlot> = {};
    for (const sl of DISTRICT_SCHOOL_SLOTS) {
      slotById[sl.id] = sl;
    }

    const usedSlotIds = new Set<string>();
    const schoolToSlot: Record<string, BlockSlot> = {};
    const slotToSchool: Record<string, SchoolInstance> = {};

    // 1. Honor explicit persisted dioramaSlotId first
    for (const s of schools) {
      if (s.dioramaSlotId && slotById[s.dioramaSlotId] && !usedSlotIds.has(s.dioramaSlotId)) {
        const slot = slotById[s.dioramaSlotId];
        usedSlotIds.add(slot.id);
        schoolToSlot[s.id] = slot;
        slotToSchool[slot.id] = s;
      }
    }

    // 2. Deterministically place remaining schools (prioritizing activeSchoolId first)
    const remaining = [
      ...schools.filter((s) => !schoolToSlot[s.id] && s.id === activeSchoolId),
      ...schools.filter((s) => !schoolToSlot[s.id] && s.id !== activeSchoolId),
    ];
    for (const s of remaining) {
      const openSlot = DISTRICT_SCHOOL_SLOTS.find((sl) => !usedSlotIds.has(sl.id));
      if (!openSlot) break;
      usedSlotIds.add(openSlot.id);
      schoolToSlot[s.id] = openSlot;
      slotToSchool[openSlot.id] = s;
    }

    const slottedSchools = schools
      .filter((s) => schoolToSlot[s.id] && (jenjangFilter === 'ALL' || s.jenjang === jenjangFilter))
      .map((s) => ({ school: s, slot: schoolToSlot[s.id] }));

    const emptySlots = DISTRICT_SCHOOL_SLOTS.filter((sl) => !usedSlotIds.has(sl.id));

    return { slottedSchools, emptySlots, schoolToSlot, slotToSchool, usedSlotIds };
  }, [schools, activeSchoolId, jenjangFilter]);

  const slotAllocationRef = useRef(slotAllocation);
  slotAllocationRef.current = slotAllocation;

  const inspectedSchool = useMemo(
    () => schools.find((s) => s.id === inspectedSchoolId) || null,
    [schools, inspectedSchoolId],
  );

  const inspectedSchoolSlot = inspectedSchool
    ? slotAllocation.schoolToSlot[inspectedSchool.id] || null
    : null;

  const selectedEmptySlot = useMemo(
    () =>
      selectedEmptySlotId
        ? slotAllocation.emptySlots.find((sl) => sl.id === selectedEmptySlotId) || null
        : null,
    [slotAllocation.emptySlots, selectedEmptySlotId],
  );

  const movingSchool = useMemo(
    () => (movingSchoolId ? schools.find((s) => s.id === movingSchoolId) || null : null),
    [schools, movingSchoolId],
  );

  const mappableBuildings = useMemo(
    () =>
      campusItems.filter((item) => {
        const entry = CAMPUS_CATALOG.find((c) => c.kind === item.kind);
        return entry?.category === 'bangunan' || entry?.category === 'lapangan';
      }),
    [campusItems],
  );

  const activeDistrictMeta = useMemo(() => {
    const active = schools.find((s) => s.id === activeSchoolId) || schools[0];
    return {
      kecamatan: active?.kecamatan || '',
      kabupaten: active?.kabupaten || '',
    };
  }, [schools, activeSchoolId]);

  const jumpToMySchool = () => {
    const targetSchool =
      schoolsRef.current.find((s) => s.id === activeSchoolIdRef.current) ||
      schoolsRef.current[0];
    const targetSlot = targetSchool
      ? slotAllocationRef.current.schoolToSlot[targetSchool.id]
      : undefined;
    if (jenjangFilter !== 'ALL' && targetSchool && targetSchool.jenjang !== jenjangFilter) {
      setJenjangFilter('ALL');
    }
    setCameraPreset('isometric');
    setSelectedEmptySlotId(null);
    if (targetSchool && targetSlot) {
      setInspectedSchoolId(targetSchool.id);
      focusTargetRef.current = { cx: targetSlot.cx, cz: targetSlot.cz, zoomDist: 34 };
    } else {
      focusTargetRef.current = { cx: 0, cz: 0, zoomDist: 56 };
    }
  };

  const handleReturnToMySchool = () => {
    const targetSchool =
      schoolsRef.current.find((s) => s.id === activeSchoolIdRef.current) ||
      schoolsRef.current[0];
    if (targetSchool) {
      const mainBuilding =
        campusItems.find((c) => c.kind === 'ruang_guru')?.id ||
        campusItems[0]?.id ||
        'b-ruang-guru';
      onEnterSchool3D(targetSchool.id, mainBuilding);
    } else {
      jumpToMySchool();
    }
  };

  const focusSlotInCamera = (slot: BlockSlot) => {
    setCameraPreset('isometric');
    focusTargetRef.current = { cx: slot.cx, cz: slot.cz, zoomDist: 31 };
  };

  const handleMoveSchoolToSlot = (schoolId: string, targetSlotId: string) => {
    if (!onAssignSchoolSlot) return;
    onAssignSchoolSlot(schoolId, targetSlotId);
    setMovingSchoolId(null);
    setSelectedEmptySlotId(null);
    setInspectedSchoolId(schoolId);
    onSelectSchool(schoolId);
    const slot = DISTRICT_SCHOOL_SLOTS.find((s) => s.id === targetSlotId);
    if (slot) focusSlotInCamera(slot);
  };

  const handleCreateSchoolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmptySlot || !onAddSchoolToBlock) return;
    const trimmedName = newSchoolName.trim();
    if (!trimmedName) return;

    const newSchool: SchoolInstance = {
      id: `school-${Date.now()}`,
      namaSekolah: trimmedName,
      npsn: newSchoolNpsn.trim(),
      jenjang: newSchoolJenjang,
      kecamatan: activeDistrictMeta.kecamatan || undefined,
      kabupaten: activeDistrictMeta.kabupaten || undefined,
      dioramaSlotId: selectedEmptySlot.id,
      workStart: '06:30',
      workEnd: '16:00',
      showTeachersAfterHours: true,
      studentCount: 24,
      uniformTeacher: 'auto',
      uniformPjok: 'pjok',
    };

    onAddSchoolToBlock(newSchool);
    setNewSchoolName('');
    setNewSchoolNpsn('');
    setSelectedEmptySlotId(null);
    setInspectedSchoolId(newSchool.id);
    focusSlotInCamera(selectedEmptySlot);
  };

  // Mount Three.js Diorama Engine once (rebuild dynamic school compounds smoothly inside scene group)
  const schoolGroupHolderRef = useRef<THREE.Group | null>(null);
  const schoolMarkerMapRef = useRef<Record<string, SchoolMarkerInfo>>({});
  const emptyMarkerMapRef = useRef<Record<string, EmptySlotMarkerInfo>>({});
  const hitBoxesRef = useRef<THREE.Mesh[]>([]);
  const flagMeshesRef = useRef<THREE.Mesh[]>([]);

  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd5ecfa);
    scene.fog = new THREE.Fog(0xd5ecfa, 110, 245);

    const width = mount.clientWidth || 1000;
    const height = mount.clientHeight || 640;

    // Low-FOV crisp architectural perspective (isometric diorama feel + OrbitControls)
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.5, 420);
    camera.position.set(44, 42, 46);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.43;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.minDistance = 16;
    controls.maxDistance = 108;
    controls.target.set(0, 0, 0);
    controls.addEventListener('start', () => {
      focusTargetRef.current = null;
      if (cameraPresetRef.current !== 'isometric') {
        setCameraPreset('isometric');
      }
    });

    // Balanced daylight / night architectural lighting rig
    const hemi = new THREE.HemisphereLight(0xd8ecff, 0x2d5a34, 0.48);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d4, 1.15);
    sun.position.set(36, 54, 28);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -52;
    sun.shadow.camera.right = 52;
    sun.shadow.camera.top = 52;
    sun.shadow.camera.bottom = -52;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.28);
    rim.position.set(-40, 26, -34);
    scene.add(rim);

    // Shared Night Lighting Assets (zero per-lamp PointLight bloat)
    const lampPoolTex = createRadialGlowTexture(
      'rgba(255, 224, 145, 0.72)',
      'rgba(255, 198, 102, 0.28)',
      'rgba(255, 180, 80, 0)',
    );
    const lampPoolMat = new THREE.MeshBasicMaterial({
      map: lampPoolTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    lampPoolMat.userData = { shared: true };

    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xffd275,
      emissiveIntensity: 0.2,
      roughness: 0.2,
      toneMapped: false,
    });

    const gatePoolTex = createRadialGlowTexture(
      'rgba(255, 214, 130, 0.68)',
      'rgba(255, 185, 92, 0.24)',
      'rgba(255, 165, 70, 0)',
    );
    const gatePoolMat = new THREE.MeshBasicMaterial({
      map: gatePoolTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    gatePoolMat.userData = { shared: true };
    sharedGatePoolMatRef.current = gatePoolMat;

    const carBeamTex = createHeadlightConeTexture();
    const carBeamMat = new THREE.MeshBasicMaterial({
      map: carBeamTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const carHeadMat = new THREE.MeshStandardMaterial({
      color: 0xfff8d6,
      emissive: 0xffe484,
      emissiveIntensity: 0.35,
      toneMapped: false,
    });
    const carTailMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xff2b2b,
      emissiveIntensity: 0.35,
      toneMapped: false,
    });
    const townWindowMat = new THREE.MeshStandardMaterial({
      color: 0x2b5a7d,
      emissive: 0xffc663,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const stadiumFloodMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfff3c4,
      emissiveIntensity: 0.15,
      toneMapped: false,
    });
    const fountainWaterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.08,
      roughness: 0.18,
      metalness: 0.22,
    });

    // 4 Strategic Shadowless Night PointLights (Bunderan, NE Schools, SW Civic/Schools, East Stadium/Market)
    const streetPointLights: THREE.PointLight[] = (
      [
        [0, 3.6, 0, 24],
        [9.5, 3.4, -9.5, 22],
        [-9.5, 3.4, 9.5, 22],
        [25.0, 3.8, 0.0, 24],
      ] as const
    ).map(([px, py, pz, dist]) => {
      const pl = new THREE.PointLight(0xffc978, 0, dist, 1.4);
      pl.position.set(px, py, pz);
      scene.add(pl);
      return pl;
    });

    // 1. LEGO Studded Grass Baseplate + Stone Perimeter Embankment Curb
    const grassTex = createLegoGrassTexture();
    grassTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const baseMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.72,
      metalness: 0.02,
    });
    const basePlate = new THREE.Mesh(
      new THREE.BoxGeometry(BASEPLATE_HALF * 2, 0.4, BASEPLATE_HALF * 2),
      baseMat,
    );
    basePlate.position.y = -0.2;
    basePlate.receiveShadow = true;
    scene.add(basePlate);

    // Low stone perimeter curb framing the town core into the surrounding valley
    const trayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.68 });
    for (const [bx, bz, bw, bd] of [
      [0, -BASEPLATE_HALF - 0.35, BASEPLATE_HALF * 2 + 1.4, 0.7],
      [0, BASEPLATE_HALF + 0.35, BASEPLATE_HALF * 2 + 1.4, 0.7],
      [-BASEPLATE_HALF - 0.35, 0, 0.7, BASEPLATE_HALF * 2],
      [BASEPLATE_HALF + 0.35, 0, 0.7, BASEPLATE_HALF * 2],
    ]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.34, bd), trayMat);
      edge.position.set(bx, -0.14, bz);
      edge.receiveShadow = true;
      scene.add(edge);
    }

    // 1b. Raised 3D LEGO Studs across outer green lawn margins (InstancedMesh)
    const studCoords: Array<[number, number]> = [];
    for (let sx = -45.5; sx <= 45.5; sx += 1.4) {
      for (let sz = -45.5; sz <= 45.5; sz += 1.4) {
        const inInnerGrid = Math.abs(sx) < 30.8 && Math.abs(sz) < 30.8;
        if (inInnerGrid) continue;
        const onRoadCorridor =
          Math.abs(sx) < 2.6 ||
          Math.abs(sz) < 2.6 ||
          Math.abs(sx + 28) < 2.6 ||
          Math.abs(sz + 28) < 2.6 ||
          Math.abs(sx - 28) < 2.6 ||
          Math.abs(sz - 28) < 2.6;
        const onCanal = sx < -25 && Math.abs(sz - 7) < 2.6;
        if (onRoadCorridor || onCanal) continue;
        studCoords.push([sx, sz]);
      }
    }
    if (studCoords.length > 0) {
      const studGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 8);
      const studMat = new THREE.MeshStandardMaterial({ color: 0x469650, roughness: 0.62 });
      const studInst = new THREE.InstancedMesh(studGeo, studMat, studCoords.length);
      for (let i = 0; i < studCoords.length; i++) {
        _dummy.position.set(studCoords[i][0], 0.04, studCoords[i][1]);
        _dummy.updateMatrix();
        studInst.setMatrixAt(i, _dummy.matrix);
      }
      studInst.instanceMatrix.needsUpdate = true;
      studInst.computeBoundingSphere();
      studInst.receiveShadow = true;
      scene.add(studInst);
    }

    // 2. Road System: Asphalt, Sidewalks, Simpangan Intersections, Belokan Bends, Bunderan & Canal
    const roadGroup = new THREE.Group();
    scene.add(roadGroup);

    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x454d58, roughness: 0.88 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd6, roughness: 0.68 });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.62,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Helper: add straight road strip along X or Z with curbs & dashed divider
    const addRoadSegment = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      skipDashCenter = false,
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) return;
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      const angle = Math.atan2(dx, dz);

      const seg = new THREE.Group();
      seg.position.set(cx, 0, cz);
      seg.rotation.y = angle;

      const curb = new THREE.Mesh(new THREE.BoxGeometry(TOTAL_CORRIDOR, 0.1, len), curbMat);
      curb.position.y = 0.05;
      curb.receiveShadow = true;
      seg.add(curb);

      const road = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH, 0.04, len + 0.02), asphaltMat);
      road.position.y = 0.1;
      road.receiveShadow = true;
      seg.add(road);

      if (!skipDashCenter) {
        const dashCount = Math.floor(len / 1.7);
        for (let i = 0; i < dashCount; i++) {
          const zOff = -len / 2 + 0.95 + i * 1.7;
          if (Math.abs(zOff) > len / 2 - 0.6) continue;
          const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 0.8), stripeMat);
          dash.position.set(0, 0.13, zOff);
          seg.add(dash);
        }
      }

      roadGroup.add(seg);
    };

    // Build grid road segments between intersections
    // X-running horizontal roads at each z in ROAD_COORDS
    for (const rz of ROAD_COORDS) {
      // Inner segments
      addRoadSegment(-28, rz, -14, rz);
      addRoadSegment(-14, rz, rz === 0 ? -ROUNDABOUT_OUTER_R + 0.4 : 0, rz);
      addRoadSegment(rz === 0 ? ROUNDABOUT_OUTER_R - 0.4 : 0, rz, 14, rz);
      addRoadSegment(14, rz, 28, rz);
      // Outer arterial highway extensions
      if (rz === 0 || rz === -28 || rz === 28) {
        addRoadSegment(-BASEPLATE_HALF, rz, -28, rz);
      }
      if (rz === 0) {
        addRoadSegment(28, rz, BASEPLATE_HALF, rz);
      }
    }

    // Z-running vertical roads at each x in ROAD_COORDS
    for (const rx of ROAD_COORDS) {
      addRoadSegment(rx, -28, rx, -14);
      addRoadSegment(rx, -14, rx, rx === 0 ? -ROUNDABOUT_OUTER_R + 0.4 : 0);
      addRoadSegment(rx, rx === 0 ? ROUNDABOUT_OUTER_R - 0.4 : 0, rx, 14);
      addRoadSegment(rx, 14, rx, 28);
      if (rx === 0 || rx === -28) {
        addRoadSegment(rx, -BASEPLATE_HALF, rx, -28);
      }
      if (rx === 0 || rx === 28) {
        addRoadSegment(rx, 28, rx, BASEPLATE_HALF);
      }
    }

    // Curved Belokan corner fillets at outer East & South corners for sweeping turns
    const addCurvedCornerBelokan = (
      pivotX: number,
      pivotZ: number,
      startAngle: number,
      endAngle: number,
      radius: number,
    ) => {
      const curbArc = new THREE.Mesh(
        new THREE.RingGeometry(
          radius - TOTAL_CORRIDOR / 2,
          radius + TOTAL_CORRIDOR / 2,
          28,
          1,
          startAngle,
          endAngle - startAngle,
        ),
        curbMat,
      );
      curbArc.rotation.x = -Math.PI / 2;
      curbArc.position.set(pivotX, 0.095, pivotZ);
      curbArc.receiveShadow = true;

      const roadArc = new THREE.Mesh(
        new THREE.RingGeometry(
          radius - ROAD_WIDTH / 2,
          radius + ROAD_WIDTH / 2,
          28,
          1,
          startAngle,
          endAngle - startAngle,
        ),
        asphaltMat,
      );
      roadArc.rotation.x = -Math.PI / 2;
      roadArc.position.set(pivotX, 0.125, pivotZ);
      roadArc.receiveShadow = true;

      // Dashed curved centerline
      for (let i = 1; i < 6; i++) {
        const a = startAngle + ((endAngle - startAngle) * i) / 6;
        const dash = new THREE.Mesh(
          new THREE.RingGeometry(radius - 0.07, radius + 0.07, 6, 1, a - 0.05, 0.1),
          stripeMat,
        );
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(pivotX, 0.145, pivotZ);
        roadGroup.add(dash);
      }

      roadGroup.add(curbArc, roadArc);
    };

    // Rounded corner curbs at (28,-28), (28,28), (-28,28)
    addCurvedCornerBelokan(21, -21, 0, Math.PI / 2, 7.0);
    addCurvedCornerBelokan(21, 21, -Math.PI / 2, 0, 7.0);
    addCurvedCornerBelokan(-21, 21, Math.PI, Math.PI * 1.5, 7.0);

    // 3. Central Bunderan (Roundabout) at (0, 0)
    const roundaboutCurb = new THREE.Mesh(
      new THREE.RingGeometry(ROUNDABOUT_INNER_R - 0.35, ROUNDABOUT_OUTER_R + 0.45, 48),
      curbMat,
    );
    roundaboutCurb.rotation.x = -Math.PI / 2;
    roundaboutCurb.position.y = 0.095;
    roundaboutCurb.receiveShadow = true;

    const roundaboutAsphalt = new THREE.Mesh(
      new THREE.RingGeometry(ROUNDABOUT_INNER_R, ROUNDABOUT_OUTER_R, 48),
      asphaltMat,
    );
    roundaboutAsphalt.rotation.x = -Math.PI / 2;
    roundaboutAsphalt.position.y = 0.125;
    roundaboutAsphalt.receiveShadow = true;
    roadGroup.add(roundaboutCurb, roundaboutAsphalt);

    // Dashed circle markings inside Bunderan
    const ringR = (ROUNDABOUT_INNER_R + ROUNDABOUT_OUTER_R) / 2;
    for (let i = 0; i < 20; i++) {
      const a0 = (i / 20) * Math.PI * 2;
      const d = new THREE.Mesh(
        new THREE.RingGeometry(ringR - 0.07, ringR + 0.07, 4, 1, a0, 0.17),
        stripeMat,
      );
      d.rotation.x = -Math.PI / 2;
      d.position.y = 0.142;
      roadGroup.add(d);
    }

    // Green island + Tugu Pendidikan Fountain Monument & Blossoms in center of Bunderan
    const islandStone = new THREE.Mesh(
      new THREE.CylinderGeometry(ROUNDABOUT_INNER_R, ROUNDABOUT_INNER_R + 0.16, 0.28, 32),
      curbMat,
    );
    islandStone.position.y = 0.14;
    islandStone.receiveShadow = true;
    const islandGrass = new THREE.Mesh(
      new THREE.CylinderGeometry(ROUNDABOUT_INNER_R - 0.2, ROUNDABOUT_INNER_R - 0.2, 0.31, 32),
      new THREE.MeshStandardMaterial({ color: 0x478c4d, roughness: 0.84 }),
    );
    islandGrass.position.y = 0.15;
    islandGrass.receiveShadow = true;

    const fountainBasin = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.28, 0.2, 24),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 }),
    );
    fountainBasin.position.y = 0.36;
    const fountainWater = new THREE.Mesh(
      new THREE.CylinderGeometry(1.04, 1.04, 0.22, 24),
      fountainWaterMat,
    );
    fountainWater.position.y = 0.37;
    const fountainRipple = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.04, 6, 20),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.3, transparent: true, opacity: 0.72 }),
    );
    fountainRipple.rotation.x = Math.PI / 2;
    fountainRipple.position.y = 0.49;

    const monumentPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.58, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: 0xf1e9d8, roughness: 0.62 }),
    );
    monumentPlinth.position.y = 0.62;
    monumentPlinth.castShadow = true;
    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.32, 1.48, 4),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 }),
    );
    obelisk.rotation.y = Math.PI / 4;
    obelisk.position.y = 1.54;
    obelisk.castShadow = true;
    const obeliskGold = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.55 }),
    );
    obeliskGold.position.y = 2.42;

    // Blossom accents around roundabout island rim
    const blossomCols = [0xe85d44, 0xf2c14e, 0xe879a8, 0x60a5fa];
    for (let bi = 0; bi < 8; bi++) {
      const ang = (bi / 8) * Math.PI * 2;
      const bMesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({ color: blossomCols[bi % blossomCols.length], roughness: 0.62 }),
      );
      bMesh.position.set(Math.cos(ang) * 1.52, 0.38, Math.sin(ang) * 1.52);
      roadGroup.add(bMesh);
    }
    roadGroup.add(
      islandStone,
      islandGrass,
      fountainBasin,
      fountainWater,
      fountainRipple,
      monumentPlinth,
      obelisk,
      obeliskGold,
    );

    // 4. Zebra Crossings at Simpangan Intersections & Roundabout Approaches
    const addZebraSet = (ix: number, iz: number) => {
      const offset = TOTAL_CORRIDOR / 2 + 0.35;
      for (const [ox, oz, rot] of [
        [0, -offset, 0],
        [0, offset, 0],
        [-offset, 0, Math.PI / 2],
        [offset, 0, Math.PI / 2],
      ]) {
        for (let s = -1.2; s <= 1.2; s += 0.48) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.72), stripeMat);
          bar.position.set(ix + ox + (rot === 0 ? s : 0), 0.135, iz + oz + (rot !== 0 ? s : 0));
          bar.rotation.y = rot;
          roadGroup.add(bar);
        }
      }
    };

    for (const rx of [-14, 0, 14]) {
      for (const rz of [-14, 0, 14]) {
        if (rx === 0 && rz === 0) continue; // Center has roundabout
        addZebraSet(rx, rz);
      }
    }

    // Roundabout 4 entry zebra crossings
    for (const [zx, zz, rot] of [
      [0, -ROUNDABOUT_OUTER_R - 0.55, 0],
      [0, ROUNDABOUT_OUTER_R + 0.55, 0],
      [-ROUNDABOUT_OUTER_R - 0.55, 0, Math.PI / 2],
      [ROUNDABOUT_OUTER_R + 0.55, 0, Math.PI / 2],
    ]) {
      for (let s = -1.2; s <= 1.2; s += 0.48) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.72), stripeMat);
        bar.position.set(zx + (rot === 0 ? s : 0), 0.135, zz + (rot !== 0 ? s : 0));
        bar.rotation.y = rot;
        roadGroup.add(bar);
      }
    }

    // 5. Canal Water + Quay Headwall + Arched Twin-Rib Bridge + Canal Boat on West Avenue (-28, +7)
    const canalWaterMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.2,
      metalness: 0.22,
    });
    const canalWallMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 });
    const canalLen = 21.8; // spans x = -47.4..-25.6 so it terminates cleanly west of Riverside Park
    const canalWater = new THREE.Mesh(new THREE.BoxGeometry(canalLen, 0.08, 3.8), canalWaterMat);
    canalWater.position.set(-36.5, 0.02, 7.0);
    const canalWallN = new THREE.Mesh(new THREE.BoxGeometry(canalLen, 0.2, 0.3), canalWallMat);
    canalWallN.position.set(-36.5, 0.1, 5.0);
    const canalWallS = new THREE.Mesh(new THREE.BoxGeometry(canalLen, 0.2, 0.3), canalWallMat);
    canalWallS.position.set(-36.5, 0.1, 9.0);
    const canalHeadwallE = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 4.3), canalWallMat);
    canalHeadwallE.position.set(-25.6, 0.11, 7.0);
    roadGroup.add(canalWater, canalWallN, canalWallS, canalHeadwallE);

    const canalBoat = new THREE.Group();
    canalBoat.position.set(-35.5, 0.11, 7.0);
    canalBoat.rotation.y = Math.PI / 2;
    const cHull = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.22, 1.55),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 }),
    );
    const cCabin = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.2, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
    );
    cCabin.position.set(0, 0.2, -0.15);
    canalBoat.add(cHull, cCabin);
    roadGroup.add(canalBoat);

    const bridge = buildArchedBridge();
    bridge.position.set(-28, 0, 7.0);
    roadGroup.add(bridge);

    // 6. Traffic Lights at Simpangan sidewalk corners + Street Lamps + School Bus Shelters
    const trafficSignals: TrafficLightSignal[] = [];
    const lightSpots: Array<[number, number, 'ns' | 'ew', number]> = [
      [-14 - 1.95, -14 - 1.95, 'ns', 0],
      [14 + 1.95, -14 + 1.95, 'ew', Math.PI / 2],
      [14 - 1.95, 14 + 1.95, 'ns', Math.PI],
      [-14 + 1.95, 14 - 1.95, 'ew', -Math.PI / 2],
      [-1.95, -14 - 1.95, 'ns', 0],
      [1.95, 14 + 1.95, 'ns', Math.PI],
      [-28 - 1.95, 14 - 1.95, 'ew', -Math.PI / 2],
    ];
    for (const [lx, lz, axis, rot] of lightSpots) {
      const tl = buildTrafficLight();
      tl.group.position.set(lx, 0, lz);
      tl.group.rotation.y = rot;
      roadGroup.add(tl.group);
      trafficSignals.push({ axis, ...tl.signal });
    }

    const lampPools: THREE.Mesh[] = [];
    const streetLampSpots: Array<[number, number, number]> = [
      [1.92, -7.2, -Math.PI / 2],
      [-1.92, -7.2, Math.PI / 2],
      [1.92, 7.2, -Math.PI / 2],
      [-1.92, 7.2, Math.PI / 2],
      [7.2, -1.92, 0],
      [-7.2, 1.92, Math.PI],
      [-7.2, -14 + 1.92, Math.PI],
      [7.2, -14 - 1.92, 0],
      [-7.2, 14 - 1.92, 0],
      [7.2, 14 + 1.92, Math.PI],
      [14 + 1.92, -7.2, -Math.PI / 2],
      [-14 - 1.92, 7.2, Math.PI / 2],
      [-14 + 1.92, -7.2, -Math.PI / 2],
      [14 - 1.92, 7.2, Math.PI / 2],
      [-26.0, 4.4, 0],
      [-26.0, 9.6, Math.PI],
      [28 - 1.92, -7.2, Math.PI / 2],
      [28 - 1.92, 7.2, Math.PI / 2],
      [-1.92, -21, Math.PI / 2],
      [1.92, 21, -Math.PI / 2],
    ];
    for (const [slx, slz, rot] of streetLampSpots) {
      const lamp = buildStreetLamp(lampBulbMat, lampPoolMat);
      lamp.group.position.set(slx, 0, slz);
      lamp.group.rotation.y = rot;
      roadGroup.add(lamp.group);
      if (lamp.poolMesh) lampPools.push(lamp.poolMesh);
    }

    // Halte Bus Sekolah along main avenues (cleanly inside grass setback strips)
    for (const [bx, bz, brot] of [
      [-11.0, -2.58, 0],
      [2.58, 10.6, Math.PI / 2],
      [-2.58, -10.8, -Math.PI / 2],
    ] as const) {
      const shelter = buildBusShelter(lampBulbMat);
      shelter.position.set(bx, 0, bz);
      shelter.rotation.y = brot;
      roadGroup.add(shelter);
    }

    // 7. Civic Parks, Town Landmarks & Neighborhood Facilities (clear of all road corridors & school lots)
    const civicGroup = new THREE.Group();
    scene.add(civicGroup);
    // Inner-town civic parks & Pendopo Hall
    civicGroup.add(buildCivicParkBlock(-7.45, 7.45, 7.4, 'park', lampBulbMat, townWindowMat, fountainWaterMat));
    civicGroup.add(buildCivicParkBlock(-21, 7, 7.6, 'park', lampBulbMat, townWindowMat, fountainWaterMat));
    civicGroup.add(buildCivicParkBlock(21, -21, 5.6, 'civic', lampBulbMat, townWindowMat, fountainWaterMat));
    civicGroup.add(buildCivicParkBlock(-21, 21, 5.6, 'park', lampBulbMat, townWindowMat, fountainWaterMat));
    civicGroup.add(buildCivicParkBlock(21, 21, 5.6, 'park', lampBulbMat, townWindowMat, fountainWaterMat));

    // Surrounding Kecamatan neighborhood blocks so the entire district feels alive and non-monotonous!
    const bobbingTargets: Array<{ obj: THREE.Object3D; baseY: number; phase: number }> = [
      { obj: canalBoat, baseY: 0.11, phase: 0.4 },
    ];
    const neighborhoodSpecs: Array<{
      cx: number;
      cz: number;
      size: number;
      kind: 'housing_a' | 'housing_b' | 'mosque' | 'market' | 'stadium' | 'clinic' | 'hill' | 'hill_tower' | 'lake';
    }> = [
      { cx: -21, cz: -35.5, size: 7.6, kind: 'housing_a' },
      { cx: 21, cz: -35.5, size: 7.6, kind: 'mosque' },
      { cx: 35.5, cz: -21, size: 7.6, kind: 'market' },
      { cx: 35.5, cz: 21, size: 7.6, kind: 'stadium' },
      { cx: -21, cz: 35.5, size: 7.6, kind: 'housing_b' },
      { cx: 21, cz: 35.5, size: 7.6, kind: 'clinic' },
      { cx: -35.5, cz: -35.5, size: 8.4, kind: 'hill_tower' },
      { cx: 35.5, cz: -35.5, size: 8.4, kind: 'hill' },
      { cx: 35.5, cz: 35.5, size: 8.4, kind: 'lake' },
      { cx: -35.5, cz: 35.5, size: 8.4, kind: 'hill' },
    ];
    neighborhoodSpecs.forEach((spec, idx) => {
      const built = buildDistrictNeighborhoodBlock(
        spec.cx,
        spec.cz,
        spec.size,
        spec.kind,
        townWindowMat,
        stadiumFloodMat,
      );
      civicGroup.add(built.group);
      if (built.bobbingBoat) {
        bobbingTargets.push({ obj: built.bobbingBoat, baseY: 0.24, phase: idx * 0.9 });
      }
    });

    // Decorative roadside pine & round tree groves framing outer avenues
    const roadsideTrees: Array<[number, number, 'round' | 'pine']> = [
      [-43.2, -22, 'pine'],
      [-43.2, -14, 'round'],
      [-43.2, 16, 'pine'],
      [-43.2, 24, 'round'],
      [43.2, -16, 'round'],
      [43.2, 16, 'pine'],
      [-16, -43.2, 'pine'],
      [16, -43.2, 'round'],
      [-16, 43.2, 'round'],
      [16, 43.2, 'pine'],
      [-42.5, 3.2, 'round'],
      [-32.5, 3.2, 'pine'],
    ];
    for (const [tx, tz, k] of roadsideTrees) {
      const tr = buildCompositeTree(1.02, k);
      tr.position.set(tx, 0, tz);
      roadGroup.add(tr);
    }

    // Build far horizon countryside valley, rice fields, hamlets, mountain ranges & dynamic sky dome
    const horizonAssets = buildFarHorizonLandscape(scene, roadGroup, asphaltMat, curbMat, stripeMat);

    // Subtle high drifting sky clouds across town & far mountain horizon
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.92,
      transparent: true,
      opacity: 0.84,
    });
    const clouds: Array<{ group: THREE.Group; baseX: number; speed: number }> = [];
    for (const [clx, cly, clz, sp, sc] of [
      [-32, 22, -26, 0.75, 1.15],
      [14, 24, -30, 0.58, 1.35],
      [-18, 25, 24, 0.65, 1.0],
      [28, 23, 18, 0.7, 1.2],
      [-65, 27, -70, 0.45, 1.85],
      [62, 26, -68, 0.52, 1.7],
    ] as const) {
      const cg = new THREE.Group();
      const p1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), cloudMat);
      const p2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), cloudMat);
      p2.position.set(1.25, -0.18, 0.25);
      const p3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), cloudMat);
      p3.position.set(-1.15, -0.22, -0.15);
      cg.add(p1, p2, p3);
      cg.position.set(clx, cly, clz);
      cg.scale.set(sc * 1.4, sc * 0.58, sc);
      scene.add(cg);
      clouds.push({ group: cg, baseX: clx, speed: sp });
    }

    // 8. Moving Vehicles (Cars + School Buses traversing straight highways, intersections, curves & roundabout!)
    const vehicleGroup = new THREE.Group();
    scene.add(vehicleGroup);

    const makeLoopCurve = (pts: WaypointPoint[]) =>
      new THREE.CatmullRomCurve3(
        pts.map((p) => new THREE.Vector3(p.x, 0.125, p.z)),
        true,
        'catmullrom',
        0.25,
      );

    // Path 1: Central Bunderan (R ≈ 3.25) + NE Boulevard Loop (lane centers ±0.82)
    const roundaboutLoop = makeLoopCurve([
      { x: 0.82, z: -13.2 },
      { x: 0.82, z: -7.5 },
      { x: 1.9, z: -3.2 },
      { x: 3.25, z: -0.7 },
      { x: 2.3, z: 2.3 },
      { x: -0.6, z: 3.25 },
      { x: -2.85, z: 1.9 },
      { x: -3.25, z: -0.6 },
      { x: -2.1, z: -2.7 },
      { x: -0.82, z: -7.5 },
      { x: -0.82, z: -14.8 },
      { x: 6.5, z: -14.8 },
      { x: 14.8, z: -14.2 },
      { x: 14.8, z: -6.5 },
      { x: 14.2, z: 0.82 },
      { x: 7.5, z: 0.82 },
      { x: 3.6, z: 0.82 },
      { x: 2.6, z: -2.2 },
      { x: 0.82, z: -4.8 },
    ]);

    // Path 2: Outer Kecamatan Loop (crosses Twin-Arch Bridge, curves Belokan corners, straight highways)
    const outerDistrictLoop = makeLoopCurve([
      { x: -28.8, z: -14 },
      { x: -28.8, z: -27.2 },
      { x: -14, z: -28.8 },
      { x: 0, z: -28.8 },
      { x: 14, z: -28.8 },
      { x: 25.95, z: -25.95 }, // curved Belokan NE (R=7 around 21,-21)
      { x: 28.8, z: -14 },
      { x: 28.8, z: 0 },
      { x: 28.8, z: 14 },
      { x: 25.95, z: 25.95 }, // curved Belokan SE (R=7 around 21,21)
      { x: 14, z: 28.8 },
      { x: 0, z: 28.8 },
      { x: -14, z: 28.8 },
      { x: -25.95, z: 25.95 }, // curved Belokan SW (R=7 around -21,21)
      { x: -28.2, z: 14 },
      { x: -28.0, z: 7.0 }, // crosses arched bridge!
      { x: -28.8, z: 0 },
    ]);

    // Path 3: Cross-district School Bus route (hits schools, bridge, and roundabout R ≈ 3.25)
    const schoolBusRoute = makeLoopCurve([
      { x: -14.8, z: 13.2 },
      { x: -14.8, z: 0.82 },
      { x: -6.5, z: 0.82 },
      { x: -3.25, z: 0.82 },
      { x: -2.2, z: 2.35 },
      { x: 0.2, z: 3.25 },
      { x: 2.45, z: 2.15 },
      { x: 3.25, z: -0.4 },
      { x: 2.0, z: -2.65 },
      { x: 0.82, z: -6.5 },
      { x: 0.82, z: -13.2 },
      { x: 13.2, z: -13.2 },
      { x: 13.2, z: 13.2 },
      { x: 0, z: 13.2 },
    ]);

    const vehicleSpecs: Array<{ color: number; isBus: boolean; curve: THREE.CatmullRomCurve3; offset: number; speed: number }> = [
      { color: 0xfacc15, isBus: true, curve: schoolBusRoute, offset: 0.04, speed: 0.036 },
      { color: 0xfacc15, isBus: true, curve: outerDistrictLoop, offset: 0.48, speed: 0.025 },
      { color: 0x3b82f6, isBus: false, curve: roundaboutLoop, offset: 0.12, speed: 0.048 },
      { color: 0xef4444, isBus: false, curve: roundaboutLoop, offset: 0.56, speed: 0.045 },
      { color: 0xf8fafc, isBus: false, curve: outerDistrictLoop, offset: 0.15, speed: 0.032 },
      { color: 0xef4444, isBus: false, curve: outerDistrictLoop, offset: 0.72, speed: 0.034 },
      { color: 0x3b82f6, isBus: false, curve: outerDistrictLoop, offset: 0.31, speed: 0.031 },
      { color: 0xf97316, isBus: false, curve: schoolBusRoute, offset: 0.38, speed: 0.044 },
      { color: 0xf8fafc, isBus: false, curve: schoolBusRoute, offset: 0.72, speed: 0.042 },
      { color: 0x10b981, isBus: false, curve: roundaboutLoop, offset: 0.82, speed: 0.05 },
    ];

    const vehicleBeams: THREE.Mesh[] = [];
    const vehicles: VehicleRuntime[] = vehicleSpecs.map((spec) => {
      const built = buildCompositeVehicle(spec.color, spec.isBus, carHeadMat, carTailMat, carBeamMat);
      vehicleGroup.add(built.group);
      if (built.beamMesh) vehicleBeams.push(built.beamMesh);
      return {
        group: built.group,
        path: spec.curve,
        progress: spec.offset,
        speed: spec.speed,
        isBus: spec.isBus,
      };
    });

    const primaryBus = vehicles[0];

    // Holder for dynamic School Compounds (synced via React effect below without tearing down WebGL)
    const schoolHolder = new THREE.Group();
    scene.add(schoolHolder);
    schoolGroupHolderRef.current = schoolHolder;

    // 9. Raycasting for Hover & Click on School Compounds
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverTime = 0;

    const getPointerNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTime < 45) return;
      lastHoverTime = now;
      getPointerNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitBoxesRef.current, false);
      if (hits.length > 0) {
        const sId = hits[0].object.userData.schoolId as string | undefined;
        const emptySlotId = hits[0].object.userData.emptySlotId as string | undefined;
        renderer.domElement.style.cursor = 'pointer';
        if (sId) {
          setHoveredTarget((prev) =>
            prev?.type === 'school' && prev.id === sId ? prev : { type: 'school', id: sId },
          );
        } else if (emptySlotId) {
          setHoveredTarget((prev) =>
            prev?.type === 'empty' && prev.slotId === emptySlotId
              ? prev
              : { type: 'empty', slotId: emptySlotId },
          );
        }
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredTarget((prev) => (prev === null ? prev : null));
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 7) return; // Drag orbit, not a click
      getPointerNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitBoxesRef.current, false);
      if (hits.length === 0) return;

      const sId = hits[0].object.userData.schoolId as string | undefined;
      const emptySlotId = hits[0].object.userData.emptySlotId as string | undefined;
      const curMovingId = movingSchoolIdRef.current;

      // Active block move/swap mode
      if (curMovingId) {
        if (emptySlotId && onAssignSchoolSlotRef.current) {
          onAssignSchoolSlotRef.current(curMovingId, emptySlotId);
          setMovingSchoolId(null);
          setSelectedEmptySlotId(null);
          setInspectedSchoolId(curMovingId);
          onSelectSchoolRef.current(curMovingId);
          const slot = DISTRICT_SCHOOL_SLOTS.find((s) => s.id === emptySlotId);
          if (slot) {
            focusTargetRef.current = { cx: slot.cx, cz: slot.cz, zoomDist: 32 };
          }
          return;
        }
        if (sId && sId !== curMovingId && onSwapSchoolSlotsRef.current) {
          const movingSlot = slotAllocationRef.current.schoolToSlot[curMovingId];
          const targetSlot = slotAllocationRef.current.schoolToSlot[sId];
          if (movingSlot && targetSlot) {
            onSwapSchoolSlotsRef.current(curMovingId, targetSlot.id, sId, movingSlot.id);
            setMovingSchoolId(null);
            setInspectedSchoolId(curMovingId);
            focusTargetRef.current = { cx: targetSlot.cx, cz: targetSlot.cz, zoomDist: 32 };
            return;
          }
        }
        if (sId === curMovingId) {
          setMovingSchoolId(null);
          return;
        }
      }

      if (sId) {
        setSelectedEmptySlotId(null);
        setInspectedSchoolId(sId);
        onSelectSchoolRef.current(sId);
        const info = schoolMarkerMapRef.current[sId];
        if (info) {
          focusTargetRef.current = {
            cx: info.slot.cx,
            cz: info.slot.cz,
            zoomDist: 32,
          };
        }
      } else if (emptySlotId) {
        setInspectedSchoolId(null);
        setSelectedEmptySlotId(emptySlotId);
        setBlockAssignTab('new');
        const info = emptyMarkerMapRef.current[emptySlotId];
        if (info) {
          focusTargetRef.current = {
            cx: info.slot.cx,
            cz: info.slot.cz,
            zoomDist: 31,
          };
        }
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const handleResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || 1000;
      const h = mount.clientHeight || 640;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mount);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 10. Atmosphere Updater & Continuous Animation Loop (paced with afterDraw on Software WebGL)
    const foothillBaseHex = [0x3f7f43, 0x36723c, 0x4b8c4a];
    const mountainBaseHex = [0x436f6c, 0x4d7b7f, 0x5b8994];
    let visualHour = targetHourRef.current;

    const applyAtmosphere = (rawHour: number, elapsedSec: number) => {
      const h = ((rawHour % 24) + 24) % 24;
      const nightFactor = computeNightFactor(h);

      // 1. Sky Horizon & Zenith Gradients across Pagi / Siang / Sore / Malam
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

      // 2. Solar / Lunar Arc Position & Glow
      const isDayArc = h >= 5.2 && h <= 18.8;
      if (isDayArc) {
        const dayT = (h - 5.2) / 13.6;
        const arcAngle = dayT * Math.PI;
        const dirX = Math.cos(arcAngle) * 56;
        const dirY = Math.max(11, Math.sin(arcAngle) * 58);
        const dirZ = -34 + dayT * 52;
        sun.position.set(dirX, dirY, dirZ);
        _sunSkyDir.set(Math.cos(arcAngle) * 140, Math.sin(arcAngle) * 125 - 4, -82 + dayT * 95);
        horizonAssets.sunMesh.position.copy(_sunSkyDir);
        horizonAssets.sunMesh.visible = true;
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
        horizonAssets.skyDomeMat.uniforms.uSunGlowStrength.value = 0.28 + horizonPeak * 0.68;
        horizonAssets.sunHaloMat.opacity = (0.52 + horizonPeak * 0.35) * (1 - nightFactor * 0.65);
        sun.color.copy(_sunColor).lerp(SUN_MOON, nightFactor * 0.7);
        sun.intensity = THREE.MathUtils.lerp(1.18, 0.38, nightFactor) - horizonPeak * 0.12;
      } else {
        sun.position.set(-40, 48, -42);
        horizonAssets.sunMesh.visible = false;
        horizonAssets.skyDomeMat.uniforms.uSunGlowStrength.value = 0.0;
        horizonAssets.sunHaloMat.opacity = 0.0;
        sun.color.copy(SUN_MOON);
        sun.intensity = 0.38;
      }

      // Moon & Twinkling Dual Starfield
      const moonVisible = h >= 17.2 || h <= 7.0;
      horizonAssets.moonMesh.visible = moonVisible;
      if (moonVisible) {
        const mProg = h >= 17.2 ? (h - 17.2) / 13.8 : (h + 6.8) / 13.8;
        const mArc = Math.max(0.12, Math.min(Math.PI - 0.12, mProg * Math.PI));
        horizonAssets.moonMesh.position.set(
          -Math.cos(mArc) * 118,
          24 + Math.sin(mArc) * 74,
          -98,
        );
        horizonAssets.moonHaloMat.opacity = nightFactor * 0.85;
      } else {
        horizonAssets.moonHaloMat.opacity = 0;
      }

      const starOpacity = Math.max(0, (nightFactor - 0.14) / 0.86);
      horizonAssets.starMat.opacity = starOpacity * 0.92;
      horizonAssets.starTwinkleMat.opacity =
        starOpacity * (0.52 + 0.48 * Math.sin(elapsedSec * 2.1));

      // 3. Sky Dome, Background, Fog & Environmental Balance
      horizonAssets.skyDomeMat.uniforms.uTopColor.value.copy(_zenithColor);
      horizonAssets.skyDomeMat.uniforms.uHorizonColor.value.copy(_skyColor);
      horizonAssets.skyDomeMat.uniforms.uSunDir.value.copy(_sunSkyDir);
      horizonAssets.skyDomeMat.uniforms.uSunGlowColor.value.copy(_sunGlowColor);

      if (scene.background instanceof THREE.Color) {
        scene.background.copy(_skyColor);
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(_skyColor);
        const morningMist = h >= 5.5 && h <= 8.5 ? Math.max(0, 1 - Math.abs(h - 7.0) / 1.5) : 0;
        scene.fog.near = 112 - morningMist * 18 - nightFactor * 16;
        scene.fog.far = 250 - morningMist * 24 - nightFactor * 30;
      }

      _hemiSkyColor.copy(HEMI_DAY_SKY).lerp(HEMI_NIGHT_SKY, nightFactor);
      _hemiGroundColor.copy(HEMI_DAY_GROUND).lerp(HEMI_NIGHT_GROUND, nightFactor);
      hemi.color.copy(_hemiSkyColor);
      hemi.groundColor.copy(_hemiGroundColor);
      hemi.intensity = THREE.MathUtils.lerp(0.48, 0.26, nightFactor);

      _rimColor.copy(RIM_DAY_COLOR).lerp(RIM_NIGHT_COLOR, nightFactor);
      rim.color.copy(_rimColor);
      rim.intensity = THREE.MathUtils.lerp(0.28, 0.22, nightFactor);

      scene.environmentIntensity = THREE.MathUtils.lerp(0.42, 0.14, nightFactor);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(0.9, 0.8, nightFactor);

      // 4. Clouds, Grass Baseplate & Distant Mountain Silhouettes
      const sunsetFactor = h >= 15.6 && h <= 18.4 ? Math.max(0, 1 - Math.abs(h - 17.2) / 1.4) : 0;
      const morningFactor = h >= 5.6 && h <= 8.8 ? Math.max(0, 1 - Math.abs(h - 7.2) / 1.6) : 0;

      _cloudColor.copy(CLOUD_DAY);
      if (morningFactor > 0) _cloudColor.lerp(CLOUD_DAWN, morningFactor * 0.72);
      if (sunsetFactor > 0) _cloudColor.lerp(CLOUD_SUNSET, sunsetFactor * 0.88);
      if (nightFactor > 0) _cloudColor.lerp(CLOUD_NIGHT, nightFactor * 0.92);
      cloudMat.color.copy(_cloudColor);
      cloudMat.opacity = THREE.MathUtils.lerp(0.84, 0.42, nightFactor);

      _grassColor.copy(GRASS_NOON);
      if (morningFactor > 0) _grassColor.lerp(GRASS_MORNING, morningFactor * 0.65);
      if (sunsetFactor > 0) _grassColor.lerp(GRASS_SUNSET, sunsetFactor * 0.72);
      if (nightFactor > 0) _grassColor.lerp(GRASS_NIGHT, nightFactor * 0.86);
      baseMat.color.copy(_grassColor);
      horizonAssets.valleyFloorMat.color.copy(_grassColor);

      _atmosTint.setHex(0x16243d);
      horizonAssets.foothillMats.forEach((m, idx) => {
        _baseHillCol.setHex(foothillBaseHex[idx % foothillBaseHex.length]);
        if (sunsetFactor > 0) _baseHillCol.lerp(COL_SUNSET, sunsetFactor * 0.25);
        m.color.copy(_baseHillCol).lerp(_atmosTint, nightFactor * 0.72);
      });
      _atmosTint.setHex(0x101c33);
      horizonAssets.mountainMats.forEach((m, idx) => {
        _baseHillCol.setHex(mountainBaseHex[idx % mountainBaseHex.length]);
        if (sunsetFactor > 0) _baseHillCol.lerp(COL_SUNSET, sunsetFactor * 0.34);
        m.color.copy(_baseHillCol).lerp(_atmosTint, nightFactor * 0.76);
      });

      // 5. Night Illumination across District Roads, Vehicles, Civic Landmarks, Stadium, Dusun & Schools
      const lampIntensity = THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.76);
      lampBulbMat.emissiveIntensity = 0.22 + lampIntensity * 3.1;
      lampPoolMat.opacity = lampIntensity * 0.76;
      const showPools = lampIntensity > 0.02;
      for (let i = 0; i < lampPools.length; i++) {
        lampPools[i].visible = showPools;
      }
      for (let i = 0; i < streetPointLights.length; i++) {
        streetPointLights[i].intensity = lampIntensity * 1.55;
      }

      carHeadMat.emissiveIntensity = 0.32 + lampIntensity * 3.1;
      carTailMat.emissiveIntensity = 0.32 + lampIntensity * 2.5;
      carBeamMat.opacity = lampIntensity * 0.76;
      const showBeams = lampIntensity > 0.03;
      for (let i = 0; i < vehicleBeams.length; i++) {
        vehicleBeams[i].visible = showBeams;
      }

      townWindowMat.emissiveIntensity = lampIntensity * 1.78;
      stadiumFloodMat.emissiveIntensity = 0.15 + lampIntensity * 3.2;
      fountainWaterMat.emissiveIntensity = 0.08 + lampIntensity * 0.95;
      horizonAssets.dusunWinMat.emissiveIntensity = lampIntensity * 1.9;
      horizonAssets.relayBeaconMat.emissiveIntensity =
        0.3 + (0.45 + lampIntensity * 2.2) * (0.45 + 0.55 * Math.sin(elapsedSec * 3.2));

      gatePoolMat.opacity = lampIntensity * 0.72;
      const schoolNight = schoolNightMatsRef.current;
      for (let i = 0; i < schoolNight.glassMats.length; i++) {
        schoolNight.glassMats[i].emissiveIntensity = lampIntensity * 1.88;
      }
      for (let i = 0; i < schoolNight.lampMats.length; i++) {
        schoolNight.lampMats[i].emissiveIntensity = 0.25 + lampIntensity * 2.9;
      }
      for (let i = 0; i < schoolNight.signMats.length; i++) {
        schoolNight.signMats[i].emissiveIntensity = lampIntensity * 0.88;
      }
      for (let i = 0; i < schoolNight.gatePools.length; i++) {
        schoolNight.gatePools[i].visible = showPools;
      }
    };

    applyAtmosphere(visualHour, 0);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let labelTick = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.elapsedTime;

      // Smooth 24-hour wrap-around damping toward active time-of-day target
      let hourDiff = targetHourRef.current - visualHour;
      if (hourDiff > 12) hourDiff -= 24;
      if (hourDiff < -12) hourDiff += 24;
      const hasHourMoved = Math.abs(hourDiff) > 0.002;
      if (hasHourMoved) {
        visualHour = (((visualHour + hourDiff * (1 - Math.exp(-delta * 4.5))) % 24) + 24) % 24;
      } else {
        visualHour = ((targetHourRef.current % 24) + 24) % 24;
      }
      const curNightFactor = computeNightFactor(visualHour);
      if (hasHourMoved || curNightFactor > 0.02 || needsAtmosRefreshRef.current) {
        applyAtmosphere(visualHour, elapsed);
        needsAtmosRefreshRef.current = false;
      }

      // Update vehicle motion along road splines (including Bunderan & Belokan)
      if (trafficRunningRef.current) {
        for (const v of vehicles) {
          v.progress = (v.progress + v.speed * delta) % 1;
          v.path.getPointAt(v.progress, _v1);
          v.path.getTangentAt(v.progress, _v2);
          v.group.position.copy(_v1);
          _v3.copy(_v1).add(_v2);
          v.group.lookAt(_v3);
        }
      }

      // Cycle traffic lights every 6 seconds (N-S vs E-W)
      const phase = elapsed % 12;
      const nsGreen = phase < 5;
      const nsYellow = phase >= 5 && phase < 6;
      const ewGreen = phase >= 6 && phase < 11;
      const ewYellow = phase >= 11;

      for (const sig of trafficSignals) {
        if (sig.axis === 'ns') {
          sig.greenMat.emissiveIntensity = nsGreen ? 1.5 : 0.08;
          sig.yellowMat.emissiveIntensity = nsYellow ? 1.5 : 0.08;
          sig.redMat.emissiveIntensity = !nsGreen && !nsYellow ? 1.5 : 0.08;
        } else {
          sig.greenMat.emissiveIntensity = ewGreen ? 1.5 : 0.08;
          sig.yellowMat.emissiveIntensity = ewYellow ? 1.5 : 0.08;
          sig.redMat.emissiveIntensity = !ewGreen && !ewYellow ? 1.5 : 0.08;
        }
      }

      // Wave school flags gently + animate fountain ripple, bobbing boats, and drifting clouds
      for (let i = 0; i < flagMeshesRef.current.length; i++) {
        const fm = flagMeshesRef.current[i];
        fm.rotation.y = Math.sin(elapsed * 4.0 + i) * 0.16;
      }

      const rippleScale = 0.72 + ((elapsed * 0.55) % 1) * 0.65;
      fountainRipple.scale.set(rippleScale, rippleScale, 1);

      for (const bt of bobbingTargets) {
        bt.obj.position.y = bt.baseY + Math.sin(elapsed * 1.9 + bt.phase) * 0.025;
        bt.obj.rotation.z = Math.sin(elapsed * 1.5 + bt.phase) * 0.04;
      }

      for (const cl of clouds) {
        cl.group.position.x = ((cl.baseX + elapsed * cl.speed + 95) % 190) - 95;
      }

      // Highlight ring scale / opacity update for selected, active, or move-target blocks
      const curActive = activeSchoolIdRef.current;
      const curInspect = inspectedIdRef.current;
      const curEmptySel = selectedEmptySlotIdRef.current;
      const curHover = hoveredTargetRef.current;
      const curMoving = movingSchoolIdRef.current;

      for (const id of Object.keys(schoolMarkerMapRef.current)) {
        const info = schoolMarkerMapRef.current[id];
        const isMovingSource = id === curMoving;
        const isHoverSwap = Boolean(curMoving && curHover?.type === 'school' && curHover.id === id && id !== curMoving);
        const isSel = id === curInspect || id === curActive || isMovingSource || isHoverSwap;
        const mat = info.highlightRing.material as THREE.MeshStandardMaterial;
        mat.opacity = isSel ? 0.95 : 0.0;
        mat.color.setHex(
          isMovingSource
            ? 0x0ea5e9
            : isHoverSwap
              ? 0x10b981
              : id === curInspect
                ? 0xe8634a
                : 0xf59e0b,
        );
      }

      for (const slotId of Object.keys(emptyMarkerMapRef.current)) {
        const info = emptyMarkerMapRef.current[slotId];
        const isEmptySelected = slotId === curEmptySel;
        const isEmptyHover = curHover?.type === 'empty' && curHover.slotId === slotId;
        const mat = info.highlightRing.material as THREE.MeshStandardMaterial;
        if (curMoving) {
          mat.opacity = isEmptyHover ? 1.0 : 0.68 + Math.sin(elapsed * 4.5) * 0.22;
          mat.color.setHex(0x10b981);
        } else if (isEmptySelected || isEmptyHover) {
          mat.opacity = 0.95;
          mat.color.setHex(isEmptySelected ? 0x0284c7 : 0x38bdf8);
        } else {
          mat.opacity = 0.0;
        }
      }

      // Camera choreography (smooth exponential damping)
      if (cameraPresetRef.current === 'roundabout') {
        const angle = elapsed * 0.18;
        _v1.set(Math.cos(angle) * 28, 22, Math.sin(angle) * 28);
        _v2.set(0, 0.2, 0);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _v1.x, 3.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _v1.y, 3.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _v1.z, 3.5, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _v2.x, 4, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _v2.y, 4, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _v2.z, 4, delta);
      } else if (cameraPresetRef.current === 'bus_chase' && primaryBus) {
        primaryBus.path.getPointAt(primaryBus.progress, _v1);
        primaryBus.path.getTangentAt(primaryBus.progress, _v2);
        _v3.copy(_v1).addScaledVector(_v2, -9.5);
        _v3.y = 6.2;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _v3.x, 4.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _v3.y, 4.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _v3.z, 4.5, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _v1.x, 6, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, 0.8, 6, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _v1.z, 6, delta);
      } else if (focusTargetRef.current) {
        const ft = focusTargetRef.current;
        _v1.set(ft.cx + ft.zoomDist * 0.68, ft.zoomDist * 0.72, ft.cz + ft.zoomDist * 0.72);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _v1.x, 5.2, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _v1.y, 5.2, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _v1.z, 5.2, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, ft.cx, 5.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, 0.4, 5.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, ft.cz, 5.5, delta);
        if (
          Math.abs(camera.position.x - _v1.x) < 0.25 &&
          Math.abs(camera.position.y - _v1.y) < 0.25 &&
          Math.abs(camera.position.z - _v1.z) < 0.25 &&
          Math.abs(controls.target.x - ft.cx) < 0.15 &&
          Math.abs(controls.target.z - ft.cz) < 0.15
        ) {
          focusTargetRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Update projected HTML labels cleanly (~10 Hz to minimize React re-renders)
      labelTick++;
      if (labelTick % 4 === 0 && showLabelsRef.current) {
        const w = mount?.clientWidth || 1000;
        const h = mount?.clientHeight || 640;
        const nextPins: ScreenSchoolPin[] = [];
        for (const item of slotAllocationRef.current.slottedSchools) {
          const info = schoolMarkerMapRef.current[item.school.id];
          if (!info) continue;
          _proj.set(info.slot.cx, 3.6, info.slot.cz).project(camera);
          const visible = _proj.z < 1 && _proj.z > -1;
          nextPins.push({
            school: item.school,
            slot: info.slot,
            x: ((_proj.x + 1) / 2) * w,
            y: ((-_proj.y + 1) / 2) * h,
            visible,
          });
        }
        setScreenPins(nextPins);

        const nextEmptyPins: ScreenEmptyPin[] = [];
        for (const slot of slotAllocationRef.current.emptySlots) {
          _proj.set(slot.cx, 1.35, slot.cz).project(camera);
          const visible = _proj.z < 1 && _proj.z > -1;
          nextEmptyPins.push({
            slot,
            x: ((_proj.x + 1) / 2) * w,
            y: ((-_proj.y + 1) / 2) * h,
            visible,
          });
        }
        setScreenEmptyPins(nextEmptyPins);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      envTex.dispose();
      grassTex.dispose();
      lampPoolTex.dispose();
      gatePoolTex.dispose();
      carBeamTex.dispose();
      for (const tex of horizonAssets.extraTextures) {
        tex.dispose();
      }
      sharedGatePoolMatRef.current = null;
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else if (m.material) {
            m.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Populate / update occupied school compounds & empty kavling blocks inside the live WebGL scene
  useEffect(() => {
    const holder = schoolGroupHolderRef.current;
    if (!holder) return;

    while (holder.children.length > 0) {
      const child = holder.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (!mat.userData?.shared) {
              const std = mat as THREE.MeshStandardMaterial;
              if (std.map) std.map.dispose();
              mat.dispose();
            }
          }
        }
      });
      holder.remove(child);
    }

    const nextSchoolMap: Record<string, SchoolMarkerInfo> = {};
    const nextEmptyMap: Record<string, EmptySlotMarkerInfo> = {};
    const nextHits: THREE.Mesh[] = [];
    const nextFlags: THREE.Mesh[] = [];
    const nextGlassMats: THREE.MeshStandardMaterial[] = [];
    const nextLampMats: THREE.MeshStandardMaterial[] = [];
    const nextSignMats: THREE.MeshStandardMaterial[] = [];
    const nextGatePools: THREE.Mesh[] = [];

    for (const { school, slot } of slotAllocation.slottedSchools) {
      const built = buildSchoolCompound(
        school,
        school.id === activeSchoolId,
        slot,
        sharedGatePoolMatRef.current || undefined,
      );
      holder.add(built.group);
      nextSchoolMap[school.id] = {
        school,
        slot,
        group: built.group,
        highlightRing: built.highlightRing,
        flagMesh: built.flagMesh,
        baseY: 0,
      };
      nextHits.push(built.hitBox);
      nextFlags.push(built.flagMesh);
      nextGlassMats.push(built.nightGlassMat);
      nextLampMats.push(built.nightLampMat);
      nextSignMats.push(...built.nightSignMats);
      nextGatePools.push(...built.gatePools);
    }

    slotAllocation.emptySlots.forEach((slot, idx) => {
      const built = buildEmptySchoolBlock(slot, idx);
      holder.add(built.group);
      nextEmptyMap[slot.id] = {
        slot,
        group: built.group,
        highlightRing: built.highlightRing,
      };
      nextHits.push(built.hitBox);
    });

    schoolNightMatsRef.current = {
      glassMats: nextGlassMats,
      lampMats: nextLampMats,
      signMats: nextSignMats,
      gatePools: nextGatePools,
    };
    needsAtmosRefreshRef.current = true;

    schoolMarkerMapRef.current = nextSchoolMap;
    emptyMarkerMapRef.current = nextEmptyMap;
    hitBoxesRef.current = nextHits;
    flagMeshesRef.current = nextFlags;
  }, [slotAllocation, activeSchoolId]);

  const hoveredSchool =
    hoveredTarget?.type === 'school'
      ? schools.find((s) => s.id === hoveredTarget.id) || null
      : null;
  const hoveredEmptySlot =
    hoveredTarget?.type === 'empty'
      ? slotAllocation.emptySlots.find((sl) => sl.id === hoveredTarget.slotId) || null
      : null;

  return (
    <div className="relative flex-1 min-h-[460px] w-full overflow-hidden bg-[#cdebf9]">
      {/* Dedicated empty Three.js WebGL mount container */}
      <div ref={containerRef} className="h-full w-full" />

      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#faf7f0] p-6 text-center text-xs font-semibold text-[#8b3a2b]">
          Konteks WebGL terhenti sementara. Memulihkan tampilan peta 3D Kecamatan...
        </div>
      )}

      {/* Projected Floating School Nameplates & Empty Kavling Tags */}
      {showLabels &&
        screenPins.map((pin) => {
          if (!pin.visible) return null;
          if (pin.x < 40 || pin.x > 1600 || pin.y < 30 || pin.y > 1000) return null;
          const isActive = pin.school.id === activeSchoolId;
          const isSelected = pin.school.id === inspectedSchoolId;
          const isMoveSource = pin.school.id === movingSchoolId;
          return (
            <button
              key={pin.school.id}
              type="button"
              onClick={() => {
                if (movingSchoolId && movingSchoolId !== pin.school.id && onSwapSchoolSlots) {
                  const movingSlot = slotAllocation.schoolToSlot[movingSchoolId];
                  if (movingSlot) {
                    onSwapSchoolSlots(movingSchoolId, pin.slot.id, pin.school.id, movingSlot.id);
                    setMovingSchoolId(null);
                    setInspectedSchoolId(movingSchoolId);
                    focusSlotInCamera(pin.slot);
                    return;
                  }
                }
                setSelectedEmptySlotId(null);
                setInspectedSchoolId(pin.school.id);
                onSelectSchool(pin.school.id);
                focusSlotInCamera(pin.slot);
              }}
              style={{
                transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -100%)`,
              }}
              className={`pointer-events-auto absolute left-0 top-0 z-10 rounded-md border px-2 py-0.5 text-[10px] font-bold shadow-sm transition-colors whitespace-nowrap ${
                isMoveSource
                  ? 'border-[#0369a1] bg-[#0ea5e9] text-white'
                  : isSelected
                    ? 'border-[#9f3320] bg-[#e8634a] text-white'
                    : isActive
                      ? 'border-[#92400e] bg-[#fbbf24] text-[#1e2230]'
                      : 'border-[#cfc8b8] bg-[#fffcf5] text-[#1e2230] hover:border-[#385747]'
              }`}
            >
              <span className="opacity-75 mr-1">{pin.slot.code}</span>
              {pin.school.jenjang} · {pin.school.namaSekolah}
              {isActive ? ' (Aktif)' : ''}
            </button>
          );
        })}

      {showLabels &&
        screenEmptyPins.map((pin) => {
          if (!pin.visible) return null;
          if (pin.x < 40 || pin.x > 1600 || pin.y < 30 || pin.y > 1000) return null;
          const isSelected = pin.slot.id === selectedEmptySlotId;
          const isMoveTarget = Boolean(movingSchoolId);
          return (
            <button
              key={pin.slot.id}
              type="button"
              onClick={() => {
                if (movingSchoolId && onAssignSchoolSlot) {
                  handleMoveSchoolToSlot(movingSchoolId, pin.slot.id);
                  return;
                }
                setInspectedSchoolId(null);
                setSelectedEmptySlotId(pin.slot.id);
                setBlockAssignTab('new');
                focusSlotInCamera(pin.slot);
              }}
              style={{
                transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -100%)`,
              }}
              className={`pointer-events-auto absolute left-0 top-0 z-10 rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-colors whitespace-nowrap ${
                isMoveTarget
                  ? 'border-[#047857] bg-[#10b981] text-white shadow-sm hover:bg-[#059669]'
                  : isSelected
                    ? 'border-[#0369a1] bg-[#0ea5e9] text-white shadow-sm'
                    : 'border-dashed border-[#bfb6a4] bg-[#faf6ed]/95 text-[#4c453c] hover:border-[#385747] hover:text-[#1e2230]'
              }`}
            >
              {isMoveTarget ? `Pindah ke ${pin.slot.code}` : `${pin.slot.code} · Kosong`}
            </button>
          );
        })}

      {/* Moving Mode Banner (Top-Center) */}
      {movingSchool && (
        <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 flex items-center gap-2.5 rounded-xl border border-[#047857] bg-[#ecfdf5] px-3.5 py-2 text-xs font-semibold text-[#065f46] shadow-md max-w-[92vw]">
          <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#059669]" />
          <span className="truncate">
            Klik <strong>blok kosong (hijau)</strong> untuk memindahkan{' '}
            <strong>{movingSchool.namaSekolah}</strong>, atau klik sekolah lain untuk tukar blok.
          </span>
          <button
            type="button"
            onClick={() => setMovingSchoolId(null)}
            className="rounded-md border border-[#a7f3d0] bg-white px-2 py-0.5 text-[11px] font-bold text-[#065f46] hover:bg-[#d1fae5] shrink-0"
          >
            Batal
          </button>
        </div>
      )}

      {/* Hover Tooltip (only when not showing Move Mode banner) */}
      {!movingSchool &&
        ((hoveredSchool && hoveredSchool.id !== inspectedSchoolId) ||
          (hoveredEmptySlot && hoveredEmptySlot.id !== selectedEmptySlotId)) && (
          <div className="pointer-events-none absolute left-4 top-3 z-20 rounded-lg border border-[#cfc8b8] bg-[#fffcf5] px-3 py-1.5 text-xs shadow-sm">
            {hoveredSchool ? (
              <>
                <span className="font-bold text-[#1e2230]">{hoveredSchool.namaSekolah}</span>
                {slotAllocation.schoolToSlot[hoveredSchool.id] && (
                  <span className="ml-1.5 font-mono text-[10px] text-[#385747]">
                    ({slotAllocation.schoolToSlot[hoveredSchool.id].code})
                  </span>
                )}
                <span className="mx-1.5 text-[#9c9284]">·</span>
                <span className="text-[#5c554b]">Klik bangunan untuk detail &amp; masuk 3D</span>
              </>
            ) : hoveredEmptySlot ? (
              <>
                <span className="font-bold text-[#1e2230]">
                  {hoveredEmptySlot.code} — {hoveredEmptySlot.zone}
                </span>
                <span className="mx-1.5 text-[#9c9284]">·</span>
                <span className="text-[#385747] font-medium">
                  Kavling Kosong · Klik untuk tempatkan sekolah
                </span>
              </>
            ) : null}
          </div>
        )}

      {/* Top-Right Block Occupancy Counter & Quick Directory Toggle */}
      <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => setShowBlockDirectory((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#cfc8b8] bg-[#fffcf5] px-3 py-1.5 text-xs font-bold text-[#1e2230] shadow-md hover:border-[#385747]"
        >
          <Layers className="h-3.5 w-3.5 text-[#385747]" />
          <span className="tabular-nums">
            Blok Terisi: {slotAllocation.usedSlotIds.size} / {DISTRICT_SCHOOL_SLOTS.length}
          </span>
          {showBlockDirectory ? (
            <ChevronUp className="h-3.5 w-3.5 text-[#5c554b]" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[#5c554b]" />
          )}
        </button>

        {showBlockDirectory && (
          <div className="w-[270px] max-h-[340px] overflow-y-auto rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-2.5 shadow-xl space-y-1">
            <div className="flex items-center justify-between px-1 pb-1 border-b border-[#e5dfd2]">
              <span className="text-[11px] font-bold text-[#1e2230]">
                Daftar 20 Blok Kecamatan
              </span>
              <span className="text-[10px] text-[#5c554b]">
                {slotAllocation.emptySlots.length} kosong
              </span>
            </div>
            {DISTRICT_SCHOOL_SLOTS.map((slot) => {
              const occ = slotAllocation.slotToSchool[slot.id];
              const isSelected = occ
                ? occ.id === inspectedSchoolId
                : slot.id === selectedEmptySlotId;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => {
                    focusSlotInCamera(slot);
                    if (movingSchoolId) {
                      if (occ && occ.id !== movingSchoolId && onSwapSchoolSlots) {
                        const movingSlot = slotAllocation.schoolToSlot[movingSchoolId];
                        if (movingSlot) {
                          onSwapSchoolSlots(movingSchoolId, slot.id, occ.id, movingSlot.id);
                          setMovingSchoolId(null);
                          setInspectedSchoolId(movingSchoolId);
                        }
                      } else if (!occ && onAssignSchoolSlot) {
                        handleMoveSchoolToSlot(movingSchoolId, slot.id);
                      }
                      return;
                    }
                    if (occ) {
                      setSelectedEmptySlotId(null);
                      setInspectedSchoolId(occ.id);
                      onSelectSchool(occ.id);
                    } else {
                      setInspectedSchoolId(null);
                      setSelectedEmptySlotId(slot.id);
                      setBlockAssignTab('new');
                    }
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                    isSelected
                      ? 'border-[#385747] bg-[#eef5f0]'
                      : 'border-transparent hover:border-[#ded8ca] hover:bg-[#faf6ed]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-[#5c554b]">
                        {slot.code}
                      </span>
                      {occ ? (
                        <span
                          className={`rounded border px-1 py-0 text-[9px] font-bold ${
                            JENJANG_BADGE_CLS[occ.jenjang] || JENJANG_BADGE_CLS.SD
                          }`}
                        >
                          {occ.jenjang}
                        </span>
                      ) : (
                        <span className="rounded border border-dashed border-[#94a3b8] px-1 py-0 text-[9px] font-semibold text-[#64748b]">
                          Kosong
                        </span>
                      )}
                    </div>
                    <p className="truncate font-semibold text-[#1e2230] mt-0.5">
                      {occ ? occ.namaSekolah : slot.zone}
                    </p>
                  </div>
                  {!occ && (
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[#385747]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Occupied School Inspector Drawer */}
      {inspectedSchool && !selectedEmptySlot && (
        <div className="absolute left-3 bottom-24 z-20 w-[min(350px,92vw)] rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-3.5 shadow-lg space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5c554b]">
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                    JENJANG_BADGE_CLS[inspectedSchool.jenjang] || JENJANG_BADGE_CLS.SD
                  }`}
                >
                  {inspectedSchool.jenjang}
                </span>
                {inspectedSchoolSlot && (
                  <span className="rounded border border-[#d6cfc0] bg-[#f4efe4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1e2230]">
                    {inspectedSchoolSlot.code}
                  </span>
                )}
                {inspectedSchool.npsn && (
                  <span className="font-mono tabular-nums">NPSN {inspectedSchool.npsn}</span>
                )}
              </div>
              <h3 className="mt-1 font-display text-sm font-bold text-[#1e2230] leading-snug">
                {inspectedSchool.namaSekolah}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#5c554b] line-clamp-2">
                {inspectedSchoolSlot ? `${inspectedSchoolSlot.zone} · ` : ''}
                {inspectedSchool.kecamatan
                  ? `${inspectedSchool.kecamatan}${inspectedSchool.kabupaten ? `, ${inspectedSchool.kabupaten}` : ''}`
                  : inspectedSchool.alamat || 'Terdaftar pada peta blok kecamatan'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedSchoolId(null)}
              aria-label="Tutup detail sekolah"
              className="rounded-md p-1 text-[#5c554b] hover:bg-[#f3efe6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-3 border-y border-[#e5dfd2] py-1.5 text-[11px] text-[#4c453c]">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3.5 w-3.5 text-[#385747]" />
              {
                teachers.filter(
                  (t) => !t.schoolId || t.schoolId === inspectedSchool.id,
                ).length
              }{' '}
              Guru
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Building2 className="h-3.5 w-3.5 text-[#e8634a]" />
              {mappableBuildings.length} Bangunan
            </span>
          </div>

          <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1">
            {mappableBuildings.slice(0, 8).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onEnterSchool3D(inspectedSchool.id, b.id)}
                className="rounded-md border border-[#ded8ca] bg-[#faf6ed] px-2 py-0.5 text-[10px] font-semibold text-[#1e2230] hover:border-[#385747] hover:bg-[#eef5f0]"
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onEnterSchool3D(inspectedSchool.id, 'b-ruang-guru')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#385747] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2c4639]"
            >
              <Compass className="h-3.5 w-3.5" />
              Masuk Kampus 3D
            </button>
            {canEditMap && onAssignSchoolSlot && (
              <button
                type="button"
                onClick={() => {
                  setMovingSchoolId((prev) =>
                    prev === inspectedSchool.id ? null : inspectedSchool.id,
                  );
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  movingSchoolId === inspectedSchool.id
                    ? 'border-[#047857] bg-[#10b981] text-white'
                    : 'border-[#cfc8b8] bg-white text-[#1e2230] hover:bg-[#f3efe6]'
                }`}
                title="Pindahkan atau tukar posisi blok sekolah ini"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Pindah Blok
              </button>
            )}
            <button
              type="button"
              onClick={() => onSwitchToGoogleMaps(inspectedSchool.id)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
              title="Buka posisi satelit sekolah di Google Maps"
            >
              <MapPin className="h-3.5 w-3.5 text-[#e8634a]" />
              Satelit
            </button>
          </div>
        </div>
      )}

      {/* Selected Empty Block Drawer — Assign Existing School or Create New School on Block */}
      {selectedEmptySlot && (
        <div className="absolute left-3 bottom-24 z-20 w-[min(365px,92vw)] rounded-xl border border-[#cfc8b8] bg-[#fffcf5] p-3.5 shadow-xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="rounded border border-[#a7f3d0] bg-[#ecfdf5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#065f46]">
                  {selectedEmptySlot.code}
                </span>
                <span className="text-[11px] font-semibold text-[#385747]">
                  Kavling Tersedia
                </span>
              </div>
              <h3 className="mt-1 font-display text-sm font-bold text-[#1e2230]">
                Tempatkan Sekolah di {selectedEmptySlot.code}
              </h3>
              <p className="text-[11px] text-[#5c554b]">{selectedEmptySlot.zone}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEmptySlotId(null)}
              aria-label="Tutup panel blok"
              className="rounded-md p-1 text-[#5c554b] hover:bg-[#f3efe6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!canEditMap ? (
            <div className="rounded-lg border border-[#e5dfd2] bg-[#faf6ed] p-2.5 text-[11px] text-[#5c554b]">
              Masuk sebagai Kepala Sekolah / Operator Kecamatan untuk menempatkan atau memindahkan sekolah ke blok ini.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f3efe6] p-0.5">
                <button
                  type="button"
                  onClick={() => setBlockAssignTab('new')}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                    blockAssignTab === 'new'
                      ? 'bg-white text-[#1e2230] shadow-xs'
                      : 'text-[#5c554b] hover:text-[#1e2230]'
                  }`}
                >
                  + Sekolah Baru
                </button>
                <button
                  type="button"
                  onClick={() => setBlockAssignTab('move')}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                    blockAssignTab === 'move'
                      ? 'bg-white text-[#1e2230] shadow-xs'
                      : 'text-[#5c554b] hover:text-[#1e2230]'
                  }`}
                >
                  Pindah Sekolah Ada
                </button>
              </div>

              {blockAssignTab === 'new' ? (
                <form onSubmit={handleCreateSchoolSubmit} className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[#5c554b] mb-0.5">
                      Nama Sekolah
                    </label>
                    <input
                      type="text"
                      value={newSchoolName}
                      onChange={(e) => setNewSchoolName(e.target.value)}
                      placeholder="Contoh: SDN 02 Harapan / SMPN 1"
                      required
                      maxLength={140}
                      className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-xs text-[#1e2230] focus:border-[#385747] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-[#5c554b] mb-0.5">
                        Jenjang ({JENJANG_ROOF_LABEL[newSchoolJenjang]})
                      </label>
                      <div className="grid grid-cols-4 gap-1">
                        {(['SD', 'SMP', 'SMA', 'SMK'] as const).map((j) => (
                          <button
                            key={j}
                            type="button"
                            onClick={() => setNewSchoolJenjang(j)}
                            className={`rounded-md border py-1 text-[10px] font-bold transition-colors ${
                              newSchoolJenjang === j
                                ? JENJANG_BADGE_CLS[j]
                                : 'border-[#ded8ca] bg-white text-[#5c554b]'
                            }`}
                          >
                            {j}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-[#5c554b] mb-0.5">
                        NPSN (Opsional)
                      </label>
                      <input
                        type="text"
                        value={newSchoolNpsn}
                        onChange={(e) => setNewSchoolNpsn(e.target.value)}
                        placeholder="20xxxxxx"
                        maxLength={40}
                        className="w-full rounded-lg border border-[#cfc8b8] bg-white px-2 py-1 text-xs font-mono text-[#1e2230] focus:border-[#385747] focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!newSchoolName.trim() || !onAddSchoolToBlock}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#385747] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2c4639] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Bangun di {selectedEmptySlot.code}
                  </button>
                </form>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
                  {schools.map((s) => {
                    const currentSlot = slotAllocation.schoolToSlot[s.id];
                    return (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#e5dfd2] bg-[#faf6ed] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded border px-1 py-0 text-[9px] font-bold ${
                                JENJANG_BADGE_CLS[s.jenjang] || JENJANG_BADGE_CLS.SD
                              }`}
                            >
                              {s.jenjang}
                            </span>
                            {currentSlot && (
                              <span className="font-mono text-[10px] text-[#5c554b]">
                                {currentSlot.code}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs font-semibold text-[#1e2230]">
                            {s.namaSekolah}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleMoveSchoolToSlot(s.id, selectedEmptySlot.id)}
                          className="shrink-0 rounded-md bg-[#385747] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#2c4639]"
                        >
                          Tempatkan
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => onSwitchToGoogleMaps(undefined, selectedEmptySlot.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
              >
                <MapPin className="h-3.5 w-3.5 text-[#e8634a]" />
                Cari Sekolah Nyata di Google Maps untuk {selectedEmptySlot.code}
              </button>
            </>
          )}
        </div>
      )}

      {/* Bottom-Right Primary Quick Return Button */}
      <button
        type="button"
        onClick={handleReturnToMySchool}
        className="pointer-events-auto absolute right-3 bottom-20 sm:right-4 sm:bottom-4 z-30 inline-flex items-center gap-1.5 rounded-xl border border-[#b45309] bg-[#f5b731] px-3 py-1.5 text-xs font-bold text-[#1e2230] shadow-md hover:bg-[#eba91c] transition-colors whitespace-nowrap"
      >
        <Home className="h-3.5 w-3.5 text-[#7c2d12]" />
        <span>Kembali ke Sekolah Saya</span>
      </button>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center max-w-[min(980px,96vw)]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1 rounded-t-lg border border-b-0 border-[#cfc8b8] bg-[#faf6ed] px-3 py-1 text-[10px] font-semibold text-[#5c554b] shadow-xs hover:text-[#1e2230]"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3 w-3" />
              <span>Tampilkan Kontrol Peta</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              <span>Sembunyikan Kontrol</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#cfc8b8] bg-[#faf6ed] px-2.5 py-1.5 shadow-lg">
            {/* Camera Modes */}
            <div className="flex items-center gap-1 rounded-lg bg-[#f3efe6] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setCameraPreset('isometric');
                  focusTargetRef.current = { cx: 0, cz: 0, zoomDist: 56 };
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  cameraPreset === 'isometric'
                    ? 'bg-white text-[#1e2230] shadow-xs'
                    : 'text-[#5c554b] hover:text-[#1e2230]'
                }`}
              >
                Isometrik
              </button>
              <button
                type="button"
                onClick={() => {
                  focusTargetRef.current = null;
                  setCameraPreset('roundabout');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  cameraPreset === 'roundabout'
                    ? 'bg-white text-[#1e2230] shadow-xs'
                    : 'text-[#5c554b] hover:text-[#1e2230]'
                }`}
              >
                <RotateCw className="h-3 w-3" />
                Keliling Bunderan
              </button>
              <button
                type="button"
                onClick={() => {
                  focusTargetRef.current = null;
                  setTrafficRunning(true);
                  setCameraPreset('bus_chase');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  cameraPreset === 'bus_chase'
                    ? 'bg-[#fbbf24] text-[#1e2230] shadow-xs'
                    : 'text-[#5c554b] hover:text-[#1e2230]'
                }`}
              >
                <Bus className="h-3 w-3" />
                Ikuti Bus Sekolah
              </button>
            </div>

            <div className="h-5 w-px bg-[#dfd8c9] hidden sm:block" />

            {/* Time of Day Atmosphere Selector (Pagi / Siang / Sore / Malam) */}
            <div className="flex items-center gap-0.5 rounded-lg bg-[#f3efe6] p-0.5">
              {(
                [
                  { id: 'pagi', label: 'Pagi', Icon: Sunrise, activeCls: 'bg-[#fef3c7] text-[#92400e]' },
                  { id: 'siang', label: 'Siang', Icon: Sun, activeCls: 'bg-white text-[#1e2230]' },
                  { id: 'sore', label: 'Sore', Icon: Sunset, activeCls: 'bg-[#ffedd5] text-[#9a3412]' },
                  { id: 'malam', label: 'Malam', Icon: Moon, activeCls: 'bg-[#1e293b] text-[#f8fafc]' },
                ] as const
              ).map(({ id, label, Icon, activeCls }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectTimePeriod(id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition-colors whitespace-nowrap ${
                    activePeriod === id
                      ? `${activeCls} shadow-xs`
                      : 'text-[#5c554b] hover:text-[#1e2230]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-[#dfd8c9] hidden sm:block" />

            {/* Traffic Play/Pause & Labels Toggle */}
            <button
              type="button"
              onClick={() => setTrafficRunning((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
            >
              {trafficRunning ? (
                <>
                  <Pause className="h-3 w-3 text-[#e8634a]" />
                  <span>Jeda Mobil</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-[#385747]" />
                  <span>Jalankan Mobil</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#cfc8b8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f3efe6] whitespace-nowrap"
            >
              {showLabels ? (
                <Eye className="h-3 w-3 text-[#385747]" />
              ) : (
                <EyeOff className="h-3 w-3 text-[#7a7266]" />
              )}
              <span>Label</span>
            </button>

            <div className="h-5 w-px bg-[#dfd8c9] hidden sm:block" />

            {/* Jenjang Filter */}
            <div className="flex items-center gap-1">
              {(['ALL', 'SD', 'SMP', 'SMA', 'SMK'] as const).map((jf) => (
                <button
                  key={jf}
                  type="button"
                  onClick={() => setJenjangFilter(jf)}
                  className={`rounded-md px-2 py-1 text-[10px] font-bold transition-colors whitespace-nowrap ${
                    jenjangFilter === jf
                      ? 'bg-[#385747] text-white'
                      : 'bg-[#f3efe6] text-[#5c554b] hover:text-[#1e2230]'
                  }`}
                >
                  {jf === 'ALL' ? 'Semua' : jf}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
