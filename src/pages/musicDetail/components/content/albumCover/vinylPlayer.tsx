import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, LayoutChangeEvent, StyleSheet, View } from "react-native";
import Svg, {
    Circle,
    ClipPath,
    Defs,
    G,
    LinearGradient,
    Path,
    RadialGradient,
    Rect,
    Stop,
    Text as SvgText,
    TextPath,
} from "react-native-svg";
import FastImage from "@/components/base/fastImage";
import { ImgAsset } from "@/constants/assetsConst";
import { MusicState, useCurrentMusic, useMusicState } from "@/core/trackPlayer";

/**
 * 黑胶播放器：纸套 + 转动的唱片 + 拾音臂 + 模拟音谱。
 * 版面按 390 宽的设计稿绘制（尺寸参照设计稿 HTML 的比例），再整体缩放到可用空间。
 */
const W = 390;
const STAGE_H = W * 0.95;
const SPECTRUM_GAP = 8;
const SPECTRUM_H = 62;
const TOTAL_H = STAGE_H + SPECTRUM_GAP + SPECTRUM_H;

// 纸套
const SLEEVE_SIZE = W * 0.82;
const SLEEVE_Y = W * 0.045;
const SLEEVE_R = W * 0.012;
// 唱片
const R = W * 0.4;
const CX = W * 0.6;
const CY = W * 0.47;
const DISC_D = R * 2;
// 拾音臂
const PX = W * 0.885;
const PY = W * 0.11;
const TIP_ANGLE = (32 * Math.PI) / 180;
const TX = CX + Math.cos(TIP_ANGLE) * R * 0.68;
const TY = CY + Math.sin(TIP_ANGLE) * R * 0.68;
const U = W / 520;

const SPIN_TURNS_PER_SEC = 0.1; // 10 秒一圈
const RAMP_MS = 1200; // 起转/停转的惯性时间

// 确定性伪随机，保证纹路每次一致
function seeded(seed: number) {
    let s = seed;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}
const rnd = seeded(20261213);
const grooveAlpha = Array.from({ length: 130 }, () => 0.02 + rnd() * 0.09);
const sparkles = Array.from({ length: 90 }, () => ({
    r: 0.42 + rnd() * 0.55,
    a: rnd() * Math.PI * 2,
    len: 0.05 + rnd() * 0.35,
    alpha: 0.03 + rnd() * 0.1,
}));
const separators = [0.93, 0.82, 0.7, 0.58, 0.47];

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// ---------- 纸套（盖在封面图上的光影和字） ----------
const SleeveOverlay = React.memo(function SleeveOverlay() {
    const s = SLEEVE_SIZE;
    return (
        <Svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <LinearGradient id="sv-top" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#1c0710" stopOpacity={0.78} />
                    <Stop offset="1" stopColor="#1c0710" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-bottom" x1="0" y1="1" x2="0" y2="0">
                    <Stop offset="0" stopColor="#1c0710" stopOpacity={0.85} />
                    <Stop offset="1" stopColor="#1c0710" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-sheen" x1="0" y1="0" x2="0.9" y2="1">
                    <Stop offset="0" stopColor="#ffdce4" stopOpacity={0.14} />
                    <Stop offset="0.35" stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset="1" stopColor="#000000" stopOpacity={0.28} />
                </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={s} height={s * 0.3} fill="url(#sv-top)" />
            <Rect x={0} y={s * 0.62} width={s} height={s * 0.38} fill="url(#sv-bottom)" />
            <Rect x={0} y={0} width={s} height={s} fill="url(#sv-sheen)" />
            <SvgText x={s * 0.08} y={s * 0.115} fill="#f4dfe4" fillOpacity={0.9} fontSize={s * 0.058} letterSpacing={s * 0.02}>
                HANSØ
            </SvgText>
            <SvgText x={s * 0.08} y={s * 0.82} fill="#f4dfe4" fillOpacity={0.85} fontSize={s * 0.04} letterSpacing={s * 0.012}>
                MUSIC
            </SvgText>
            <SvgText x={s * 0.08} y={s * 0.875} fill="#f4dfe4" fillOpacity={0.7} fontSize={s * 0.036} letterSpacing={s * 0.01}>
                MUSIC COLLECTION
            </SvgText>
            <SvgText x={s * 0.08} y={s * 0.925} fill="#f4dfe4" fillOpacity={0.55} fontSize={s * 0.032} letterSpacing={s * 0.01}>
                CATALOG 001
            </SvgText>
            {/* 封套底部折边线 */}
            <Path
                d={`M${s * 0.04} ${s * 0.965} L${s * 0.3} ${s * 0.9} L${s * 0.62} ${s * 0.9}`}
                stroke="#000000"
                strokeOpacity={0.35}
                strokeWidth={1.4}
                fill="none"
            />
            <Rect
                x={0.6}
                y={0.6}
                width={s - 1.2}
                height={s - 1.2}
                rx={SLEEVE_R}
                fill="none"
                stroke="#ffc8d2"
                strokeOpacity={0.35}
                strokeWidth={1.2}
            />
        </Svg>
    );
});

