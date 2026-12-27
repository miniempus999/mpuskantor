export type HumanPosePreset =
  | 'standing'
  | 'step_forward'
  | 'step_side'
  | 'march'
  | 'lunge'
  | 'arm_front'
  | 'arm_side'
  | 'arm_up'
  | 'arm_swing_both'
  | 'run'
  | 'jump'
  | 'squat'
  | 'stretch_up'
  | 'balance_one_leg'
  | 'bend_forward';

export type HumanArrowKind =
  | 'none'
  | 'step_forward'
  | 'step_side'
  | 'arm_up'
  | 'arm_swing'
  | 'jump_arc'
  | 'bend';

export type HumanPropKind = 'none' | 'music' | 'ball' | 'rope' | 'cone' | 'mat';

export interface HumanStepSpec {
  label: string;
  caption?: string;
  pose?: HumanPosePreset | string;
  view?: 'side' | 'front';
  arrow?: HumanArrowKind | string;
  prop?: HumanPropKind | string;
  // Optional fine-tuned biomechanical angles in degrees (0 = straight down)
  torsoLean?: number;
  elevation?: number;
  lShoulder?: number;
  lElbow?: number;
  rShoulder?: number;
  rElbow?: number;
  lHip?: number;
  lKnee?: number;
  rHip?: number;
  rKnee?: number;
}

export interface GeometryDimensionLabel {
  text: string;
  position?: 'bottom' | 'top' | 'left' | 'right' | 'height' | 'radius';
}

export interface IllustrationSpec {
  kind:
    | 'none'
    | 'human_sequence'
    | 'fraction'
    | 'clock'
    | 'bar_chart'
    | 'geometry'
    | 'circuit'
    | 'custom_svg';
  title?: string;
  rhythmNotes?: boolean;
  steps?: HumanStepSpec[];
  // Fraction
  fractionShape?: 'circle' | 'rect';
  numerator?: number;
  denominator?: number;
  fractionLabel?: string;
  // Clock
  clockHour?: number;
  clockMinute?: number;
  clockLabel?: string;
  // Bar chart
  chartBars?: Array<{ label: string; value: number }>;
  chartYLabel?: string;
  // Geometry
  shape?:
    | 'triangle'
    | 'right_triangle'
    | 'rectangle'
    | 'square'
    | 'trapezoid'
    | 'parallelogram'
    | 'circle';
  dimensions?: GeometryDimensionLabel[];
  // Circuit
  circuitType?: 'series' | 'parallel';
  switchClosed?: boolean;
  bulbCount?: number;
  circuitNote?: string;
}

function escXml(str: string): string {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

interface PoseAngles {
  view: 'side' | 'front';
  torsoLean: number; // deg clockwise from vertical up-axis
  elevation: number; // px upward lift (for jump)
  // Angles in degrees: in side view, 0 = straight down, + = forward (right), - = backward (left)
  // in front view, 0 = straight down, + = outward right, - = outward left
  lShoulder: number;
  lElbow: number;
  rShoulder: number;
  rElbow: number;
  lHip: number;
  lKnee: number;
  rHip: number;
  rKnee: number;
}

function resolvePoseAngles(step: HumanStepSpec): PoseAngles {
  const rawPose = String(step.pose || 'standing').toLowerCase();
  let preset: PoseAngles;

  if (/run|lari/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 16,
      elevation: 8,
      lShoulder: -55,
      lElbow: 75,
      rShoulder: 65,
      rElbow: 85,
      lHip: -48,
      lKnee: -55,
      rHip: 52,
      rKnee: -35,
    };
  } else if (/jump|lompat|loncat/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 8,
      elevation: 28,
      lShoulder: 135,
      lElbow: 20,
      rShoulder: 150,
      rElbow: 15,
      lHip: 34,
      lKnee: -45,
      rHip: -24,
      rKnee: -55,
    };
  } else if (/arm_up|stretch|angkat_atas|ke_atas/.test(rawPose)) {
    preset = {
      view: 'front',
      torsoLean: 0,
      elevation: 0,
      lShoulder: -158,
      lElbow: -12,
      rShoulder: 158,
      rElbow: 12,
      lHip: -8,
      lKnee: 0,
      rHip: 8,
      rKnee: 0,
    };
  } else if (/arm_side|rentang|ke_samping/.test(rawPose)) {
    preset = {
      view: 'front',
      torsoLean: 0,
      elevation: 0,
      lShoulder: -92,
      lElbow: 0,
      rShoulder: 92,
      rElbow: 0,
      lHip: -10,
      lKnee: 0,
      rHip: 10,
      rKnee: 0,
    };
  } else if (/step_side|langkah_samping/.test(rawPose)) {
    preset = {
      view: 'front',
      torsoLean: 0,
      elevation: 0,
      lShoulder: -52,
      lElbow: -20,
      rShoulder: 52,
      rElbow: 20,
      lHip: -26,
      lKnee: 10,
      rHip: 8,
      rKnee: 0,
    };
  } else if (/arm_front|lurus_depan/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 2,
      elevation: 0,
      lShoulder: 92,
      lElbow: 8,
      rShoulder: 86,
      rElbow: 6,
      lHip: 14,
      lKnee: -6,
      rHip: -10,
      rKnee: -6,
    };
  } else if (/arm_swing|ayun|irama/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 4,
      elevation: 2,
      lShoulder: -48,
      lElbow: 25,
      rShoulder: 108,
      rElbow: 18,
      lHip: 26,
      lKnee: -14,
      rHip: -22,
      rKnee: -18,
    };
  } else if (/march|jalan|walk|langkah_biasa|step_forward|melangkah/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 5,
      elevation: 0,
      lShoulder: -34,
      lElbow: 30,
      rShoulder: 42,
      rElbow: 34,
      lHip: 28,
      lKnee: -12,
      rHip: -24,
      rKnee: -16,
    };
  } else if (/lunge|tekuk|jongkok|squat/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 14,
      elevation: -12,
      lShoulder: 85,
      lElbow: 10,
      rShoulder: 75,
      rElbow: 10,
      lHip: 55,
      lKnee: -68,
      rHip: -32,
      rKnee: -22,
    };
  } else if (/balance|satu_kaki|sikap_kapal/.test(rawPose)) {
    preset = {
      view: 'front',
      torsoLean: 0,
      elevation: 0,
      lShoulder: -88,
      lElbow: 0,
      rShoulder: 88,
      rElbow: 0,
      lHip: -4,
      lKnee: 0,
      rHip: 44,
      rKnee: 75,
    };
  } else if (/bend|membungkuk|cium_lutut/.test(rawPose)) {
    preset = {
      view: 'side',
      torsoLean: 58,
      elevation: 0,
      lShoulder: 28,
      lElbow: 12,
      rShoulder: 22,
      rElbow: 12,
      lHip: 6,
      lKnee: -4,
      rHip: -4,
      rKnee: -4,
    };
  } else {
    // standing / sikap awal
    preset = {
      view: 'front',
      torsoLean: 0,
      elevation: 0,
      lShoulder: -14,
      lElbow: 4,
      rShoulder: 14,
      rElbow: -4,
      lHip: -7,
      lKnee: 0,
      rHip: 7,
      rKnee: 0,
    };
  }

  return {
    view: step.view === 'side' || step.view === 'front' ? step.view : preset.view,
    torsoLean: typeof step.torsoLean === 'number' ? step.torsoLean : preset.torsoLean,
    elevation: typeof step.elevation === 'number' ? step.elevation : preset.elevation,
    lShoulder: typeof step.lShoulder === 'number' ? step.lShoulder : preset.lShoulder,
    lElbow: typeof step.lElbow === 'number' ? step.lElbow : preset.lElbow,
    rShoulder: typeof step.rShoulder === 'number' ? step.rShoulder : preset.rShoulder,
    rElbow: typeof step.rElbow === 'number' ? step.rElbow : preset.rElbow,
    lHip: typeof step.lHip === 'number' ? step.lHip : preset.lHip,
    lKnee: typeof step.lKnee === 'number' ? step.lKnee : preset.lKnee,
    rHip: typeof step.rHip === 'number' ? step.rHip : preset.rHip,
    rKnee: typeof step.rKnee === 'number' ? step.rKnee : preset.rKnee,
  };
}

