import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, InteractionManager, LayoutChangeEvent, StyleSheet, View } from "react-native";
import Svg, {
    Circle,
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
const R = W * 0.37;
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

// 左右各留的边距（设计稿单位），避免纸套和拾音臂贴屏幕边
const PAD_X = 16;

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

// ---------- 纸套：旧纸封套（纸面、颗粒、磨损、折痕、压痕），中间的图渐变融进纸面 ----------
const paperRnd = seeded(77123);
const paperSpecks = Array.from({ length: 320 }, () => ({
    x: paperRnd(),
    y: paperRnd(),
    r: 0.25 + paperRnd() * 1.0,
    light: paperRnd() > 0.45,
    a: 0.03 + paperRnd() * 0.1,
}));
const paperScratches = Array.from({ length: 34 }, () => ({
    x: paperRnd(),
    y: paperRnd(),
    dx: (paperRnd() - 0.5) * 0.18,
    dy: (paperRnd() - 0.5) * 0.18,
    a: 0.04 + paperRnd() * 0.1,
}));

const stains = Array.from({ length: 9 }, () => ({
    x: paperRnd(),
    y: paperRnd(),
    r: 0.08 + paperRnd() * 0.16,
    dark: paperRnd() > 0.35,
}));
const fibers = Array.from({ length: 70 }, () => ({
    x: paperRnd(),
    y: paperRnd(),
    len: 0.02 + paperRnd() * 0.06,
    ang: paperRnd() * Math.PI,
    a: 0.04 + paperRnd() * 0.07,
}));
const edgeChips = Array.from({ length: 70 }, () => {
    const side = Math.floor(paperRnd() * 4);
    return { side, pos: paperRnd(), w: 0.004 + paperRnd() * 0.014, d: 0.002 + paperRnd() * 0.006, a: 0.12 + paperRnd() * 0.22 };
});
// 封套图区域：占中间一段，上下左右都渐变进纸面
const ART_TOP = SLEEVE_SIZE * 0.05;
const ART_H = SLEEVE_SIZE * 0.88;
const ART_LEFT = 0;
const ART_W = SLEEVE_SIZE;

const Sleeve = React.memo(function Sleeve(props: { layer: "base" | "top"; detail: boolean }) {
    const { layer, detail } = props;
    const s = SLEEVE_SIZE;
    const ringCx = CX;
    const ringCy = CY - SLEEVE_Y;
    const font = { fill: "#f4dfe4" } as const;
    return (
        <Svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <LinearGradient id="sv-paper" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#6a283c" />
                    <Stop offset="0.55" stopColor="#4a1626" />
                    <Stop offset="1" stopColor="#2e0e18" />
                </LinearGradient>
                <RadialGradient id="sv-glow" cx={s * 0.45} cy={s * 0.5} r={s * 0.42} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor="#a03cc8" stopOpacity={0.34} />
                    <Stop offset="0.6" stopColor="#7a2a9a" stopOpacity={0.12} />
                    <Stop offset="1" stopColor="#7a2a9a" stopOpacity={0} />
                </RadialGradient>
                {/* 图片四周融进纸面：用与纸面同色的渐变盖住图片边缘 */}
                <LinearGradient id="sv-fade-top" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#5c2134" stopOpacity={1} />
                    <Stop offset="0.3" stopColor="#5c2134" stopOpacity={0.88} />
                    <Stop offset="0.6" stopColor="#5c2134" stopOpacity={0.5} />
                    <Stop offset="0.85" stopColor="#5c2134" stopOpacity={0.16} />
                    <Stop offset="1" stopColor="#5c2134" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-fade-bottom" x1="0" y1="1" x2="0" y2="0">
                    <Stop offset="0" stopColor="#35101b" stopOpacity={1} />
                    <Stop offset="0.3" stopColor="#35101b" stopOpacity={0.88} />
                    <Stop offset="0.6" stopColor="#35101b" stopOpacity={0.5} />
                    <Stop offset="0.85" stopColor="#35101b" stopOpacity={0.16} />
                    <Stop offset="1" stopColor="#35101b" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-fade-left" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#4f1829" stopOpacity={1} />
                    <Stop offset="0.3" stopColor="#4f1829" stopOpacity={0.88} />
                    <Stop offset="0.6" stopColor="#4f1829" stopOpacity={0.5} />
                    <Stop offset="0.85" stopColor="#4f1829" stopOpacity={0.16} />
                    <Stop offset="1" stopColor="#4f1829" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-fade-right" x1="1" y1="0" x2="0" y2="0">
                    <Stop offset="0" stopColor="#4a1626" stopOpacity={1} />
                    <Stop offset="0.3" stopColor="#4a1626" stopOpacity={0.88} />
                    <Stop offset="0.6" stopColor="#4a1626" stopOpacity={0.5} />
                    <Stop offset="0.85" stopColor="#4a1626" stopOpacity={0.16} />
                    <Stop offset="1" stopColor="#4a1626" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-sheen" x1="0" y1="0" x2="0.9" y2="1">
                    <Stop offset="0" stopColor="#ffdce4" stopOpacity={0.14} />
                    <Stop offset="0.35" stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset="1" stopColor="#000000" stopOpacity={0.3} />
                </LinearGradient>
                <LinearGradient id="sv-edge-l" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#ffc8d2" stopOpacity={0.24} />
                    <Stop offset="1" stopColor="#ffc8d2" stopOpacity={0} />
                </LinearGradient>
                {/* 四周的暗角，压出纸张厚度 */}
                <LinearGradient id="sv-in-t" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#12040a" stopOpacity={0.4} />
                    <Stop offset="1" stopColor="#12040a" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-in-b" x1="0" y1="1" x2="0" y2="0">
                    <Stop offset="0" stopColor="#12040a" stopOpacity={0.5} />
                    <Stop offset="1" stopColor="#12040a" stopOpacity={0} />
                </LinearGradient>
                <LinearGradient id="sv-in-r" x1="1" y1="0" x2="0" y2="0">
                    <Stop offset="0" stopColor="#12040a" stopOpacity={0.35} />
                    <Stop offset="1" stopColor="#12040a" stopOpacity={0} />
                </LinearGradient>
                {/* 唱片在套里压出的圆形压痕 */}
                <RadialGradient id="sv-ring" cx={ringCx} cy={ringCy} r={R * 1.02} gradientUnits="userSpaceOnUse">
                    <Stop offset="0.93" stopColor="#ffd7df" stopOpacity={0} />
                    <Stop offset="0.975" stopColor="#ffd7df" stopOpacity={0.16} />
                    <Stop offset="1" stopColor="#ffd7df" stopOpacity={0} />
                </RadialGradient>
            </Defs>
            {layer === "base" ? (
                <>
                    <Rect x={0} y={0} width={s} height={s} fill="url(#sv-paper)" />
                    <Rect x={0} y={0} width={s} height={s} fill="url(#sv-glow)" />
                </>
            ) : (
                <>
                    {/* 图片四边虚化：渐变进纸面 */}
                    <Rect x={ART_LEFT - 1} y={ART_TOP - 1} width={ART_W + 2} height={ART_H * 0.26} fill="url(#sv-fade-top)" />
                    <Rect x={ART_LEFT - 1} y={ART_TOP + ART_H * 0.7} width={ART_W + 2} height={ART_H * 0.3 + 1} fill="url(#sv-fade-bottom)" />
                    <Rect x={ART_LEFT - 1} y={ART_TOP - 1} width={ART_W * 0.1} height={ART_H + 2} fill="url(#sv-fade-left)" />
                    <Rect x={ART_LEFT + ART_W * 0.9} y={ART_TOP - 1} width={ART_W * 0.1 + 1} height={ART_H + 2} fill="url(#sv-fade-right)" />
                    {/* 图片染上纸面的酒红和紫色 */}
                    <Rect x={0} y={0} width={s} height={s} fill="#4a1626" fillOpacity={0.08} />
                    {/* 纸的颗粒、划痕 */}
                    {(detail ? paperSpecks : []).map((d, i) => (
                        <Circle
                            key={`sp${i}`}
                            cx={d.x * s}
                            cy={d.y * s}
                            r={d.r}
                            fill={d.light ? "#ffd7df" : "#12040a"}
                            fillOpacity={d.a}
                        />
                    ))}
                    {(detail ? paperScratches : []).map((d, i) => (
                        <Path
                            key={`sc${i}`}
                            d={`M${d.x * s} ${d.y * s} L${(d.x + d.dx) * s} ${(d.y + d.dy) * s}`}
                            stroke="#ffd7df"
                            strokeOpacity={d.a}
                            strokeWidth={0.7}
                        />
                    ))}
                    {/* 旧纸：污渍、纤维、边缘磨损、折痕 */}
                    {(detail ? stains : []).map((d, i) => (
                        <G key={`st${i}`}>
                            {[1, 0.7, 0.42].map((k, j) => (
                                <Circle
                                    key={j}
                                    cx={d.x * s}
                                    cy={d.y * s}
                                    r={d.r * s * k}
                                    fill={d.dark ? "#1a060d" : "#c98a8a"}
                                    fillOpacity={d.dark ? 0.05 : 0.04}
                                />
                            ))}
                        </G>
                    ))}
                    {(detail ? fibers : []).map((d, i) => (
                        <Path
                            key={`fb${i}`}
                            d={`M${d.x * s} ${d.y * s} q${Math.cos(d.ang) * d.len * s * 0.5 + 2} ${Math.sin(d.ang) * d.len * s * 0.5 - 2} ${Math.cos(d.ang) * d.len * s} ${Math.sin(d.ang) * d.len * s}`}
                            stroke="#ffd7df"
                            strokeOpacity={d.a}
                            strokeWidth={0.6}
                            fill="none"
                        />
                    ))}
                    {/* 横向和斜向折痕：一暗一亮 */}
                    <Path d={`M0 ${s * 0.38} L${s} ${s * 0.365}`} stroke="#12040a" strokeOpacity={0.22} strokeWidth={1.1} />
                    <Path d={`M0 ${s * 0.38 + 1.2} L${s} ${s * 0.365 + 1.2}`} stroke="#ffd7df" strokeOpacity={0.09} strokeWidth={1} />
                    <Path d={`M${s * 0.16} 0 L${s * 0.06} ${s * 0.55}`} stroke="#12040a" strokeOpacity={0.14} strokeWidth={0.9} />
                    <Path d={`M${s * 0.16 + 1.1} 0 L${s * 0.06 + 1.1} ${s * 0.55}`} stroke="#ffd7df" strokeOpacity={0.07} strokeWidth={0.8} />
                    {/* 边缘磨掉的纸面：露出浅色纸芯 */}
                    {(detail ? edgeChips : []).map((d, i) => {
                        const len = d.w * s;
                        const dep = d.d * s;
                        const x = d.side === 0 ? d.pos * s : d.side === 1 ? s - dep : d.side === 2 ? d.pos * s : 0;
                        const y = d.side === 0 ? 0 : d.side === 1 ? d.pos * s : d.side === 2 ? s - dep : d.pos * s;
                        const w = d.side === 0 || d.side === 2 ? len : dep;
                        const h = d.side === 0 || d.side === 2 ? dep : len;
                        return <Rect key={`ec${i}`} x={x} y={y} width={w} height={h} fill="#e8c4c4" fillOpacity={d.a} />;
                    })}
                    {/* 圆形压痕 */}
                    <Rect x={0} y={0} width={s} height={s} fill="url(#sv-ring)" />
                    {/* 暗角和斜向柔光 */}
                    <Rect x={0} y={0} width={s} height={s * 0.12} fill="url(#sv-in-t)" />
                    <Rect x={0} y={s * 0.86} width={s} height={s * 0.14} fill="url(#sv-in-b)" />
                    <Rect x={s * 0.93} y={0} width={s * 0.07} height={s} fill="url(#sv-in-r)" />
                    <Rect x={0} y={0} width={s} height={s} fill="url(#sv-sheen)" />
                    {/* 左侧装订折痕：一亮一暗两条竖线 */}
                    <Rect x={0} y={0} width={s * 0.05} height={s} fill="url(#sv-edge-l)" />
                    <Path d={`M${s * 0.035} 0 L${s * 0.035} ${s}`} stroke="#12040a" strokeOpacity={0.32} strokeWidth={1.2} />
                    <Path d={`M${s * 0.035 + 1.3} 0 L${s * 0.035 + 1.3} ${s}`} stroke="#ffd7df" strokeOpacity={0.12} strokeWidth={1} />
                    {/* 字：先画一层暗影再画字，像压印 */}
                    <SvgText x={s * 0.1 + 1} y={s * 0.115 + 1.2} fill="#12040a" fillOpacity={0.5} fontSize={s * 0.06} letterSpacing={s * 0.026}>
                        HANSONG
                    </SvgText>
                    <SvgText x={s * 0.1} y={s * 0.115} {...font} fillOpacity={0.9} fontSize={s * 0.06} letterSpacing={s * 0.026}>
                        HANSONG
                    </SvgText>
                    <SvgText x={s * 0.1 + 1} y={s * 0.8 + 1} fill="#12040a" fillOpacity={0.5} fontSize={s * 0.04} letterSpacing={s * 0.014}>
                        MUSIC
                    </SvgText>
                    <SvgText x={s * 0.1} y={s * 0.8} {...font} fillOpacity={0.84} fontSize={s * 0.04} letterSpacing={s * 0.014}>
                        MUSIC
                    </SvgText>
                    <SvgText x={s * 0.1} y={s * 0.856} {...font} fillOpacity={0.72} fontSize={s * 0.036} letterSpacing={s * 0.012}>
                        MUSIC COLLECTION
                    </SvgText>
                    <SvgText x={s * 0.1} y={s * 0.92} {...font} fillOpacity={0.55} fontSize={s * 0.03} letterSpacing={s * 0.012}>
                        CATALOG 001
                    </SvgText>
                    {/* 封套底部折边（开口）线 */}
                    <Path
                        d={`M${s * 0.04} ${s * 0.965} L${s * 0.3} ${s * 0.9} L${s * 0.62} ${s * 0.9}`}
                        stroke="#000000"
                        strokeOpacity={0.38}
                        strokeWidth={1.5}
                        fill="none"
                    />
                    <Path
                        d={`M${s * 0.04} ${s * 0.965 + 1.5} L${s * 0.3} ${s * 0.9 + 1.5} L${s * 0.62} ${s * 0.9 + 1.5}`}
                        stroke="#ffd7df"
                        strokeOpacity={0.12}
                        strokeWidth={1}
                        fill="none"
                    />
                    {/* 纸边磨损：浅色细线 + 断续虚线 */}
                    <Rect
                        x={0.6}
                        y={0.6}
                        width={s - 1.2}
                        height={s - 1.2}
                        rx={SLEEVE_R}
                        fill="none"
                        stroke="#ffc8d2"
                        strokeOpacity={0.38}
                        strokeWidth={1.2}
                    />
                    <Rect
                        x={2.6}
                        y={2.6}
                        width={s - 5.2}
                        height={s - 5.2}
                        rx={SLEEVE_R}
                        fill="none"
                        stroke="#ffd7df"
                        strokeOpacity={0.1}
                        strokeWidth={0.8}
                        strokeDasharray="9 7 3 11 14 5"
                    />
                    {/* 顶部手指缺口（取唱片用） */}
                    <Path
                        d={`M${s * 0.43} 0 L${s * 0.45} ${s * 0.042} L${s * 0.62} ${s * 0.042} L${s * 0.64} 0 Z`}
                        fill="#1c0710"
                        fillOpacity={0.88}
                    />
                    <Path
                        d={`M${s * 0.43} 0 L${s * 0.45} ${s * 0.042} L${s * 0.62} ${s * 0.042} L${s * 0.64} 0`}
                        fill="none"
                        stroke="#ffd7df"
                        strokeOpacity={0.3}
                        strokeWidth={1.2}
                    />
                    <Path
                        d={`M${s * 0.45} ${s * 0.042 + 1.6} L${s * 0.62} ${s * 0.042 + 1.6}`}
                        stroke="#000000"
                        strokeOpacity={0.35}
                        strokeWidth={1.4}
                    />
                    {/* 纸板厚度：右、下两侧一条亮边和一条暗边 */}
                    <Path d={`M${s - 1} ${SLEEVE_R} L${s - 1} ${s - SLEEVE_R}`} stroke="#ffd7df" strokeOpacity={0.18} strokeWidth={1.4} />
                    <Path d={`M${SLEEVE_R} ${s - 1} L${s - SLEEVE_R} ${s - 1}`} stroke="#000000" strokeOpacity={0.4} strokeWidth={1.6} />
                    {/* 磨白的四角 */}
                    {[
                        [0, 0],
                        [s, 0],
                        [0, s],
                        [s, s],
                    ].map(([x, y], i) => (
                        <Circle key={`cn${i}`} cx={x} cy={y} r={s * 0.05} fill="#ffd7df" fillOpacity={0.1} />
                    ))}
                </>
            )}
        </Svg>
    );
});

// 画出来的阴影（不用 elevation，避免 Android 改变层叠顺序）
const SleeveShadow = React.memo(function SleeveShadow() {
    const s = SLEEVE_SIZE;
    const pad = 26;
    const size = s + pad * 2;
    return (
        <Svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            style={{ position: "absolute", left: -pad + 5, top: SLEEVE_Y - pad + 11 }}
            pointerEvents="none">
            {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                <Rect
                    key={i}
                    x={pad - 14 + i * 1.8}
                    y={pad - 14 + i * 1.8}
                    width={s + 28 - i * 3.6}
                    height={s + 28 - i * 3.6}
                    rx={12 - i}
                    fill="#000000"
                    fillOpacity={0.07}
                />
            ))}
        </Svg>
    );
});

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
                <RadialGradient id="ds-shadow" cx={c} cy={c} r={R * 1.06} gradientUnits="userSpaceOnUse">
                    <Stop offset="0.6" stopColor="#000000" stopOpacity={0.5} />
                    <Stop offset="0.88" stopColor="#000000" stopOpacity={0.3} />
                    <Stop offset="1" stopColor="#000000" stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <Circle cx={c + W * 0.016} cy={c + W * 0.03} r={R * 1.06} fill="url(#ds-shadow)" />
            <Circle cx={c} cy={c + W * 0.006} r={R} fill="#050506" />
        </Svg>
    );
});