// ---------- 唱片本体（随盘转动的部分） ----------
const Disc = React.memo(function Disc() {
    const c = R;
    const labelR = R * 0.37;
    const textR = labelR * 0.79;
    const hubS = R * 0.145;
    return (
        <Svg width={DISC_D} height={DISC_D} viewBox={`0 0 ${DISC_D} ${DISC_D}`}>
            <Defs>
                <RadialGradient id="dc-face" cx={c - R * 0.25} cy={c - R * 0.3} r={R * 1.1} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#26262b" />
                    <Stop offset="0.5" stopColor="#131316" />
                    <Stop offset="0.9" stopColor="#0a0a0c" />
                    <Stop offset="1" stopColor="#060607" />
                </RadialGradient>
                <RadialGradient id="dc-label" cx={c - labelR * 0.35} cy={c - labelR * 0.4} r={labelR * 1.2} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#f0284c" />
                    <Stop offset="0.6" stopColor="#c81438" />
                    <Stop offset="1" stopColor="#8f0f28" />
                </RadialGradient>
                <LinearGradient id="dc-hub" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#3c3c42" />
                    <Stop offset="0.5" stopColor="#17171a" />
                    <Stop offset="1" stopColor="#050506" />
                </LinearGradient>
                <LinearGradient id="dc-ring" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#f4f6f8" />
                    <Stop offset="0.5" stopColor="#7d828a" />
                    <Stop offset="1" stopColor="#e2e5ea" />
                </LinearGradient>
                <Path
                    id="dc-text"
                    d={`M${c} ${c - textR} A${textR} ${textR} 0 1 1 ${c} ${c + textR} A${textR} ${textR} 0 1 1 ${c} ${c - textR}`}
                />
            </Defs>
            <Circle cx={c} cy={c} r={R} fill="url(#dc-face)" />
            {/* 沟槽 */}
            {grooveAlpha.map((a, i) => {
                const rr = R * (0.395 + ((0.985 - 0.395) * i) / 129);
                const near = separators.some(sp => Math.abs(rr / R - sp) < 0.012);
                return (
                    <Circle
                        key={`g${i}`}
                        cx={c}
                        cy={c}
                        r={rr}
                        fill="none"
                        stroke={near ? "#d2d7e1" : "#c8cdda"}
                        strokeOpacity={near ? 0.16 : a}
                        strokeWidth={near ? R * 0.012 : 1}
                    />
                );
            })}
            {/* 沟槽里的微光碎弧 */}
            {sparkles.map((s, i) => (
                <Path
                    key={`s${i}`}
                    d={arcPath(c, c, R * s.r, s.a, s.a + s.len)}
                    fill="none"
                    stroke="#dce4f0"
                    strokeOpacity={s.alpha}
                    strokeWidth={1.1}
                    strokeLinecap="round"
                />
            ))}
            {/* 红色标贴 */}
            <Circle cx={c} cy={c} r={labelR} fill="url(#dc-label)" />
            <Circle cx={c} cy={c} r={labelR - 1} fill="none" stroke="#000000" strokeOpacity={0.35} strokeWidth={1.6} />
            <Circle cx={c} cy={c} r={labelR * 0.94} fill="none" stroke="#ffffff" strokeOpacity={0.2} strokeWidth={1} />
            <Circle cx={c} cy={c} r={labelR * 0.62} fill="none" stroke="#ffffff" strokeOpacity={0.2} strokeWidth={1} />
            <SvgText fill="#ffeef0" fillOpacity={0.95} fontSize={R * 0.072} fontWeight="bold" letterSpacing={0.7}>
                <TextPath href="#dc-text">HANSONG MUSIC · 寒松音乐 · CATALOG 001 · </TextPath>
            </SvgText>
            <Circle cx={c + labelR * 0.5} cy={c + labelR * 0.34} r={R * 0.014} fill="#ffd23c" fillOpacity={0.95} />
            {/* 中心：倒角黑方块 + 金属环 + 主轴孔 */}
            <Rect
                x={c - hubS}
                y={c - hubS}
                width={hubS * 2}
                height={hubS * 2}
                rx={hubS * 0.38}
                fill="url(#dc-hub)"
                stroke="#ffffff"
                strokeOpacity={0.28}
                strokeWidth={1.2}
            />
            <Circle cx={c} cy={c} r={R * 0.058} fill="none" stroke="url(#dc-ring)" strokeWidth={R * 0.02} />
            <Circle cx={c} cy={c} r={R * 0.03} fill="#0a0a0c" />
            <Circle cx={c - R * 0.012} cy={c - R * 0.014} r={R * 0.008} fill="#ffffff" fillOpacity={0.75} />
        </Svg>
    );
});

