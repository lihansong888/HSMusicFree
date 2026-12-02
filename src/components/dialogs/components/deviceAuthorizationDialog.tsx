import React, { useState } from "react";
import ThemeText from "@/components/base/themeText";
import Dialog from "./base";
import { hideDialog } from "../useDialog";
import { registerRemoteDevice } from "@/services/remoteManagement";

interface IDeviceAuthorizationDialogProps {
    deviceId: string;
    deviceName: string;
    status: "pending" | "disabled";
}

export default function DeviceAuthorizationDialog(props: IDeviceAuthorizationDialogProps) {
    const [status, setStatus] = useState(props.status);
    const [checking, setChecking] = useState(false);

    const checkAgain = async () => {
        if (checking) return;
        setChecking(true);
        try {
            const result = await registerRemoteDevice(props.deviceId, props.deviceName);
            if (result?.status === "approved") {
                hideDialog();
                return;
            }
            if (result?.status === "pending" || result?.status === "disabled") {
                setStatus(result.status);
            }
        } finally {
            setChecking(false);
        }
    };

    return (
        <Dialog>
            <Dialog.Title stringContent>设备授权</Dialog.Title>
            <Dialog.Content needScroll>
                <ThemeText>
                    {status === "disabled"
                        ? "这台手机的设备授权已被管理员停用。如有疑问，请联系管理员。"
                        : "这台手机已登记，正在等待管理员审核。管理员批准后，点击下方按钮重新检查即可使用。"}
                </ThemeText>
                <ThemeText style={{ marginTop: 12 }}>
                    设备编号：{props.deviceId}
                </ThemeText>
            </Dialog.Content>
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