function limbEnd(x: number, y: number, length: number, degFromDown: number): [number, number] {
  const rad = degToRad(degFromDown);
  return [x + Math.sin(rad) * length, y + Math.cos(rad) * length];
}

function drawArticulatedStudent(
  cx: number,
  groundY: number,
  scale: number,
  angles: PoseAngles,
  paletteIdx: number,
): string {
  const shirtPalette = [
    { shirt: '#2b6b56', collar: '#ffffff', stripe: '#e8634a', pants: '#1e293b', shoe: '#e8634a' },
    { shirt: '#2563eb', collar: '#ffffff', stripe: '#f59e0b', pants: '#1e293b', shoe: '#2563eb' },
    { shirt: '#0f766e', collar: '#ffffff', stripe: '#fb923c', pants: '#27303f', shoe: '#0f766e' },
  ];
  const pal = shirtPalette[paletteIdx % shirtPalette.length];

  const legUpperLen = 30 * scale;
  const legLowerLen = 29 * scale;
  const torsoH = 44 * scale;
  const upperArmLen = 23 * scale;
  const forearmLen = 21 * scale;
  const headR = 14.5 * scale;

  // Estimate standing height from hip to feet so ground contact looks grounded
  const lKnee1 = limbEnd(0, 0, legUpperLen, angles.lHip);
  const lFoot1 = limbEnd(lKnee1[0], lKnee1[1], legLowerLen, angles.lHip + angles.lKnee);
  const rKnee1 = limbEnd(0, 0, legUpperLen, angles.rHip);
  const rFoot1 = limbEnd(rKnee1[0], rKnee1[1], legLowerLen, angles.rHip + angles.rKnee);
  const maxLegDrop = Math.max(lFoot1[1], rFoot1[1], 44 * scale);

  const hipCenterY = groundY - maxLegDrop - 6 * scale - angles.elevation * scale;
  const hipCenterX = cx;

  const leanRad = degToRad(angles.torsoLean);
  const shoulderCenterX = hipCenterX + Math.sin(leanRad) * torsoH;
  const shoulderCenterY = hipCenterY - Math.cos(leanRad) * torsoH;

  const neckX = shoulderCenterX + Math.sin(leanRad) * (7 * scale);
  const neckY = shoulderCenterY - Math.cos(leanRad) * (7 * scale);
  const headCenterX = neckX + Math.sin(leanRad) * (headR * 0.85);
  const headCenterY = neckY - Math.cos(leanRad) * (headR * 0.85);

  const isSide = angles.view === 'side';
  const hipOffset = isSide ? 3 * scale : 9.5 * scale;
  const shoulderOffset = isSide ? 4 * scale : 15 * scale;

  const lHipX = hipCenterX - hipOffset;
  const rHipX = hipCenterX + hipOffset;
  const lHipY = hipCenterY;
  const rHipY = hipCenterY;

  const lShX = shoulderCenterX - shoulderOffset;
  const rShX = shoulderCenterX + shoulderOffset;
  const lShY = shoulderCenterY + 2 * scale;
  const rShY = shoulderCenterY + 2 * scale;

  // Back & Front leg coords
  const [lKneeX, lKneeY] = limbEnd(lHipX, lHipY, legUpperLen, angles.lHip);
  const [lAnkleX, lAnkleY] = limbEnd(lKneeX, lKneeY, legLowerLen, angles.lHip + angles.lKnee);

  const [rKneeX, rKneeY] = limbEnd(rHipX, rHipY, legUpperLen, angles.rHip);
  const [rAnkleX, rAnkleY] = limbEnd(rKneeX, rKneeY, legLowerLen, angles.rHip + angles.rKnee);

  // Back & Front arm coords
  const [lElbX, lElbY] = limbEnd(lShX, lShY, upperArmLen, angles.lShoulder);
  const [lHandX, lHandY] = limbEnd(lElbX, lElbY, forearmLen, angles.lShoulder + angles.lElbow);

  const [rElbX, rElbY] = limbEnd(rShX, rShY, upperArmLen, angles.rShoulder);
  const [rHandX, rHandY] = limbEnd(rElbX, rElbY, forearmLen, angles.rShoulder + angles.rElbow);

  const drawLeg = (
    hx: number,
    hy: number,
    kx: number,
    ky: number,
    ax: number,
    ay: number,
    isBack: boolean,
  ) => {
    const pantColor = isBack ? '#162030' : pal.pants;
    const sockColor = isBack ? '#e2e8f0' : '#ffffff';
    const shoeColor = isBack ? '#b44835' : pal.shoe;
    const footDir = isSide ? 1 : kx < cx ? -0.7 : 0.7;
    const shoeX1 = ax - 4 * scale;
    const shoeX2 = ax + footDir * 12 * scale;
    const minX = Math.min(shoeX1, shoeX2);
    const maxX = Math.max(shoeX1, shoeX2) + 4 * scale;

    return `
      <g>
        <line x1="${hx.toFixed(1)}" y1="${hy.toFixed(1)}" x2="${kx.toFixed(1)}" y2="${ky.toFixed(1)}" stroke="${pantColor}" stroke-width="${(12 * scale).toFixed(1)}" stroke-linecap="round"/>
        <line x1="${kx.toFixed(1)}" y1="${ky.toFixed(1)}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${pantColor}" stroke-width="${(10.5 * scale).toFixed(1)}" stroke-linecap="round"/>
        <circle cx="${ax.toFixed(1)}" cy="${(ay - 2 * scale).toFixed(1)}" r="${(4.5 * scale).toFixed(1)}" fill="${sockColor}"/>
        <path d="M ${minX.toFixed(1)} ${(ay + 1 * scale).toFixed(1)} Q ${((minX + maxX) / 2).toFixed(1)} ${(ay - 4 * scale).toFixed(1)} ${maxX.toFixed(1)} ${(ay + 2.5 * scale).toFixed(1)} L ${maxX.toFixed(1)} ${(ay + 6 * scale).toFixed(1)} L ${minX.toFixed(1)} ${(ay + 6 * scale).toFixed(1)} Z" fill="${shoeColor}"/>
        <rect x="${minX.toFixed(1)}" y="${(ay + 4.8 * scale).toFixed(1)}" width="${(maxX - minX).toFixed(1)}" height="${(2.6 * scale).toFixed(1)}" rx="1.2" fill="#ffffff"/>
      </g>
    `;
  };

  const drawArm = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    hx: number,
    hy: number,
    isBack: boolean,
  ) => {
    const sleeveColor = isBack ? '#1d4d3e' : pal.shirt;
    const skinColor = isBack ? '#dfb089' : '#f2c6a0';
    // Halfway sleeve endpoint
    const slEndX = sx + (ex - sx) * 0.58;
    const slEndY = sy + (ey - sy) * 0.58;
    return `
      <g>
        <line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${skinColor}" stroke-width="${(8.2 * scale).toFixed(1)}" stroke-linecap="round"/>
        <line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${slEndX.toFixed(1)}" y2="${slEndY.toFixed(1)}" stroke="${sleeveColor}" stroke-width="${(10.5 * scale).toFixed(1)}" stroke-linecap="round"/>
        <line x1="${ex.toFixed(1)}" y1="${ey.toFixed(1)}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="${skinColor}" stroke-width="${(7.5 * scale).toFixed(1)}" stroke-linecap="round"/>
        <circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="${(4.5 * scale).toFixed(1)}" fill="${skinColor}"/>
      </g>
    `;
  };

  // Torso polygon/path connecting shoulders & hips
  const shHalf = isSide ? 11 * scale : 17 * scale;
  const hipHalf = isSide ? 9.5 * scale : 13.5 * scale;
  const perpX = Math.cos(leanRad);
  const perpY = Math.sin(leanRad);
  const tTopL = [shoulderCenterX - perpX * shHalf, shoulderCenterY - perpY * shHalf];
  const tTopR = [shoulderCenterX + perpX * shHalf, shoulderCenterY + perpY * shHalf];
  const tBotR = [hipCenterX + perpX * hipHalf, hipCenterY + perpY * hipHalf];
  const tBotL = [hipCenterX - perpX * hipHalf, hipCenterY - perpY * hipHalf];

  // Shorts waist band
  const waistX = hipCenterX + Math.sin(leanRad) * (8 * scale);
  const waistY = hipCenterY - Math.cos(leanRad) * (8 * scale);

  // Ground shadow scales slightly smaller when jumping
  const shadowRx = Math.max(14, (24 - angles.elevation * 0.25) * scale);

  return `
    <g>
      <!-- Ground Shadow -->
      <ellipse cx="${cx.toFixed(1)}" cy="${(groundY + 5).toFixed(1)}" rx="${shadowRx.toFixed(1)}" ry="${(4.8 * scale).toFixed(1)}" fill="#d8d0c0" opacity="0.75"/>

      <!-- Back Arm & Back Leg -->
      ${drawArm(lShX, lShY, lElbX, lElbY, lHandX, lHandY, isSide)}
      ${drawLeg(lHipX, lHipY, lKneeX, lKneeY, lAnkleX, lAnkleY, isSide)}

      <!-- Front Leg -->
      ${drawLeg(rHipX, rHipY, rKneeX, rKneeY, rAnkleX, rAnkleY, false)}

      <!-- Neck -->
      <line x1="${shoulderCenterX.toFixed(1)}" y1="${shoulderCenterY.toFixed(1)}" x2="${headCenterX.toFixed(1)}" y2="${(headCenterY + headR * 0.6).toFixed(1)}" stroke="#e3b187" stroke-width="${(8 * scale).toFixed(1)}" stroke-linecap="round"/>

      <!-- Torso / Indonesian School PE Shirt -->
      <path d="M ${tTopL[0].toFixed(1)} ${tTopL[1].toFixed(1)} L ${tTopR[0].toFixed(1)} ${tTopR[1].toFixed(1)} L ${tBotR[0].toFixed(1)} ${tBotR[1].toFixed(1)} L ${tBotL[0].toFixed(1)} ${tBotL[1].toFixed(1)} Z" fill="${pal.shirt}" stroke="${pal.shirt}" stroke-width="${(6 * scale).toFixed(1)}" stroke-linejoin="round"/>
      <!-- Shirt Chest Stripe & Collar -->
      <line x1="${(shoulderCenterX - perpX * shHalf * 0.55 + Math.sin(leanRad) * 14 * scale).toFixed(1)}" y1="${(shoulderCenterY + 14 * scale).toFixed(1)}" x2="${(shoulderCenterX + perpX * shHalf * 0.55 + Math.sin(leanRad) * 14 * scale).toFixed(1)}" y2="${(shoulderCenterY + 14 * scale).toFixed(1)}" stroke="${pal.stripe}" stroke-width="${(4.2 * scale).toFixed(1)}" stroke-linecap="round"/>
      <ellipse cx="${shoulderCenterX.toFixed(1)}" cy="${(shoulderCenterY + 1 * scale).toFixed(1)}" rx="${(6.5 * scale).toFixed(1)}" ry="${(3.4 * scale).toFixed(1)}" fill="${pal.collar}"/>
      <!-- Waistband / Shorts top -->
      <ellipse cx="${waistX.toFixed(1)}" cy="${(waistY + 5 * scale).toFixed(1)}" rx="${(hipHalf + 1.5 * scale).toFixed(1)}" ry="${(6.2 * scale).toFixed(1)}" fill="${pal.pants}"/>

      <!-- Head, Hair & Face -->
      <circle cx="${headCenterX.toFixed(1)}" cy="${headCenterY.toFixed(1)}" r="${headR.toFixed(1)}" fill="#f2c6a0"/>
      ${
        isSide
          ? `<path d="M ${(headCenterX - headR * 0.95).toFixed(1)} ${(headCenterY - headR * 0.1).toFixed(1)} A ${headR.toFixed(1)} ${headR.toFixed(1)} 0 0 1 ${(headCenterX + headR * 0.85).toFixed(1)} ${(headCenterY - headR * 0.45).toFixed(1)} Q ${(headCenterX + headR * 0.2).toFixed(1)} ${(headCenterY - headR * 0.25).toFixed(1)} ${(headCenterX - headR * 0.4).toFixed(1)} ${(headCenterY + headR * 0.15).toFixed(1)} Q ${(headCenterX - headR * 0.85).toFixed(1)} ${(headCenterY + headR * 0.35).toFixed(1)} ${(headCenterX - headR * 0.95).toFixed(1)} ${(headCenterY - headR * 0.1).toFixed(1)} Z" fill="#1e2230"/>
             <circle cx="${(headCenterX + headR * 0.45).toFixed(1)}" cy="${(headCenterY - headR * 0.06).toFixed(1)}" r="${(1.8 * scale).toFixed(1)}" fill="#1e2230"/>
             <path d="M ${(headCenterX + headR * 0.38).toFixed(1)} ${(headCenterY + headR * 0.36).toFixed(1)} Q ${(headCenterX + headR * 0.68).toFixed(1)} ${(headCenterY + headR * 0.48).toFixed(1)} ${(headCenterX + headR * 0.78).toFixed(1)} ${(headCenterY + headR * 0.28).toFixed(1)}" fill="none" stroke="#8b3a2b" stroke-width="${(1.7 * scale).toFixed(1)}" stroke-linecap="round"/>`
          : `<path d="M ${(headCenterX - headR * 1.02).toFixed(1)} ${(headCenterY - headR * 0.05).toFixed(1)} A ${headR.toFixed(1)} ${(headR * 1.05).toFixed(1)} 0 0 1 ${(headCenterX + headR * 1.02).toFixed(1)} ${(headCenterY - headR * 0.05).toFixed(1)} Q ${(headCenterX + headR * 0.65).toFixed(1)} ${(headCenterY - headR * 0.45).toFixed(1)} ${headCenterX.toFixed(1)} ${(headCenterY - headR * 0.32).toFixed(1)} Q ${(headCenterX - headR * 0.65).toFixed(1)} ${(headCenterY - headR * 0.45).toFixed(1)} ${(headCenterX - headR * 1.02).toFixed(1)} ${(headCenterY - headR * 0.05).toFixed(1)} Z" fill="#1e2230"/>
             <circle cx="${(headCenterX - headR * 0.34).toFixed(1)}" cy="${(headCenterY + headR * 0.02).toFixed(1)}" r="${(1.7 * scale).toFixed(1)}" fill="#1e2230"/>
             <circle cx="${(headCenterX + headR * 0.34).toFixed(1)}" cy="${(headCenterY + headR * 0.02).toFixed(1)}" r="${(1.7 * scale).toFixed(1)}" fill="#1e2230"/>
             <path d="M ${(headCenterX - headR * 0.28).toFixed(1)} ${(headCenterY + headR * 0.38).toFixed(1)} Q ${headCenterX.toFixed(1)} ${(headCenterY + headR * 0.62).toFixed(1)} ${(headCenterX + headR * 0.28).toFixed(1)} ${(headCenterY + headR * 0.38).toFixed(1)}" fill="none" stroke="#8b3a2b" stroke-width="${(1.7 * scale).toFixed(1)}" stroke-linecap="round"/>`
      }

      <!-- Front Arm -->
      ${drawArm(rShX, rShY, rElbX, rElbY, rHandX, rHandY, false)}
    </g>
  `;
}