// ---------- 唱片下方：投影和盘边厚度（不转） ----------
const DiscShadow = React.memo(function DiscShadow() {
    const pad = R * 0.2;
    const size = DISC_D + pad * 2;
    const c = size / 2;
    return (
        <Svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            style={{ position: "absolute", left: -pad, top: -pad }}
            pointerEvents="none">
            <Defs>
                <RadialGradient id="ds-shadow" cx={c} cy={c} r={R * 1.04} gradientUnits="userSpaceOnUse">
                    <Stop offset="0.53" stopColor="#000000" stopOpacity={0.55} />
                    <Stop offset="0.85" stopColor="#000000" stopOpacity={0.38} />
                    <Stop offset="1" stopColor="#000000" stopOpacity={0} />
                </RadialGradient>
                <LinearGradient id="ds-edge" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#3a3a40" />
                    <Stop offset="0.5" stopColor="#17171a" />
                    <Stop offset="1" stopColor="#050506" />
                </LinearGradient>
            </Defs>
            <Circle cx={c + W * 0.018} cy={c + W * 0.035} r={R * 1.04} fill="url(#ds-shadow)" />
            <Circle cx={c} cy={c + W * 0.0075} r={R} fill="url(#ds-edge)" />
        </Svg>
    );
});

// ---------- 不转的镜面高光和盘缘轮廓光 ----------
const DiscHighlight = React.memo(function DiscHighlight() {
    const c = R;
    return (
        <Svg width={DISC_D} height={DISC_D} viewBox={`0 0 ${DISC_D} ${DISC_D}`} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <ClipPath id="dh-clip">
                    <Circle cx={c} cy={c} r={R} />
                </ClipPath>
                <LinearGradient id="dh-band" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#becdeb" stopOpacity={0} />
                    <Stop offset="0.5" stopColor="#c8d7f5" stopOpacity={1} />
                    <Stop offset="1" stopColor="#becdeb" stopOpacity={0} />
                </LinearGradient>
                <RadialGradient id="dh-glow" cx={c - R * 0.55} cy={c - R * 0.6} r={R * 1.15} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#fff0eb" stopOpacity={0.2} />
                    <Stop offset="0.5" stopColor="#fff0eb" stopOpacity={0.05} />
                    <Stop offset="1" stopColor="#fff0eb" stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <G clipPath="url(#dh-clip)">
                {[
                    [-0.65, 0.2],
                    [2.45, 0.13],
                ].map(([rot, alpha], i) => (
                    <G key={i} transform={`rotate(${(rot * 180) / Math.PI} ${c} ${c})`}>
                        <Rect x={0} y={c - R * 0.42} width={DISC_D} height={R * 0.84} fill="url(#dh-band)" opacity={alpha} />
                    </G>
                ))}
                <Rect x={0} y={0} width={DISC_D} height={DISC_D} fill="url(#dh-glow)" />
            </G>
            <Path
                d={arcPath(c, c, R - 1, Math.PI * 0.95, Math.PI * 1.65)}
                stroke="#e6ebf5"
                strokeOpacity={0.55}
                strokeWidth={1.8}
                fill="none"
                strokeLinecap="round"
            />
            <Path
                d={arcPath(c, c, R - 1, Math.PI * 0.05, Math.PI * 0.55)}
                stroke="#ffffff"
                strokeOpacity={0.14}
                strokeWidth={1.4}
                fill="none"
                strokeLinecap="round"
            />
        </Svg>
    );
});

