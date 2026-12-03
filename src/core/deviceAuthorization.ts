import NativeUtils from "@/native/utils";
import { registerRemoteDevice } from "@/services/remoteManagement";
import { errorLog } from "@/utils/log";
import PersistStatus from "@/utils/persistStatus";
import { GlobalState } from "@/utils/stateMapper";
import { Platform } from "react-native";

/** 授权服务器不可用时，本机缓存的授权最长可继续使用的时间 */
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export type DeviceAuthorizationStatus =
    "checking" | "approved" | "pending" | "disabled" | "offline" | "error";

interface IDeviceAuthorizationState {
    status: DeviceAuthorizationStatus;
    deviceId: string;
    /** 启动时是否被拦截过。被拦截时，要等初始化完成后才能进入主界面 */
    blockedOnStartup: boolean;
}

export const deviceAuthorizationStore = new GlobalState<IDeviceAuthorizationState>({
    status: Platform.OS === "android" ? "checking" : "approved",
    deviceId: "",
    blockedOnStartup: false,
});

let pendingVerify: Promise<void> | null = null;
let approvedWaiters: Array<() => void> = [];

function update(patch: Partial<IDeviceAuthorizationState>) {
    deviceAuthorizationStore.setValue(prev => ({ ...prev, ...patch }));
    if (patch.status === "approved") {
        approvedWaiters.forEach(resolve => resolve());
        approvedWaiters = [];
    }
}

export function isDeviceAuthorized() {
    return deviceAuthorizationStore.getValue().status === "approved";
}

function hasValidCache(deviceId: string) {
    const cache = PersistStatus.get("app.deviceAuthorization");
    return (
        cache?.deviceId === deviceId &&
        cache.status === "approved" &&
        Math.abs(Date.now() - cache.checkedAt) < OFFLINE_GRACE_MS
    );
}

async function doVerify() {
    try {
        const [deviceId, deviceName] = await Promise.all([
            NativeUtils.getDeviceId(),
            NativeUtils.getDeviceName(),
        ]);
        const result = await registerRemoteDevice(deviceId, deviceName);
        if (result?.status === "approved") {
            PersistStatus.set("app.deviceAuthorization", {
                deviceId,
                status: "approved",
                checkedAt: Date.now(),
            });
            update({ deviceId, status: "approved" });
        } else if (result) {
            PersistStatus.set("app.deviceAuthorization", undefined);
            update({ deviceId, status: result.status });
        } else {
            update({
                deviceId,
                status: hasValidCache(deviceId) ? "approved" : "offline",
            });
        }
    } catch (error) {
        // 取不到设备编号时不放行
        errorLog("设备授权检查失败", error);
        update({ status: "error" });
    }
}

/** 向服务器确认授权状态；并发调用共用同一个请求 */
export function verifyDeviceAuthorization() {
    if (Platform.OS !== "android") {
        return Promise.resolve();
    }
    if (!pendingVerify) {
        pendingVerify = doVerify().finally(() => {
            pendingVerify = null;
        });
    }
    return pendingVerify;
}

/**
 * 启动时调用：授权通过后才返回。
 * 有有效缓存时立即放行，同时在后台复查。
 */
export async function ensureDeviceAuthorized(onBlocked: () => Promise<unknown>) {
    if (Platform.OS !== "android") {
        return;
    }
    try {
        const deviceId = await NativeUtils.getDeviceId();
        if (hasValidCache(deviceId)) {
            update({ deviceId, status: "approved" });
            void verifyDeviceAuthorization();
            return;
        }
    } catch (error) {
        errorLog("读取设备编号失败", error);
    }

    await verifyDeviceAuthorization();
    if (isDeviceAuthorized()) {
        return;
    }
    update({ blockedOnStartup: true });
    const approved = new Promise<void>(resolve => approvedWaiters.push(resolve));
    await onBlocked();
    await approved;
}