function drawPanelArrowAndProps(
  panelX: number,
  panelY: number,
  panelW: number,
  groundY: number,
  rawArrow: string,
  prop: string,
  showMusic: boolean,
): string {
  let out = '';
  const cx = panelX + panelW / 2;
  const norm = rawArrow.toLowerCase();
  const arrow =
    norm === 'right' || norm === 'forward' || norm === 'maju'
      ? 'step_forward'
      : norm === 'up' || norm === 'atas'
        ? 'arm_up'
        : norm === 'swing' || norm === 'ayun'
          ? 'arm_swing'
          : norm;

  if (arrow === 'step_forward') {
    out += `<path d="M ${(cx - 32).toFixed(1)} ${(groundY + 14).toFixed(1)} L ${(cx + 34).toFixed(1)} ${(groundY + 14).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.6" stroke-dasharray="5 3" marker-end="url(#arrowOrange)"/>`;
  } else if (arrow === 'step_side') {
    out += `<path d="M ${(cx - 44).toFixed(1)} ${(groundY + 14).toFixed(1)} L ${(cx - 8).toFixed(1)} ${(groundY + 14).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.6" stroke-dasharray="4 3" marker-end="url(#arrowOrange)"/>`;
    out += `<path d="M ${(cx + 44).toFixed(1)} ${(groundY + 14).toFixed(1)} L ${(cx + 8).toFixed(1)} ${(groundY + 14).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.6" stroke-dasharray="4 3" marker-end="url(#arrowOrange)"/>`;
  } else if (arrow === 'arm_swing') {
    out += `<path d="M ${(cx + 12).toFixed(1)} ${(groundY - 56).toFixed(1)} Q ${(cx + 56).toFixed(1)} ${(groundY - 82).toFixed(1)} ${(cx + 38).toFixed(1)} ${(groundY - 122).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.5" stroke-dasharray="5 3" marker-end="url(#arrowOrange)"/>`;
  } else if (arrow === 'arm_up') {
    out += `<path d="M ${(cx - 46).toFixed(1)} ${(groundY - 76).toFixed(1)} Q ${(cx - 52).toFixed(1)} ${(groundY - 118).toFixed(1)} ${(cx - 26).toFixed(1)} ${(groundY - 142).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.4" stroke-dasharray="4 3" marker-end="url(#arrowOrange)"/>`;
    out += `<path d="M ${(cx + 46).toFixed(1)} ${(groundY - 76).toFixed(1)} Q ${(cx + 52).toFixed(1)} ${(groundY - 118).toFixed(1)} ${(cx + 26).toFixed(1)} ${(groundY - 142).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.4" stroke-dasharray="4 3" marker-end="url(#arrowOrange)"/>`;
  } else if (arrow === 'jump_arc') {
    out += `<path d="M ${(cx - 38).toFixed(1)} ${(groundY - 6).toFixed(1)} Q ${cx.toFixed(1)} ${(groundY - 46).toFixed(1)} ${(cx + 40).toFixed(1)} ${(groundY - 12).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.5" stroke-dasharray="5 3" marker-end="url(#arrowOrange)"/>`;
  } else if (arrow === 'bend') {
    out += `<path d="M ${(cx - 10).toFixed(1)} ${(groundY - 132).toFixed(1)} Q ${(cx + 36).toFixed(1)} ${(groundY - 122).toFixed(1)} ${(cx + 42).toFixed(1)} ${(groundY - 82).toFixed(1)}" fill="none" stroke="#e8634a" stroke-width="2.4" stroke-dasharray="4 3" marker-end="url(#arrowOrange)"/>`;
  }

  if (showMusic || prop === 'music') {
    out += `
      <g fill="#2b6b56" opacity="0.88">
        <text x="${(panelX + panelW - 26).toFixed(1)}" y="${(panelY + 42).toFixed(1)}" font-family="Arial, sans-serif" font-size="16" font-weight="bold">♪</text>
        <text x="${(panelX + panelW - 14).toFixed(1)}" y="${(panelY + 54).toFixed(1)}" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#e8634a">♫</text>
      </g>
    `;
  }
  if (prop === 'ball') {
    out += `
      <g transform="translate(${(cx + 38).toFixed(1)}, ${(groundY - 6).toFixed(1)})">
        <circle cx="0" cy="0" r="10" fill="#ffffff" stroke="#1e2230" stroke-width="1.8"/>
        <polygon points="0,-5 4,-2 3,3 -3,3 -4,-2" fill="#1e2230"/>
      </g>
    `;
  }
  if (prop === 'cone') {
    out += `
      <g transform="translate(${(cx + 44).toFixed(1)}, ${(groundY + 4).toFixed(1)})">
        <polygon points="0,-20 8,0 -8,0" fill="#e8634a"/>
        <rect x="-10" y="0" width="20" height="3.5" rx="1.5" fill="#c2410c"/>
      </g>
    `;
  }
  if (prop === 'mat') {
    out += `<rect x="${(cx - 56).toFixed(1)}" y="${(groundY + 1).toFixed(1)}" width="112" height="8" rx="3" fill="#3b82f6" stroke="#1d4ed8" stroke-width="1.2"/>`;
  }

  return out;
}