// ---------- 拾音臂（绕轴承支点转动的部分） ----------
function armPathD(dx: number, dy: number) {
    return (
        `M${PX + dx} ${PY + dy} ` +
        `C${PX + W * 0.035 + dx} ${PY + (TY - PY) * 0.38 + dy} ` +
        `${TX + W * 0.045 + dx} ${TY - (TY - PY) * 0.3 + dy} ` +
        `${TX + dx} ${TY + dy}`
    );
}

const Tonearm = React.memo(function Tonearm() {
    const cwAngle = Math.atan2(PY - TY, PX - TX);
    const cwX = PX + Math.cos(cwAngle) * W * 0.062;
    const cwY = PY + Math.sin(cwAngle) * W * 0.062;
    const hw = W * 0.034;
    const hh = W * 0.066;
    return (
        <Svg width={W} height={STAGE_H} viewBox={`0 0 ${W} ${STAGE_H}`} pointerEvents="none">
            <Defs>
                <LinearGradient id="ta-tube" x1={PX - W * 0.045} y1="0" x2={PX + W * 0.015} y2="0" gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#5d6167" />
                    <Stop offset="0.28" stopColor="#eef1f4" />
                    <Stop offset="0.5" stopColor="#9aa0a8" />
                    <Stop offset="0.75" stopColor="#e2e6eb" />
                    <Stop offset="1" stopColor="#4a4e54" />
                </LinearGradient>
                <RadialGradient id="ta-cw" cx="35%" cy="30%" r="75%">
                    <Stop offset="0" stopColor="#c9ced6" />
                    <Stop offset="0.55" stopColor="#6a6f76" />
                    <Stop offset="1" stopColor="#26262b" />
                </RadialGradient>
                <LinearGradient id="ta-shell" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#4a4d53" />
                    <Stop offset="0.45" stopColor="#1b1b1f" />
                    <Stop offset="1" stopColor="#060607" />
                </LinearGradient>
                <LinearGradient id="ta-top" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset="0.35" stopColor="#ffffff" stopOpacity={0.35} />
                    <Stop offset="0.6" stopColor="#ffffff" stopOpacity={0} />
                </LinearGradient>
                <RadialGradient id="ta-screw" cx="35%" cy="30%" r="75%">
                    <Stop offset="0" stopColor="#f2f4f7" />
                    <Stop offset="1" stopColor="#6a6f76" />
                </RadialGradient>
            </Defs>
            {/* 整臂投影，落在唱片上 */}
            <Path d={armPathD(13 * U, 18 * U)} stroke="#000000" strokeOpacity={0.22} strokeWidth={13 * U} strokeLinecap="round" fill="none" />
            <Path d={armPathD(11 * U, 15 * U)} stroke="#000000" strokeOpacity={0.28} strokeWidth={10 * U} strokeLinecap="round" fill="none" />
            {/* 配重锤 */}
            <Path d={`M${PX} ${PY} L${cwX} ${cwY}`} stroke="#565b61" strokeWidth={7 * U} strokeLinecap="round" />
            <Circle cx={cwX} cy={cwY} r={W * 0.037} fill="url(#ta-cw)" stroke="#000000" strokeOpacity={0.5} strokeWidth={1.4} />
            <Circle cx={cwX} cy={cwY} r={W * 0.026} fill="none" stroke="#000000" strokeOpacity={0.5} strokeWidth={1.4} />
            {/* 臂杆：多层描边模拟金属圆管 */}
            <Path d={armPathD(0, 1.5 * U)} stroke="#2c2e33" strokeWidth={12.5 * U} strokeLinecap="round" fill="none" />
            <Path d={armPathD(0, 0)} stroke="url(#ta-tube)" strokeWidth={10.5 * U} strokeLinecap="round" fill="none" />
            <Path d={armPathD(-2.6 * U, -1 * U)} stroke="#ffffff" strokeOpacity={0.9} strokeWidth={2.4 * U} strokeLinecap="round" fill="none" />
            <Path d={armPathD(3.2 * U, 1 * U)} stroke="#1e2024" strokeOpacity={0.55} strokeWidth={2 * U} strokeLinecap="round" fill="none" />
            {/* 唱头组 */}
            <G transform={`translate(${TX} ${TY}) rotate(32)`}>
                <Rect x={-hw + 6 * U} y={-hh + 9 * U} width={hw * 2} height={hh * 2} rx={W * 0.01} fill="#000000" opacity={0.3} />
                <Rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} rx={W * 0.01} fill="url(#ta-shell)" />
                <Rect x={-hw + 1} y={-hh + 1} width={hw * 2 - 2} height={hh * 2 - 2} rx={W * 0.009} fill="none" stroke="#ffffff" strokeOpacity={0.3} strokeWidth={1.2} />
                <Rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} rx={W * 0.01} fill="url(#ta-top)" />
                {[-hh * 0.55, hh * 0.1].map(sy => (
                    <G key={sy}>
                        <Circle cx={0} cy={sy} r={5.5 * U} fill="url(#ta-screw)" />
                        <Path d={`M${-4 * U} ${sy} L${4 * U} ${sy}`} stroke="#000000" strokeOpacity={0.6} strokeWidth={1.4 * U} />
                    </G>
                ))}
                <Rect x={-hw * 0.62} y={hh * 0.55} width={hw * 1.24} height={hh * 0.62} rx={3 * U} fill="#101013" />
                <Rect x={-hw * 0.62} y={hh * 1.02} width={hw * 1.24} height={hh * 0.16} fill="#e61e3c" />
                <Path d={`M0 ${hh * 1.16} L${-hw * 0.28} ${hh * 1.52}`} stroke="#d8dce2" strokeWidth={1.8 * U} strokeLinecap="round" />
                <Circle cx={-hw * 0.28} cy={hh * 1.52} r={1.8 * U} fill="#ffffff" fillOpacity={0.9} />
                <Path
                    d={`M${hw} ${-hh * 0.2} Q${hw * 2.1} ${-hh * 0.1} ${hw * 2.0} ${hh * 0.55}`}
                    stroke="#c9ced6"
                    strokeWidth={2.6 * U}
                    fill="none"
                />
            </G>
        </Svg>
    );
});

