import React, { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import ThemeText from "@/components/base/themeText";
import Dialog from "./base";
import { hideDialog } from "../useDialog";
import { registerRemoteDevice } from "@/services/remoteManagement";
import PersistStatus from "@/utils/persistStatus";
import rpx, { vh } from "@/utils/rpx";

interface IDeviceAuthorizationDialogProps {
    deviceId: string;
    deviceName: string;
    status: "pending" | "disabled" | "offline";
}

export default function DeviceAuthorizationDialog(props: IDeviceAuthorizationDialogProps) {
    const [status, setStatus] = useState(props.status);
    const [checking, setChecking] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    const checkAgain = async () => {
        if (checking) return;
        setChecking(true);
        try {
            const result = await registerRemoteDevice(props.deviceId, props.deviceName);
            if (result?.status === "approved") {
                PersistStatus.set("app.deviceAuthorization", {
                    deviceId: props.deviceId,
                    status: "approved",
                    checkedAt: Date.now(),
                });
                hideDialog();
                return;
            }
            if (result?.status === "pending" || result?.status === "disabled") {
                PersistStatus.set("app.deviceAuthorization", undefined);
                setStatus(result.status);
                setErrorMessage("");
            } else {
                setErrorMessage("暂时无法连接授权服务器，请检查网络后重试。");
            }
        } finally {
            setChecking(false);
        }
    };

    return (
        <Dialog onDismiss={hideDialog}>
            <Dialog.Title stringContent>设备授权</Dialog.Title>
            <ScrollView style={styles.content}>
                <ThemeText style={styles.text}>
                    {status === "disabled"
                        ? "这台手机的设备授权已被管理员停用。如有疑问，请联系管理员。"
                        : status === "offline"
                            ? "首次授权需要连接服务器完成登记。当前无法连接授权服务器，请连接网络后重新检查。"
                            : "这台手机已登记，正在等待管理员审核。管理员批准后，点击下方按钮重新检查即可使用。"}
                </ThemeText>
                {errorMessage ? (
                    <ThemeText style={styles.text}>{errorMessage}</ThemeText>
                ) : null}
                <ThemeText style={styles.deviceInfo}>
                    设备编号：{props.deviceId}
                </ThemeText>
            </ScrollView>
            <Dialog.Actions
                actions={[
                    {
                        title: checking ? "正在检查…" : "重新检查授权",
                        type: "primary",
                        onPress: checkAgain,
                    },
                ]}
            />
        </Dialog>
    );
}

const styles = StyleSheet.create({
    content: { maxHeight: vh(50), paddingHorizontal: rpx(26) },
    text: { lineHeight: rpx(42) },
    deviceInfo: { lineHeight: rpx(42), marginTop: rpx(12) },
});