function renderHumanSequenceSvg(spec: IllustrationSpec): string {
  const rawSteps = Array.isArray(spec.steps) && spec.steps.length > 0 ? spec.steps.slice(0, 3) : [
    { label: '1. Sikap Awal', caption: 'Berdiri tegak pandangan ke depan', pose: 'standing' as const, view: 'front' as const, arrow: 'none' as const },
    { label: '2. Langkah Kaki', caption: 'Melangkah mengikuti hitungan', pose: 'step_forward' as const, view: 'side' as const, arrow: 'step_forward' as const },
    { label: '3. Ayunan Lengan', caption: 'Ayunan lengan selaras irama', pose: 'arm_swing_both' as const, view: 'side' as const, arrow: 'arm_swing' as const },
  ];

  const count = rawSteps.length;
  const W = 560;
  const H = 320;
  const padX = 14;
  const gap = 10;
  const headerH = spec.title ? 34 : 12;
  const panelW = (W - padX * 2 - gap * (count - 1)) / count;
  const panelY = headerH + 6;
  const panelH = H - panelY - 12;
  const groundY = panelY + panelH - 46;
  const scale = count === 1 ? 1.05 : count === 2 ? 0.98 : 0.9;

  const panelsSvg = rawSteps
    .map((step, idx) => {
      const px = padX + idx * (panelW + gap);
      const cx = px + panelW / 2;
      const angles = resolvePoseAngles(step);
      const titleText = escXml(String(step.label || `Tahap ${idx + 1}`).slice(0, 26));
      const captionText = escXml(String(step.caption || '').slice(0, 36));
      const showMusic = Boolean(spec.rhythmNotes) || String(step.prop || '') === 'music';

      return `
        <g>
          <rect x="${px.toFixed(1)}" y="${panelY}" width="${panelW.toFixed(1)}" height="${panelH}" rx="10" fill="#faf7f0" stroke="#dfd8ca" stroke-width="1.4"/>
          <!-- Court / Gym Floor Strip -->
          <rect x="${(px + 2).toFixed(1)}" y="${(groundY - 4).toFixed(1)}" width="${(panelW - 4).toFixed(1)}" height="30" fill="#efe9dc"/>
          <line x1="${(px + 10).toFixed(1)}" y1="${(groundY + 5).toFixed(1)}" x2="${(px + panelW - 10).toFixed(1)}" y2="${(groundY + 5).toFixed(1)}" stroke="#c7bea9" stroke-width="1.5"/>

          <!-- Step Header Pill -->
          <rect x="${(px + 8).toFixed(1)}" y="${panelY + 8}" width="${(panelW - 16).toFixed(1)}" height="24" rx="6" fill="#2b6b56"/>
          <text x="${cx.toFixed(1)}" y="${panelY + 24}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">${titleText}</text>

          <!-- Student Character -->
          ${drawArticulatedStudent(cx, groundY, scale, angles, idx)}

          <!-- Motion Arrows & Props -->
          ${drawPanelArrowAndProps(px, panelY, panelW, groundY, String(step.arrow || 'none'), String(step.prop || 'none'), showMusic)}

          <!-- Footer Caption -->
          ${
            captionText
              ? `<text x="${cx.toFixed(1)}" y="${panelY + panelH - 12}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#1e2230">${captionText}</text>`
              : ''
          }
        </g>
      `;
    })
    .join('\n');

  const headerSvg = spec.title
    ? `<rect x="14" y="8" width="${W - 28}" height="26" rx="6" fill="#1e2230"/>
       <text x="${W / 2}" y="25" text-anchor="middle" font-family="Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#ffffff">${escXml(spec.title.slice(0, 64))}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <marker id="arrowOrange" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#e8634a"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
  ${headerSvg}
  ${panelsSvg}
</svg>`;
}