// 轴承座（不随臂转）
const Bearing = React.memo(function Bearing() {
    return (
        <Svg width={W} height={STAGE_H} viewBox={`0 0 ${W} ${STAGE_H}`} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <RadialGradient id="br-base" cx={PX - W * 0.02} cy={PY - W * 0.02} r={W * 0.066} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#55585f" />
                    <Stop offset="0.7" stopColor="#1d1d21" />
                    <Stop offset="1" stopColor="#0a0a0c" />
                </RadialGradient>
                <RadialGradient id="br-dome" cx={PX - W * 0.016} cy={PY - W * 0.018} r={W * 0.046} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#ffffff" />
                    <Stop offset="0.35" stopColor="#c9ced6" />
                    <Stop offset="0.75" stopColor="#787d85" />
                    <Stop offset="1" stopColor="#3c3f45" />
                </RadialGradient>
            </Defs>
            <Circle cx={PX + 8 * U} cy={PY + 12 * U} r={W * 0.064} fill="#000000" opacity={0.3} />
            <Circle cx={PX} cy={PY} r={W * 0.064} fill="url(#br-base)" stroke="#dce1eb" strokeOpacity={0.45} strokeWidth={1.6} />
            <Circle cx={PX} cy={PY} r={W * 0.052} fill="none" stroke="#ffffff" strokeOpacity={0.14} strokeWidth={1.2} />
            <Circle cx={PX} cy={PY} r={W * 0.044} fill="url(#br-dome)" />
            <Circle cx={PX - W * 0.017} cy={PY - W * 0.019} r={W * 0.009} fill="#ffffff" fillOpacity={0.95} />
            <Circle cx={PX} cy={PY} r={W * 0.011} fill="#2c2e33" />
            <Path
                d={`M${PX - W * 0.007} ${PY} L${PX + W * 0.007} ${PY} M${PX} ${PY - W * 0.007} L${PX} ${PY + W * 0.007}`}
                stroke="#ffffff"
                strokeOpacity={0.5}
                strokeWidth={1.2}
            />
        </Svg>
    );
});

