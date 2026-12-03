import React, { useEffect, useState } from "react";
import {
    Image,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from "react-native";
import rpx from "@/utils/rpx";
import { ImgAsset } from "@/constants/assetsConst";
import ThemeText from "@/components/base/themeText";
import LinkText from "@/components/base/linkText";
import useCheckUpdate from "@/hooks/useCheckUpdate.ts";
import useOrientation from "@/hooks/useOrientation";
import Divider from "@/components/base/divider";
import { fetchRemoteAboutConfig, IRemoteAboutConfig } from "@/services/remoteManagement";

function AboutContent({ config }: { config: IRemoteAboutConfig }) {
    const checkAndShowResult = useCheckUpdate();
    const orientation = useOrientation();
    const header = config.header;
    return (
        <View style={[
            style.wrapper,
            orientation === "horizontal" ? { flexDirection: "row" } : null,
        ]}>
            <View style={[
                style.header,
                orientation === "horizontal" ? style.horizontalSize : null,
            ]}>
                {/* 后台未设置头像时显示应用图标；点击检查更新 */}
                <TouchableOpacity onPress={() => checkAndShowResult(true)}>
                    <Image
                        source={header.avatar ? { uri: header.avatar } : ImgAsset.logo}
                        style={style.image}
                        resizeMode="contain"
                    />
                </TouchableOpacity>
                {header.name ? <ThemeText style={style.margin}>{header.name}</ThemeText> : null}
                <View style={style.contactContainer}>
                    {(header.contacts || []).map((item, index) => (
                        <ThemeText key={index} style={style.margin}>
                            {item.label}:{" "}
                            {item.url ? <LinkText linkTo={item.url}>{item.value}</LinkText> : item.value}
                        </ThemeText>
                    ))}
                </View>
            </View>
            <ScrollView contentContainerStyle={style.scrollViewContainer} style={style.scrollView}>
                {config.body.map((block, index) => {
                    if (block.type === "heading") {
                        return <ThemeText key={index} fontSize="title" style={style.content}>{block.text}</ThemeText>;
                    }
                    if (block.type === "text") {
                        return <ThemeText key={index} style={style.content} fontWeight={block.bold ? "bold" : undefined}>{block.text}</ThemeText>;
                    }
                    if (block.type === "link") {
                        return <ThemeText key={index} style={style.content}><LinkText linkTo={block.url}>{block.label}</LinkText></ThemeText>;
                    }
                    if (block.type === "image") {
                        return (
                            <View key={index} style={style.content}>
                                <Image source={{ uri: block.url || "" }} style={style.remoteImage} resizeMode="contain" />
                                {block.caption ? <ThemeText style={style.imageCaption}>{block.caption}</ThemeText> : null}
                            </View>
                        );
                    }
                    if (block.type === "divider") return <Divider key={index} style={style.content} />;
                    return null;
                })}
                {/* AGPL 要求保留原项目出处，不受远程配置控制 */}
                <ThemeText style={style.content}>
                    本应用基于开源项目 MusicFree（作者：猫头猫，AGPL-3.0）二次开发。
                    <LinkText linkTo="https://github.com/maotoumao/MusicFree">原项目地址</LinkText>
                    {"  "}
                    <LinkText linkTo="https://github.com/lihansong888/HSMusicFree">本版源码</LinkText>
                </ThemeText>
            </ScrollView>
        </View>
    );
}

/** 后台未启用或读取失败时，页面布局保留，内容为空 */
const EMPTY_CONFIG: IRemoteAboutConfig = { enabled: false, header: {}, body: [] };

export default function AboutSetting() {
    const [config, setConfig] = useState<IRemoteAboutConfig>(EMPTY_CONFIG);
    useEffect(() => {
        let mounted = true;
        fetchRemoteAboutConfig().then(result => {
            if (mounted && result) setConfig(result);
        });
        return () => { mounted = false; };
    }, []);
    return <AboutContent config={config} />;
}

const style = StyleSheet.create({
    wrapper: {
        width: "100%",
        flex: 1,
    },
    header: {
        width: rpx(750),
        height: rpx(400),
        justifyContent: "center",
        alignItems: "center",
    },
    contactContainer: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: rpx(24),
    },
    horizontalSize: {
        width: rpx(600),
        height: "100%",
    },
    image: {
        width: rpx(150),
        height: rpx(150),
        borderRadius: rpx(28),
    },
    margin: {
        marginTop: rpx(24),
    },
    content: {
        marginTop: rpx(24),
        lineHeight: rpx(48),
    },
    remoteImage: {
        width: rpx(520),
        height: rpx(360),
        alignSelf: "center",
    },
    imageCaption: {
        textAlign: "center",
        marginTop: rpx(12),
    },
    scrollView: {
        flex: 1,
        paddingHorizontal: rpx(24),
        paddingVertical: rpx(48),
    },
    scrollViewContainer: {
        paddingBottom: rpx(96),
    },
});
