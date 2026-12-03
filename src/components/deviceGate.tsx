import React, { ReactNode, useEffect, useState } from "react";
import { AppState, StyleSheet, TouchableOpacity, View } from "react-native";
import RNTrackPlayer from "react-native-track-player";
import { useAtomValue } from "jotai";
import ThemeText from "@/components/base/themeText";
import { deviceAuthorizationStore, verifyDeviceAuthorization } from "@/core/deviceAuthorization";
import bootstrapAtom from "@/entry/bootstrap/bootstrap.atom";
import useColors from "@/hooks/useColors";
import rpx from "@/utils/rpx";

const MESSAGES = {
    checking: "正在检查设备授权…",
    approved: "授权通过，正在加载…",
    pending: "这台手机已登记，正在等待管理员审核。管理员批准后，点击下方按钮重新检查。",
    disabled: "这台手机的设备授权已被管理员停用。如有疑问，请联系管理员。",
    offline: "无法连接授权服务器。请连接网络后重新检查。",
    error: "无法读取设备编号，请重启应用后再试。",
};

/** 未授权时用整页替换主界面，无法通过返回键或点击空白处关闭 */
export default function DeviceGate({ children }: { children: ReactNode }) {
    const { status, deviceId, blockedOnStartup } = deviceAuthorizationStore.useValue();
    const bootstrapState = useAtomValue(bootstrapAtom);
    const colors = useColors();
    const [checking, setChecking] = useState(false);

    // 回到前台时复查，让后台的“停用设备”及时生效
    useEffect(() => {
        const subscription = AppState.addEventListener("change", state => {
            if (state === "active") {
                void verifyDeviceAuthorization();
            }
        });
        return () => subscription.remove();
    }, []);

    useEffect(() => {
        if (status === "pending" || status === "disabled" || status === "offline") {
            // 播放器可能尚未初始化，忽略错误
            RNTrackPlayer.reset().catch(() => {});
        }
    }, [status]);

    const loadingAfterBlock = blockedOnStartup && bootstrapState.state === "Loading";
    if (status === "approved" && !loadingAfterBlock) {
        return <>{children}</>;
    }

    const checkAgain = async () => {
        setChecking(true);
        try {
            await verifyDeviceAuthorization();
        } finally {
            setChecking(false);
        }
    };

    return (
        <View style={[styles.page, { backgroundColor: colors.pageBackground }]}>
            <ThemeText fontSize="title" fontWeight="bold">设备授权</ThemeText>
            <ThemeText style={styles.text}>{MESSAGES[status]}</ThemeText>
            {deviceId ? (
                <ThemeText style={styles.text} selectable>设备编号：{deviceId}</ThemeText>
            ) : null}
            {status !== "checking" && status !== "approved" ? (
                <TouchableOpacity
                    disabled={checking}
                    onPress={checkAgain}
                    style={[styles.button, { backgroundColor: colors.primary }]}>
                    <ThemeText color="white">
                        {checking ? "正在检查…" : "重新检查授权"}
                    </ThemeText>
                </TouchableOpacity>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: rpx(60) },
    text: { marginTop: rpx(32), lineHeight: rpx(46), textAlign: "center" },
    button: { marginTop: rpx(48), paddingHorizontal: rpx(48), paddingVertical: rpx(20), borderRadius: rpx(8) },
});
