import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import Svg, {
    Circle,
    Defs,
    G,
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

// 版面按 390 宽的设计稿绘制，再整体缩放到可用空间
const DESIGN_W = 390;
const STAGE_H = 330;
const SPECTRUM_GAP = 14;
const SPECTRUM_BASE = 36; // 竖线底边所在的水平线
const REFLECT_H = 14;
const SPECTRUM_H = SPECTRUM_BASE + REFLECT_H;
const TOTAL_H = STAGE_H + SPECTRUM_GAP + SPECTRUM_H;

const DISC_SIZE = 260;
const DISC_LEFT = 96;
const DISC_TOP = 46;
const PIVOT_X = 338;
const PIVOT_Y = 40;
const ROTATE_MS = 12000;

const BAR_COUNT = 104;
const BAR_STEP = 3;
const SPECTRUM_W = BAR_COUNT * BAR_STEP;
const BAR_MIN = 3;
const BAR_MAX = SPECTRUM_BASE - 2;

// 每根竖线一个颜色，从左到右由橙渐变到紫、粉
const barColors = Array.from({ length: BAR_COUNT }, (_, i) => {
    const hue = Math.round(20 + (i / (BAR_COUNT - 1)) * 300);
    return `hsl(${hue}, 90%, 62%)`;
});

function sector(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
    const rad = (d: number) => ((d - 90) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad(startDeg));
    const y1 = cy + r * Math.sin(rad(startDeg));
    const x2 = cx + r * Math.cos(rad(endDeg));
    const y2 = cy + r * Math.sin(rad(endDeg));
    return `M${cx} ${cy} L${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} Z`;
}

// 唱片纹路：细圆环交替明暗，再加几圈曲目分隔带
const grooves: number[] = [];
for (let r = 54; r <= 124; r += 2.2) {
    grooves.push(r);
}
const trackGaps = [66, 86, 106];

const Disc = React.memo(function Disc() {
    return (
        <Svg width={DISC_SIZE} height={DISC_SIZE} viewBox="0 0 260 260">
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

// 固定不转的反光，随唱片转动时高光不动，看起来更真实
const Sheen = React.memo(function Sheen() {
    return (
        <Svg width={DISC_SIZE} height={DISC_SIZE} viewBox="0 0 260 260" style={styles.fill} pointerEvents="none">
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

const Arm = React.memo(function Arm() {
    return (
        <Svg width={DESIGN_W} height={STAGE_H} viewBox={`0 0 ${DESIGN_W} ${STAGE_H}`} pointerEvents="none">
            <Defs>
                <RadialGradient id="pivot" cx="35%" cy="30%" r="70%">
                    <Stop offset="0" stopColor="#ffffff" />
                    <Stop offset="0.5" stopColor="#8e8e8e" />
                    <Stop offset="1" stopColor="#2d2d2d" />
                </RadialGradient>
            </Defs>
            <Circle cx={PIVOT_X} cy={PIVOT_Y} r={26} fill="#1c1c1c" stroke="#555" strokeWidth={2} />
            <Circle cx={PIVOT_X} cy={PIVOT_Y} r={16} fill="url(#pivot)" />
            <Path
                d="M338 40 C340 120 330 150 292 206"
                fill="none"
                stroke="#000000"
                strokeOpacity={0.4}
                strokeWidth={9}
                strokeLinecap="round"
                transform="translate(5 9)"
            />
            <Path
                d="M338 40 C340 120 330 150 292 206"
                fill="none"
                stroke="#b9b9b9"
                strokeWidth={7}
                strokeLinecap="round"
            />
            <G transform="translate(292 206) rotate(28)">
                <Rect x={-9} y={-6} width={18} height={34} rx={4} fill="#2b2b2b" stroke="#777777" strokeWidth={1.5} />
                <Rect x={-5} y={26} width={10} height={9} rx={2} fill="#d33a4a" />
            </G>
        </Svg>
    );
});

// 模拟音谱：底边水平，竖线向上跳动；不是真实频谱
function Spectrum(props: { playing: boolean }) {
    const { playing } = props;
    const [tick, setTick] = useState(0);

    useEffect(() => {
        if (!playing) {
            return;
        }
        const start = Date.now();
        const timer = setInterval(() => {
            setTick((Date.now() - start) / 1000);
        }, 90);
        return () => clearInterval(timer);
    }, [playing]);

    return (
        <Svg width={SPECTRUM_W} height={SPECTRUM_H} viewBox={`0 0 ${SPECTRUM_W} ${SPECTRUM_H}`}>
            {barColors.map((color, i) => {
                let h = BAR_MIN;
                if (playing) {
                    // 中间高、两边低的包络，叠加随时间变化的起伏
                    const env = Math.sin((Math.PI * (i + 0.5)) / BAR_COUNT) * 0.6 + 0.4;
                    const v = Math.abs(
                        Math.sin(tick * 5 + i * 0.4) * Math.cos(tick * 2 + i * 0.17),
                    );
                    h = BAR_MIN + v * env * (BAR_MAX - BAR_MIN);
                }
                // 底部倒影做成模糊的柔光：比竖线更宽、更淡，越往下越淡
                const r = Math.min(h * 0.5, REFLECT_H);
                const near = Math.min(r, 6);
                return (
                    <React.Fragment key={i}>
                        <Rect
                            x={i * BAR_STEP + 1}
                            y={SPECTRUM_BASE - h}
                            width={1}
                            height={h}
                            rx={0.5}
                            fill={color}
                        />
                        <Rect
                            x={i * BAR_STEP - 0.5}
                            y={SPECTRUM_BASE + 1}
                            width={4}
                            height={near}
                            fill={color}
                            opacity={0.16}
                        />
                        {r > near ? (
                            <Rect
                                x={i * BAR_STEP - 0.5}
                                y={SPECTRUM_BASE + 1 + near}
                                width={4}
                                height={r - near}
                                fill={color}
                                opacity={0.06}
                            />
                        ) : null}
                    </React.Fragment>
                );
            })}
            <Rect
                x={0}
                y={SPECTRUM_BASE}
                width={SPECTRUM_W}
                height={1}
                fill="#ffffff"
                opacity={0.14}
            />
        </Svg>
    );
}

export default function VinylPlayer() {
    const musicItem = useCurrentMusic();
    const playing = useMusicState() === MusicState.Playing;

    const [box, setBox] = useState({ w: 0, h: 0 });
    const rotate = useRef(new Animated.Value(0)).current;
    const armAngle = useRef(new Animated.Value(playing ? 1 : 0)).current;
    const rotateBase = useRef(0);

    useEffect(() => {
        let stopped = false;
        const run = (from: number) => {
            rotate.setValue(from);
            Animated.timing(rotate, {
                toValue: 1,
                duration: (1 - from) * ROTATE_MS,
                easing: Easing.linear,
                useNativeDriver: true,
            }).start(({ finished }) => {
                if (finished && !stopped) {
                    run(0);
                }
            });
        };
        if (playing) {
            run(rotateBase.current);
        }
        Animated.timing(armAngle, {
            toValue: playing ? 1 : 0,
            duration: 450,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
        }).start();
        return () => {
            stopped = true;
            rotate.stopAnimation(v => {
                rotateBase.current = v % 1;
            });
        };
    }, [playing, rotate, armAngle]);

    const onLayout = (e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        setBox({ w: width, h: height });
    };

    const scale = box.w && box.h ? Math.min(box.w / DESIGN_W, box.h / TOTAL_H, 1.3) : 0;

    return (
        <View style={styles.container} onLayout={onLayout}>
            {scale > 0 ? (
                <View style={{ width: DESIGN_W * scale, height: TOTAL_H * scale }}>
                    <View
                        style={[
                            styles.design,
                            { transform: [{ scale }] },
                        ]}>
                        <View style={styles.sleeve}>
                            <Text style={styles.sleeveTitle}>MUSIC</Text>
                            <Text style={styles.sleeveSub}>HANSONG</Text>
                        </View>
                        <View style={styles.discWrap}>
                            <Animated.View
                                style={[
                                    styles.fill,
                                    {
                                        transform: [
                                            {
                                                rotate: rotate.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: ["0deg", "360deg"],
                                                }),
                                            },
                                        ],
                                    },
                                ]}>
                                <Disc />
                                <FastImage
                                    style={styles.cover}
                                    source={musicItem?.artwork}
                                    placeholderSource={ImgAsset.albumDefault}
                                />
                            </Animated.View>
                            <Sheen />
                        </View>
                        <Animated.View
                            style={[
                                styles.arm,
                                {
                                    transform: [
                                        { translateX: PIVOT_X - DESIGN_W / 2 },
                                        { translateY: PIVOT_Y - STAGE_H / 2 },
                                        {
                                            rotate: armAngle.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: ["-18deg", "0deg"],
                                            }),
                                        },
                                        { translateX: -(PIVOT_X - DESIGN_W / 2) },
                                        { translateY: -(PIVOT_Y - STAGE_H / 2) },
                                    ],
                                },
                            ]}>
                            <Arm />
                        </Animated.View>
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
        width: DESIGN_W,
        height: TOTAL_H,
        transformOrigin: "top left",
    },
    fill: {
        position: "absolute",
        left: 0,
        top: 0,
        width: DISC_SIZE,
        height: DISC_SIZE,
    },
    sleeve: {
        position: "absolute",
        left: 22,
        top: 62,
        width: 228,
        height: 228,
        borderRadius: 12,
        backgroundColor: "#24101a",
        borderWidth: 1.5,
        borderColor: "rgba(210,70,85,0.55)",
        elevation: 12,
    },
    sleeveTitle: {
        position: "absolute",
        left: 20,
        top: 16,
        fontSize: 20,
        letterSpacing: 6,
        color: "rgba(255,255,255,0.75)",
    },
    sleeveSub: {
        position: "absolute",
        left: 20,
        bottom: 18,
        fontSize: 11,
        letterSpacing: 4,
        color: "rgba(255,255,255,0.45)",
    },
    discWrap: {
        position: "absolute",
        left: DISC_LEFT,
        top: DISC_TOP,
        width: DISC_SIZE,
        height: DISC_SIZE,
        borderRadius: DISC_SIZE / 2,
        elevation: 16,
        backgroundColor: "#0d0d0d",
    },
    cover: {
        position: "absolute",
        left: 107,
        top: 107,
        width: 46,
        height: 46,
        borderRadius: 23,
    },
    arm: {
        position: "absolute",
        left: 0,
        top: 0,
        width: DESIGN_W,
        height: STAGE_H,
    },
    spectrum: {
        position: "absolute",
        left: (DESIGN_W - SPECTRUM_W) / 2,
        top: STAGE_H + SPECTRUM_GAP,
        width: SPECTRUM_W,
        height: SPECTRUM_H,
    },
});
