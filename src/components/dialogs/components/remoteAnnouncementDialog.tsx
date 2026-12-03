import React from "react";
import { Image, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import ThemeText from "@/components/base/themeText";
import Button from "@/components/base/textButton";
import openUrl from "@/utils/openUrl";
import rpx from "@/utils/rpx";
import Dialog from "./base";
import { hideDialog } from "../useDialog";

interface IRemoteAnnouncementDialogProps {
    title: string;
    content: string;
    image_url?: string;
    buttons?: Array<{
        name: string;
        url: string;
        show?: boolean;
        order?: number;
    }>;
}

export default function RemoteAnnouncementDialog(props: IRemoteAnnouncementDialogProps) {
    const buttons = (props.buttons ?? [])
        .filter(item => item.show !== false && item.name && /^https?:\/\//i.test(item.url))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const imageUrl = props.image_url?.trim() ?? "";
    const hasImage = /^https?:\/\//i.test(imageUrl);

    // 版式：标题居中，左图右文，按钮分布在下方左、中、右。
    // 高度按屏幕大小缩放，宽度在 4:3 基础上加宽 20%，最多占屏幕宽度的 95%。
    const window = useWindowDimensions();
    const baseWidth = Math.min(window.width * 0.8, window.height * 0.7 * (4 / 3), 460);
    const height = baseWidth * 0.75;
    const width = Math.min(baseWidth * 1.2, window.width * 0.95);
    const buttonCount = buttons.length + 1;
    return (
        <Dialog onDismiss={hideDialog} style={{ width, height }}>
            <Dialog.Title>
                <ThemeText fontWeight="bold" numberOfLines={1}>{props.title}</ThemeText>
            </Dialog.Title>
            <View style={styles.body}>
                {hasImage ? (
                    <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="contain" />
                ) : null}
                <ScrollView style={styles.textArea}>
                    <ThemeText fontSize="subTitle" style={styles.text}>{props.content}</ThemeText>
                </ScrollView>
            </View>
            <View
                style={[
                    styles.buttons,
                    { justifyContent: buttonCount === 1 ? "center" : "space-between" },
                ]}>
                {buttons.map((item, index) => (
                    <Button
                        key={index}
                        fontSize="subTitle"
                        style={styles.button}
                        onPress={() => {
                            hideDialog();
                            openUrl(item.url);
                        }}>
                        {item.name}
                    </Button>
                ))}
                <Button fontSize="subTitle" style={styles.button} onPress={hideDialog}>知道了</Button>
            </View>
        </Dialog>
    );
}

const styles = StyleSheet.create({
    body: { flex: 1, flexDirection: "row", paddingHorizontal: rpx(24) },
    image: { width: "31%", height: "100%", marginRight: rpx(20) },
    textArea: { flex: 1 },
    text: { lineHeight: rpx(37) },
    buttons: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        paddingHorizontal: rpx(36),
        paddingVertical: rpx(20),
    },
    button: { paddingVertical: rpx(6) },
});