// ---------- 唱片（沿用之前的画法）：细沟槽 + 曲目分隔带 + 红色标贴 ----------
function sector(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
    const rad = (d: number) => ((d - 90) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad(startDeg));
    const y1 = cy + r * Math.sin(rad(startDeg));
    const x2 = cx + r * Math.cos(rad(endDeg));
    const y2 = cy + r * Math.sin(rad(endDeg));
    return `M${cx} ${cy} L${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} Z`;
}
const grooves: number[] = [];
for (let r = 54; r <= 124; r += 2.2) {
    grooves.push(r);
}
const trackGaps = [66, 86, 106];

const Disc = React.memo(function Disc() {
    return (
        <Svg width={DISC_D} height={DISC_D} viewBox="0 0 260 260">
            <Defs>
                <RadialGradient id="label" cx="35%" cy="30%" r="80%">
                    <Stop offset="0" stopColor="#cf3a4a" />
                    <Stop offset="0.6" stopColor="#9b1f2e" />
                    <Stop offset="1" stopColor="#6f1420" />
                </RadialGradient>
                <Path id="ring" d="M89 130 a41 41 0 1 1 82 0 a41 41 0 1 1 -82 0" />
            </Defs>
            <Circle cx={130} cy={130} r={130} fill="#0d0d0d" />
            {grooves.map((r, i) => (
                <Circle
                    key={r}
                    cx={130}
                    cy={130}
                    r={r}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity={i % 2 === 0 ? 0.05 : 0.015}
                    strokeWidth={1.1}
                />
            ))}
            {trackGaps.map(r => (
                <Circle
                    key={`gap${r}`}
                    cx={130}
                    cy={130}
                    r={r}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity={0.12}
                    strokeWidth={1.4}
                />
            ))}
            <Circle cx={130} cy={130} r={127} fill="none" stroke="#2a2a2a" strokeWidth={3} />
            <Circle cx={130} cy={130} r={129} fill="none" stroke="#ffffff" strokeOpacity={0.1} strokeWidth={1} />
            <Circle cx={130} cy={130} r={52} fill="url(#label)" stroke="#4f0e17" strokeWidth={2} />
            <SvgText fill="#ffd9dd" fontSize={8.5} letterSpacing={2.2} opacity={0.9}>
                <TextPath href="#ring">HANSONG MUSIC · 寒松音乐 · </TextPath>
            </SvgText>
        </Svg>
    );
});