// ---------- 音谱：48 根细柱，蓝紫渐变 + 发光 + 倒影（模拟跳动，不是真实频谱） ----------
const BAR_COUNT = 48;
const SPEC_W = W * 0.94;
const SPEC_MARGIN = SPEC_W * 0.01;
const SLOT = (SPEC_W - SPEC_MARGIN * 2) / BAR_COUNT;
const BAR_W = SLOT * 0.4;
const SPEC_BASE = 44;
const SPEC_MAX = 40;
const barHue = (i: number) => 205 + 75 * Math.sin((Math.PI * i) / (BAR_COUNT - 1));

function Spectrum(props: { playing: boolean }) {
    const { playing } = props;
    const bars = useRef(new Float32Array(BAR_COUNT)).current;
    const [, setVersion] = useState(0);
    const playingRef = useRef(playing);
    playingRef.current = playing;

    useEffect(() => {
        const start = Date.now();
        const timer = setInterval(() => {
            const t = (Date.now() - start) / 1000;
            const beat = Math.pow(Math.max(0, Math.sin(t * 6.4)), 4); // 节拍脉冲
            let changed = false;
            for (let i = 0; i < BAR_COUNT; i++) {
                let target = 0;
                if (playingRef.current) {
                    const x = i / (BAR_COUNT - 1);
                    const base = 0.55 + 0.45 * Math.sin(t * (2 + x * 5) + i * 1.3);
                    const flick = 0.6 + 0.4 * Math.abs(Math.sin(t * 1.7 + i * 0.5));
                    const bass = (1 - x) * beat * 0.5;
                    target = Math.min(1, (1 - 0.4 * x) * 0.78 * base * flick + bass);
                }
                // 上冲快、回落慢
                const next = bars[i] + (target - bars[i]) * (target > bars[i] ? 0.55 : 0.16);
                if (Math.abs(next - bars[i]) > 0.002) {
                    changed = true;
                }
                bars[i] = next;
            }
            if (changed) {
                setVersion(v => v + 1);
            }
        }, 45);
        return () => clearInterval(timer);
    }, [bars]);

    return (
        <Svg width={SPEC_W} height={SPECTRUM_H} viewBox={`0 0 ${SPEC_W} ${SPECTRUM_H}`}>
            <Defs>
                {Array.from({ length: BAR_COUNT }, (_, i) => (
                    <LinearGradient key={i} id={`sp${i}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={`hsl(${barHue(i)}, 100%, 70%)`} />
                        <Stop offset="1" stopColor="rgb(40, 90, 255)" stopOpacity={0.85} />
                    </LinearGradient>
                ))}
            </Defs>
            {Array.from({ length: BAR_COUNT }, (_, i) => {
                const h = Math.max(3, bars[i] * SPEC_MAX);
                const x = SPEC_MARGIN + i * SLOT + (SLOT - BAR_W) / 2;
                const hue = barHue(i);
                return (
                    <G key={i}>
                        {/* 发光 */}
                        <Rect
                            x={x - BAR_W * 0.7}
                            y={SPEC_BASE - h - 1}
                            width={BAR_W * 2.4}
                            height={h + 2}
                            rx={BAR_W * 1.2}
                            fill={`hsl(${hue}, 100%, 65%)`}
                            opacity={0.16}
                        />
                        <Rect x={x} y={SPEC_BASE - h} width={BAR_W} height={h} rx={BAR_W / 2} fill={`url(#sp${i})`} />
                        {/* 倒影 */}
                        <Rect
                            x={x}
                            y={SPEC_BASE + 4}
                            width={BAR_W}
                            height={h * 0.35}
                            rx={BAR_W / 2}
                            fill={`hsl(${hue}, 100%, 65%)`}
                            opacity={0.2}
                        />
                    </G>
                );
            })}
        </Svg>
    );
}

export default function VinylPlayer() {
    const musicItem = useCurrentMusic();
    const playing = useMusicState() === MusicState.Playing;

    const [box, setBox] = useState({ w: 0, h: 0 });
    const turns = useRef(new Animated.Value(0)).current;
    const armT = useRef(new Animated.Value(playing ? 1 : 0)).current;
    const turnsBase = useRef(0);

    // 唱片：起转有惯性，之后匀速；停转时再滑行一小段
    useEffect(() => {
        if (!playing) {
            return;
        }
        turns.stopAnimation(from => {
            turns.setValue(from);
            const ramp = (SPIN_TURNS_PER_SEC * RAMP_MS) / 2000;
            Animated.sequence([
                Animated.timing(turns, {
                    toValue: from + ramp,
                    duration: RAMP_MS,
                    easing: Easing.in(Easing.quad),
                    useNativeDriver: true,
                }),
                Animated.timing(turns, {
                    toValue: from + ramp + SPIN_TURNS_PER_SEC * 3600,
                    duration: 3600 * 1000,
                    easing: Easing.linear,
                    useNativeDriver: true,
                }),
            ]).start();
        });
        return () => {
            turns.stopAnimation(v => {
                turnsBase.current = v;
                const coast = (SPIN_TURNS_PER_SEC * RAMP_MS) / 2000;
                Animated.timing(turns, {
                    toValue: v + coast,
                    duration: RAMP_MS,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: true,
                }).start();
            });
        };
    }, [playing, turns]);

    // 唱臂：播放落下，暂停抬起外摆
    useEffect(() => {
        Animated.timing(armT, {
            toValue: playing ? 1 : 0,
            duration: 900,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [playing, armT]);

    const onLayout = (e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        setBox({ w: width, h: height });
    };

    const scale = box.w && box.h ? Math.min(box.w / W, box.h / TOTAL_H, 1.3) : 0;

    const armTransform = [
        { translateX: PX - W / 2 },
        { translateY: PY - STAGE_H / 2 },
        {
            rotate: armT.interpolate({
                inputRange: [0, 1],
                outputRange: ["-24deg", "0deg"],
            }),
        },
        { translateX: -(PX - W / 2) },
        { translateY: -(PY - STAGE_H / 2) },
    ];

    return (
        <View style={styles.container} onLayout={onLayout}>
            {scale > 0 ? (
                <View style={{ width: W * scale, height: TOTAL_H * scale }}>
                    <View style={[styles.design, { transform: [{ scale }] }]}>
                        {/* 纸套：封面图 + 光影 + 字 */}
                        <View style={styles.sleeve}>
                            <FastImage
                                style={StyleSheet.absoluteFill}
                                source={musicItem?.artwork}
                                placeholderSource={ImgAsset.logo}
                            />
                            <SleeveOverlay />
                        </View>
                        {/* 唱片 */}
                        <View style={styles.disc}>
                            <DiscShadow />
                            <Animated.View
                                style={[
                                    StyleSheet.absoluteFill,
                                    {
                                        transform: [
                                            {
                                                rotate: turns.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: ["0deg", "360deg"],
                                                }),
                                            },
                                        ],
                                    },
                                ]}>
                                <Disc />
                            </Animated.View>
                            <DiscHighlight />
                        </View>
                        {/* 拾音臂 */}
                        <Animated.View style={[styles.stageLayer, { transform: armTransform }]}>
                            <Tonearm />
                        </Animated.View>
                        <Bearing />
                        <View style={styles.spectrum}>
                            <Spectrum playing={playing} />
                        </View>
                    </View>
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        width: "100%",
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    design: {
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: TOTAL_H,
        transformOrigin: "top left",
    },
    stageLayer: {
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: STAGE_H,
    },
    sleeve: {
        position: "absolute",
        left: 0,
        top: SLEEVE_Y,
        width: SLEEVE_SIZE,
        height: SLEEVE_SIZE,
        borderRadius: SLEEVE_R,
        overflow: "hidden",
        backgroundColor: "#4a1626",
        elevation: 10,
    },
    disc: {
        position: "absolute",
        left: CX - R,
        top: CY - R,
        width: DISC_D,
        height: DISC_D,
    },
    spectrum: {
        position: "absolute",
        left: (W - SPEC_W) / 2,
        top: STAGE_H + SPECTRUM_GAP,
        width: SPEC_W,
        height: SPECTRUM_H,
    },
});