function renderFractionSvg(spec: IllustrationSpec): string {
  const W = 560;
  const H = 320;
  const denom = Math.max(2, Math.min(12, Math.round(spec.denominator || 4)));
  const numer = Math.max(0, Math.min(denom, Math.round(spec.numerator ?? 1)));
  const shape = spec.fractionShape === 'rect' ? 'rect' : 'circle';
  const title = escXml(spec.title || 'Ilustrasi Pecahan');
  const label = escXml(spec.fractionLabel || 'Perhatikan bagian yang diarsir!');

  let graphic = '';
  if (shape === 'rect') {
    const bw = 380;
    const bh = 110;
    const bx = (W - bw) / 2;
    const by = 104;
    const cellW = bw / denom;
    for (let i = 0; i < denom; i++) {
      const fill = i < numer ? '#385747' : '#faf7f0';
      graphic += `<rect x="${(bx + i * cellW).toFixed(1)}" y="${by}" width="${cellW.toFixed(1)}" height="${bh}" fill="${fill}" stroke="#1e2230" stroke-width="2.2"/>`;
    }
  } else {
    const cx = W / 2;
    const cy = 158;
    const r = 92;
    for (let i = 0; i < denom; i++) {
      const a1 = -Math.PI / 2 + (i * 2 * Math.PI) / denom;
      const a2 = -Math.PI / 2 + ((i + 1) * 2 * Math.PI) / denom;
      const x1 = cx + Math.cos(a1) * r;
      const y1 = cy + Math.sin(a1) * r;
      const x2 = cx + Math.cos(a2) * r;
      const y2 = cy + Math.sin(a2) * r;
      const largeArc = a2 - a1 > Math.PI ? 1 : 0;
      const fill = i < numer ? '#e8634a' : '#faf7f0';
      graphic += `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${fill}" stroke="#1e2230" stroke-width="2.2"/>`;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
  <rect x="16" y="10" width="${W - 32}" height="${H - 20}" rx="12" fill="#faf7f0" stroke="#dfd8ca" stroke-width="1.5"/>
  <text x="${W / 2}" y="38" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#1e2230">${title}</text>
  ${graphic}
  <text x="${W / 2}" y="290" text-anchor="middle" font-family="Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#385747">${label}</text>
</svg>`;
}

function renderClockSvg(spec: IllustrationSpec): string {
  const W = 560;
  const H = 320;
  const hour = Math.max(1, Math.min(12, Math.round(spec.clockHour ?? 9)));
  const minute = Math.max(0, Math.min(59, Math.round(spec.clockMinute ?? 15)));
  const cx = W / 2;
  const cy = 160;
  const r = 104;

  let ticks = '';
  for (let m = 0; m < 60; m++) {
    const rad = degToRad(m * 6);
    const isHour = m % 5 === 0;
    const r1 = r - (isHour ? 11 : 6);
    const r2 = r - 2;
    ticks += `<line x1="${(cx + Math.sin(rad) * r1).toFixed(1)}" y1="${(cy - Math.cos(rad) * r1).toFixed(1)}" x2="${(cx + Math.sin(rad) * r2).toFixed(1)}" y2="${(cy - Math.cos(rad) * r2).toFixed(1)}" stroke="#1e2230" stroke-width="${isHour ? 2.4 : 1}"/>`;
  }
  for (let h = 1; h <= 12; h++) {
    const rad = degToRad(h * 30);
    const nr = r - 24;
    ticks += `<text x="${(cx + Math.sin(rad) * nr).toFixed(1)}" y="${(cy - Math.cos(rad) * nr + 5).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#1e2230">${h}</text>`;
  }

  const hRad = degToRad((hour % 12) * 30 + minute * 0.5);
  const mRad = degToRad(minute * 6);
  const hx = cx + Math.sin(hRad) * 52;
  const hy = cy - Math.cos(hRad) * 52;
  const mx = cx + Math.sin(mRad) * 78;
  const my = cy - Math.cos(mRad) * 78;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
  <rect x="16" y="10" width="${W - 32}" height="${H - 20}" rx="12" fill="#faf7f0" stroke="#dfd8ca" stroke-width="1.5"/>
  <text x="${W / 2}" y="34" text-anchor="middle" font-family="Arial, sans-serif" font-size="13.5" font-weight="bold" fill="#1e2230">${escXml(spec.title || 'Perhatikan Jam Analog Berikut')}</text>
  <circle cx="${cx}" cy="${cy}" r="${r + 6}" fill="#385747"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" stroke="#1e2230" stroke-width="2.5"/>
  ${ticks}
  <line x1="${cx}" y1="${cy}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="#1e2230" stroke-width="5.5" stroke-linecap="round"/>
  <line x1="${cx}" y1="${cy}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="#e8634a" stroke-width="3.6" stroke-linecap="round"/>
  <circle cx="${cx}" cy="${cy}" r="6" fill="#1e2230"/>
  ${spec.clockLabel ? `<text x="${W / 2}" y="294" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#385747">${escXml(spec.clockLabel)}</text>` : ''}
</svg>`;
}

function renderBarChartSvg(spec: IllustrationSpec): string {
  const W = 560;
  const H = 320;
  const bars =
    Array.isArray(spec.chartBars) && spec.chartBars.length > 0
      ? spec.chartBars.slice(0, 7)
      : [
          { label: 'Senin', value: 12 },
          { label: 'Selasa', value: 18 },
          { label: 'Rabu', value: 15 },
          { label: 'Kamis', value: 24 },
        ];

  const maxVal = Math.max(10, ...bars.map((b) => Number(b.value) || 0));
  const niceMax = Math.ceil(maxVal / 5) * 5;
  const plotX = 76;
  const plotY = 56;
  const plotW = 444;
  const plotH = 200;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const val = Math.round((niceMax * i) / 4);
    const y = plotY + plotH - (plotH * i) / 4;
    grid += `<line x1="${plotX}" y1="${y.toFixed(1)}" x2="${plotX + plotW}" y2="${y.toFixed(1)}" stroke="#e2dbcd" stroke-width="1"/>`;
    grid += `<text x="${plotX - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="Arial, sans-serif" font-size="11" fill="#5c554b">${val}</text>`;
  }

  const slotW = plotW / bars.length;
  const barW = Math.min(54, slotW * 0.56);
  const colors = ['#385747', '#e8634a', '#2563eb', '#d97706', '#0f766e', '#6d28d9', '#be185d'];

  const barsSvg = bars
    .map((b, i) => {
      const val = Math.max(0, Number(b.value) || 0);
      const bh = (val / niceMax) * plotH;
      const bx = plotX + i * slotW + (slotW - barW) / 2;
      const by = plotY + plotH - bh;
      return `
        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${colors[i % colors.length]}"/>
        <text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 6).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#1e2230">${val}</text>
        <text x="${(bx + barW / 2).toFixed(1)}" y="${plotY + plotH + 18}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#1e2230">${escXml(String(b.label).slice(0, 12))}</text>
      `;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
  <rect x="14" y="10" width="${W - 28}" height="${H - 20}" rx="12" fill="#faf7f0" stroke="#dfd8ca" stroke-width="1.5"/>
  <text x="${W / 2}" y="34" text-anchor="middle" font-family="Arial, sans-serif" font-size="13.5" font-weight="bold" fill="#1e2230">${escXml(spec.title || 'Diagram Batang')}</text>
  ${grid}
  <line x1="${plotX}" y1="${plotY}" x2="${plotX}" y2="${plotY + plotH}" stroke="#1e2230" stroke-width="2"/>
  <line x1="${plotX}" y1="${plotY + plotH}" x2="${plotX + plotW}" y2="${plotY + plotH}" stroke="#1e2230" stroke-width="2"/>
  ${barsSvg}
  ${spec.chartYLabel ? `<text x="24" y="${plotY + plotH / 2}" text-anchor="middle" transform="rotate(-90 24 ${plotY + plotH / 2})" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#5c554b">${escXml(spec.chartYLabel)}</text>` : ''}
</svg>`;
}

function renderGeometrySvg(spec: IllustrationSpec): string {
  const W = 560;
  const H = 320;
  const shape = spec.shape || 'rectangle';
  const dims = Array.isArray(spec.dimensions) ? spec.dimensions : [];
  const findDim = (pos: string, fallbackIdx: number) =>
    dims.find((d) => d.position === pos)?.text || dims[fallbackIdx]?.text || '';

  let body = '';
  if (shape === 'square') {
    body = `<rect x="205" y="78" width="150" height="150" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <text x="280" y="252" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('bottom', 0))}</text>
            <text x="372" y="156" text-anchor="start" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('right', 1))}</text>`;
  } else if (shape === 'right_triangle') {
    body = `<polygon points="180,228 380,228 180,82" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <polyline points="180,210 198,210 198,228" fill="none" stroke="#385747" stroke-width="2"/>
            <text x="280" y="252" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('bottom', 0))}</text>
            <text x="166" y="160" text-anchor="end" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('left', 1))}</text>
            <text x="296" y="142" text-anchor="start" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#e8634a">${escXml(findDim('top', 2))}</text>`;
  } else if (shape === 'triangle') {
    body = `<polygon points="150,228 410,228 290,80" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <line x1="290" y1="80" x2="290" y2="228" stroke="#e8634a" stroke-width="2" stroke-dasharray="5 4"/>
            <polyline points="290,214 304,214 304,228" fill="none" stroke="#e8634a" stroke-width="1.6"/>
            <text x="280" y="252" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('bottom', 0))}</text>
            <text x="300" y="168" text-anchor="start" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#e8634a">${escXml(findDim('height', 1))}</text>`;
  } else if (shape === 'trapezoid') {
    body = `<polygon points="200,88 360,88 420,228 140,228" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <line x1="200" y1="88" x2="200" y2="228" stroke="#e8634a" stroke-width="2" stroke-dasharray="5 4"/>
            <text x="280" y="76" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('top', 0))}</text>
            <text x="280" y="252" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('bottom', 1))}</text>
            <text x="210" y="165" text-anchor="start" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#e8634a">${escXml(findDim('height', 2))}</text>`;
  } else if (shape === 'parallelogram') {
    body = `<polygon points="195,90 415,90 365,228 145,228" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <line x1="195" y1="90" x2="195" y2="228" stroke="#e8634a" stroke-width="2" stroke-dasharray="5 4"/>
            <text x="255" y="252" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('bottom', 0))}</text>
            <text x="204" y="165" text-anchor="start" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#e8634a">${escXml(findDim('height', 1))}</text>`;
  } else if (shape === 'circle') {
    body = `<circle cx="280" cy="158" r="82" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <circle cx="280" cy="158" r="4" fill="#1e2230"/>
            <line x1="280" y1="158" x2="362" y2="158" stroke="#e8634a" stroke-width="2.4"/>
            <text x="321" y="148" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#e8634a">${escXml(findDim('radius', 0))}</text>`;
  } else {
    body = `<rect x="145" y="88" width="270" height="140" fill="#e8f3ec" stroke="#1e2230" stroke-width="2.6"/>
            <text x="280" y="252" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('bottom', 0))}</text>
            <text x="430" y="162" text-anchor="start" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#1e2230">${escXml(findDim('right', 1))}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
  <rect x="14" y="10" width="${W - 28}" height="${H - 20}" rx="12" fill="#faf7f0" stroke="#dfd8ca" stroke-width="1.5"/>
  <text x="${W / 2}" y="38" text-anchor="middle" font-family="Arial, sans-serif" font-size="13.5" font-weight="bold" fill="#1e2230">${escXml(spec.title || 'Bangun Datar')}</text>
  ${body}
</svg>`;
}