// 固定不转的反光，高光不随唱片转动
const Sheen = React.memo(function Sheen() {
    return (
        <Svg width={DISC_D} height={DISC_D} viewBox="0 0 260 260" style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <RadialGradient id="sheen" cx="130" cy="130" r="128" gradientUnits="userSpaceOnUse">
                    <Stop offset="0.2" stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset="0.7" stopColor="#ffffff" stopOpacity={0.18} />
                    <Stop offset="1" stopColor="#ffffff" stopOpacity={0.06} />
                </RadialGradient>
            </Defs>
            <Path d={sector(130, 130, 128, 18, 62)} fill="url(#sheen)" />
            <Path d={sector(130, 130, 128, 198, 242)} fill="url(#sheen)" opacity={0.7} />
            <Circle cx={130} cy={130} r={7} fill="#cfcfcf" stroke="#2b2b2b" strokeWidth={2} />
            <Circle cx={130} cy={130} r={4} fill="#120c0d" />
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
    const armT = useRef(new Animated.Value(0)).current;
    const turnsBase = useRef(0);

    // 入场动画：进入播放页时，唱片从纸套里滑出到当前位置，然后唱臂落下、唱片开始转
    // 分两步绘制，避免进入播放页的切换动画期间卡顿：
    // 1. 页面切换动画结束后才画唱片、唱臂等主体  2. 再过一小会儿才画纸套上的纸纹细节
    const [ready, setReady] = useState(false);
    const [detail, setDetail] = useState(false);
    useEffect(() => {
        const h = InteractionManager.runAfterInteractions(() => setReady(true));
        return () => h.cancel();
    }, []);
    useEffect(() => {
        if (!ready) {
            return;
        }
        const timer = setTimeout(() => setDetail(true), 700);
        return () => clearTimeout(timer);
    }, [ready]);

    const slideT = useRef(new Animated.Value(0)).current;
    const [introDone, setIntroDone] = useState(false);
    const introStarted = useRef(false);
    const spinOn = playing && introDone;
    const hasBox = ready && box.w > 0 && box.h > 0;

    useEffect(() => {
        if (!hasBox || introStarted.current) {
            return;
        }
        introStarted.current = true;
        Animated.timing(slideT, {
            toValue: 1,
            duration: 900,
            delay: 350,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start(() => setIntroDone(true));
    }, [hasBox, slideT]);

    // 唱片：起转有惯性，之后匀速；停转时再滑行一小段
    useEffect(() => {
        if (!spinOn) {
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
    }, [spinOn, turns]);

    // 唱臂：播放落下，暂停抬起外摆
    useEffect(() => {
        if (!introDone) {
            return;
        }
        Animated.timing(armT, {
            toValue: playing ? 1 : 0,
            duration: 900,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [playing, introDone, armT]);

    const onLayout = (e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        setBox({ w: width, h: height });
    };

    const scale = box.w && box.h ? Math.min(box.w / (W + PAD_X * 2), box.h / TOTAL_H, 1.3) : 0;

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
            {ready && scale > 0 ? (
                <View style={{ width: (W + PAD_X * 2) * scale, height: TOTAL_H * scale }}>
                    <View style={[styles.design, { left: PAD_X * scale, transform: [{ scale }] }]}>
                        {/* 纸套 */}
                        <SleeveShadow />
                        <View style={styles.sleeve}>
                            <Sleeve layer="base" detail={detail} />
                            <FastImage
                                style={styles.sleeveArt}
                                source={musicItem?.artwork}
                                placeholderSource={ImgAsset.albumDefault}
                            />
                            <Sleeve layer="top" detail={detail} />
                        </View>
                        {/* 唱片 */}
                        <Animated.View
                            style={[
                                styles.disc,
                                {
                                    transform: [
                                        {
                                            translateX: slideT.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [SLEEVE_SIZE / 2 - CX, 0],
                                            }),
                                        },
                                    ],
                                },
                            ]}>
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
                            <Sheen />
                        </Animated.View>
                        {/* 入场时盖在唱片上的纸套前片：唱片在套内，滑出后这一层淡去 */}
                        {!introDone ? (
                            <Animated.View
                                pointerEvents="none"
                                style={[
                                    styles.sleeveFront,
                                    {
                                        opacity: slideT.interpolate({
                                            inputRange: [0, 0.8, 1],
                                            outputRange: [1, 1, 0],
                                        }),
                                    },
                                ]}>
                                <Sleeve layer="base" detail={detail} />
                                <FastImage
                                    style={styles.sleeveArt}
                                    source={musicItem?.artwork}
                                    placeholderSource={ImgAsset.albumDefault}
                                />
                                <Sleeve layer="top" detail={detail} />
                            </Animated.View>
                        ) : null}
                        {/* 拾音臂 */}
                        <Animated.View style={[styles.stageLayer, { transform: armTransform }]}>
                            <Tonearm />
                        </Animated.View>
                        <View style={styles.bearingLayer} pointerEvents="none">
                            <Bearing />
                        </View>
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
    // 这里所有层都不用 elevation，阴影是画出来的，层叠顺序只由代码顺序和 zIndex 决定
    bearingLayer: {
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: STAGE_H,
        zIndex: 32,
    },
    stageLayer: {
        zIndex: 30,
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
        zIndex: 1,
    },
    sleeveArt: {
        position: "absolute",
        left: ART_LEFT,
        top: ART_TOP,
        width: ART_W,
        height: ART_H,
    },
    sleeveFront: {
        position: "absolute",
        left: 0,
        top: SLEEVE_Y,
        width: SLEEVE_SIZE,
        height: SLEEVE_SIZE,
        borderRadius: SLEEVE_R,
        overflow: "hidden",
        zIndex: 3,
    },
    disc: {
        position: "absolute",
        left: CX - R,
        top: CY - R,
        width: DISC_D,
        height: DISC_D,
        zIndex: 2,
    },
    spectrum: {
        position: "absolute",
        left: (W - SPEC_W) / 2,
        top: STAGE_H + SPECTRUM_GAP,
        width: SPEC_W,
        height: SPECTRUM_H,
    },
});
