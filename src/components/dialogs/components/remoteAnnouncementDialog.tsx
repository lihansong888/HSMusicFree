import React from "react";
import { Image, ScrollView, StyleSheet, View } from "react-native";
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

    // 版式：标题居中，左图右文，按钮在下方
    return (
        <Dialog onDismiss={hideDialog}>
            <Dialog.Title stringContent>{props.title}</Dialog.Title>
            <View style={styles.body}>
                {hasImage ? (
                    <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="contain" />
                ) : null}
                <ScrollView style={styles.textArea}>
                    <ThemeText style={styles.text}>{props.content}</ThemeText>
                </ScrollView>
            </View>
            <View style={styles.buttons}>
                {buttons.map((item, index) => (
                    <Button
                        key={index}
                        style={styles.button}
                        onPress={() => {
                            hideDialog();
                            openUrl(item.url);
                        }}>
                        {item.name}
                    </Button>
                ))}
                <Button style={styles.button} onPress={hideDialog}>知道了</Button>
            </View>
        </Dialog>
    );
}

const styles = StyleSheet.create({
    body: { flexDirection: "row", paddingHorizontal: rpx(24), paddingVertical: rpx(12) },
    image: { width: rpx(220), height: rpx(280), marginRight: rpx(20) },
    textArea: { flex: 1, maxHeight: rpx(280) },
    text: { lineHeight: rpx(40) },
    buttons: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        paddingHorizontal: rpx(20),
        paddingVertical: rpx(16),
    },
    button: { marginHorizontal: rpx(8), marginVertical: rpx(6) },
});