function renderCircuitSvg(spec: IllustrationSpec): string {
  const W = 560;
  const H = 320;
  const isParallel = spec.circuitType === 'parallel';
  const closed = spec.switchClosed !== false;
  const bulbs = Math.max(2, Math.min(3, Math.round(spec.bulbCount || 2)));

  const drawBulb = (bx: number, by: number, label: string, lit: boolean) => `
    <g>
      ${lit ? `<circle cx="${bx}" cy="${by}" r="22" fill="#fde68a" opacity="0.65"/>` : ''}
      <circle cx="${bx}" cy="${by}" r="14" fill="${lit ? '#fef08a' : '#f1f5f9'}" stroke="#1e2230" stroke-width="2.2"/>
      <line x1="${bx - 7}" y1="${by - 7}" x2="${bx + 7}" y2="${by + 7}" stroke="#1e2230" stroke-width="1.8"/>
      <line x1="${bx + 7}" y1="${by - 7}" x2="${bx - 7}" y2="${by + 7}" stroke="#1e2230" stroke-width="1.8"/>
      <text x="${bx}" y="${by + 28}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#1e2230">${label}</text>
    </g>
  `;

  let circuitBody = '';
  if (isParallel) {
    circuitBody = `
      <rect x="115" y="76" width="330" height="168" fill="none" stroke="#1e2230" stroke-width="3"/>
      <line x1="185" y1="154" x2="445" y2="154" stroke="#1e2230" stroke-width="3"/>
      ${drawBulb(315, 76, 'L1', closed)}
      ${drawBulb(315, 154, 'L2', closed)}
      ${bulbs >= 3 ? `<line x1="185" y1="202" x2="445" y2="202" stroke="#1e2230" stroke-width="3"/>${drawBulb(315, 202, 'L3', closed)}` : ''}
    `;
  } else {
    circuitBody = `
      <rect x="115" y="86" width="330" height="150" fill="none" stroke="#1e2230" stroke-width="3"/>
      ${drawBulb(235, 86, 'L1', closed)}
      ${drawBulb(355, 86, 'L2', closed)}
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
  <rect x="14" y="10" width="${W - 28}" height="${H - 20}" rx="12" fill="#faf7f0" stroke="#dfd8ca" stroke-width="1.5"/>
  <text x="${W / 2}" y="36" text-anchor="middle" font-family="Arial, sans-serif" font-size="13.5" font-weight="bold" fill="#1e2230">${escXml(spec.title || (isParallel ? 'Rangkaian Listrik Paralel' : 'Rangkaian Listrik Seri'))}</text>
  ${circuitBody}
  <!-- Battery on left wire -->
  <rect x="103" y="138" width="24" height="44" fill="#faf7f0"/>
  <line x1="97" y1="150" x2="133" y2="150" stroke="#1e2230" stroke-width="3.5"/>
  <line x1="106" y1="168" x2="124" y2="168" stroke="#e8634a" stroke-width="5"/>
  <text x="90" y="152" text-anchor="end" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#1e2230">+</text>
  <text x="90" y="172" text-anchor="end" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#e8634a">-</text>
  <!-- Switch on bottom wire -->
  <rect x="240" y="226" width="54" height="24" fill="#faf7f0"/>
  <circle cx="244" cy="${isParallel ? 244 : 236}" r="4" fill="#1e2230"/>
  <circle cx="290" cy="${isParallel ? 244 : 236}" r="4" fill="#1e2230"/>
  <line x1="244" y1="${isParallel ? 244 : 236}" x2="${closed ? 290 : 282}" y2="${closed ? (isParallel ? 244 : 236) : (isParallel ? 224 : 216)}" stroke="#e8634a" stroke-width="3" stroke-linecap="round"/>
  <text x="267" y="272" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#385747">${escXml(spec.circuitNote || (closed ? 'Saklar Tertutup (ON)' : 'Saklar Terbuka (OFF)'))}</text>
</svg>`;
}

export function renderIllustrationFromSpec(spec?: IllustrationSpec): string | undefined {
  if (!spec || spec.kind === 'none' || spec.kind === 'custom_svg') return undefined;
  switch (spec.kind) {
    case 'human_sequence':
      return renderHumanSequenceSvg(spec);
    case 'fraction':
      return renderFractionSvg(spec);
    case 'clock':
      return renderClockSvg(spec);
    case 'bar_chart':
      return renderBarChartSvg(spec);
    case 'geometry':
      return renderGeometrySvg(spec);
    case 'circuit':
      return renderCircuitSvg(spec);
    default:
      return undefined;
  }
}

export function isCrudeStickFigureSvg(rawSvg?: string): boolean {
  if (!rawSvg) return false;
  const lineCount = (rawSvg.match(/<line\b/gi) || []).length;
  const pathRectCount = (rawSvg.match(/<(path|rect|polygon)\b/gi) || []).length;
  // Detect classic crude stick figures: many <line> strokes, minimal filled clothing/anatomy shapes
  if (lineCount >= 6 && pathRectCount <= 2) return true;
  if (rawSvg.length < 750 && lineCount >= 4 && pathRectCount <= 1) return true;
  return false;
}

export function buildContextualHumanFallbackSpec(
  topic: string,
  questionText: string,
  caption?: string,
): IllustrationSpec {
  const combined = `${topic} ${questionText} ${caption || ''}`.toLowerCase();
  const isRhythmic = /senam|irama|ritmik|ayun|langkah/.test(combined);
  if (isRhythmic) {
    return {
      kind: 'human_sequence',
      title: 'Gerak Dasar Senam Irama',
      rhythmNotes: true,
      steps: [
        {
          label: '1. Sikap Awal',
          caption: 'Berdiri tegak pandangan ke depan',
          pose: 'standing',
          view: 'front',
          arrow: 'none',
        },
        {
          label: '2. Langkah Kaki',
          caption: 'Melangkah berirama (langkah biasa)',
          pose: 'step_forward',
          view: 'side',
          arrow: 'step_forward',
        },
        {
          label: '3. Ayunan Lengan',
          caption: 'Ayunkan lengan selaras irama',
          pose: 'arm_swing_both',
          view: 'side',
          arrow: 'arm_swing',
        },
      ],
    };
  }
  if (/lokomotor|lari|lompat|jalan/.test(combined)) {
    return {
      kind: 'human_sequence',
      title: 'Gerak Dasar Lokomotor',
      rhythmNotes: false,
      steps: [
        {
          label: '1. Berjalan',
          caption: 'Melangkah dengan ayunan lengan',
          pose: 'march',
          view: 'side',
          arrow: 'step_forward',
        },
        {
          label: '2. Berlari',
          caption: 'Badan condong ke depan & lutut menekuk',
          pose: 'run',
          view: 'side',
          arrow: 'step_forward',
        },
        {
          label: '3. Melompat',
          caption: 'Tolakan kaki ke atas & mendarat lentur',
          pose: 'jump',
          view: 'side',
          arrow: 'jump_arc',
        },
      ],
    };
  }
  return {
    kind: 'human_sequence',
    title: topic.slice(0, 48) || 'Ilustrasi Gerak Dasar PJOK',
    rhythmNotes: false,
    steps: [
      { label: '1. Sikap Awal', caption: 'Posisi siap & seimbang', pose: 'standing', view: 'front', arrow: 'none' },
      { label: '2. Gerakan Inti', caption: 'Pelaksanaan gerakan teratur', pose: 'arm_side', view: 'front', arrow: 'arm_up' },
      { label: '3. Gerak Lanjutan', caption: 'Melangkah & menjaga keseimbangan', pose: 'step_forward', view: 'side', arrow: 'step_forward' },
    ],
  };
}
